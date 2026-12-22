import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 45000,
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    baseURL: "http://127.0.0.1:4180",
  },
  webServer: {
    command:
      "npm run preview -- --host 127.0.0.1 --port 4180 --strictPort --bypass-lock",
    url: "http://127.0.0.1:4180",
  },
});
