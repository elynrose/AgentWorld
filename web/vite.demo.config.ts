import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Builds the hall as a plain folder of files that works from any address, with no server. Output: web/demo-dist */
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), { name: 'relative-assets', enforce: 'pre', transform: (code, id) => (/web[\\/]src[\\/]expo/.test(id) ? code.replace(/(['"`])\/(people|env|models|photos|tex)\//g, '$1./$2/') : null) }],
  build: { target: 'es2022', outDir: 'demo-dist', chunkSizeWarningLimit: 3000, rollupOptions: { input: 'demo.html' } },
});
