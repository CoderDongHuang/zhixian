import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

const server = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer;
const port = 3112;
const database = "postgresql://test:test@127.0.0.1:9/zhixian_unavailable_test?connect_timeout=1";

// Exercise real server-rendering failures against an unavailable loopback DB.
// The login tests intercept auth requests and send no verification emails.
export default defineConfig({
  ...config,
  testDir: "./tests",
  testMatch: [/desktop-recovery\/.*\.spec\.ts/, /e2e\/login-recovery\.spec\.ts/],
  outputDir: "./test-results/desktop-recovery",
  use: { ...config.use, baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    ...server,
    command: `node ./node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}/login`,
    env: {
      ...server?.env,
      APP_URL: `http://127.0.0.1:${port}`,
      DATABASE_URL: database,
      DIRECT_URL: database,
      AUTH_SECRET: "desktop-recovery-test-secret-at-least-24",
    },
  },
});
