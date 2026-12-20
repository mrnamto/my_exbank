import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { db } from './db.mjs';
import { sessionMiddleware, ensureAdmin } from './auth.mjs';
import { api } from './routes.mjs';
import { importRepoBank } from './bank.mjs';
import { seedMatrixTemplates } from './generate.mjs';

ensureAdmin();
// Lần chạy đầu (CSDL trống) hoặc AUTO_IMPORT=1: nạp ngân hàng câu từ data/bank
if (process.env.AUTO_IMPORT === '1' || !db.prepare('SELECT COUNT(*) n FROM questions').get().n) {
  try { console.log('Nạp ngân hàng câu:', importRepoBank()); } catch (e) { console.warn(e.message); }
}
// Ma trận mẫu trong data/ma-tran-mau (chỉ thêm cái chưa có)
try { const r = await seedMatrixTemplates(); if (r.added) console.log('Thêm ma trận mẫu:', r.added); } catch (e) { console.warn('Ma trận mẫu:', e.message); }

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use(sessionMiddleware);
app.use('/api', api);

// MathJax (phục vụ tại chỗ, không cần CDN)
const nm = path.join(config.root, 'server/node_modules');
app.use('/vendor/mathjax', express.static(path.join(nm, 'mathjax'), { maxAge: '30d' }));
app.use('/vendor/@mathjax', express.static(path.join(nm, '@mathjax'), { maxAge: '30d' }));

// Giao diện đã build (web/dist)
if (fs.existsSync(config.webDist)) {
  app.use(express.static(config.webDist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(config.webDist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.send('Chưa build giao diện: chạy "npm run build" trong thư mục web.'));
}

app.use('/api', (_req, res) => res.status(404).json({ error: 'Không có đường dẫn này' }));
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.status ? 'Lỗi máy chủ' : err.message });
});

app.listen(config.port, () => console.log(`Exam Matrix Builder: http://localhost:${config.port}`));
