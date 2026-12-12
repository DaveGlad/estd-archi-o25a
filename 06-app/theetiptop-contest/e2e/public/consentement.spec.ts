import { expect, test } from '@playwright/test';

/**
 * The cookie consent notice.
 *
 * The rest of the suite runs with the question already answered, through the
 * `storageState` in `playwright.config.ts`. This file is the exception: it clears that
 * state so the notice actually appears, which is the only way to check it.
 *
 * What is asserted here is not decoration. Refusal being as easy as acceptance is the
 * point a CNIL review looks at first, and it is a property of the rendered page, not of
 * the code: it survives only if something measures it. So the test counts clicks and
 * compares the two buttons, rather than checking that a component exists.
 */

const CLE = 'ttt.consentement';

// No stored decision, so the notice is shown. Overrides the suite-wide answer.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('consentement aux cookies', () => {
  test('le bandeau se présente tant que rien n’a été décidé', async ({ page }) => {
    await page.goto('/');

    const bandeau = page.getByRole('dialog', { name: /respectons votre choix/i });
    await expect(bandeau).toBeVisible();

    // Les deux décisions sont des boutons, visibles sans ouvrir quoi que ce soit.
    // C'est la formulation littérale de « refuser aussi simple qu'accepter » : un clic
    // de chaque côté, au même endroit.
    const refuser = bandeau.getByRole('button', { name: 'Tout refuser' });
    const accepter = bandeau.getByRole('button', { name: 'Tout accepter' });
    await expect(refuser).toBeVisible();
    await expect(accepter).toBeVisible();

    // Et de même taille. Un « refuser » discret à côté d'un « accepter » large est le
    // defaut le plus souvent releve, et il ne se voit pas dans le code.
    const boiteRefus = await refuser.boundingBox();
    const boiteAccord = await accepter.boundingBox();
    expect(boiteRefus).not.toBeNull();
    expect(boiteAccord).not.toBeNull();
    expect(Math.abs((boiteRefus?.height ?? 0) - (boiteAccord?.height ?? 0))).toBeLessThan(2);
    expect(Math.abs((boiteRefus?.width ?? 0) - (boiteAccord?.width ?? 0))).toBeLessThan(2);
  });

  test('refuser enregistre un refus complet et fait disparaître le bandeau', async ({ page }) => {
    await page.goto('/');
    const bandeau = page.getByRole('dialog', { name: /respectons votre choix/i });

    await bandeau.getByRole('button', { name: 'Tout refuser' }).click();
    await expect(bandeau).toBeHidden();

    const stocke = await page.evaluate((cle) => localStorage.getItem(cle), CLE);
    expect(stocke).not.toBeNull();
    const choix = (JSON.parse(stocke ?? '{}') as { choix?: Record<string, boolean> }).choix;
    expect(choix).toEqual({ audience: false, social: false });

    // Et la décision tient d'une page à l'autre : reposer la question à chaque
    // navigation reviendrait à harceler quelqu'un qui a déjà répondu.
    await page.reload();
    await expect(bandeau).toBeHidden();
  });

  test('le détail permet d’autoriser une catégorie sans autoriser l’autre', async ({ page }) => {
    await page.goto('/');
    const bandeau = page.getByRole('dialog', { name: /respectons votre choix/i });

    await bandeau.getByRole('button', { name: /Personnaliser mes choix/i }).click();

    const audience = bandeau.getByRole('checkbox', { name: /Mesure d’audience/i });
    const social = bandeau.getByRole('checkbox', { name: /Réseaux sociaux/i });

    // Aucune case pré-cochée : un consentement pré-coché n'en est pas un.
    await expect(audience).not.toBeChecked();
    await expect(social).not.toBeChecked();

    await audience.check();
    await bandeau.getByRole('button', { name: 'Enregistrer mes choix' }).click();
    await expect(bandeau).toBeHidden();

    const stocke = await page.evaluate((cle) => localStorage.getItem(cle), CLE);
    const choix = (JSON.parse(stocke ?? '{}') as { choix?: Record<string, boolean> }).choix;
    expect(choix).toEqual({ audience: true, social: false });
  });

  test('le choix reste modifiable, et son retrait repose la question', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('dialog', { name: /respectons votre choix/i })
      .getByRole('button', { name: 'Tout accepter' })
      .click();

    await page.goto('/cookies');
    await expect(page.getByRole('checkbox', { name: /Mesure d’audience/i })).toBeChecked();
    // La date rend « modifiable à tout moment » vérifiable plutôt qu'affirmé, et répond
    // à une demande d'accès.
    await expect(page.getByText(/Choix enregistré le/)).toBeVisible();

    await page.getByRole('button', { name: /Retirer mon choix/i }).click();
    await expect(page.getByRole('dialog', { name: /respectons votre choix/i })).toBeVisible();
  });
});
