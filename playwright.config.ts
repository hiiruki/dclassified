import { defineConfig } from '@playwright/test';

const ci = Boolean(process.env.CI);

export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	forbidOnly: ci,
	retries: ci ? 1 : 0,
	timeout: 90_000,
	// Runners without a GPU draw a few frames per second.
	expect: { timeout: 30_000 },
	reporter: ci ? 'github' : 'list',
	use: {
		baseURL: 'http://localhost:4173',
		channel: 'chromium',
		launchOptions: {
			// Chromium refuses WebGL on the processor unless asked.
			args: ci ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
		},
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
		{
			name: 'phone',
			use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
		}
	],
	// Never reuses a running server: one started before the last build serves pages whose scripts are gone.
	webServer: {
		command: 'pnpm preview --port 4173 --strictPort',
		port: 4173
	}
});
