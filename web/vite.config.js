import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Khi chạy "npm run dev", API ở cổng 8080 (server) được chuyển tiếp qua /api và /vendor.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://localhost:8080', '/vendor': 'http://localhost:8080' },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
