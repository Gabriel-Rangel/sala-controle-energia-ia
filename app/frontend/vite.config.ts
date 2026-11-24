import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O backend FastAPI serve o dist/ em "/" e a API em "/api".
// Em dev com VITE_USE_MOCKS=false, o proxy encaminha /api para o backend local.
export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: { dedupe: ['three', 'react', 'react-dom'] },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.VITE_API_TARGET || 'http://localhost:8000', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei', '@react-three/postprocessing', 'postprocessing'],
        },
      },
    },
  },
});
