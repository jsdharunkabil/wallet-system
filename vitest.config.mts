import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: "./tests/setup.ts",
    testTimeout: 30000,
    env: {
      DATABASE_URL: "postgres://wallet:wallet@localhost:5433/wallet_test",
      JWT_SECRET: "test-only-secret",
    },
  },
});