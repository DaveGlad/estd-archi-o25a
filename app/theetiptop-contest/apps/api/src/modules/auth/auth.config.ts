/**
 * Better Auth instance.
 *
 * One library covers the three sign-up methods the brief mandates: classic form, Google
 * OAuth, Facebook OAuth (`DECISIONS.md` § 3). Writing three flows by hand, password
 * hashing, session rotation, two OAuth dances, CSRF on the callbacks, is where
 * home-grown authentication usually goes wrong.
 *
 * No `modelName` overrides below: Better Auth's default model names (`user`, `session`,
 * `account`, `verification`) are exactly the Prisma delegates our schema produces, since
 * the Prisma client exposes model `User` as `prisma.user`.
 */

import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';

import type { AppConfig } from '../../config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';

/** A week. Long enough that a customer who plays a code every few days stays signed in. */
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

/** Sliding window: the session is extended at most once a day, not on every request. */
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

/**
 * 12 characters minimum.
 *
 * Above the 8 that are still common, and in line with the ANSSI recommendation for an
 * account protected by a password alone. Justified in the legality section of the
 * specification (part H), since it is a personal-data protection measure.
 */
const MIN_PASSWORD_LENGTH = 12;

/**
 * Splits a display name into first name and last name.
 *
 * Needed on the OAuth path only: Google and Facebook hand over a single `name` string,
 * whereas the back-office statistics and the in-store employee search both work on the
 * split form. The heuristic is deliberately crude, first token is the first name, the
 * rest is the last name, and the customer can correct it from their account page. There
 * is no reliable way to split an arbitrary name, and pretending otherwise would be worse.
 */
function splitDisplayName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return { firstName: 'Client', lastName: 'Thé Tip Top' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };

  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

export function createAuth(prisma: PrismaService, config: AppConfig) {
  /**
   * Providers are registered only when their credential pair is complete. A developer
   * without Google credentials still gets a working API with the form login, instead of a
   * boot failure, and the deployed environments, where both pairs are set by Jenkins,
   * get all three methods.
   */
  const socialProviders: Record<string, { clientId: string; clientSecret: string }> = {};
  if (config.auth.google) socialProviders.google = config.auth.google;
  if (config.auth.facebook) socialProviders.facebook = config.auth.facebook;

  return betterAuth({
    secret: config.auth.secret,
    baseURL: config.auth.baseUrl,
    // The public site and the back office; anything else is refused on the OAuth callbacks.
    trustedOrigins: config.corsOrigins,

    database: prismaAdapter(prisma, { provider: 'postgresql' }),

    /**
     * Brute-force protection, set deliberately rather than inherited.
     *
     * Better Auth turns its limiter on by default in production and allows **three**
     * sign-in attempts before answering 429. That default was never chosen here, and it
     * is wrong for this site in a way that only shows up with real users: a household, a
     * school or an office sits behind one public address, so the third person to sign in
     * that minute is refused, with a message that says nothing about why. On a contest
     * open to 500 000 participants that is a support queue, not a security measure.
     *
     * It surfaced as two red functional tests. The suite signs in twenty-two times across
     * its two browser projects, which run in parallel from one address, so it tripped the
     * limiter and the tests timed out waiting for a navigation that never came. The tests
     * were right: they reproduced, on a small scale, exactly what a shared connection does.
     *
     * Ten attempts a minute per address is the value retained. A password is twelve
     * characters minimum over an alphabet of about seventy, so ten guesses a minute is not
     * a path to anything, while leaving room for several people and for the person who
     * mistypes twice and pastes from a password manager on the third try.
     *
     * The limiter is per ADDRESS, which is what protects the service. Protecting one
     * ACCOUNT from a distributed attempt is a different control and belongs with the
     * participation limiter in `ParticipationsService`, which counts per user.
     */
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        // Les deux premiers plafonds viennent de la configuration, et leurs valeurs par
        // défaut sont celles écrites ici auparavant. Codés en dur, ils étranglaient la
        // suite fonctionnelle, qui se connecte à chaque test depuis une seule adresse :
        // quatorze tentatives sur quatorze repartaient en 429, et les tests qui tombaient
        // changeaient d'un passage à l'autre selon la vitesse de la machine.
        //
        // Un plafond qu'on ne peut pas relever pour un environnement de test finit par
        // être relevé pour tout le monde, ou par faire ignorer la suite.
        '/sign-in/email': { window: 60, max: config.auth.rateLimit.signIn },
        '/sign-up/email': { window: 60, max: config.auth.rateLimit.signUp },
        // La connexion tierce manquait, et le symptome etait exactement celui decrit
        // au-dessus. Mesure sur cet environnement : trois appels a `/sign-in/social`
        // passent, le quatrieme repart en 429. La suite fonctionnelle clique sur Google
        // puis Facebook dans plusieurs tests, depuis une seule adresse, et se retrouvait
        // donc etranglee sur un chemin dont personne n'avait releve le plafond.
        //
        // Le meme reglage que `/sign-in/email` : c'est une connexion, et ajouter une
        // troisieme variable d'environnement pour la meme intention les ferait diverger.
        '/sign-in/social': { window: 60, max: config.auth.rateLimit.signIn },
        '/forget-password': { window: 300, max: 3 },
      },
    },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // Left off deliberately: no transactional mail provider is in the stack, and the
      // brief does not ask for address verification. The column exists so switching this
      // on later is a configuration change, not a migration.
      requireEmailVerification: false,
    },

    socialProviders,

    /**
     * Rattacher un second fournisseur à un compte qui existe déjà.
     *
     * WHY THIS IS OFF BY DEFAULT, AND WHY TURNING IT ON IS STILL DEFENSIBLE.
     *
     * Better Auth refuses the link by default and answers `account_not_linked`. The attack
     * it blocks is real: if any provider could attach itself to an existing account by
     * matching an address, creating a Facebook profile that claims somebody's address would
     * hand over their account, prizes included.
     *
     * What makes the refusal unnecessary here is that both providers VERIFY the address
     * before handing it over. Google and Facebook only release an address they own, so a
     * match is evidence rather than a claim. `trustedProviders` is exactly that list, and
     * it deliberately excludes `credential`: an address typed into our own sign-up form is
     * never verified -- no transactional mail provider is in the stack, see
     * `requireEmailVerification` above -- so trusting it would reopen the hole.
     *
     * `allowDifferentEmails` stays at its default of false. Linking happens only when the
     * two addresses match; a provider offering a different one creates a separate account,
     * as it does today.
     *
     * The case that forced this: a visitor who signed in with Google in production on
     * 14 December, then came back through Facebook with the same address and was refused.
     * Three `account_not_linked` in the log within forty seconds, and nothing on screen
     * explaining that the fix was to use the first provider.
     */
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'facebook'],
      },
    },

    user: {
      /**
       * Business fields carried alongside Better Auth's own.
       *
       * `input: false` on `role` is the important one: without it a crafted sign-up
       * payload could set `role: 'ADMIN'` and hand the attacker the back office. The
       * default is applied server-side and the field is rejected if it arrives from a
       * client. Same reasoning for the consent timestamps, which are the only enforceable
       * proof and must therefore be stamped by the server, see `UserService.register`.
       */
      additionalFields: {
        firstName: { type: 'string', required: false, input: true },
        lastName: { type: 'string', required: false, input: true },
        phone: { type: 'string', required: false, input: true },
        gender: { type: 'string', required: false, defaultValue: 'UNDISCLOSED', input: true },
        birthDate: { type: 'date', required: false, input: true },
        postalCode: { type: 'string', required: false, input: true },

        role: { type: 'string', required: false, defaultValue: 'CUSTOMER', input: false },
        storeId: { type: 'string', required: false, input: false },
        // `input: false` comme les deux au-dessus, et c'est la precaution qui compte :
        // sans cela, un formulaire public pourrait poster `disabledAt: null` et lever sa
        // propre desactivation. Le champ est lu par `SessionGuard` et ecrit uniquement par
        // les routes `admin/employees`.
        disabledAt: { type: 'date', required: false, input: false },
        marketingConsent: { type: 'boolean', required: false, defaultValue: false, input: false },
        marketingConsentAt: { type: 'date', required: false, input: false },
        termsAcceptedAt: { type: 'date', required: false, input: false },
        contestRulesAcceptedAt: { type: 'date', required: false, input: false },
      },
    },

    session: {
      expiresIn: SESSION_MAX_AGE_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },

    /**
     * Un compte désactivé n'obtient pas de session, et l'écran peut le dire.
     *
     * WHY THIS EXISTS WHEN `SessionGuard` ALREADY REFUSES THE ACCOUNT.
     *
     * The guard answers 401 to every authenticated call, which is the security boundary and
     * stays. What it cannot do is explain anything: the back office's layout sees a `null`
     * user, cannot tell "signed out" from "disabled", and sends the person back to the login
     * form. They had just typed the right password, so they type it again, and again. The
     * behaviour was correct and unusable.
     *
     * WHY `after` AND NOT `before`.
     *
     * Refusing before the password is checked would turn the login form into an account
     * detector: type any address, and a different answer for a disabled employee than for an
     * unknown one tells you which staff addresses exist. Running after means the credentials
     * were already correct, so the caller is the account holder and is told something about
     * their own account rather than about somebody else's.
     *
     * The session created a moment earlier is revoked rather than left to expire. Better Auth
     * has already written the row and set the cookie by the time this runs; without the
     * delete, a disabled employee would hold a week-long session token that `SessionGuard`
     * refuses but that still exists in the table.
     */
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const nouvelleSession = ctx.context.newSession;
        if (!nouvelleSession) return;

        const utilisateur = nouvelleSession.user as typeof nouvelleSession.user & {
          disabledAt?: Date | string | null;
        };
        if (!utilisateur.disabledAt) return;

        await prisma.session.deleteMany({ where: { userId: utilisateur.id } });

        throw new APIError('FORBIDDEN', {
          // Read by the sign-in form, so it is in French like the rest of the interface.
          // It says the account is closed and who to ask, rather than "forbidden", which
          // would leave the person wondering whether they mistyped.
          message:
            'Ce compte a été désactivé. Contactez un administrateur de Thé Tip Top pour le réactiver.',
          code: 'ACCOUNT_DISABLED',
        });
      }),
    },

    databaseHooks: {
      user: {
        create: {
          /**
           * Fills the gap between what a provider hands over and what the columns require.
           *
           * `firstName` and `lastName` are NOT NULL in the schema but unknown on the OAuth
           * path; `name` is required by Better Auth but absent from our own registration
           * contract. This hook runs inside the insert, so neither path can produce a row
           * that violates the schema.
           */
          before: async (user) => {
            const record = user as Record<string, unknown>;

            const displayName = typeof record['name'] === 'string' ? record['name'].trim() : '';
            const givenFirst =
              typeof record['firstName'] === 'string' ? record['firstName'].trim() : '';
            const givenLast =
              typeof record['lastName'] === 'string' ? record['lastName'].trim() : '';

            const derived = splitDisplayName(displayName);
            const firstName = givenFirst || derived.firstName;
            const lastName = givenLast || derived.lastName;

            return {
              data: {
                ...record,
                firstName,
                lastName,
                name: displayName || `${firstName} ${lastName}`,
              },
            };
          },
        },
      },
    },

    advanced: {
      // Cookies are only sent over HTTPS once deployed; relaxed in development so the
      // flow works on http://localhost without a self-signed certificate. Follows
      // NODE_ENV unless AUTH_SECURE_COOKIES overrides it -- see the comment there.
      useSecureCookies: config.auth.secureCookies,

      /**
       * One session across the three subdomains.
       *
       * The API, the public site and the back office are three deployments on three
       * hosts. A cookie set by `api.example.fr` with no Domain attribute is host-only,
       * so the site would never send it back and every authenticated call would 401.
       * Scoping it to the parent domain is what makes one sign-in serve all three.
       *
       * Off in development, where `localhost` is already the shared host, a cookie is
       * scoped by host and ignores the port.
       */
      ...(config.auth.cookieDomain
        ? {
            crossSubDomainCookies: {
              enabled: true,
              domain: config.auth.cookieDomain,
            },
          }
        : {}),

      defaultCookieAttributes: {
        httpOnly: true,
        // `lax` rather than `strict`: the OAuth callbacks arrive as a cross-site
        // navigation from Google or Facebook, and `strict` would withhold the cookie on
        // exactly that request, breaking both social sign-in flows.
        sameSite: 'lax',
      },
    },
  });
}

/** Concrete type of the instance, so the guards and controllers are not typed `any`. */
export type AuthInstance = ReturnType<typeof createAuth>;

/** Injection token for the Better Auth instance. */
export const AUTH_INSTANCE = 'AUTH_INSTANCE';

/** Base path Better Auth serves its own endpoints under. Excluded from the `/v1` prefix. */
export const AUTH_BASE_PATH = '/api/auth';
