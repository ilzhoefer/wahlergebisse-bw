import { defineConfig, devices } from '@playwright/test';
import { KOMM_ONE_PORT, KOMM_ONE_URL, ORIGIN } from './e2e/support/env.ts';

/** End-to-end tests against the production build, see "Tests" in the README. */
export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	// A test that only passes on the second try is reported as flaky, not as passed.
	retries: process.env.CI ? 1 : 0,
	workers: process.env.CI ? 2 : 4,
	reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: ORIGIN,
		locale: 'de-DE',
		timezoneId: 'Europe/Berlin',
		trace: 'retain-on-failure'
	},
	projects: [
		// Fills the database by crawling the fake komm.one, like an operator would.
		{ name: 'seed', testMatch: 'seed.setup.ts' },
		{
			name: 'desktop',
			testIgnore: ['seed.setup.ts', 'mobile.spec.ts'],
			use: devices['Desktop Chrome'],
			dependencies: ['seed']
		},
		{
			name: 'mobile',
			testMatch: 'mobile.spec.ts',
			use: devices['Pixel 7'],
			dependencies: ['seed']
		}
	],
	webServer: [
		{ command: `bun e2e/support/fake-komm-one.ts ${KOMM_ONE_PORT}`, url: KOMM_ONE_URL },
		{ command: 'bun e2e/support/server.ts', url: `${ORIGIN}/healthz`, stdout: 'pipe' }
	]
});
