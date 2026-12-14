import { defineConfig } from "vitest/config";

// Solo módulos sin React Native (cliente de sesión, SSE, validadores, mock).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
