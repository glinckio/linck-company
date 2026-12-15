import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  // The 3D scene is lazy-loaded; pre-bundle its deps up front so Vite never re-optimizes
  // mid-session (which produced two React copies -> 'Invalid hook call').
  optimizeDeps: {
    include: [
      'react',
      'react-dom/client',
      'three',
      '@react-three/fiber',
      '@react-three/drei',
      'zustand',
    ],
  },
  // redirect.html is the MSAL login popup target (calendar connection).
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        redirect: resolve(import.meta.dirname, 'redirect.html'),
      },
    },
  },
  preview: { port: 4173, strictPort: true },
});
