import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@gj/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:3000', '/oyna': 'http://localhost:3000' } },
  build: { sourcemap: false },
});
