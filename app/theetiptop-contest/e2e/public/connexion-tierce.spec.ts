import { expect, test } from '@playwright/test';

/**
 * La connexion tierce renvoie le visiteur SUR LE SITE, pas sur l'API.
 *
 * WHY THIS TEST EXISTS.
 *
 * Google sign-in worked, and the visitor still ended up on
 * `https://api.…/mon-compte` reading `Cannot GET /mon-compte` in raw JSON. The cause was
 * one relative path: Better Auth resolves a relative `callbackURL` against its own
 * `baseURL`, which is the API, not against the site the visitor came from. Everything
 * else about the flow was correct, which is exactly why nothing caught it.
 *
 * WHY IT ASSERTS ON THE REQUEST AND NOT ON THE LANDING PAGE.
 *
 * Finishing the round trip would mean signing in to a real Google account, which no test
 * suite should do and which no CI runner can do unattended. The defect, however, is fully
 * determined before the browser ever leaves the site: it is in the body sent to
 * `/api/auth/sign-in/social`. Reading that body catches the regression at the only point
 * where the information is ours.
 *
 * This also makes the test independent of whether provider credentials are configured.
 * In development none are, so the API refuses the sign-in, and the request this test
 * inspects is sent all the same.
 */

/**
 * Le `storageState` global de `playwright.config.ts` porte un consentement deja refuse,
 * donc le bandeau ne s'affiche pas et ne recouvre pas les deux boutons. C'est l'inverse
 * de `analytics.spec.ts`, qui doit au contraire repartir d'un navigateur vierge.
 */

test.describe('connexion par Google et Facebook', () => {
  for (const { id, bouton } of [
    { id: 'google', bouton: /continuer avec google/i },
    { id: 'facebook', bouton: /continuer avec facebook/i },
  ]) {
    test(`le retour de ${id} vise le site et non l’API`, async ({ page, baseURL }) => {
      const origine = new URL(baseURL ?? 'http://localhost:3000').origin;

      const requete = page.waitForRequest(
        (r) => r.url().includes('/sign-in/social') && r.method() === 'POST'
      );

      await page.goto('/connexion?next=/participer');
      await page.getByRole('button', { name: bouton }).click();

      const corps = (await requete).postDataJSON() as {
        provider?: string;
        callbackURL?: string;
        errorCallbackURL?: string;
      };

      expect(corps.provider).toBe(id);

      // Le coeur du test. Un chemin relatif ici, et le visiteur atterrit sur l'API.
      expect(
        corps.callbackURL,
        'le callbackURL doit etre absolu, sinon Better Auth le resout contre l’API'
      ).toBe(`${origine}/participer`);

      // Un echec cote fournisseur doit ramener sur la page de connexion du site, pas sur
      // une page d'erreur JSON de l'API.
      expect(corps.errorCallbackURL).toContain(`${origine}/connexion`);
      expect(corps.errorCallbackURL).toContain('erreur=oauth');
    });
  }

  test('un echec OAuth est annonce au visiteur sur la page de connexion', async ({ page }) => {
    await page.goto('/connexion?erreur=oauth&fournisseur=google');

    // Le nom du fournisseur vient d'une table cote serveur : la valeur brute du parametre
    // n'est jamais rendue, sans quoi l'URL ecrirait dans la page.
    await expect(page.getByText(/la connexion avec google n’a pas abouti/i)).toBeVisible();

    // Le formulaire reste disponible : un echec sur un fournisseur ne doit pas enfermer
    // le visiteur hors de son compte.
    await expect(page.getByLabel(/adresse/i).first()).toBeVisible();
  });

  test('un fournisseur inconnu dans l’URL n’affiche rien', async ({ page }) => {
    await page.goto('/connexion?erreur=oauth&fournisseur=%3Cscript%3E');

    await expect(page.getByText(/n’a pas abouti/i)).toHaveCount(0);
  });
});
