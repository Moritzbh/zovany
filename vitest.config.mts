import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests laufen ohne Datenbank und ohne Netz gegen die reinen Rechenmodule (src/services/__tests__).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/__tests__/**/*.test.ts"],
    environment: "node",
  },
});
