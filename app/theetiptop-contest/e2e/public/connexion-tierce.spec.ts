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

  /**
   * WHY THIS ONE EXISTS.
   *
   * `signInWithProvider` awaited `signIn.social` and discarded the result. Better Auth does
   * not throw, it returns `{ data, error }`, so a provider the API never registered came
   * back as `PROVIDER_NOT_FOUND` and was dropped on the floor: the button spinner stopped,
   * nothing appeared, and the visitor clicked again. Facebook was in exactly that state in
   * production -- its client id and secret are empty, so `config.auth.facebook` is null and
   * the provider is never declared to Better Auth.
   *
   * `errorCallbackURL` cannot cover it. That URL is where the PROVIDER returns the visitor
   * after a refusal, which presupposes the round trip started; this failure happens before
   * any redirect, so the message has to appear on the page they are already on.
   *
   * The scenario only exists while the provider is unconfigured, so the test asks the API
   * first and skips itself once Facebook answers. Without that probe it would turn red on
   * the very environment where the feature finally works.
   */
  test('un fournisseur que l’API ne connait pas est annonce, pas avale', async ({
    page,
    request,
  }) => {
    // L'ETAT EST DEMANDE A L'API, PAS SUPPOSE.
    //
    // Ce test decrit ce qui arrive quand un fournisseur n'est PAS configure. Le jour ou la
    // cle Facebook est posee sur un environnement, le clic redirige vers Facebook et aucun
    // message n'apparait : l'attente ci-dessous serait fausse, et le test echouerait sur un
    // environnement parfaitement sain. Une sonde prealable evite ca -- 200 signifie que le
    // fournisseur repond, donc que ce scenario ne s'applique plus ici.
    const apiUrl = process.env['E2E_API_URL'] ?? 'http://localhost:3333';
    const sonde = await request.post(`${apiUrl}/api/auth/sign-in/social`, {
      data: { provider: 'facebook', callbackURL: `${apiUrl}/mon-compte` },
      failOnStatusCode: false,
    });
    test.skip(
      sonde.ok(),
      'Facebook est configure sur cet environnement : le clic redirige, il n’y a pas de message a lire'
    );

    await page.goto('/connexion');

    // LE CLIC EST REPETE JUSQU'A CE QUE LE MESSAGE PARAISSE, ET CE N'EST PAS DE LA
    // COMPLAISANCE.
    //
    // Le bouton est rendu par le serveur, son `onClick` n'existe qu'une fois React hydrate.
    // L'actionnabilite que Playwright attend -- visible, stable, non couvert -- est donc
    // satisfaite avant que le gestionnaire soit attache, et un clic parti dans cet intervalle
    // ne declenche rien du tout. Le premier passage de ce test a echoue exactement comme ca,
    // sur un `next dev` qui compilait encore la route : 14,9 s au lieu de 3,8 s, et aucun
    // message. `toPass` reclique jusqu'a ce que le composant reponde.
    //
    // Repeter le clic est sans effet de bord ici : l'API refuse le fournisseur avant tout
    // redirection, donc rien n'est cree ni consomme.
    await expect(async () => {
      await page.getByRole('button', { name: /continuer avec facebook/i }).click();
      // 5 s et non 2 : le message n'apparait qu'au retour de l'API, et un delai plus court
      // fait reclamer un nouveau clic alors que le premier etait bon. Mesure : 10,7 s avec
      // 2 s, contre moins d'une seconde ici, pour la meme robustesse.
      await expect(
        page.getByText(/la connexion avec facebook n’est pas disponible/i)
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 20_000 });

    // Le formulaire reste la : c'est le chemin qui fonctionne, et le message y renvoie.
    await expect(page.getByLabel(/adresse/i).first()).toBeVisible();
  });

  test('un fournisseur inconnu dans l’URL n’affiche rien', async ({ page }) => {
    await page.goto('/connexion?erreur=oauth&fournisseur=%3Cscript%3E');

    await expect(page.getByText(/n’a pas abouti/i)).toHaveCount(0);
  });
});
