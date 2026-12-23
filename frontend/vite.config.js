import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same-origin in dev: no CORS preflights, and SSE + image URLs just work.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
