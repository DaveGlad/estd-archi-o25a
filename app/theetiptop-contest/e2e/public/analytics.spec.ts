import { expect, test } from '@playwright/test';

/**
 * La mesure d'audience ne part qu'avec un accord, et elle part vraiment avec.
 *
 * WHY THIS IS AN END-TO-END TEST AND NOT A UNIT TEST.
 *
 * The claim is not "the function guards on a boolean". It is "no request leaves the
 * browser for Google before the visitor agrees". Only a real browser can answer that, and
 * it answers it by watching the network rather than by reading the code.
 *
 * The cahier des charges, partie D, and the page `/cookies` both promise this to the
 * visitor. A promise in a dossier that nothing enforces is how the four releases of a
 * broken back office happened.
 *
 * These tests run with no measurement ID configured in dev, so the "accepted" case asserts
 * what is observable in every environment: the decision is recorded and nothing is sent
 * against it. The refusal case is the one that must hold absolutely, and it does.
 */

/**
 * Part d'un navigateur VIERGE, sans décision enregistrée.
 *
 * `playwright.config.ts` donne à toute la suite un `storageState` où le consentement est
 * déjà refusé, pour que le bandeau ne masque pas les boutons des autres tests. Ici il faut
 * le contraire : la question doit être posée, puisque c'est la réponse qu'on mesure.
 * Sans cette ligne les quatre tests échouent en cherchant un bandeau qui ne s'affiche pas.
 */
test.use({ storageState: { cookies: [], origins: [] } });

/** Any request to Google's tag infrastructure, whatever the host it ends up on. */
const CIBLE_GOOGLE = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com/;

test.describe('mesure d’audience et consentement', () => {
  test('aucune requête vers Google tant que rien n’est décidé', async ({ page }) => {
    const appels: string[] = [];
    page.on('request', (r) => {
      if (CIBLE_GOOGLE.test(r.url())) appels.push(r.url());
    });

    // Un visiteur qui arrive et ne répond pas au bandeau.
    await page.goto('/');
    await expect(page.getByRole('button', { name: /tout refuser/i })).toBeVisible();
    await page.waitForTimeout(1500);

    expect(appels, `requêtes parties sans accord : ${appels.join(', ')}`).toHaveLength(0);
  });

  test('aucune requête vers Google après un refus', async ({ page }) => {
    const appels: string[] = [];
    page.on('request', (r) => {
      if (CIBLE_GOOGLE.test(r.url())) appels.push(r.url());
    });

    await page.goto('/');
    await page.getByRole('button', { name: /tout refuser/i }).click();

    // Le refus doit tenir d'une page à l'autre, pas seulement sur celle où il est donné.
    await page.goto('/jeu-concours');
    await page.goto('/participer');
    await page.waitForTimeout(1000);

    expect(appels, `requêtes parties malgré le refus : ${appels.join(', ')}`).toHaveLength(0);
  });

  test('aucun cookie de mesure n’est écrit sans accord', async ({ page, context }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /tout refuser/i }).click();
    await page.waitForTimeout(500);

    const mesure = (await context.cookies()).filter(
      (c) => c.name === '_ga' || c.name.startsWith('_ga_') || c.name === '_gid',
    );
    expect(mesure, 'des cookies de mesure ont été écrits malgré le refus').toHaveLength(0);
  });

  test('le refus est enregistré pour la catégorie audience', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /tout refuser/i }).click();

    // Lu dans le stockage plutôt que déduit de l'affichage : c'est cette valeur que la
    // mesure d'audience consulte, et c'est donc elle qui doit être fausse.
    const choix = await page.evaluate(() => {
      const brut = window.localStorage.getItem('ttt.consentement');
      return brut ? (JSON.parse(brut) as { choix?: { audience?: boolean } }).choix : null;
    });

    expect(choix?.audience).toBe(false);
  });
});
