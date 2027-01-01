import { defineConfig } from '@playwright/test';

// Rating-only browser fixture. The specification routes exact local source bytes;
// no normal launcher server, live provider, external network or native action.
export default defineConfig({
  testDir: '.',
  testMatch: 'youtube-discovery-feedback.spec.mjs',
  workers: 1,
  use: { browserName: 'chromium', serviceWorkers: 'block' },
});
