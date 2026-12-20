// "Máy chủ" chạy ngay trong trình duyệt: cùng các đường dẫn /api như bản server (để giao diện dùng lại),
// nhưng dữ liệu là JSON tĩnh + localStorage. Không có đăng nhập, vai trò; ai mở trang cũng dùng được mọi chức năng.
import { zipSync, strToU8 } from 'fflate';
import { parseExamFile, permuteChoices, answerOf } from '../../../server/src/tex/parse.mjs';
import { prepareCatalog, autoTag, mainLevelOfItems } from '../../../server/src/tex/autotag.mjs';
import { importMatrixFile, matrixToCsv, matrixToXlsx, fileSlug } from '../../../server/src/matrixio.mjs';
import { db, ready, save, rebuild, fail, nextId, now, fetchText, fetchBytes, fetchJson, AppError } from './store.js';
import { buildExamDocx } from '../word/export.js';

export { AppError };
export const GRADES = [10, 11, 12];
export const TYPE_NAMES = { TN: 'Trắc nghiệm', DS: 'Đúng/Sai', TLN: 'Trả lời ngắn', TL: 'Tự luận' };
const PART_OF_TYPE = { TN: 'I', DS: 'II', TLN: 'III', TL: 'IV' };
const LEVEL_ORDER = { B: 0, H: 1, V: 2 };
const LEVEL_NAMES = { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' };
const TYPES = ['TN', 'DS', 'TLN', 'TL'];

export class FileResult {
  constructor(name, type, data, note) { this.name = name; this.type = type; this.data = data; this.note = note; }
}

// ======================= Danh mục =======================
export function loadCatalog(lop) {
  const own = db.p.catalogs[lop];
  if (own) return { ...own, _from: 'web' };
  const c = db.baseCatalogs[lop];
  if (c) return { ...c, _from: 'repo' };
  return { lop, ten: `Toán ${lop}`, loaiCau: ['TN', 'DS', 'TLN', 'TL'], cauTruc: {}, chuong: [] };
}

function validateCatalog(c, lop) {
  if (!c || typeof c !== 'object') fail('Danh mục phải là đối tượng JSON');
  if (Number(c.lop) !== Number(lop)) fail(`Trường "lop" phải là ${lop}`);
  if (!Array.isArray(c.chuong)) fail('Thiếu mảng "chuong"');
  const seen = new Set();
  for (const ch of c.chuong) {
    if (!ch.ma || !ch.ten || !Array.isArray(ch.bai)) fail('Mỗi chương cần "ma", "ten", "bai"');
    for (const b of ch.bai) {
      if (!b.ma || !b.ten) fail(`Bài trong ${ch.ma} cần "ma" và "ten"`);
      if (seen.has(b.ma)) fail(`Mã bài trùng: ${b.ma}`);
      seen.add(b.ma);
    }
  }
  c.loaiCau ||= lop === 12 ? ['TN', 'DS', 'TLN'] : ['TN', 'DS', 'TLN', 'TL'];
  c.cauTruc ||= {};
  return c;
}

function setTag(id, patch) {
  db.p.tags[id] = { ...(db.p.tags[id] || {}), ...patch };
  Object.assign(db.questions.get(id) || {}, patch);
}

function saveCatalog(lop, c) {
  validateCatalog(c, lop);
  const { _from, ...clean } = c;
  db.p.catalogs[lop] = clean;
  const codes = new Set(c.chuong.flatMap((ch) => ch.bai.map((b) => b.ma)));
  let orphaned = 0;
  for (const q of db.questions.values()) {
    if (q.lop === lop && q.bai && !codes.has(q.bai)) { setTag(q.id, { bai: null, review: 'cho_duyet' }); orphaned++; }
  }
  save();
  return { orphaned };
}

function lessonIndex(lop) {
  const c = loadCatalog(lop);
  const idx = new Map(); let order = 0;
  for (const ch of c.chuong) for (const b of ch.bai) idx.set(b.ma, { ...b, chuong: ch.ma, chuongTen: ch.ten, order: order++ });
  return idx;
}

function retagAuto(lop) {
  const lessons = prepareCatalog(loadCatalog(lop));
  const rows = [...db.questions.values()].filter((q) => q.active && q.lop === lop && q.tagSource === 'auto' && q.review === 'cho_duyet');
  const counts = {};
  for (const q of rows) counts[`${q.examId}|${q.part}`] = (counts[`${q.examId}|${q.part}`] || 0) + 1;
  for (const q of rows) {
    const t = autoTag({ ...q, qTex: q.tex.split('\\loigiai')[0] }, lessons, counts[`${q.examId}|${q.part}`]);
    setTag(q.id, { bai: t.bai, muc: t.muc, items: t.items ?? null });
  }
  save();
  return { retagged: rows.length };
}

// ======================= Ngân hàng =======================
const activeQs = () => [...db.questions.values()].filter((q) => q.active);
export const getQuestion = (id) => db.questions.get(id) ?? null;

function searchQuestions(f) {
  let list = activeQs();
  const like = (s, t) => String(s ?? '').toLowerCase().includes(t);
  if (f.lop) list = list.filter((q) => q.lop === Number(f.lop));
  if (f.type) list = list.filter((q) => q.type === f.type);
  if (f.muc) list = list.filter((q) => q.muc === f.muc);
  if (f.bai === '__none') list = list.filter((q) => !q.bai);
  else if (f.bai) list = list.filter((q) => q.bai === f.bai);
  else if (f.chuong) list = list.filter((q) => q.bai?.startsWith(f.chuong + '.'));
  if (f.exam) list = list.filter((q) => q.examId === f.exam);
  if (f.review) list = list.filter((q) => q.review === f.review);
  if (f.canduyet === '1') list = list.filter((q) => q.tagFlag && q.review === 'cho_duyet');
  if (f.tincay) list = list.filter((q) => q.tagConfidence === f.tincay);
  if (f.hinh === '1') list = list.filter((q) => q.hasFigure);
  if (f.hinh === '0') list = list.filter((q) => !q.hasFigure);
  if (f.thieu === '1') list = list.filter((q) => q.missingAnswer);
  if (f.q) { const t = String(f.q).toLowerCase(); list = list.filter((q) => like(q.plain, t) || like(q.id, t)); }
  const partNo = { I: 1, II: 2, III: 3, IV: 4 };
  list.sort((a, b) => a.lop - b.lop || (a.examId < b.examId ? -1 : a.examId > b.examId ? 1 : 0) || partNo[a.part] - partNo[b.part] || a.no - b.no);
  const limit = Math.min(Number(f.limit) || 50, 200);
  const offset = Math.max(Number(f.offset) || 0, 0);
  return { total: list.length, items: list.slice(offset, offset + limit) };
}

function bankStats(lop) {
  const s = { total: 0, byType: {}, approved: 0, pending: 0, untagged: 0, missingAnswer: 0 };
  for (const q of activeQs()) {
    if (q.lop !== lop) continue;
    s.total++; s.byType[q.type] = (s.byType[q.type] || 0) + 1;
    if (q.review === 'da_duyet') s.approved++; else s.pending++;
    if (!q.bai) s.untagged++;
    if (q.missingAnswer) s.missingAnswer++;
  }
  s.exams = db.exams.filter((e) => e.lop === lop).length;
  return s;
}

function coverage(lop) {
  const cells = {}; const dsItems = {};
  for (const q of activeQs()) {
    if (q.lop !== lop || q.missingAnswer) continue;
    const k = `${q.bai ?? '__none'}|${q.muc}|${q.type}`;
    cells[k] = (cells[k] || 0) + 1;
    if (q.type === 'DS') for (const it of q.items ?? []) { const kk = `${it.bai ?? '__none'}|${it.muc}`; dsItems[kk] = (dsItems[kk] || 0) + 1; }
  }
  return { cells, dsItems };
}

function listSourceExams(lop) {
  const n = {};
  for (const q of activeQs()) n[q.examId] = (n[q.examId] || 0) + 1;
  return db.exams.filter((e) => !lop || e.lop === Number(lop))
    .sort((a, b) => a.lop - b.lop || (a.id < b.id ? -1 : 1))
    .map((e) => ({ id: e.id, lop: e.lop, ten: e.ten, nguon: e.nguon, origin: e.origin, soCau: e.soCau, n: n[e.id] || 0 }));
}

function updateTags(id, body) {
  const q = getQuestion(id);
  if (!q) fail('Không thấy câu hỏi');
  const lessons = lessonIndex(q.lop);
  const okLesson = (b) => b == null || b === '' || lessons.has(b);
  const okLevel = (m) => ['B', 'H', 'V'].includes(m);
  let { bai = q.bai, muc = q.muc, items = q.items, note = q.note } = body;
  if (bai === '') bai = null;
  if (!okLesson(bai)) fail('Mã bài không có trong danh mục');
  if (!okLevel(muc)) fail('Mức phải là B, H hoặc V');
  if (q.type === 'DS' && items) {
    if (!Array.isArray(items) || items.length !== 4) fail('Câu đúng/sai cần nhãn cho 4 ý');
    items = items.map((it) => ({ bai: it.bai || null, muc: it.muc }));
    for (const it of items) if (!okLesson(it.bai) || !okLevel(it.muc)) fail('Nhãn ý không hợp lệ');
    if (body.muc == null) muc = mainLevelOfItems(items);
  }
  const approve = !!body.approve;
  setTag(id, { bai, muc, items: items ?? null, note: note ?? null, tagSource: 'manual', tagFlag: false,
    review: approve ? 'da_duyet' : 'cho_duyet', reviewedAt: approve ? new Date().toISOString() : null });
  save();
  return getQuestion(id);
}

function setReview(ids, approve) {
  let n = 0;
  for (const id of ids) {
    const q = getQuestion(id);
    if (!q || (approve && !q.bai)) continue;
    setTag(id, approve ? { review: 'da_duyet', reviewedAt: new Date().toISOString() } : { review: 'cho_duyet', reviewedAt: null });
    n++;
  }
  save();
  return { updated: n };
}

function uploadExam({ lop, ten, tex }) {
  lop = Number(lop);
  if (!GRADES.includes(lop)) fail('Khối không hợp lệ');
  if (!tex || !/\\begin\{ex\}/.test(tex)) fail('File không có câu nào (\\begin{ex})');
  const n = db.p.uploads.filter((u) => u.exam.lop === lop).length + 1;
  const rnd = Math.random().toString(16).slice(2, 6);
  const id = `up${lop}_${String(n).padStart(3, '0')}_${rnd}`;
  const r = parseExamFile(tex, id);
  const errors = [];
  if (r.rawCount.begin !== r.rawCount.end) errors.push(`Số \\begin{ex} (${r.rawCount.begin}) khác số \\end{ex} (${r.rawCount.end})`);
  if (r.questions.length !== r.rawCount.begin) errors.push(`Chỉ tách được ${r.questions.length}/${r.rawCount.begin} câu`);
  for (const q of r.questions) for (const p of q.problems) errors.push(`${q.id}: ${p}`);
  if (errors.length) fail('File chưa đúng quy ước:\n' + errors.join('\n'));
  const lessons = prepareCatalog(loadCatalog(lop));
  const questions = r.questions.map((q) => {
    const { problems: _p, warnings, qTex: _q, stemTex: _s, ...rest } = q;
    return { ...rest, lop, canhBao: warnings, tag: autoTag(q, lessons, r.counts[q.part]) };
  });
  db.p.uploads.push({ exam: { id, lop, ten: ten || r.source || id, nguon: r.source, file: `${id}.tex`, soCau: r.counts }, questions });
  try { save(); } catch (e) { db.p.uploads.pop(); throw e; }
  rebuild();
  return { id, counts: r.counts, warnings: r.questions.flatMap((q) => q.warnings.map((w) => `${q.id}: ${w}`)) };
}

function deleteUpload(id) {
  const before = db.p.uploads.length;
  db.p.uploads = db.p.uploads.filter((u) => u.exam.id !== id);
  if (before === db.p.uploads.length) fail('Chỉ xoá được đề đã tải lên trên trình duyệt này');
  save(); rebuild();
  return { ok: true };
}

// ======================= Tạo đề =======================
function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}
/** Ngẫu nhiên có hạt giống (sfc32) để tái tạo được. */
function rng(seed) {
  let [a, b, c, d] = cyrb128(String(seed));
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}
const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function normalizeMatrix(m) {
  const lop = Number(m?.lop);
  if (!GRADES.includes(lop)) fail('Ma trận thiếu khối lớp');
  const idx = lessonIndex(lop);
  const types = loadCatalog(lop).loaiCau;
  const cells = {};
  for (const [k, v] of Object.entries(m.cells || {})) {
    const n = Math.floor(Number(v));
    if (!n || n < 0) continue;
    const [bai, muc, type] = k.split('|');
    if (!idx.has(bai) || !(muc in LEVEL_ORDER) || !types.includes(type)) continue;
    cells[k] = Math.min(n, 50);
  }
  return { lop, cells };
}

function matrixTotals(cells) {
  const t = { all: 0, byType: {}, byLevel: {}, byTypeLevel: {} };
  for (const [k, n] of Object.entries(cells)) {
    const [, muc, type] = k.split('|');
    t.all += n;
    t.byType[type] = (t.byType[type] || 0) + n;
    t.byLevel[muc] = (t.byLevel[muc] || 0) + n;
    t.byTypeLevel[`${muc}|${type}`] = (t.byTypeLevel[`${muc}|${type}`] || 0) + n;
  }
  return t;
}

const eligible = (q, lop, onlyApproved) => q.active && !q.missingAnswer && q.bai && q.lop === lop && (!onlyApproved || q.review === 'da_duyet');
function eligiblePool(lop, { onlyApproved }) {
  const pool = new Map();
  for (const q of db.questions.values()) {
    if (!eligible(q, lop, onlyApproved)) continue;
    const k = `${q.bai}|${q.muc}|${q.type}`;
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(q.id);
  }
  for (const v of pool.values()) v.sort();
  return pool;
}
function availability(lop, onlyApproved) {
  return Object.fromEntries([...eligiblePool(lop, { onlyApproved })].map(([k, v]) => [k, v.length]));
}
function previouslyUsed(excludeSetId) {
  const used = new Map();
  for (const s of db.p.sets) {
    if (s.id === excludeSetId) continue;
    for (const v of s.versions) for (const x of v.slots) used.set(x.qid, (used.get(x.qid) || 0) + 1);
  }
  return used;
}
const cellOfSlot = (s) => `${s.bai}|${s.muc}|${s.type}`;

function orderSlots(slots, lop, rand, shuffleOrder) {
  const idx = lessonIndex(lop);
  const byPart = {};
  for (const s of slots) (byPart[PART_OF_TYPE[s.type]] ||= []).push(s);
  const out = [];
  for (const p of ['I', 'II', 'III', 'IV']) {
    let list = byPart[p] || [];
    if (shuffleOrder) list = shuffle(list, rand);
    else list.sort((a, b) => (LEVEL_ORDER[a.muc] - LEVEL_ORDER[b.muc]) || ((idx.get(a.bai)?.order ?? 0) - (idx.get(b.bai)?.order ?? 0)));
    out.push(...list);
  }
  return out;
}
function permFor(q, rand, enabled) {
  if (!enabled || !q || q.type !== 'TN' || q.noShuffle) return null;
  const p = shuffle([0, 1, 2, 3], rand);
  return p.every((v, i) => v === i) ? null : p;
}
function fillVersion({ cells, pool, rand, avoid, lockedSlots = [] }) {
  const slots = []; const shortages = [];
  const inVersion = new Set(lockedSlots.map((s) => s.qid));
  const lockedByCell = {};
  for (const s of lockedSlots) { lockedByCell[cellOfSlot(s)] = (lockedByCell[cellOfSlot(s)] || 0) + 1; slots.push(s); }
  for (const [k, need0] of Object.entries(cells)) {
    const need = need0 - (lockedByCell[k] || 0);
    if (need <= 0) continue;
    const cands = shuffle((pool.get(k) || []).filter((id) => !inVersion.has(id)), rand)
      .sort((a, b) => (avoid.get(a) || 0) - (avoid.get(b) || 0));
    const pick = cands.slice(0, need);
    if (pick.length < need) shortages.push({ cell: k, need: need0, got: pick.length + (lockedByCell[k] || 0) });
    const [bai, muc, type] = k.split('|');
    for (const qid of pick) { inVersion.add(qid); slots.push({ qid, bai, muc, type, locked: false }); }
  }
  return { slots, shortages };
}

function generateVersions({ matrix, options, setId, previous }) {
  const { lop, cells } = normalizeMatrix(matrix);
  if (!Object.keys(cells).length) fail('Ma trận chưa có ô nào');
  const n = Math.min(Math.max(Number(options.soMaDe) || 1, 1), 24);
  const start = Number(options.maDeDau) || 101;
  const seed = options.seed || randomHex(8);
  const rand = rng(seed + ':' + Date.now());
  const pool = eligiblePool(lop, { onlyApproved: !!options.chiCauDaDuyet });
  const avoid = options.uuTienCauMoi ? previouslyUsed(setId) : new Map();
  const versions = [];
  const prevLocked = (i) => (previous?.[i]?.slots || []).filter((s) => s.locked).map((s) => ({ ...s }));

  if (options.cheDo === 'tron') {
    const base = fillVersion({ cells, pool, rand, avoid, lockedSlots: prevLocked(0) });
    for (let i = 0; i < n; i++) {
      const r = rng(`${seed}:${i}`);
      const slots = base.slots.map((s) => ({ ...s, perm: i === 0 && !options.tronMaDauTien ? null : permFor(getQuestion(s.qid), r, options.tronPhuongAn) }));
      versions.push({ maDe: String(start + i), slots: orderSlots(slots, lop, r, i > 0 && options.tronCau), shortages: base.shortages });
    }
  } else {
    const usedAcross = new Map(avoid);
    for (let i = 0; i < n; i++) {
      const v = fillVersion({ cells, pool, rand, avoid: usedAcross, lockedSlots: prevLocked(i) });
      for (const s of v.slots) {
        usedAcross.set(s.qid, (usedAcross.get(s.qid) || 0) + 100);
        if (!s.locked) s.perm = permFor(getQuestion(s.qid), rand, options.tronPhuongAn);
      }
      versions.push({ maDe: String(start + i), slots: orderSlots(v.slots, lop, rand, options.tronCau), shortages: v.shortages });
    }
  }
  return { lop, cells, versions, seed };
}

function swapQuestion(set, vIndex, qid, replacement) {
  const versions = set.versions;
  const v = versions[vIndex];
  if (!v) fail('Không có mã đề này');
  const slot = v.slots.find((s) => s.qid === qid);
  if (!slot) fail('Câu không có trong mã đề');
  if (slot.locked) fail('Câu đang khoá, mở khoá trước khi đổi');
  const pool = eligiblePool(set.lop, { onlyApproved: !!set.options.chiCauDaDuyet });
  const k = cellOfSlot(slot);
  const inThis = new Set(v.slots.map((s) => s.qid));
  const inOthers = new Set(versions.flatMap((x, i) => (i === vIndex ? [] : x.slots.map((s) => s.qid))));
  let next = replacement;
  if (next) {
    if (!(pool.get(k) || []).includes(next)) fail('Câu thay thế không cùng bài/mức/loại hoặc chưa đủ điều kiện');
    if (inThis.has(next)) fail('Câu thay thế đã có trong mã đề');
  } else {
    const cands = (pool.get(k) || []).filter((id) => !inThis.has(id));
    const fresh = set.options.cheDo === 'tron' ? cands : cands.filter((id) => !inOthers.has(id));
    const list = fresh.length ? fresh : cands;
    if (!list.length) fail('Không còn câu nào khác cùng bài, mức và loại');
    next = list[Math.floor(Math.random() * list.length)];
  }
  const q = getQuestion(next);
  const apply = (ver) => {
    const s = ver.slots.find((x) => x.qid === qid);
    if (!s) return;
    s.qid = next;
    s.perm = s.perm ? permFor(q, Math.random, true) : null;
  };
  if (set.options.cheDo === 'tron') versions.forEach(apply); else apply(v);
  return next;
}

function compareWithMatrix(lop, cells, version) {
  const actual = {};
  for (const s of version.slots) actual[cellOfSlot(s)] = (actual[cellOfSlot(s)] || 0) + 1;
  const keys = new Set([...Object.keys(cells), ...Object.keys(actual)]);
  const idx = lessonIndex(lop);
  const rows = [...keys].map((k) => {
    const [bai, muc, type] = k.split('|');
    return { cell: k, bai, baiTen: idx.get(bai)?.ten ?? bai, muc, type, matrix: cells[k] || 0, actual: actual[k] || 0 };
  }).sort((a, b) => (idx.get(a.bai)?.order ?? 999) - (idx.get(b.bai)?.order ?? 999) || LEVEL_ORDER[a.muc] - LEVEL_ORDER[b.muc] || TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  return { rows, ok: rows.every((r) => r.matrix === r.actual) };
}

function expandVersion(version) {
  return version.slots.map((s) => {
    const q = getQuestion(s.qid);
    if (!q) return { ...s, missing: true };
    let correct = q.correct;
    if (s.perm && q.type === 'TN') correct = q.correct.map((c) => s.perm.indexOf(c));
    return { ...s, q: { ...q, correctShown: correct } };
  });
}

// ======================= Xuất TeX =======================
const PART_CMD = { I: '\\PhanI\n\\setcounter{ex}{0}', II: '\\PhanII', III: '\\PhanIII', IV: '\\PhanIV' };
const ascii = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

function questionTex(item) {
  let tex = item.q.tex;
  if (item.perm && item.q.type === 'TN') tex = permuteChoices(tex, item.perm) ?? tex;
  return tex;
}

function versionBody(set, version, { withSourceIds = true } = {}) {
  const items = expandVersion(version);
  const date = new Date().toISOString().slice(0, 10);
  const lines = [`% Nguon: ${ascii(set.ten)} - de tao theo ma tran, ma de ${version.maDe}, khoi ${set.lop}, ${date}`, ''];
  let part = null;
  for (const it of items) {
    if (it.missing) { lines.push(`% [THIEU CAU: ${it.qid}]`); continue; }
    const p = PART_OF_TYPE[it.q.type];
    if (p !== part) { if (part) lines.push(''); lines.push(PART_CMD[p], ''); part = p; }
    if (withSourceIds) lines.push(`% [cau goc: ${it.q.id} | ${it.bai} | ${it.muc}]`);
    lines.push(questionTex(it), '');
  }
  return { tex: lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n', items };
}

function answerKey(set) {
  return set.versions.map((v) => {
    const byPart = { I: [], II: [], III: [] };
    for (const it of expandVersion(v)) {
      if (it.missing) continue;
      const p = PART_OF_TYPE[it.q.type];
      if (!byPart[p]) continue;
      byPart[p].push(answerOf({ ...it.q, correct: it.q.correctShown }));
    }
    return { maDe: v.maDe, ...byPart };
  });
}

function answerTableTex(key) {
  const out = ['\\clearpage', '\\renewcommand{\\chude}{BẢNG ĐÁP ÁN}\\renewcommand{\\headerphai}{\\textit{Bảng đáp án}}', '\\begin{center}{\\sffamily\\bfseries\\Large\\color{darkblue} BẢNG ĐÁP ÁN}\\end{center}', ''];
  const block = (title, rows, perLine) => {
    if (!rows.some((r) => r.ans.length)) return;
    out.push(`\\par\\medskip{\\sffamily\\bfseries\\color{mainblue} ${title}}\\par\\smallskip`);
    for (const r of rows) {
      for (let s = 0; s < r.ans.length; s += perLine) {
        const chunk = r.ans.slice(s, s + perLine);
        out.push('\\begin{center}\\renewcommand{\\arraystretch}{1.3}');
        out.push(`\\begin{tabular}{|c|${'c|'.repeat(chunk.length)}}\\hline`);
        out.push(`\\textbf{Mã ${r.maDe}} & ${chunk.map((_, i) => `\\textbf{${s + i + 1}}`).join(' & ')} \\\\\\hline`);
        out.push(`Đáp án & ${chunk.map((a) => a.replace(/,/g, '{,}')).join(' & ')} \\\\\\hline`);
        out.push('\\end{tabular}\\end{center}');
      }
    }
  };
  block('Phần I. Trắc nghiệm nhiều lựa chọn', key.map((k) => ({ maDe: k.maDe, ans: k.I })), 12);
  block('Phần II. Đúng/Sai (theo thứ tự ý a, b, c, d)', key.map((k) => ({ maDe: k.maDe, ans: k.II })), 6);
  block('Phần III. Trả lời ngắn', key.map((k) => ({ maDe: k.maDe, ans: k.III })), 6);
  return out.join('\n');
}

const texEscape = (s) => String(s ?? '').replace(/[\\{}$&#^_%~]/g, (c) => ({ '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\^{}' }[c] || '\\' + c));

const README_ZIP = `HƯỚNG DẪN BIÊN DỊCH (gói tạo bởi Ngân hàng đề Toán, bản trên trình duyệt)

Trong gói: main.tex (file chính theo mẫu), de_<mã>.tex (thân đề từng mã đề), exlite.sty, gotat.sty, ảnh (nếu có).

Cách 1 - Overleaf (miễn phí, không cài gì):
  1. Vào https://www.overleaf.com, đăng ký/đăng nhập.
  2. New Project -> Upload Project -> chọn nguyên file .zip này.
  3. Menu (góc trái) -> Compiler: pdfLaTeX. Bấm Recompile, rồi Download PDF.

Cách 2 - Máy có TeX Live / MiKTeX:
  Giải nén, mở thư mục rồi chạy hai lần:  pdflatex main.tex

Cách 3 - GitHub Actions (nếu bạn đã đưa app lên GitHub):
  Tải file .zip này vào thư mục "bien-dich/" của kho trên GitHub (Add file -> Upload files -> Commit).
  Tab Actions -> "Biên dịch PDF" chạy tự động; xong, mở lượt chạy và tải mục "pdf" ở cuối trang.
`;

async function buildFiles(set, { which = 'all', solutions = false }) {
  const h = set.options.tieuDe || {};
  const vers = which === 'all' ? set.versions : [set.versions[Number(which)]].filter(Boolean);
  if (!vers.length) fail('Không có mã đề này');
  const files = {};
  const body = [];
  const images = new Set();
  for (const v of vers) {
    const { tex, items } = versionBody(set, v, { withSourceIds: false });
    files[`de_${v.maDe}.tex`] = strToU8(tex);
    for (const it of items) for (const img of it.q?.images ?? []) images.add(img);
    body.push(`\\nhapde{${v.maDe}}{de_${v.maDe}}`);
  }
  if (solutions && h.bangDapAn !== false) body.push(answerTableTex(answerKey({ ...set, versions: vers })));
  const tpl = await fetchText('data/tex/templates/main.tex');
  const vars = {
    KIEU_TIEU_DE: String(h.kieu || 3),
    TEN_TAI_LIEU: texEscape(h.tenTaiLieu ?? 'ĐỀ KIỂM TRA'),
    LOP_HOC: texEscape(h.lopHoc ?? `KHỐI ${set.lop}`),
    NAM_HOC: texEscape(h.namHoc ?? ''),
    CHU_DE_PHU: texEscape(h.chuDePhu ?? ''),
    HEADER_PHAI: texEscape(h.headerPhai ?? `Toán ${set.lop}`),
    NHAN_DE: 'MÃ ĐỀ', NHAN_DE_THUONG: 'Mã đề',
    HIEN_LOI_GIAI: solutions ? '\\hienloigiaitrue' : '\\hienloigiaifalse',
    NOI_DUNG: body.join('\n'),
  };
  files['main.tex'] = strToU8(tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k) => vars[k] ?? ''));
  for (const f of ['exlite.sty', 'gotat.sty']) files[f] = strToU8(await fetchText('data/tex/' + f));
  const missing = [];
  for (const img of images) {
    const known = db.manifest.hinh.find((x) => x === img || x.replace(/\.[a-z]+$/i, '') === img);
    const bytes = known ? await fetchBytes('data/' + known) : null;
    if (bytes) files[known] = bytes; else missing.push(img);
  }
  files['HUONG_DAN.txt'] = strToU8(README_ZIP + (missing.length ? `\nTHIẾU ẢNH (cần tự thêm vào thư mục hinh/): ${missing.join(', ')}\n` : ''));
  return files;
}

function answerCsv(set) {
  const key = answerKey(set);
  const max = (p) => Math.max(0, ...key.map((k) => k[p].length));
  const head = ['Mã đề', ...Array.from({ length: max('I') }, (_, i) => `I.${i + 1}`),
    ...Array.from({ length: max('II') }, (_, i) => `II.${i + 1}`), ...Array.from({ length: max('III') }, (_, i) => `III.${i + 1}`)];
  const rows = key.map((k) => [k.maDe, ...k.I, ...k.II, ...k.III]);
  const esc = (v) => (/[",;\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
  return '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

function matrixCsv(set, compare) {
  const idx = lessonIndex(set.lop);
  const head = ['Chương', 'Bài', 'Mức', 'Loại', 'Ma trận', ...set.versions.map((v) => `Mã ${v.maDe}`)];
  const rows = compare[0].rows.map((r, i) => [idx.get(r.bai)?.chuongTen ?? '', r.baiTen, LEVEL_NAMES[r.muc], r.type, r.matrix,
    ...compare.map((c) => c.rows[i]?.actual ?? 0)]);
  const esc = (v) => (/[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  return '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

// ======================= Bộ đề =======================
function loadSet(id) {
  const s = db.p.sets.find((x) => x.id === Number(id));
  if (!s) fail('Không thấy bộ đề');
  return s;
}
function touch(set) { set.updatedAt = now(); save(); }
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
const fileName = (set, suffix) => `${ascii(set.ten || 'de').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'de'}${suffix}`;

// ======================= Bộ định tuyến =======================
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
const toBytes = (body) => {
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  return new TextEncoder().encode(String(body ?? ''));
};
const checkLop = (l) => { const lop = Number(l); if (!GRADES.includes(lop)) fail('Khối không hợp lệ'); return lop; };

on('GET', '/meta', () => ({
  grades: GRADES.map((lop) => ({ lop, ten: loadCatalog(lop).ten, loaiCau: loadCatalog(lop).loaiCau, stats: bankStats(lop) })),
  typeNames: TYPE_NAMES, levels: LEVEL_NAMES, canReview: true,
}));
on('GET', '/catalog/:lop', ({ params }) => loadCatalog(Number(params.lop)));
on('PUT', '/catalog/:lop', ({ params, query, body }) => {
  const lop = checkLop(params.lop);
  const r = saveCatalog(lop, structuredClone(body));
  return { ok: true, ...r, retag: query.retag === '1' ? retagAuto(lop) : null };
});
on('DELETE', '/catalog/:lop', ({ params }) => { delete db.p.catalogs[checkLop(params.lop)]; save(); return { ok: true }; });
on('POST', '/catalog/:lop/retag', ({ params }) => retagAuto(checkLop(params.lop)));

on('GET', '/exams', ({ query }) => listSourceExams(query.lop));
on('POST', '/exams/upload', ({ query, body }) => uploadExam({ lop: query.lop, ten: query.ten, tex: String(body ?? '') }));
on('DELETE', '/exams/:id', ({ params }) => deleteUpload(params.id));
on('GET', '/questions', ({ query }) => searchQuestions(query));
on('GET', '/questions/:id', ({ params }) => getQuestion(params.id) ?? fail('Không thấy câu hỏi'));
on('PATCH', '/questions/:id', ({ params, body }) => updateTags(params.id, body || {}));
on('POST', '/questions/review', ({ body }) => setReview(body.ids || [], !!body.approve));
on('GET', '/coverage/:lop', ({ params }) => coverage(Number(params.lop)));

on('GET', '/availability/:lop', ({ params, query }) => availability(Number(params.lop), query.duyet === '1'));
on('GET', '/matrices', ({ query }) => db.p.matrices
  .filter((m) => !query.lop || m.lop === Number(query.lop))
  .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  .map((m) => ({ id: m.id, lop: m.lop, ten: m.ten, shared: false, mine: true, builtin: !!m.builtin, totals: matrixTotals(m.data.cells), updatedAt: m.updatedAt })));
on('POST', '/matrices/import/:lop', ({ params, query, body }) => {
  const lop = checkLop(params.lop);
  const catalog = loadCatalog(lop);
  const r = importMatrixFile(Buffer.from(toBytes(body)), catalog, String(query.ten || ''));
  const have = availability(lop, query.duyet === '1');
  const short = Object.entries(r.cells).filter(([k, n]) => (have[k] || 0) < n).map(([k, n]) => ({ k, n, have: have[k] || 0 }));
  return { ...r, totals: matrixTotals(r.cells), cauTruc: catalog.cauTruc || {}, short };
});
on('POST', '/matrices/export/:lop', ({ params, query, body }) => {
  const lop = checkLop(params.lop);
  const catalog = loadCatalog(lop);
  const cells = normalizeMatrix({ lop, cells: body?.cells || {} }).cells;
  const ten = String(body?.ten || '').slice(0, 200);
  const name = Object.keys(cells).length ? fileSlug(ten || 'ma-tran') : `mau-ma-tran-lop${lop}`;
  if (query.format === 'csv') return new FileResult(`${name}.csv`, 'text/csv;charset=utf-8', matrixToCsv(catalog, cells, { ten }));
  return new FileResult(`${name}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', toBytes(matrixToXlsx(catalog, cells, { ten })));
});
on('GET', '/matrices/:id', ({ params }) => {
  const m = db.p.matrices.find((x) => x.id === Number(params.id)) ?? fail('Không thấy ma trận');
  return { id: m.id, lop: m.lop, ten: m.ten, shared: false, mine: true, ...m.data };
});
on('POST', '/matrices', ({ body }) => {
  const m = normalizeMatrix(body);
  const id = nextId();
  db.p.matrices.push({ id, lop: m.lop, ten: String(body.ten || 'Ma trận mới').slice(0, 200), data: m, updatedAt: now() });
  save();
  return { id };
});
on('PUT', '/matrices/:id', ({ params, body }) => {
  const x = db.p.matrices.find((y) => y.id === Number(params.id)) ?? fail('Không thấy ma trận');
  const m = normalizeMatrix(body);
  Object.assign(x, { ten: String(body.ten || 'Ma trận').slice(0, 200), data: m, lop: m.lop, updatedAt: now() });
  save();
  return { ok: true };
});
on('DELETE', '/matrices/:id', ({ params }) => { db.p.matrices = db.p.matrices.filter((m) => m.id !== Number(params.id)); save(); return { ok: true }; });

on('GET', '/sets', () => [...db.p.sets].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  .map((s) => ({ id: s.id, lop: s.lop, ten: s.ten, soMaDe: s.versions.length, cheDo: s.options.cheDo, createdAt: s.createdAt, updatedAt: s.updatedAt })));
on('POST', '/sets', ({ body }) => {
  const { matrix, options = {}, ten } = body;
  const g = generateVersions({ matrix, options });
  const set = { id: nextId(), lop: g.lop, ten: String(ten || 'Đề mới').slice(0, 200), matrix: { lop: g.lop, cells: g.cells, ten: matrix.ten },
    options: { ...options, seed: g.seed }, versions: g.versions, createdAt: now(), updatedAt: now() };
  db.p.sets.push(set);
  try { save(); } catch (e) { db.p.sets.pop(); throw e; }
  return setView(set);
});
on('GET', '/sets/:id', ({ params }) => setView(loadSet(params.id)));
on('PATCH', '/sets/:id', ({ params, body }) => {
  const set = loadSet(params.id);
  if (body.ten) set.ten = String(body.ten).slice(0, 200);
  if (body.tieuDe) set.options.tieuDe = body.tieuDe;
  touch(set);
  return setView(set);
});
on('DELETE', '/sets/:id', ({ params }) => { db.p.sets = db.p.sets.filter((s) => s.id !== Number(params.id)); save(); return { ok: true }; });
on('POST', '/sets/:id/regenerate', ({ params, body }) => {
  const set = loadSet(params.id);
  const options = { ...set.options, ...(body.options || {}) };
  const matrix = body.matrix ? normalizeMatrix(body.matrix) : set.matrix;
  const g = generateVersions({ matrix, options, setId: set.id, previous: set.versions });
  set.versions = g.versions; set.options = { ...options, seed: g.seed }; set.matrix = { ...set.matrix, ...matrix, cells: g.cells };
  touch(set);
  return setView(set);
});
on('POST', '/sets/:id/versions/:v/lock', ({ params, body }) => {
  const set = loadSet(params.id);
  const targets = set.options.cheDo === 'tron' ? set.versions : [set.versions[Number(params.v)]];
  for (const v of targets) { const s = v?.slots.find((x) => x.qid === body.qid); if (s) s.locked = !!body.locked; }
  touch(set);
  return setView(set);
});
on('POST', '/sets/:id/versions/:v/swap', ({ params, body }) => {
  const set = loadSet(params.id);
  swapQuestion(set, Number(params.v), body.qid, body.replacement);
  touch(set);
  return setView(set);
});
on('GET', '/sets/:id/versions/:v/candidates', ({ params, query }) => {
  const set = loadSet(params.id);
  const v = set.versions[Number(params.v)];
  const slot = v?.slots.find((s) => s.qid === query.qid) ?? fail('Không thấy câu');
  const used = new Set(v.slots.map((s) => s.qid));
  return [...db.questions.values()]
    .filter((q) => eligible(q, set.lop, !!set.options.chiCauDaDuyet) && q.bai === slot.bai && q.muc === slot.muc && q.type === slot.type && !used.has(q.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((q) => ({ id: q.id, plain: q.plain?.slice(0, 220), review: q.review, hasFigure: q.hasFigure }));
});
on('GET', '/sets/:id/tex', ({ params, query }) => {
  const set = loadSet(params.id);
  if (query.v != null && query.v !== 'all') {
    const v = set.versions[Number(query.v)] ?? fail('Không có mã đề này');
    return new FileResult(fileName(set, `_${v.maDe}.tex`), 'application/x-tex;charset=utf-8', versionBody(set, v).tex);
  }
  const files = Object.fromEntries(set.versions.map((v) => [fileName(set, `_${v.maDe}.tex`), strToU8(versionBody(set, v).tex)]));
  return new FileResult(fileName(set, '_than_de.zip'), 'application/zip', zipSync(files, { level: 6 }));
});
on('GET', '/sets/:id/bundle', async ({ params, query }) => {
  const set = loadSet(params.id);
  const which = query.v != null && query.v !== 'all' ? Number(query.v) : 'all';
  const solutions = query.loigiai === '1';
  const files = await buildFiles(set, { which, solutions });
  const suffix = `${which === 'all' ? '' : '_' + set.versions[which].maDe}${solutions ? '_co_loi_giai' : ''}.zip`;
  return new FileResult(fileName(set, suffix), 'application/zip', zipSync(files, { level: 6 }));
});
// ======================= Xuất Word (.docx, công thức OMML) =======================
let tikzIndex = null;
async function loadFigure(key) {
  tikzIndex ||= await fetchJson('data/hinh-tikz/index.json').then((j) => j.hinh).catch(() => ({}));
  const f = tikzIndex[key];
  if (!f?.ok) return null;
  const [png, svg] = await Promise.all([fetchBytes(`data/hinh-tikz/${key}.png`), fetchBytes(`data/hinh-tikz/${key}.svg`)]);
  return png ? { png, svg, w: f.w, h: f.h } : null;
}
async function loadImage(img) {
  const known = db.manifest.hinh.find((x) => x === img || x.replace(/\.[a-z]+$/i, '') === img);
  const bytes = known ? await fetchBytes('data/' + known) : null;
  return bytes ? { bytes } : null;
}
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOCX_SUFFIX = { de: '', full: '_co_dap_an_loi_giai', dapan: '_dap_an_loi_giai' };

async function versionDocx(set, version, mode) {
  const questions = expandVersion(version).filter((it) => !it.missing)
    .map((it) => ({ type: it.q.type, tex: questionTex(it), correct: it.q.correctShown }));
  return buildExamDocx({ ten: set.ten, lop: set.lop, tieuDe: set.options.tieuDe, maDe: version.maDe, questions, mode, loadFigure, loadImage });
}
function docxNote(ws) {
  const parts = [];
  if (ws.missing.length) parts.push(`${ws.missing.length} hình chưa có ảnh dịch sẵn (để ô chữ đỏ trong file)`);
  const cmds = [...new Set([...ws.unknownMath, ...ws.unknownText])];
  if (cmds.length) parts.push(`lệnh chưa đổi được: ${cmds.slice(0, 8).join(' ')}`);
  return parts.length ? 'Lưu ý: ' + parts.join('; ') : null;
}
on('GET', '/sets/:id/docx', async ({ params, query }) => {
  const set = loadSet(params.id);
  const mode = ['de', 'full', 'dapan'].includes(query.mode) ? query.mode : 'de';
  if (query.v != null && query.v !== 'all') {
    const v = set.versions[Number(query.v)] ?? fail('Không có mã đề này');
    const r = await versionDocx(set, v, mode);
    return new FileResult(fileName(set, `_${v.maDe}${DOCX_SUFFIX[mode]}.docx`), DOCX_MIME, r.bytes, docxNote(r.warnings));
  }
  // Tất cả mã: mỗi mã một file đề và một file đáp án + lời giải
  const files = {}; const ws = { missing: [], unknownMath: [], unknownText: [] };
  for (const v of set.versions) {
    for (const m of mode === 'de' ? ['de', 'dapan'] : [mode]) {
      const r = await versionDocx(set, v, m);
      files[fileName(set, `_${v.maDe}${DOCX_SUFFIX[m]}.docx`)] = [r.bytes, { level: 0 }];
      for (const k of Object.keys(ws)) ws[k].push(...r.warnings[k]);
    }
  }
  for (const k of Object.keys(ws)) ws[k] = [...new Set(ws[k])];
  return new FileResult(fileName(set, '_word.zip'), 'application/zip', zipSync(files), docxNote(ws));
});

on('GET', '/sets/:id/answers', ({ params, query }) => {
  const set = loadSet(params.id);
  if (query.format === 'csv') return new FileResult(fileName(set, '_dap_an.csv'), 'text/csv;charset=utf-8', answerCsv(set));
  return answerKey(set);
});
on('GET', '/sets/:id/matrix.csv', ({ params }) => {
  const set = loadSet(params.id);
  const cmp = set.versions.map((v) => compareWithMatrix(set.lop, set.matrix.cells, v));
  return new FileResult(fileName(set, '_doi_chieu_ma_tran.csv'), 'text/csv;charset=utf-8', matrixCsv(set, cmp));
});

/** Gọi một "API" nội bộ. Trả dữ liệu (bản sao) hoặc FileResult. */
export async function handle(method, url, body) {
  await ready();
  const [p, qs] = url.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(p);
    if (!m) continue;
    const params = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
    const out = await r.fn({ params, query, body });
    return out instanceof FileResult ? out : structuredClone(out);
  }
  throw new AppError(`Chức năng không có trong bản trên trình duyệt: ${method} ${p}`);
}
