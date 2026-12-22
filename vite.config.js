import { defineConfig } from "vite";
import { createReadStream } from "node:fs";
export default defineConfig({
  optimizeDeps: { include: ["@eslint-community/regexpp", "lucide"] },
  plugins: [
    {
      name: "standalone-download",
      configureServer(server) {
        // Serve the last build verbatim so Vite cannot inject the HMR client.
        server.middlewares.use("/download", (_req, res, next) => {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          createReadStream("regex-theatre.html").on("error", next).pipe(res);
        });
      },
    },
  ],
  build: { assetsInlineLimit: 1000000, modulePreload: false },
  test: { include: ["src/**/*.test.ts"] },
});
