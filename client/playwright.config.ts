import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 2,
  use: { baseURL: process.env.ISLAMDB_TEST_READER || "http://127.0.0.1:3006", channel: "chrome" },
  timeout: 45000,
});
