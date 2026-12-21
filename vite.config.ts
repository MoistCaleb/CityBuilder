import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/CityBuilder/
export default defineConfig({
  base: './',
  worker: { format: 'es' },
});
