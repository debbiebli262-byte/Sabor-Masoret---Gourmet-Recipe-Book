import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { input: { main: path.resolve(__dirname, 'index.html'), shopping: path.resolve(__dirname, 'shopping-offline/index.html') } } },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});

