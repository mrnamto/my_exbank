import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const config = {
  root,
  port: Number(process.env.PORT || 8080),
  // Dữ liệu chỉ đọc đi kèm repo: đề nguồn, ảnh, danh mục, ngân hàng đã tách
  repoData: process.env.REPO_DATA_DIR || path.join(root, 'data'),
  // Dữ liệu ghi được (CSDL, đề tải lên, danh mục đã sửa trên web)
  varDir: process.env.VAR_DIR || path.join(root, 'var'),
  get dbFile() { return process.env.DB_FILE || path.join(this.varDir, 'emb.sqlite'); },
  texDir: process.env.TEX_DIR || path.join(root, 'tex'),
  webDist: process.env.WEB_DIST || path.join(root, 'web/dist'),
  compilerUrl: process.env.COMPILER_URL || 'http://localhost:8090',
  compilerToken: process.env.COMPILE_TOKEN || '',
  sessionDays: Number(process.env.SESSION_DAYS || 14),
  secureCookie: process.env.COOKIE_SECURE === '1',
};
