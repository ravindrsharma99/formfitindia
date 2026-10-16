import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The API is served by the FastAPI backend (default http://127.0.0.1:8000).
// In development we proxy same-origin "/api" requests to it, so the browser
// never makes a cross-origin call. This avoids localhost/IPv6 and CORS issues
// entirely: the client just requests "/api/v1/..." on its own origin.
//
// Override the proxy target with VITE_PROXY_TARGET in frontend/.env if needed.
//
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const apiTarget = env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000'

  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Keep third-party libraries (react, react-dom, react-router-dom and
          // their dependencies) in a separate, long-lived chunk so the app
          // bundle stays small and vendor code is cached across deploys. A
          // function is used because `react-dom/client` is a distinct module
          // that a string-keyed `manualChunks` object would miss.
          manualChunks(id: string) {
            if (id.includes("node_modules")) {
              return "vendor";
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // Listen on all interfaces so the site can be opened from a phone on the
      // same network (this is a mobile-first product). The proxy below keeps
      // API calls same-origin, so no CORS setup is needed.
      host: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
