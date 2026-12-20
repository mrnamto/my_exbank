// Kho dữ liệu chạy trên trình duyệt: ngân hàng câu (JSON tĩnh) + phần người dùng tự thay đổi
// (nhãn đã sửa, đề tải lên, danh mục đã sửa, ma trận, bộ đề) lưu trong localStorage.

export const BASE = import.meta.env.BASE_URL || './';
const KEY = 'emb.static.v1';
export const STATE_FORMAT = 'emb-static-state';

const blank = () => ({ format: STATE_FORMAT, version: 1, seq: 1, tags: {}, uploads: [], catalogs: {}, matrices: [], sets: [], seeded: [] });

export const db = {
  base: null,          // { de, cauHoi } từ data/cau-hoi.json
  baseCatalogs: {},    // lop -> danh mục gốc
  manifest: null,
  p: blank(),          // phần lưu trong localStorage
  questions: new Map(),// id -> câu (đã gộp nhãn sửa tay)
  exams: [],
};

export class AppError extends Error {}
export const fail = (msg) => { throw new AppError(msg); };

export async function fetchJson(rel) {
  const r = await fetch(BASE + rel, { cache: 'no-cache' });
  if (!r.ok) throw new AppError(`Không tải được ${rel} (${r.status})`);
  return r.json();
}
const textCache = new Map();
export async function fetchText(rel) {
  if (!textCache.has(rel)) {
    textCache.set(rel, fetch(BASE + rel).then((r) => { if (!r.ok) throw new AppError(`Không tải được ${rel}`); return r.text(); }));
  }
  return textCache.get(rel);
}
export async function fetchBytes(rel) {
  const r = await fetch(BASE + rel);
  if (!r.ok) return null;
  return new Uint8Array(await r.arrayBuffer());
}

function loadPersist() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const p = JSON.parse(raw);
    return p?.format === STATE_FORMAT ? { ...blank(), ...p } : blank();
  } catch { return blank(); }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db.p));
  } catch (e) {
    throw new AppError('Bộ nhớ của trình duyệt đã đầy, chưa lưu được. Vào "Sao lưu dữ liệu" để xuất file rồi xoá bớt bộ đề cũ.');
  }
}
export const storageBytes = () => (localStorage.getItem(KEY) || '').length * 2;
export const nextId = () => db.p.seq++;
export const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/** Câu ở dạng ngân hàng (cau-hoi.json hoặc đề tải lên) → dạng dùng trong app. */
function fromBank(q) {
  const t = q.tag || {};
  return {
    id: q.id, examId: q.file, lop: q.lop, part: q.part, no: q.no, type: q.type, tex: q.tex, plain: q.plain,
    choices: q.choices ?? null, correct: q.correct ?? [], shortans: q.shortans ?? null,
    hasFigure: !!q.hasFigure, figureInSolution: !!q.figureInSolution, images: q.images ?? [], noShuffle: !!q.noShuffle,
    missingAnswer: !!q.thieuDapAn, warnings: q.canhBao ?? q.warnings ?? [],
    bai: t.bai ?? null, muc: t.muc ?? 'H', items: t.items ?? null, tagSource: t.source === 'phantich' ? 'phantich' : 'auto',
    review: 'cho_duyet', tagConfidence: t.doTinCay ?? null, tagFlag: !!t.canDuyet, tagNote: t.ghiChu ?? null,
    reviewedAt: null, note: null, active: true,
  };
}

/** Dựng lại danh sách câu và đề từ ngân hàng gốc + đề tải lên + nhãn đã sửa. */
export function rebuild() {
  const qs = new Map();
  const exams = [];
  for (const e of db.base.de) exams.push({ ...e, origin: 'repo' });
  for (const q of db.base.cauHoi) qs.set(q.id, fromBank(q));
  for (const u of db.p.uploads) {
    exams.push({ ...u.exam, origin: 'upload' });
    for (const q of u.questions) qs.set(q.id, fromBank(q));
  }
  for (const [id, o] of Object.entries(db.p.tags)) { const q = qs.get(id); if (q) Object.assign(q, o); }
  db.questions = qs;
  db.exams = exams;
}

let readyP = null;
export function ready() {
  readyP ||= (async () => {
    const [manifest, bank] = await Promise.all([fetchJson('data/manifest.json'), fetchJson('data/cau-hoi.json')]);
    db.manifest = manifest; db.base = bank;
    for (const f of manifest.danhMuc) { const c = await fetchJson('data/danh-muc/' + f); db.baseCatalogs[c.lop] = c; }
    db.p = loadPersist();
    rebuild();
    // Ma trận mẫu đi kèm: thêm một lần (xoá đi thì không tự thêm lại)
    let added = false;
    for (const f of manifest.maTranMau) {
      if (db.p.seeded.includes(f)) continue;
      const t = await fetchJson('data/ma-tran-mau/' + f);
      db.p.matrices.push({ id: nextId(), lop: Number(t.lop), ten: String(t.ten || f).slice(0, 200), data: { lop: Number(t.lop), cells: t.cells || {} }, builtin: true, updatedAt: now() });
      db.p.seeded.push(f); added = true;
    }
    if (added) { try { save(); } catch { /* vẫn chạy được */ } }
  })();
  readyP.catch(() => { readyP = null; });
  return readyP;
}

/** Thay toàn bộ dữ liệu người dùng (nhập từ file sao lưu). */
export function replacePersist(p) {
  if (p?.format !== STATE_FORMAT) fail('File không phải bản sao lưu của app này');
  db.p = { ...blank(), ...p };
  save();
  rebuild();
}
export function resetPersist() {
  db.p = { ...blank(), seeded: db.p.seeded.filter(() => false) };
  localStorage.removeItem(KEY);
  rebuild();
}
