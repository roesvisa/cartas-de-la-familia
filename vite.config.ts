import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { ACTIVE_THEME, resolveTheme } from './src/theme/themeConfig';

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'vendor-react';
        },
      },
    },
  },
  plugins: [
    react(),
    {
      name: 'initial-seasonal-theme',
      transformIndexHtml(html, ctx) {
        let next = html.replace('<html lang="es">', `<html lang="es" data-theme="${resolveTheme(ACTIVE_THEME)}">`);
        if (ctx.server) {
          next = next
            .replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
            .replace("connect-src 'self'", "connect-src 'self' ws: http:");
        }
        return next;
      },
    },
  ],
});
