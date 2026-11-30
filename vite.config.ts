import { resolve } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Normalize only the MCP generator's view of root on Windows.
const mcp = mcpPlugin();
const resolved = mcp.configResolved;
if (process.platform === "win32" && typeof resolved === "function") {
  mcp.configResolved = function (config: ResolvedConfig) {
    return resolved.call(this, { ...config, root: resolve(config.root) });
  };
}
export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [mcp],
  },
});
