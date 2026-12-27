import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  // The library uses no Node.js APIs and also runs in browsers.
  platform: "neutral",
  target: "es2022",
  // Keep the published file names: index.js / index.d.ts (CJS) and
  // index.mjs / index.d.mts (ESM), as listed in package.json `exports`.
  fixedExtension: false,
  // Mark the CJS build with `__esModule` so Babel and bundlers keep treating
  // it as a transpiled ES module; Rolldown omits it without a default export.
  outputOptions: { esModule: true },
  dts: true,
  // No sourcemaps in the published package: they were ~100KB of a ~190KB
  // payload for a string-builder nobody step-debugs into.
  sourcemap: false,
});
