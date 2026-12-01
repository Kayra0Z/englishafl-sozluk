import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "api/**/*.test.ts"],

    server: { deps: { inline: ["@material/material-color-utilities"] } },
  },
});
