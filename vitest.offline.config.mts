import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import tsconfigPaths from "vite-tsconfig-paths"

// Isolated offline checkout config. Synthetic mocks only:
// - envDir points at a directory that does not exist, so Vite never loads the
//   user-owned project-root .env file.
// - cache and Vite cache live under a project-local scratch directory.
// - include lists only the checkout test files; no broad suite is discovered.
const projectRoot = fileURLToPath(new URL(".", import.meta.url))

export default defineConfig({
  root: projectRoot,
  envDir: fileURLToPath(new URL("./.tmp-offline/no-env-dir/", import.meta.url)),
  cacheDir: fileURLToPath(new URL("./.tmp-offline/vite-cache/", import.meta.url)),
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    allowOnly: false,
    include: [
      "src/modules/ventas/application/__tests__/use-pos-checkout.test.ts",
      "src/modules/ventas/infrastructure/__tests__/desktop-checkout-adapter.test.ts",
      "src/modules/ventas/infrastructure/__tests__/checkout-adapter-instance.test.ts",
      "src/modules/ventas/infrastructure/__tests__/api-checkout-adapter.test.ts",
      "src/modules/ventas/domain/__tests__/sale-to-ticket-snapshot.test.ts",
    ],
    cache: { dir: fileURLToPath(new URL("./.tmp-offline/vitest-cache/", import.meta.url)) },
  },
})
