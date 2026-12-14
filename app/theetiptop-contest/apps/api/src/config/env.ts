/**
 * Environment validation, run once at boot.
 *
 * The API refuses to start on an incomplete configuration rather than failing later on
 * the first request that needs a missing secret. In a pipeline that deploys to three
 * environments this is the difference between a build that fails loudly and a production
 * container that comes up half broken.
 */

import { z } from 'zod';

/**
 * Un entier positif, où une variable VIDE vaut le défaut plutôt qu'une erreur.
 *
 * `z.coerce.number()` convertit `''` en `0`, que `.positive()` refuse, et le service
 * refuse alors de démarrer sur une variable que le compose a simplement laissée vide.
 * C'est le même piège que `AUTH_SECURE_COOKIES` plus bas : un `${VAR:-}` dans un fichier
 * compose produit une chaîne vide, pas une absence.
 */
function videVautDefaut(defaut: number) {
  return z
    .preprocess(
      (valeur) => (valeur === '' ? undefined : valeur),
      z.coerce.number().int().positive().optional(),
    )
    .transform((valeur) => valeur ?? defaut);
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3333),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  /// Comma separated list. Only the public site and the back office may call the API
  /// from a browser; the tills use an API key and are not subject to CORS.
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),

  // --- Better Auth -------------------------------------------------------------
  // 32 characters minimum: this secret signs the session cookies. A short secret is a
  // session forgery away from an administrator account.
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.url('BETTER_AUTH_URL must be an absolute URL'),

  /**
   * Parent domain the session cookie is scoped to, e.g. `.dsp5-archi-o25a-15m-g3.fr`.
   *
   * Empty in development, and that is correct there: everything runs on `localhost`, and a
   * cookie is scoped by HOST, not by port, so `localhost:3333` setting it makes
   * `localhost:3000` and `localhost:3001` send it back.
   *
   * It stops being correct the moment the three pieces live on three subdomains. A cookie
   * set by `api.example.fr` with no Domain attribute is host-only: `www.example.fr` would
   * never send it, and every API call from the site would come back 401. Setting the parent
   * domain is what lets one session serve the public site, the back office and the API.
   */
  COOKIE_DOMAIN: z.string().optional(),

  /**
   * Whether the session cookie carries the `Secure` attribute.
   *
   * Defaults to whatever NODE_ENV says, which is the right default: production serves over
   * HTTPS, and a session cookie that a proxy downgrade could leak in clear is a session
   * anyone on the path can replay.
   *
   * It is a setting rather than a derivation because NODE_ENV and the transport are two
   * different facts. The dev environment on the single host runs the PRODUCTION build --
   * that is the whole point of deploying it -- and reaches it over plain http on the
   * loopback, with no certificate and no proxy. A `Secure` cookie is silently dropped by
   * the browser there, so every sign-in appears to succeed and the next request is a 401.
   *
   * Only ever false on an environment that is not published. Production never sets it.
   */
  // An empty value means "not set", not "invalid". `.env.example` ships the key with no
  // value so it is discoverable, and dotenv hands that over as an empty string rather than
  // as undefined -- without this the documented file would fail its own validation.
  AUTH_SECURE_COOKIES: z
    .preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['true', 'false']).optional(),
    )
    .transform((value) => (value === undefined ? undefined : value === 'true')),

  // Optional: the OAuth providers are only registered when their pair is complete, so a
  // developer without Google credentials still gets a working API, with the form login.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  FACEBOOK_CLIENT_ID: z.string().optional(),
  FACEBOOK_CLIENT_SECRET: z.string().optional(),

  // --- Security ----------------------------------------------------------------
  /// Salt for hashing participation IP addresses. Without a salt, a SHA-256 of an IPv4
  /// address is trivially reversible: the whole space is 4 billion values.
  IP_HASH_SALT: z.string().min(16, 'IP_HASH_SALT must be at least 16 characters'),

  /// `name:key` pairs, comma separated. One key per non-browser consumer.
  POS_API_KEYS: z.string().default(''),

  /**
   * Code-submission rate limits. The defaults ARE the production values, the variables
   * exist so an environment can tighten them, and so the load test can raise them.
   *
   * A load test that keeps the production limit measures the limiter, not the query:
   * every iteration past the tenth returns RATE_LIMITED before the database is touched,
   * and the resulting "p(95) = 4 ms" would be a number about nothing. Raising the ceiling
   * for the run is what makes the measurement describe the index lookup it claims to.
   *
   * Deliberately not disablable. There is no value that turns the limiter off, so a
   * misconfigured environment degrades to a loose limit rather than to none.
   */
  /**
   * Plafonds d'authentification, par adresse et par minute.
   *
   * Réglables, et les valeurs par défaut sont celles de la production. Ils étaient écrits
   * en dur, ce qui a un effet qu'on ne voit qu'en lançant la suite fonctionnelle : elle
   * se connecte à chaque test depuis une seule adresse, dépasse dix connexions par
   * minute, et reçoit des 429. Mesuré, quatorze tentatives sur quatorze refusées. Les
   * échecs changeaient d'un passage à l'autre selon la vitesse de la machine, ce qui est
   * la pire forme d'échec : il ressemble à un défaut de l'application.
   *
   * Les relever là où la suite tourne n'affaiblit rien en production, où la valeur par
   * défaut s'applique. C'est déjà le motif retenu pour les limites de participation
   * ci-dessous, que `dev:api:perf` relève pour les tests de charge.
   */
  AUTH_RATE_LIMIT_SIGN_IN: videVautDefaut(10),
  AUTH_RATE_LIMIT_SIGN_UP: videVautDefaut(5),

  PARTICIPATION_RATE_LIMIT_USER: z.coerce.number().int().positive().default(10),
  PARTICIPATION_RATE_LIMIT_USER_WINDOW_SECONDS: z.coerce.number().int().positive().default(600),
  PARTICIPATION_RATE_LIMIT_IP: z.coerce.number().int().positive().default(40),
  PARTICIPATION_RATE_LIMIT_IP_WINDOW_SECONDS: z.coerce.number().int().positive().default(3_600),

  /// Public URL of the site, printed on receipts next to the code.
  PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
});

export type Env = z.infer<typeof EnvSchema>;

/**
 * Validated configuration, shaped for injection. Grouped by concern rather than left as
 * a flat bag of env vars: `config.get('auth.googleClientId')` reads better than
 * `config.get('GOOGLE_CLIENT_ID')` and keeps the env var names in this one file.
 */
export interface AppConfig {
  nodeEnv: Env['NODE_ENV'];
  isProduction: boolean;
  port: number;
  corsOrigins: string[];
  database: { url: string };
  redis: { url: string };
  auth: {
    secret: string;
    baseUrl: string;
    /** `null` in development, where everything shares the `localhost` host. */
    cookieDomain: string | null;
    /** `Secure` on the session cookie. Follows NODE_ENV unless AUTH_SECURE_COOKIES says otherwise. */
    secureCookies: boolean;
    google: { clientId: string; clientSecret: string } | null;
    facebook: { clientId: string; clientSecret: string } | null;
    /** Tentatives par adresse et par minute. Les défauts sont les valeurs de production. */
    rateLimit: { signIn: number; signUp: number };
  };
  security: {
    ipHashSalt: string;
    /** Consumer name, keyed by API key, so a lookup is O(1) and the name lands in the audit log. */
    posApiKeys: ReadonlyMap<string, string>;
    /** Code-submission brute-force limits. Defaults are the production values. */
    participationRateLimit: {
      userLimit: number;
      userWindowSeconds: number;
      ipLimit: number;
      ipWindowSeconds: number;
    };
  };
  publicSiteUrl: string;
}

/**
 * Parses `POS_API_KEYS` ("tills:abc,ecommerce:def") into a key -> consumer-name map.
 * Malformed entries are dropped rather than silently treated as a valid key.
 */
function parsePosApiKeys(raw: string): ReadonlyMap<string, string> {
  const entries = raw
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const separator = pair.indexOf(':');
      if (separator <= 0) return null;
      const name = pair.slice(0, separator).trim();
      const key = pair.slice(separator + 1).trim();
      return name && key ? ([key, name] as const) : null;
    })
    .filter((entry): entry is readonly [string, string] => entry !== null);

  return new Map(entries);
}

export function loadConfig(): AppConfig {
  const parsed = EnvSchema.safeParse(process.env);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  const env = parsed.data;

  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    port: env.API_PORT,
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    database: { url: env.DATABASE_URL },
    redis: { url: env.REDIS_URL },
    auth: {
      secret: env.BETTER_AUTH_SECRET,
      baseUrl: env.BETTER_AUTH_URL,
      cookieDomain: env.COOKIE_DOMAIN?.trim() || null,
      secureCookies: env.AUTH_SECURE_COOKIES ?? env.NODE_ENV === 'production',
      google:
        env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
          ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
          : null,
      facebook:
        env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET
          ? { clientId: env.FACEBOOK_CLIENT_ID, clientSecret: env.FACEBOOK_CLIENT_SECRET }
          : null,
      rateLimit: {
        signIn: env.AUTH_RATE_LIMIT_SIGN_IN,
        signUp: env.AUTH_RATE_LIMIT_SIGN_UP,
      },
    },
    security: {
      ipHashSalt: env.IP_HASH_SALT,
      posApiKeys: parsePosApiKeys(env.POS_API_KEYS),
      participationRateLimit: {
        userLimit: env.PARTICIPATION_RATE_LIMIT_USER,
        userWindowSeconds: env.PARTICIPATION_RATE_LIMIT_USER_WINDOW_SECONDS,
        ipLimit: env.PARTICIPATION_RATE_LIMIT_IP,
        ipWindowSeconds: env.PARTICIPATION_RATE_LIMIT_IP_WINDOW_SECONDS,
      },
    },
    publicSiteUrl: env.PUBLIC_SITE_URL,
  };
}

/** Injection token for the whole config object. */
export const APP_CONFIG = 'APP_CONFIG';
