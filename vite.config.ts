import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Relative base so the build works at https://<user>.github.io/CityBuilder/
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        test: resolve(import.meta.dirname, 'test.html'),
        gallery: resolve(import.meta.dirname, 'gallery.html'),
      },
    },
  },
});
