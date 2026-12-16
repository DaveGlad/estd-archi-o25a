import { defineConfig, devices } from '@playwright/test';

/**
 * Functional (end-to-end) tests. The third of the four test families the brief requires,
 * next to unit, integration and performance.
 *
 * These drive a real browser against the real public site, the real back office and the
 * real API, no mocking anywhere. That is the point: the three deploy separately and talk
 * to each other over HTTP with a shared session cookie, and nothing short of a browser
 * exercises that path.
 *
 * Prerequisites, which the pipeline runs as earlier stages:
 *   docker compose -f ../../workflow/docker/compose.dev.yml up -d
 *   npm run db:migrate && npm run db:seed && npm run codes:generate
 *
 * The three servers are started by `webServer` below, so a bare `npm run test:e2e` works
 * from a clean checkout.
 */

const SITE_URL = process.env['E2E_SITE_URL'] ?? 'http://localhost:3000';
const ADMIN_URL = process.env['E2E_ADMIN_URL'] ?? 'http://localhost:3001';
const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:3333';

/**
 * Identifiants d'accès HTTP, pour les environnements publiés derrière un mot de passe.
 *
 * Dev and preprod are reachable on their own hostnames and sit behind the workflow's shared
 * basic authentication, because CST E.3 marks them restricted. A browser that does not send
 * the header gets 401 on the very first navigation, and every spec fails with a message
 * about a missing element rather than about an unauthorised request.
 *
 * Undefined when the variables are absent, which is the normal case locally and against an
 * unrouted environment. Playwright treats an undefined `httpCredentials` as "no credentials"
 * rather than as empty ones, so nothing is sent where nothing is asked for.
 */
const IDENTIFIANTS_HTTP =
  process.env['E2E_HTTP_USER'] && process.env['E2E_HTTP_PASSWORD']
    ? {
        username: process.env['E2E_HTTP_USER'],
        password: process.env['E2E_HTTP_PASSWORD'],
      }
    : undefined;

/**
 * The consent question, answered before the suite starts.
 *
 * The notice is a fixed element over the page, so until it is answered it intercepts the
 * clicks the suite is trying to make. That is not a bug in the notice: it is what a
 * visitor sees, and build 52 of develop failed on exactly that, with Playwright reporting
 * `<section role="dialog">` intercepting pointer events on twelve tests.
 *
 * The fix belongs here rather than in the component. Weakening the notice so the tests can
 * reach past it would mean the suite no longer exercises what ships, and the one thing the
 * notice must do is be impossible to ignore.
 *
 * REFUSED, not accepted. Refusal is the stricter path — the site has to work for someone
 * who said no — and it is the privacy-preserving default. A test that needs the opposite
 * sets its own state.
 *
 * The date is generated at each run: a fixed one would eventually pass the thirteen-month
 * expiry and bring the notice back, breaking the suite on a date nobody would connect to
 * this file.
 */
const CONSENTEMENT_REFUSE = {
  cookies: [],
  origins: [
    {
      origin: SITE_URL,
      localStorage: [
        {
          name: 'ttt.consentement',
          value: JSON.stringify({
            version: 1,
            date: new Date().toISOString(),
            choix: { audience: false, social: false },
          }),
        },
      ],
    },
  ],
};

export default defineConfig({
  testDir: './e2e',
  // Generous: a cold Next.js dev server compiles a route on first visit.
  timeout: 60_000,
  expect: { timeout: 10_000 },

  // The suite mutates shared state, it plays codes out of the pool and hands prizes over.
  // Two workers racing on the same database would make each other's assertions
  // non-deterministic, which is the one thing a functional test must not be.
  workers: 1,
  fullyParallel: false,

  // Fail the pipeline on a stray `test.only` rather than silently running one test.
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,

  reporter: [
    ['list'],
    // Consumed by the Jenkins `junit` step, alongside the Vitest report.
    ['junit', { outputFile: 'reports/junit/playwright.xml' }],
    ['html', { outputFolder: 'reports/playwright', open: 'never' }],
  ],

  use: {
    baseURL: SITE_URL,
    httpCredentials: IDENTIFIANTS_HTTP,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    storageState: CONSENTEMENT_REFUSE,
    // Kept only for a failure: a trace per passing test fills a disk on a build agent.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'public-site',
      testMatch: /public\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'back-office',
      testMatch: /back-office\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ADMIN_URL },
    },
    {
      // The brief requires the site to work on every device, so the customer journey is
      // replayed on a mobile viewport. The back office is desktop-only by design: an
      // employee uses a till terminal, an administrator a workstation.
      name: 'public-site-mobile',
      testMatch: /public\/.*\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
    },
  ],

  /**
   * The three servers under test.
   *
   * In CI they are the **production builds**, started with `next start`. Locally they are
   * the dev servers, because a developer wants hot reload.
   *
   * The distinction is not cosmetic: `next dev` compiles each route the first time it is
   * visited, so a suite that walks 20 routes across 3 browser projects spends most of its
   * wall-clock waiting on the compiler rather than testing anything. Measured on this
   * suite: 2.5 hours against the dev servers. The production build also happens to be what
   * actually ships, which is what a functional test should be exercising.
   *
   * The pipeline therefore runs `nx run-many -t build` before this stage, and that build
   * is a cached Nx target the earlier stages already produced.
   *
   * None of this applies when `E2E_SITE_URL` is set, which is the case in the pipeline's
   * "Functional tests on dev" stage: the variable means "test this already deployed
   * environment", so there is nothing to start. Starting the three servers anyway would run
   * the suite against a build made here instead of the images that were just deployed,
   * which is the one thing that stage exists to check.
   */
  webServer: process.env['E2E_SITE_URL'] ? undefined : [
    {
      command: 'npx nx serve @theetiptop-contest/api',
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: process.env['CI']
        ? 'npx nx start @theetiptop-contest/web --port=3000'
        : 'npx nx dev @theetiptop-contest/web --port=3000',
      url: SITE_URL,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
    {
      command: process.env['CI']
        ? 'npx nx start @theetiptop-contest/admin --port=3001'
        : 'npx nx dev @theetiptop-contest/admin --port=3001',
      url: `${ADMIN_URL}/connexion`,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
  ],
});
