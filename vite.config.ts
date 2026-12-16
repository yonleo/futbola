import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { host: '127.0.0.1', watch: { ignored: ['**/test-results*/**', '**/playwright-report/**'] } }, build: { chunkSizeWarningLimit: 700 } });
