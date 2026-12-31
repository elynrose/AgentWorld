import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  const api = `http://127.0.0.1:${env.PORT || 8787}`;
  return {
    envDir: '..', // only VITE_* values reach the browser
    plugins: [react(), tailwindcss()],
    server: { port: 5173, proxy: { '/api': api, '/live': { target: api, ws: true } } },
    build: { target: 'es2022', chunkSizeWarningLimit: 1300 },
  };
});
