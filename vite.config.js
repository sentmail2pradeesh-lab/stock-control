import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build:single` bundles everything into one HTML file (used for the Claude artifact).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), mode === 'single' && viteSingleFile()].filter(Boolean),
  server: { host: true, port: 5173 },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{js,jsx}'], testTimeout: 30000 },
}));
