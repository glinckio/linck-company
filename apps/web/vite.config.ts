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
  preview: { port: 4173, strictPort: true },
});
