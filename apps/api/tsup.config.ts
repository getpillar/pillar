import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts", "src/worker.ts", "src/scripts/dlq.ts"],
  format: ["esm"],
  clean: true,
  noExternal: ["@pillar/config"],
});
