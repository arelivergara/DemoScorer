import { defineConfig } from 'vite';

// Relative base so the site works at https://<user>.github.io/<repo>/
export default defineConfig({
  base: './',
  worker: { format: 'es' },
});
