import express from 'express';
import { db, J, audit } from './db.mjs';
import { config } from './config.mjs';
import {
  login, logout, requireUser, requireRole, canReview, createUser, hashPassword, verifyPassword, httpError, ROLES, publicUser,
} from './auth.mjs';
import {
  GRADES, TYPE_NAMES, loadCatalog, saveCatalog, searchQuestions, getQuestion, updateTags, setReview, bankStats, coverage,
  listSourceExams, uploadExam, importRepoBank, retagAuto,
} from './bank.mjs';
import { normalizeMatrix, availability, generateVersions, swapQuestion, compareWithMatrix, expandVersion, matrixTotals } from './generate.mjs';
import { importMatrixFile, matrixToCsv, matrixToXlsx, fileSlug } from './matrixio.mjs';
import { versionBody, buildPdfJob, buildPreviewJob, answerKey, answerCsv, matrixCsv, texBundle, zip, questionTex } from './texout.mjs';

export const api = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------------- Đăng nhập ----------------
api.post('/auth/login', wrap((req, res) => res.json({ user: login(req, res) })));
api.post('/auth/logout', (req, res) => { logout(req, res); res.json({ ok: true }); });
api.get('/auth/me', (req, res) => res.json({ user: req.user ?? null }));
api.post('/auth/password', requireUser, wrap((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(String(req.body.old || ''), u.pass_hash)) throw httpError(400, 'Mật khẩu cũ không đúng');
  if (String(req.body.new || '').length < 6) throw httpError(400, 'Mật khẩu mới tối thiểu 6 ký tự');
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(req.body.new), u.id);
  res.json({ ok: true });
}));

api.use(requireUser);

// ---------------- Người dùng (quản trị) ----------------
api.get('/users', requireRole('admin'), (req, res) =>
  res.json({ roles: ROLES, users: db.prepare('SELECT * FROM users ORDER BY id').all().map(publicUser) }));
api.post('/users', requireRole('admin'), wrap((req, res) => {
  const id = createUser(req.body);
  audit(req.user.id, 'user.create', String(id));
  res.json({ id });
}));
api.patch('/users/:id', requireRole('admin'), wrap((req, res) => {
  const id = Number(req.params.id);
  const { name, role, active, password } = req.body;
  if (role && !ROLES[role]) throw httpError(400, 'Vai trò không hợp lệ');
  if (id === req.user.id && (role && role !== 'admin' || active === false)) throw httpError(400, 'Không tự hạ quyền hoặc khoá chính mình');
  if (name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
  if (role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (active != null) db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
  if (password) {
    if (password.length < 6) throw httpError(400, 'Mật khẩu tối thiểu 6 ký tự');
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(password), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  audit(req.user.id, 'user.update', String(id), { name, role, active, password: !!password });
  res.json({ ok: true });
}));

// ---------------- Danh mục ----------------
api.get('/meta', (req, res) => res.json({
  grades: GRADES.map((lop) => ({ lop, ten: loadCatalog(lop).ten, loaiCau: loadCatalog(lop).loaiCau, stats: bankStats(lop) })),
  typeNames: TYPE_NAMES,
  levels: { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' },
  canReview: canReview(req.user),
}));
api.get('/catalog/:lop', (req, res) => res.json(loadCatalog(Number(req.params.lop))));
api.put('/catalog/:lop', requireRole('admin', 'totruong'), wrap((req, res) => {
  const lop = Number(req.params.lop);
  const r = saveCatalog(lop, req.body, req.user.id);
  const t = req.query.retag === '1' ? retagAuto(lop) : null;
  res.json({ ok: true, ...r, retag: t });
}));
api.post('/catalog/:lop/retag', requireRole('admin', 'totruong'), wrap((req, res) => res.json(retagAuto(Number(req.params.lop)))));

// ---------------- Ngân hàng câu ----------------
api.get('/exams', (req, res) => res.json(listSourceExams(req.query.lop)));
api.post('/exams/upload', requireRole('admin', 'totruong'), express.text({ limit: '5mb', type: '*/*' }), wrap((req, res) => {
  res.json(uploadExam({ lop: req.query.lop, ten: req.query.ten, tex: req.body, userId: req.user.id }));
}));
api.post('/bank/import', requireRole('admin'), wrap((req, res) => res.json(importRepoBank())));
api.get('/questions', (req, res) => res.json(searchQuestions(req.query)));
api.get('/questions/:id', wrap((req, res) => {
  const q = getQuestion(req.params.id);
  if (!q) throw httpError(404, 'Không thấy câu hỏi');
  res.json(q);
}));
api.patch('/questions/:id', wrap((req, res) => res.json(updateTags(req.params.id, req.body, req.user, { canApprove: canReview(req.user) }))));
api.post('/questions/review', wrap((req, res) => {
  if (!canReview(req.user)) throw httpError(403, 'Chỉ tổ trưởng hoặc quản trị được duyệt');
  res.json(setReview(req.body.ids || [], !!req.body.approve, req.user));
}));
api.get('/coverage/:lop', (req, res) => res.json(coverage(Number(req.params.lop))));
api.post('/questions/:id/preview', wrap(async (req, res) => {
  const q = getQuestion(req.params.id);
  if (!q) throw httpError(404, 'Không thấy câu hỏi');
  res.json(await submitCompile(buildPreviewJob(q), 60));
}));

// ---------------- Ma trận ----------------
api.get('/availability/:lop', (req, res) => res.json(availability(Number(req.params.lop), req.query.duyet === '1')));
api.get('/matrices', (req, res) => {
  const rows = db.prepare(`SELECT m.*, u.name owner_name FROM matrices m JOIN users u ON u.id = m.owner_id
    WHERE (m.owner_id = ? OR m.shared = 1) ${req.query.lop ? 'AND m.lop = ?' : ''} ORDER BY m.updated_at DESC`)
    .all(req.user.id, ...(req.query.lop ? [Number(req.query.lop)] : []));
  res.json(rows.map((m) => ({ id: m.id, lop: m.lop, ten: m.ten, shared: !!m.shared, mine: m.owner_id === req.user.id, ownerName: m.owner_name,
    totals: matrixTotals(J(m.data).cells), updatedAt: m.updated_at })));
});
// Nhập ma trận từ file .xlsx/.csv: chỉ đọc và trả bản xem trước, không lưu.
api.post('/matrices/import/:lop', express.raw({ limit: '5mb', type: '*/*' }), wrap((req, res) => {
  const lop = Number(req.params.lop);
  if (![10, 11, 12].includes(lop)) throw httpError(400, 'Khối không hợp lệ');
  const catalog = loadCatalog(lop);
  const r = importMatrixFile(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), catalog, String(req.query.ten || ''));
  const have = availability(lop, req.query.duyet === '1');
  const short = Object.entries(r.cells).filter(([k, n]) => (have[k] || 0) < n).map(([k, n]) => ({ k, n, have: have[k] || 0 }));
  res.json({ ...r, totals: matrixTotals(r.cells), cauTruc: catalog.cauTruc || {}, short });
}));
// Xuất ma trận (hoặc file mẫu trống khi cells rỗng) ra .xlsx/.csv theo danh mục khối.
api.post('/matrices/export/:lop', wrap((req, res) => {
  const lop = Number(req.params.lop);
  if (![10, 11, 12].includes(lop)) throw httpError(400, 'Khối không hợp lệ');
  const catalog = loadCatalog(lop);
  const cells = normalizeMatrix({ lop, cells: req.body?.cells || {} }).cells;
  const ten = String(req.body?.ten || '').slice(0, 200);
  const name = `${Object.keys(cells).length ? fileSlug(ten || 'ma-tran') : `mau-ma-tran-lop${lop}`}`;
  if (req.query.format === 'csv') {
    res.type('text/csv; charset=utf-8').attachment(`${name}.csv`).send(matrixToCsv(catalog, cells, { ten }));
  } else {
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`${name}.xlsx`).send(matrixToXlsx(catalog, cells, { ten }));
  }
}));
api.get('/matrices/:id', wrap((req, res) => {
  const m = db.prepare('SELECT * FROM matrices WHERE id = ? AND (owner_id = ? OR shared = 1)').get(Number(req.params.id), req.user.id);
  if (!m) throw httpError(404, 'Không thấy ma trận');
  res.json({ id: m.id, lop: m.lop, ten: m.ten, shared: !!m.shared, mine: m.owner_id === req.user.id, ...J(m.data) });
}));
api.post('/matrices', wrap((req, res) => {
  const m = normalizeMatrix(req.body);
  const ten = String(req.body.ten || 'Ma trận mới').slice(0, 200);
  const r = db.prepare('INSERT INTO matrices (owner_id, lop, ten, data, shared) VALUES (?,?,?,?,?)')
    .run(req.user.id, m.lop, ten, JSON.stringify(m), req.body.shared ? 1 : 0);
  res.json({ id: Number(r.lastInsertRowid) });
}));
api.put('/matrices/:id', wrap((req, res) => {
  const m = normalizeMatrix(req.body);
  const r = db.prepare("UPDATE matrices SET ten = ?, data = ?, shared = ?, lop = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?")
    .run(String(req.body.ten || 'Ma trận').slice(0, 200), JSON.stringify(m), req.body.shared ? 1 : 0, m.lop, Number(req.params.id), req.user.id);
  if (!r.changes) throw httpError(404, 'Không thấy ma trận của bạn');
  res.json({ ok: true });
}));
api.delete('/matrices/:id', (req, res) => {
  db.prepare('DELETE FROM matrices WHERE id = ? AND owner_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ---------------- Bộ đề ----------------
function loadSet(id, userId) {
  const r = db.prepare('SELECT * FROM exam_sets WHERE id = ? AND owner_id = ?').get(Number(id), userId);
  if (!r) throw httpError(404, 'Không thấy bộ đề');
  return { id: r.id, lop: r.lop, ten: r.ten, matrix: J(r.matrix), options: J(r.options, {}), versions: J(r.versions, []), createdAt: r.created_at, updatedAt: r.updated_at };
}
function saveSet(set) {
  db.prepare("UPDATE exam_sets SET ten = ?, options = ?, versions = ?, matrix = ?, updated_at = datetime('now') WHERE id = ?")
    .run(set.ten, JSON.stringify(set.options), JSON.stringify(set.versions), JSON.stringify(set.matrix), set.id);
}
function setView(set) {
  return {
    ...set,
    versions: set.versions.map((v) => ({
      maDe: v.maDe, shortages: v.shortages,
      compare: compareWithMatrix(set.lop, set.matrix.cells, v),
      items: expandVersion(v).map((it) => ({
        qid: it.qid, bai: it.bai, muc: it.muc, type: it.type, locked: !!it.locked, perm: it.perm ?? null, missing: !!it.missing,
        q: it.q && { id: it.q.id, examId: it.q.examId, type: it.q.type, tex: questionTex(it), hasFigure: it.q.hasFigure, review: it.q.review,
          correct: it.q.correctShown, shortans: it.q.shortans, items: it.q.items },
      })),
    })),
  };
}

api.get('/sets', (req, res) => {
  const rows = db.prepare('SELECT id, lop, ten, options, versions, created_at, updated_at FROM exam_sets WHERE owner_id = ? ORDER BY updated_at DESC').all(req.user.id);
  res.json(rows.map((r) => ({ id: r.id, lop: r.lop, ten: r.ten, soMaDe: J(r.versions, []).length, cheDo: J(r.options, {}).cheDo, createdAt: r.created_at, updatedAt: r.updated_at })));
});
api.post('/sets', wrap((req, res) => {
  const { matrix, options = {}, ten } = req.body;
  const g = generateVersions({ matrix, options, ownerId: req.user.id });
  const r = db.prepare('INSERT INTO exam_sets (owner_id, lop, ten, matrix, options, versions) VALUES (?,?,?,?,?,?)')
    .run(req.user.id, g.lop, String(ten || 'Đề mới').slice(0, 200), JSON.stringify({ lop: g.lop, cells: g.cells, ten: matrix.ten }), JSON.stringify({ ...options, seed: g.seed }), JSON.stringify(g.versions));
  audit(req.user.id, 'set.create', String(r.lastInsertRowid));
  res.json(setView(loadSet(Number(r.lastInsertRowid), req.user.id)));
}));
api.get('/sets/:id', wrap((req, res) => res.json(setView(loadSet(req.params.id, req.user.id)))));
api.patch('/sets/:id', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  if (req.body.ten) set.ten = String(req.body.ten).slice(0, 200);
  if (req.body.tieuDe) set.options.tieuDe = req.body.tieuDe;
  saveSet(set);
  res.json(setView(set));
}));
api.delete('/sets/:id', (req, res) => {
  db.prepare('DELETE FROM exam_sets WHERE id = ? AND owner_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});
api.post('/sets/:id/regenerate', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  const options = { ...set.options, ...(req.body.options || {}) };
  const matrix = req.body.matrix ? normalizeMatrix(req.body.matrix) : set.matrix;
  const g = generateVersions({ matrix, options, ownerId: req.user.id, setId: set.id, previous: set.versions });
  set.versions = g.versions; set.options = { ...options, seed: g.seed }; set.matrix = { ...set.matrix, ...matrix, cells: g.cells };
  saveSet(set);
  res.json(setView(set));
}));
api.post('/sets/:id/versions/:v/lock', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  const targets = set.options.cheDo === 'tron' ? set.versions : [set.versions[Number(req.params.v)]];
  for (const v of targets) { const s = v?.slots.find((x) => x.qid === req.body.qid); if (s) s.locked = !!req.body.locked; }
  saveSet(set);
  res.json(setView(set));
}));
api.post('/sets/:id/versions/:v/swap', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  swapQuestion(set, Number(req.params.v), req.body.qid, req.body.replacement);
  saveSet(set);
  res.json(setView(set));
}));
api.get('/sets/:id/versions/:v/candidates', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  const v = set.versions[Number(req.params.v)];
  const slot = v?.slots.find((s) => s.qid === req.query.qid);
  if (!slot) throw httpError(404, 'Không thấy câu');
  const used = new Set(v.slots.map((s) => s.qid));
  const rows = db.prepare(`SELECT id, plain, review, has_figure FROM questions WHERE active = 1 AND missing_answer = 0 AND lop = ? AND bai = ? AND muc = ? AND type = ?
     ${set.options.chiCauDaDuyet ? "AND review = 'da_duyet'" : ''} ORDER BY id`).all(set.lop, slot.bai, slot.muc, slot.type);
  res.json(rows.filter((r) => !used.has(r.id)).map((r) => ({ id: r.id, plain: r.plain?.slice(0, 220), review: r.review, hasFigure: !!r.has_figure })));
}));

const fileName = (set, suffix) => `${(set.ten || 'de').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'de'}${suffix}`;
const attach = (res, name, type) => { res.setHeader('content-type', type); res.setHeader('content-disposition', `attachment; filename="${name}"`); };

api.get('/sets/:id/tex', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  if (req.query.v != null && req.query.v !== 'all') {
    const v = set.versions[Number(req.query.v)];
    if (!v) throw httpError(404, 'Không có mã đề này');
    attach(res, fileName(set, `_${v.maDe}.tex`), 'application/x-tex; charset=utf-8');
    return res.send(versionBody(set, v).tex);
  }
  const entries = set.versions.map((v) => ({ name: fileName(set, `_${v.maDe}.tex`), data: versionBody(set, v).tex }));
  attach(res, fileName(set, '_than_de.zip'), 'application/zip');
  res.send(zip(entries));
}));
api.get('/sets/:id/bundle', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  attach(res, fileName(set, req.query.loigiai === '1' ? '_tron_bo_co_loi_giai.zip' : '_tron_bo.zip'), 'application/zip');
  res.send(texBundle(set, { solutions: req.query.loigiai === '1' }));
}));
api.get('/sets/:id/answers', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  if (req.query.format === 'csv') { attach(res, fileName(set, '_dap_an.csv'), 'text/csv; charset=utf-8'); return res.send(answerCsv(set)); }
  res.json(answerKey(set));
}));
api.get('/sets/:id/matrix.csv', wrap((req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  const cmp = set.versions.map((v) => compareWithMatrix(set.lop, set.matrix.cells, v));
  attach(res, fileName(set, '_doi_chieu_ma_tran.csv'), 'text/csv; charset=utf-8');
  res.send(matrixCsv(set, cmp));
}));
api.post('/sets/:id/pdf', wrap(async (req, res) => {
  const set = loadSet(req.params.id, req.user.id);
  const job = buildPdfJob(set, { which: req.body.v ?? 'all', solutions: !!req.body.loigiai });
  res.json(await submitCompile(job, 5));
}));

// ---------------- Dịch vụ biên dịch ----------------
const ch = () => ({ 'content-type': 'application/json', ...(config.compilerToken ? { 'x-compile-token': config.compilerToken } : {}) });
async function submitCompile(job, wait) {
  let r;
  try {
    r = await fetch(`${config.compilerUrl}/compile?wait=${wait}`, { method: 'POST', headers: ch(), body: JSON.stringify(job) });
  } catch {
    throw httpError(503, 'Chưa kết nối được dịch vụ biên dịch PDF (COMPILER_URL)');
  }
  const j = await r.json();
  if (!r.ok) throw httpError(502, j.error || 'Dịch vụ biên dịch báo lỗi');
  return j;
}
api.get('/compile/:id', wrap(async (req, res) => {
  if (!/^[a-f0-9]{32}$/.test(req.params.id)) throw httpError(400, 'Mã không hợp lệ');
  const r = await fetch(`${config.compilerUrl}/jobs/${req.params.id}`, { headers: ch() }).catch(() => null);
  if (!r) throw httpError(503, 'Chưa kết nối được dịch vụ biên dịch PDF');
  res.status(r.status).json(await r.json());
}));
api.get('/compile/:id/result', wrap(async (req, res) => {
  if (!/^[a-f0-9]{32}$/.test(req.params.id)) throw httpError(400, 'Mã không hợp lệ');
  const r = await fetch(`${config.compilerUrl}/jobs/${req.params.id}/result`, { headers: ch() }).catch(() => null);
  if (!r || !r.ok) throw httpError(r?.status || 503, 'Chưa có kết quả');
  const type = r.headers.get('content-type');
  res.setHeader('content-type', type);
  res.setHeader('cache-control', 'private, max-age=86400');
  if (req.query.name && type === 'application/pdf') res.setHeader('content-disposition', `${req.query.dl === '1' ? 'attachment' : 'inline'}; filename="${String(req.query.name).replace(/[^A-Za-z0-9_.-]/g, '_')}"`);
  res.send(Buffer.from(await r.arrayBuffer()));
}));
