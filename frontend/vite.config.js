import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        // Docker define VITE_API_PROXY=http://backend:4000; sin Docker el backend corre en localhost
        target: process.env.VITE_API_PROXY || 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
});
