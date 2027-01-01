import { defineConfig } from "vitest/config";

// A whole match is solved before the first assertion.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], testTimeout: 120_000, hookTimeout: 120_000 } });
