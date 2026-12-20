import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// base './': chạy được ở bất kỳ đường dẫn nào (https://<tên>.github.io/<kho>/, thư mục docs/, mở bằng máy chủ tĩnh).
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: { 'node:zlib': fileURLToPath(new URL('./src/shims/zlib.js', import.meta.url)) },
  },
  server: { port: 5174, fs: { allow: ['..'] } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
