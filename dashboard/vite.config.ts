import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In dev the page talks to /api and /ws on its own origin (VITE_CHECKER_URL
// =same-origin) and this proxy forwards them to the checker, adding the
// checker token the way the Worker does in production. CHECKER_TOKEN has no
// VITE_ prefix, so it stays here and never reaches client code.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const target = env.CHECKER_TARGET || "http://wired:8787";
  const headers: Record<string, string> = env.CHECKER_TOKEN ? { "X-Checker-Token": env.CHECKER_TOKEN } : {};

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": { target, changeOrigin: true, headers },
        "/ws": { target, changeOrigin: true, ws: true, headers },
      },
    },
  };
});
