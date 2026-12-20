// Tạo đề theo ma trận: chọn câu ngẫu nhiên cho từng ô (bài × mức × loại), khoá/đổi câu,
// nhiều mã đề (khác câu hoặc cùng câu trộn thứ tự), trộn phương án, đối chiếu ma trận.
import crypto from 'node:crypto';
import { db, J } from './db.mjs';
import { rowToQuestion, lessonIndex, loadCatalog } from './bank.mjs';
import { httpError } from './auth.mjs';

export const PART_OF_TYPE = { TN: 'I', DS: 'II', TLN: 'III', TL: 'IV' };
const LEVEL_ORDER = { B: 0, H: 1, V: 2 };
const TYPES = ['TN', 'DS', 'TLN', 'TL'];

// ---------- ngẫu nhiên có hạt giống (để tái tạo được) ----------
function rng(seed) {
  let h = crypto.createHash('sha256').update(String(seed)).digest();
  let i = 0;
  return () => {
    if (i + 4 > h.length) { h = crypto.createHash('sha256').update(h).digest(); i = 0; }
    const v = h.readUInt32LE(i); i += 4;
    return v / 2 ** 32;
  };
}
function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Chuẩn hoá dữ liệu ma trận: {lop, cells: {"bai|muc|type": n}} (bỏ ô 0, kiểm tra mã). */
export function normalizeMatrix(m) {
  const lop = Number(m?.lop);
  if (![10, 11, 12].includes(lop)) throw httpError(400, 'Ma trận thiếu khối lớp');
  const idx = lessonIndex(lop);
  const types = loadCatalog(lop).loaiCau;
  const cells = {};
  for (const [k, v] of Object.entries(m.cells || {})) {
    const n = Math.floor(Number(v));
    if (!n || n < 0) continue;
    const [bai, muc, type] = k.split('|');
    if (!idx.has(bai) || !LEVEL_ORDER.hasOwnProperty(muc) || !types.includes(type)) continue;
    cells[k] = Math.min(n, 50);
  }
  return { lop, cells };
}

export function matrixTotals(cells) {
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

/** Danh sách câu đủ điều kiện, nhóm theo ô. */
function eligiblePool(lop, { onlyApproved }) {
  const rows = db.prepare(`SELECT * FROM questions WHERE active = 1 AND missing_answer = 0 AND bai IS NOT NULL AND lop = ?
    ${onlyApproved ? "AND review = 'da_duyet'" : ''}`).all(lop);
  const pool = new Map();
  for (const r of rows) {
    const k = `${r.bai}|${r.muc}|${r.type}`;
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(r.id);
  }
  return pool;
}

/** Số câu sẵn có cho mỗi ô (để hiện cạnh ô nhập và cảnh báo thiếu). */
export function availability(lop, onlyApproved) {
  const pool = eligiblePool(lop, { onlyApproved });
  return Object.fromEntries([...pool].map(([k, v]) => [k, v.length]));
}

/** Câu đã dùng trong các bộ đề trước của người dùng (để ưu tiên câu mới). */
function previouslyUsed(ownerId, excludeSetId) {
  const used = new Map();
  for (const r of db.prepare('SELECT id, versions FROM exam_sets WHERE owner_id = ?').all(ownerId)) {
    if (r.id === excludeSetId) continue;
    for (const v of J(r.versions, [])) for (const s of v.slots) used.set(s.qid, (used.get(s.qid) || 0) + 1);
  }
  return used;
}

const cellOfSlot = (s) => `${s.bai}|${s.muc}|${s.type}`;

/** Thứ tự câu trong mỗi phần: theo thứ tự bài trong danh mục rồi theo mức (hoặc ngẫu nhiên). */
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
  if (!enabled || q.type !== 'TN' || q.no_shuffle) return null;
  const p = shuffle([0, 1, 2, 3], rand);
  return p.every((v, i) => v === i) ? null : p;
}

/**
 * Chọn câu cho một mã đề. Giữ các ô đã khoá (lockedSlots).
 * avoid: Map qid -> mức "đã dùng" (càng cao càng tránh).
 */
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

function loadQ(ids) {
  const st = db.prepare('SELECT * FROM questions WHERE id = ?');
  return new Map(ids.map((id) => [id, st.get(id)]).filter(([, r]) => r));
}

/**
 * Tạo (hoặc tạo lại phần chưa khoá) toàn bộ bộ đề.
 * options: {soMaDe, maDeDau, cheDo: 'khac_cau'|'tron', tronCau, tronPhuongAn, chiCauDaDuyet, uuTienCauMoi, seed}
 */
export function generateVersions({ matrix, options, ownerId, setId, previous }) {
  const { lop, cells } = normalizeMatrix(matrix);
  if (!Object.keys(cells).length) throw httpError(400, 'Ma trận chưa có ô nào');
  const n = Math.min(Math.max(Number(options.soMaDe) || 1, 1), 24);
  const start = Number(options.maDeDau) || 101;
  const seed = options.seed || crypto.randomBytes(8).toString('hex');
  const rand = rng(seed + ':' + Date.now());
  const pool = eligiblePool(lop, { onlyApproved: !!options.chiCauDaDuyet });
  const avoid = options.uuTienCauMoi ? previouslyUsed(ownerId, setId) : new Map();
  const versions = [];

  const prevLocked = (i) => (previous?.[i]?.slots || []).filter((s) => s.locked);

  if (options.cheDo === 'tron') {
    // Một bộ câu chung, các mã đề chỉ khác thứ tự câu / phương án
    const base = fillVersion({ cells, pool, rand, avoid, lockedSlots: prevLocked(0) });
    const qs = loadQ(base.slots.map((s) => s.qid));
    for (let i = 0; i < n; i++) {
      const r = rng(`${seed}:${i}`);
      const slots = base.slots.map((s) => ({ ...s, perm: i === 0 && !options.tronMaDauTien ? null : permFor(qs.get(s.qid), r, options.tronPhuongAn) }));
      versions.push({ maDe: String(start + i), slots: orderSlots(slots, lop, r, i > 0 && options.tronCau), shortages: base.shortages });
    }
  } else {
    // Mỗi mã đề một bộ câu, tránh trùng giữa các mã đề khi đủ câu
    const usedAcross = new Map(avoid);
    for (let i = 0; i < n; i++) {
      const v = fillVersion({ cells, pool, rand, avoid: usedAcross, lockedSlots: prevLocked(i) });
      const qs = loadQ(v.slots.map((s) => s.qid));
      for (const s of v.slots) {
        usedAcross.set(s.qid, (usedAcross.get(s.qid) || 0) + 100);
        if (!s.locked) s.perm = permFor(qs.get(s.qid), rand, options.tronPhuongAn);
      }
      versions.push({ maDe: String(start + i), slots: orderSlots(v.slots, lop, rand, options.tronCau), shortages: v.shortages });
    }
  }
  return { lop, cells, versions, seed };
}

/** Đổi một câu: lấy câu khác cùng ô (hoặc câu chỉ định), tránh câu đã có trong mã đề (và các mã đề khác nếu được). */
export function swapQuestion(set, vIndex, qid, replacement) {
  const versions = set.versions;
  const v = versions[vIndex];
  if (!v) throw httpError(404, 'Không có mã đề này');
  const slot = v.slots.find((s) => s.qid === qid);
  if (!slot) throw httpError(404, 'Câu không có trong mã đề');
  if (slot.locked) throw httpError(400, 'Câu đang khoá, mở khoá trước khi đổi');
  const pool = eligiblePool(set.lop, { onlyApproved: !!set.options.chiCauDaDuyet });
  const k = cellOfSlot(slot);
  const inThis = new Set(v.slots.map((s) => s.qid));
  const inOthers = new Set(versions.flatMap((x, i) => (i === vIndex ? [] : x.slots.map((s) => s.qid))));
  let next = replacement;
  if (next) {
    if (!(pool.get(k) || []).includes(next)) throw httpError(400, 'Câu thay thế không cùng bài/mức/loại hoặc chưa đủ điều kiện');
    if (inThis.has(next)) throw httpError(400, 'Câu thay thế đã có trong mã đề');
  } else {
    const cands = (pool.get(k) || []).filter((id) => !inThis.has(id));
    const fresh = set.options.cheDo === 'tron' ? cands : cands.filter((id) => !inOthers.has(id));
    const list = fresh.length ? fresh : cands;
    if (!list.length) throw httpError(409, 'Không còn câu nào khác cùng bài, mức và loại');
    next = list[Math.floor(Math.random() * list.length)];
  }
  const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(next);
  const apply = (ver) => {
    const s = ver.slots.find((x) => x.qid === qid);
    if (!s) return;
    s.qid = next;
    s.perm = s.perm ? permFor(row, Math.random, true) : null;
  };
  if (set.options.cheDo === 'tron') versions.forEach(apply); else apply(v);
  return next;
}

/** Bảng đối chiếu: số câu theo ma trận và số câu thực có trong từng mã đề. */
export function compareWithMatrix(lop, cells, version) {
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

/** Nạp đầy đủ câu hỏi cho một mã đề (kèm đáp án sau khi trộn phương án). */
export function expandVersion(version) {
  const qs = loadQ(version.slots.map((s) => s.qid));
  return version.slots.map((s) => {
    const q = rowToQuestion(qs.get(s.qid));
    if (!q) return { ...s, missing: true };
    let correct = q.correct;
    if (s.perm && q.type === 'TN') correct = q.correct.map((c) => s.perm.indexOf(c));
    return { ...s, q: { ...q, correctShown: correct } };
  });
}

/** Nạp ma trận mẫu đi kèm repo (data/ma-tran-mau/*.json) thành ma trận chia sẻ của quản trị, nếu chưa có ma trận cùng tên. */
export async function seedMatrixTemplates() {
  const fs = (await import('node:fs')).default;
  const path = (await import('node:path')).default;
  const { config } = await import('./config.mjs');
  const dir = path.join(config.repoData, 'ma-tran-mau');
  if (!fs.existsSync(dir)) return { added: 0 };
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  if (!admin) return { added: 0 };
  let added = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const ten = String(t.ten || f).slice(0, 200);
    if (db.prepare('SELECT 1 FROM matrices WHERE lop = ? AND ten = ?').get(Number(t.lop), ten)) continue;
    const m = normalizeMatrix(t);
    db.prepare('INSERT INTO matrices (owner_id, lop, ten, data, shared) VALUES (?,?,?,?,1)').run(admin.id, m.lop, ten, JSON.stringify(m));
    added++;
  }
  return { added };
}
