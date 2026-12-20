import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, J, tx, audit } from './db.mjs';
import { config } from './config.mjs';
import { parseExamFile } from './tex/parse.mjs';
import { prepareCatalog, autoTag, mainLevelOfItems } from './tex/autotag.mjs';
import { httpError } from './auth.mjs';

export const GRADES = [10, 11, 12];
export const TYPE_NAMES = { TN: 'Trắc nghiệm', DS: 'Đúng/Sai', TLN: 'Trả lời ngắn', TL: 'Tự luận' };

// ---------------- Danh mục chương/bài ----------------
const catDirVar = () => path.join(config.varDir, 'danh-muc');
const catDirRepo = () => path.join(config.repoData, 'danh-muc');

export function loadCatalog(lop) {
  for (const dir of [catDirVar(), catDirRepo()]) {
    const f = path.join(dir, `lop${lop}.json`);
    if (fs.existsSync(f)) return { ...JSON.parse(fs.readFileSync(f, 'utf8')), _from: dir === catDirVar() ? 'web' : 'repo' };
  }
  return { lop, ten: `Toán ${lop}`, loaiCau: ['TN', 'DS', 'TLN', 'TL'], cauTruc: {}, chuong: [] };
}

export function validateCatalog(c, lop) {
  if (!c || typeof c !== 'object') throw httpError(400, 'Danh mục phải là đối tượng JSON');
  if (Number(c.lop) !== Number(lop)) throw httpError(400, `Trường "lop" phải là ${lop}`);
  if (!Array.isArray(c.chuong)) throw httpError(400, 'Thiếu mảng "chuong"');
  const seen = new Set();
  for (const ch of c.chuong) {
    if (!ch.ma || !ch.ten || !Array.isArray(ch.bai)) throw httpError(400, 'Mỗi chương cần "ma", "ten", "bai"');
    for (const b of ch.bai) {
      if (!b.ma || !b.ten) throw httpError(400, `Bài trong ${ch.ma} cần "ma" và "ten"`);
      if (seen.has(b.ma)) throw httpError(400, `Mã bài trùng: ${b.ma}`);
      seen.add(b.ma);
    }
  }
  c.loaiCau ||= lop === 12 ? ['TN', 'DS', 'TLN'] : ['TN', 'DS', 'TLN', 'TL'];
  c.cauTruc ||= {};
  return c;
}

export function saveCatalog(lop, c, userId) {
  validateCatalog(c, lop);
  fs.mkdirSync(catDirVar(), { recursive: true });
  const { _from, ...clean } = c;
  fs.writeFileSync(path.join(catDirVar(), `lop${lop}.json`), JSON.stringify(clean, null, 1));
  audit(userId, 'catalog.save', `lop${lop}`);
  // Nhãn bài không còn trong danh mục thì đưa về "chưa gắn"
  const codes = new Set(c.chuong.flatMap((ch) => ch.bai.map((b) => b.ma)));
  const orphans = db.prepare('SELECT id, bai FROM questions WHERE lop = ? AND bai IS NOT NULL').all(lop).filter((q) => !codes.has(q.bai));
  const up = db.prepare("UPDATE questions SET bai = NULL, review = 'cho_duyet', updated_at = datetime('now') WHERE id = ?");
  tx(() => orphans.forEach((q) => up.run(q.id)));
  return { orphaned: orphans.length };
}

export function lessonIndex(lop) {
  const c = loadCatalog(lop);
  const idx = new Map(); let order = 0;
  for (const ch of c.chuong) for (const b of ch.bai) idx.set(b.ma, { ...b, chuong: ch.ma, chuongTen: ch.ten, order: order++ });
  return idx;
}

// ---------------- Câu hỏi ----------------
export function rowToQuestion(r) {
  if (!r) return null;
  return {
    id: r.id, examId: r.exam_id, lop: r.lop, part: r.part, no: r.no, type: r.type, tex: r.tex,
    plain: r.plain, choices: J(r.choices), correct: J(r.correct, []), shortans: r.shortans,
    hasFigure: !!r.has_figure, figureInSolution: !!r.figure_in_solution, images: J(r.images, []),
    noShuffle: !!r.no_shuffle, missingAnswer: !!r.missing_answer, warnings: J(r.warnings, []),
    bai: r.bai, muc: r.muc, items: J(r.items), tagSource: r.tag_source, review: r.review,
    tagConfidence: r.tag_confidence ?? null, tagFlag: !!r.tag_flag, tagNote: r.tag_note ?? null,
    reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, note: r.note, active: !!r.active, updatedAt: r.updated_at,
  };
}

export const getQuestion = (id) => rowToQuestion(db.prepare('SELECT * FROM questions WHERE id = ?').get(id));

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex');

/** Ghi các câu đã phân tích vào CSDL; giữ nguyên nhãn đã sửa tay hoặc đã duyệt. */
function upsertQuestions(list) {
  const get = db.prepare('SELECT tex, plain, choices, correct, shortans, has_figure, figure_in_solution, images, no_shuffle, missing_answer, warnings, active FROM questions WHERE id = ?');
  const ins = db.prepare(`INSERT INTO questions (id, exam_id, lop, part, no, type, tex, plain, choices, correct, shortans,
      has_figure, figure_in_solution, images, no_shuffle, missing_answer, warnings, bai, muc, items, tag_source, tag_confidence, tag_flag, tag_note)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const updContent = db.prepare(`UPDATE questions SET tex=?, plain=?, choices=?, correct=?, shortans=?, has_figure=?,
      figure_in_solution=?, images=?, no_shuffle=?, missing_answer=?, warnings=?, active=1, updated_at=datetime('now') WHERE id=?`);
  // Chỉ ghi đè nhãn chưa sửa tay và chưa duyệt (nhãn từ khoá hoặc nhãn phân tích)
  const updTag = db.prepare(`UPDATE questions SET bai=?, muc=?, items=?, tag_source=?, tag_confidence=?, tag_flag=?, tag_note=?
      WHERE id=? AND tag_source IN ('auto', 'phantich') AND review = 'cho_duyet'`);
  const tagArgs = (t) => [t.bai, t.muc, t.items ? JSON.stringify(t.items) : null, t.source === 'phantich' ? 'phantich' : 'auto',
    t.doTinCay ?? null, t.canDuyet ? 1 : 0, t.ghiChu ?? null];
  let added = 0; let changed = 0;
  for (const q of list) {
    const content = [q.tex, q.plain, JSON.stringify(q.choices), JSON.stringify(q.correct), q.shortans, q.hasFigure ? 1 : 0,
      q.figureInSolution ? 1 : 0, JSON.stringify(q.images), q.noShuffle ? 1 : 0, q.thieuDapAn ? 1 : 0, JSON.stringify(q.canhBao ?? q.warnings ?? [])];
    const old = get.get(q.id);
    if (!old) {
      ins.run(q.id, q.file, q.lop, q.part, q.no, q.type, ...content, ...tagArgs(q.tag));
      added++;
    } else {
      const oldSig = hash(JSON.stringify([old.tex, old.plain, old.choices, old.correct, old.shortans, old.has_figure, old.figure_in_solution, old.images, old.no_shuffle, old.missing_answer, old.warnings, old.active]));
      if (oldSig !== hash(JSON.stringify([...content, 1]))) { updContent.run(...content, q.id); changed++; }
      updTag.run(...tagArgs(q.tag), q.id);
    }
  }
  return { added, changed };
}

/** Nạp data/bank/cau-hoi.json (sinh bởi tools/extract-bank.mjs) vào CSDL. */
export function importRepoBank() {
  const f = path.join(config.repoData, 'bank/cau-hoi.json');
  if (!fs.existsSync(f)) throw new Error('Chưa có data/bank/cau-hoi.json: chạy "npm run extract" trước');
  const bank = JSON.parse(fs.readFileSync(f, 'utf8'));
  return tx(() => {
    const insE = db.prepare(`INSERT INTO source_exams (id, lop, ten, nguon, file, so_cau, origin) VALUES (?,?,?,?,?,?, 'repo')
      ON CONFLICT(id) DO UPDATE SET lop=excluded.lop, ten=excluded.ten, nguon=excluded.nguon, file=excluded.file, so_cau=excluded.so_cau`);
    for (const e of bank.de) insE.run(e.id, e.lop, e.ten, e.nguon, e.file, JSON.stringify(e.soCau));
    const r = upsertQuestions(bank.cauHoi);
    // Câu thuộc đề trong repo nhưng không còn trong ngân hàng thì ẩn đi (không xoá, để đề đã tạo vẫn mở được)
    const ids = new Set(bank.cauHoi.map((q) => q.id));
    const repoExams = new Set(bank.de.map((e) => e.id));
    let hidden = 0;
    for (const row of db.prepare('SELECT id, exam_id FROM questions WHERE active = 1').all()) {
      if (repoExams.has(row.exam_id) && !ids.has(row.id)) { db.prepare('UPDATE questions SET active = 0 WHERE id = ?').run(row.id); hidden++; }
    }
    return { exams: bank.de.length, questions: bank.cauHoi.length, ...r, hidden };
  });
}

/** Tải lên một file đề .tex mới (đúng quy ước exlite). */
export function uploadExam({ lop, ten, tex, userId }) {
  lop = Number(lop);
  if (!GRADES.includes(lop)) throw httpError(400, 'Khối không hợp lệ');
  if (!tex || !/\\begin\{ex\}/.test(tex)) throw httpError(400, 'File không có câu nào (\\begin{ex})');
  const n = db.prepare("SELECT COUNT(*) n FROM source_exams WHERE origin='upload' AND lop = ?").get(lop).n + 1;
  const id = `up${lop}_${String(n).padStart(3, '0')}_${crypto.randomBytes(2).toString('hex')}`;
  const r = parseExamFile(tex, id);
  const errors = [];
  if (r.rawCount.begin !== r.rawCount.end) errors.push(`Số \\begin{ex} (${r.rawCount.begin}) khác số \\end{ex} (${r.rawCount.end})`);
  if (r.questions.length !== r.rawCount.begin) errors.push(`Chỉ tách được ${r.questions.length}/${r.rawCount.begin} câu`);
  for (const q of r.questions) for (const p of q.problems) errors.push(`${q.id}: ${p}`);
  if (errors.length) throw httpError(400, 'File chưa đúng quy ước:\n' + errors.join('\n'));
  const lessons = prepareCatalog(loadCatalog(lop));
  const list = r.questions.map((q) => ({ ...q, lop, canhBao: q.warnings, tag: autoTag(q, lessons, r.counts[q.part]) }));
  const dir = path.join(config.varDir, 'de-tai-len');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.tex`), tex);
  tx(() => {
    db.prepare("INSERT INTO source_exams (id, lop, ten, nguon, file, so_cau, origin, uploaded_by) VALUES (?,?,?,?,?,?,'upload',?)")
      .run(id, lop, ten || r.source || id, r.source, `${id}.tex`, JSON.stringify(r.counts), userId);
    upsertQuestions(list);
  });
  audit(userId, 'exam.upload', id, r.counts);
  return { id, counts: r.counts, warnings: r.questions.flatMap((q) => q.warnings.map((w) => `${q.id}: ${w}`)) };
}

/** Chạy lại gắn nhãn tự động cho các câu chưa sửa tay, chưa duyệt (vd sau khi đổi danh mục). */
export function retagAuto(lop) {
  const lessons = prepareCatalog(loadCatalog(lop));
  const rows = db.prepare("SELECT * FROM questions WHERE lop = ? AND tag_source = 'auto' AND review = 'cho_duyet'").all(lop);
  const counts = {};
  for (const r of rows) counts[`${r.exam_id}|${r.part}`] = (counts[`${r.exam_id}|${r.part}`] || 0) + 1;
  const up = db.prepare('UPDATE questions SET bai=?, muc=?, items=? WHERE id=?');
  tx(() => {
    for (const r of rows) {
      const q = rowToQuestion(r);
      const t = autoTag({ ...q, qTex: q.tex.split('\\loigiai')[0] }, lessons, counts[`${r.exam_id}|${r.part}`]);
      up.run(t.bai, t.muc, t.items ? JSON.stringify(t.items) : null, r.id);
    }
  });
  return { retagged: rows.length };
}

/** Sửa nhãn một câu. */
export function updateTags(id, body, user, { canApprove }) {
  const q = getQuestion(id);
  if (!q) throw httpError(404, 'Không thấy câu hỏi');
  const lessons = lessonIndex(q.lop);
  const okLesson = (b) => b == null || b === '' || lessons.has(b);
  const okLevel = (m) => ['B', 'H', 'V'].includes(m);
  let { bai = q.bai, muc = q.muc, items = q.items, note = q.note } = body;
  if (bai === '') bai = null;
  if (!okLesson(bai)) throw httpError(400, 'Mã bài không có trong danh mục');
  if (!okLevel(muc)) throw httpError(400, 'Mức phải là B, H hoặc V');
  if (q.type === 'DS' && items) {
    if (!Array.isArray(items) || items.length !== 4) throw httpError(400, 'Câu đúng/sai cần nhãn cho 4 ý');
    items = items.map((it) => ({ bai: it.bai || null, muc: it.muc }));
    for (const it of items) { if (!okLesson(it.bai) || !okLevel(it.muc)) throw httpError(400, 'Nhãn ý không hợp lệ'); }
    if (body.muc == null) muc = mainLevelOfItems(items);
  }
  let review = 'cho_duyet'; let reviewedBy = null; let reviewedAt = null;
  if (body.approve && canApprove) { review = 'da_duyet'; reviewedBy = user.id; reviewedAt = new Date().toISOString(); }
  db.prepare(`UPDATE questions SET bai=?, muc=?, items=?, note=?, tag_source='manual', tag_flag=0, review=?, reviewed_by=?, reviewed_at=?,
      updated_at=datetime('now') WHERE id=?`).run(bai, muc, items ? JSON.stringify(items) : null, note ?? null, review, reviewedBy, reviewedAt, id);
  audit(user.id, 'question.tag', id, { bai, muc, items, review });
  return getQuestion(id);
}

export function setReview(ids, approve, user) {
  const up = approve
    ? db.prepare("UPDATE questions SET review='da_duyet', reviewed_by=?, reviewed_at=datetime('now') WHERE id=? AND bai IS NOT NULL")
    : db.prepare("UPDATE questions SET review='cho_duyet', reviewed_by=NULL, reviewed_at=NULL WHERE id=?");
  let n = 0;
  tx(() => { for (const id of ids) n += Number((approve ? up.run(user.id, id) : up.run(id)).changes); });
  audit(user.id, approve ? 'question.approve' : 'question.unapprove', null, { ids: ids.length });
  return { updated: n };
}

/** Tìm câu theo bộ lọc. */
export function searchQuestions(f) {
  const where = ['active = 1']; const args = [];
  if (f.lop) { where.push('lop = ?'); args.push(Number(f.lop)); }
  if (f.type) { where.push('type = ?'); args.push(f.type); }
  if (f.muc) { where.push('muc = ?'); args.push(f.muc); }
  if (f.bai === '__none') where.push('bai IS NULL');
  else if (f.bai) { where.push('bai = ?'); args.push(f.bai); }
  else if (f.chuong) { where.push('bai LIKE ?'); args.push(f.chuong + '.%'); }
  if (f.exam) { where.push('exam_id = ?'); args.push(f.exam); }
  if (f.review) { where.push('review = ?'); args.push(f.review); }
  if (f.canduyet === '1') where.push("tag_flag = 1 AND review = 'cho_duyet'");
  if (f.tincay) { where.push('tag_confidence = ?'); args.push(f.tincay); }
  if (f.hinh === '1') where.push('has_figure = 1');
  if (f.hinh === '0') where.push('has_figure = 0');
  if (f.thieu === '1') where.push('missing_answer = 1');
  if (f.q) { where.push('(plain LIKE ? OR id LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`); }
  const limit = Math.min(Number(f.limit) || 50, 200);
  const offset = Math.max(Number(f.offset) || 0, 0);
  const w = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) n FROM questions WHERE ${w}`).get(...args).n;
  const rows = db.prepare(`SELECT * FROM questions WHERE ${w} ORDER BY lop, exam_id, part, no LIMIT ? OFFSET ?`).all(...args, limit, offset);
  return { total, items: rows.map(rowToQuestion) };
}

export function bankStats(lop) {
  const rows = db.prepare(`SELECT type, review, (bai IS NULL) untagged, missing_answer, COUNT(*) n FROM questions
     WHERE active = 1 AND lop = ? GROUP BY type, review, untagged, missing_answer`).all(lop);
  const s = { total: 0, byType: {}, approved: 0, pending: 0, untagged: 0, missingAnswer: 0 };
  for (const r of rows) {
    s.total += r.n; s.byType[r.type] = (s.byType[r.type] || 0) + r.n;
    if (r.review === 'da_duyet') s.approved += r.n; else s.pending += r.n;
    if (r.untagged) s.untagged += r.n;
    if (r.missing_answer) s.missingAnswer += r.n;
  }
  s.exams = db.prepare('SELECT COUNT(*) n FROM source_exams WHERE lop = ?').get(lop).n;
  return s;
}

/** Độ phủ: số câu (và số ý ĐS) theo bài × mức. */
export function coverage(lop) {
  const rows = db.prepare('SELECT type, bai, muc, items FROM questions WHERE active = 1 AND missing_answer = 0 AND lop = ?').all(lop);
  const cells = {}; const dsItems = {};
  for (const r of rows) {
    const k = `${r.bai ?? '__none'}|${r.muc}|${r.type}`;
    cells[k] = (cells[k] || 0) + 1;
    if (r.type === 'DS') for (const it of J(r.items, []) ?? []) {
      const kk = `${it.bai ?? '__none'}|${it.muc}`;
      dsItems[kk] = (dsItems[kk] || 0) + 1;
    }
  }
  return { cells, dsItems };
}

export function listSourceExams(lop) {
  return db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id AND q.active = 1) n FROM source_exams e
    ${lop ? 'WHERE e.lop = ?' : ''} ORDER BY e.lop, e.id`).all(...(lop ? [Number(lop)] : []))
    .map((e) => ({ id: e.id, lop: e.lop, ten: e.ten, nguon: e.nguon, origin: e.origin, soCau: J(e.so_cau), n: e.n }));
}

/** Đường dẫn ảnh cho \includegraphics{hinh/...}: tìm trong data/ rồi var/. */
export function resolveImage(name) {
  for (const base of [config.repoData, path.join(config.varDir)]) {
    for (const ext of ['', '.jpg', '.jpeg', '.png', '.pdf']) {
      const p = path.join(base, name + ext);
      if (p.startsWith(base) && fs.existsSync(p) && fs.statSync(p).isFile()) return { path: p, name: name + ext };
    }
  }
  return null;
}
