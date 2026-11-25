import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: { input: ['popup.html', 'options.html'] },
    target: 'chrome120',
  },
});
