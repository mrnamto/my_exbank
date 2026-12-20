// Nhập / xuất ma trận đề dạng bảng (CSV, XLSX).
// Bố cục: Chương | Bài | Biết | Hiểu | Vận dụng, mỗi mức chia cột nhỏ theo loại câu (TN, ĐS, TLN, TL).
// Module thuần: chỉ cần danh mục khối (JSON) và node:zlib, không đụng CSDL. Không dùng thư viện ngoài.
import zlib from 'node:zlib';

export const LEVELS = ['B', 'H', 'V'];
export const LEVEL_LABEL = { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' };
export const TYPE_LABEL = { TN: 'TN', DS: 'ĐS', TLN: 'TLN', TL: 'TL' };
const MAX_CELL = 50;

// ---------------- Chuẩn hoá chữ ----------------
/** Bỏ dấu, chữ thường, bỏ dấu câu, gộp khoảng trắng: "Bài 1.  Tính ĐƠN điệu" → "bai 1 tinh don dieu". */
export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/[\u00a0\s]+/g, ' ')
    .replace(/[.,:;!?'"“”‘’()\[\]{}\-–—_/\\|*+]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
/** Tách tiền tố "bai 3" / "chuong iv" / "chu de 2": trả { num, rest }. */
function splitPrefix(n, words) {
  const m = n.match(new RegExp(`^(?:${words})\\s+([0-9]+|[ivx]+)\\b\\s*(.*)$`));
  if (!m) return { num: null, rest: n };
  const num = /^\d+$/.test(m[1]) ? Number(m[1]) : ROMAN[m[1]] ?? null;
  return { num, rest: m[2] };
}

function parseLevel(s) {
  const n = norm(s);
  if (!n) return null;
  if (/^(biet|nhan biet|nb|muc 1|m1)$/.test(n)) return 'B';
  if (/^(hieu|thong hieu|th|muc 2|m2)$/.test(n)) return 'H';
  if (/^(van dung|vd|muc 3|m3)$/.test(n)) return 'V';
  return null;
}
function parseType(s) {
  const n = norm(s).replace(/\s+/g, '');
  if (!n) return null;
  if (/^(tn|tnkq|tracnghiem|nhieuluachon|nlc|tracnghiemnhieuluachon)$/.test(n)) return 'TN';
  if (/^(ds|dungsai|tracnghiemdungsai)$/.test(n)) return 'DS';
  if (/^(tln|traloingan|tlngan|tracnghiemtraloingan)$/.test(n)) return 'TLN';
  if (/^(tl|tuluan)$/.test(n)) return 'TL';
  return null;
}
/** Ô tiêu đề gộp "Biết - TN", "Biết TN", "TN Biết". */
function parseCombined(s) {
  const n = norm(s);
  for (const lvText of ['nhan biet', 'thong hieu', 'van dung', 'biet', 'hieu', 'nb', 'th', 'vd']) {
    for (const re of [new RegExp(`^${lvText} (.+)$`), new RegExp(`^(.+) ${lvText}$`)]) {
      const m = n.match(re);
      if (m && parseLevel(lvText) && parseType(m[1])) return { lv: parseLevel(lvText), t: parseType(m[1]) };
    }
  }
  return null;
}

export function colName(c) { // 0 → A
  let s = ''; c += 1;
  while (c > 0) { const r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); }
  return s;
}

// ---------------- CSV ----------------
/** Giải mã byte CSV: UTF-8 (có/không BOM), UTF-16 (Excel "Unicode text"). Báo lỗi nếu không phải UTF-8. */
export function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  const body = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(body); } catch {
    throw new MatrixFileError('File CSV không ở dạng UTF-8 (chữ tiếng Việt sẽ bị lỗi). Trong Excel chọn Lưu thành → "CSV UTF-8 (Comma delimited)", hoặc lưu dạng .xlsx.');
  }
}

function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ',', bestN = -1;
  for (const d of [';', ',', '\t']) {
    let n = 0;
    for (const l of lines) { let q = false; for (const ch of l) { if (ch === '"') q = !q; else if (!q && ch === d) n++; } }
    if (n > bestN) { best = d; bestN = n; }
  }
  return best;
}

export function parseCsv(text, delim = detectDelimiter(text)) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---------------- ZIP (đọc/ghi tối giản cho XLSX) ----------------
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) { c ^= buf[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}

export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new MatrixFileError('File .xlsx bị hỏng (không đọc được nội dung nén).');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42); const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const raw = buf.subarray(start, start + csize);
    files.set(name, () => (method === 8 ? zlib.inflateRawSync(raw) : method === 0 ? raw : (() => { throw new MatrixFileError(`Kiểu nén ${method} không hỗ trợ`); })()));
  }
  return files;
}

export function zipFiles(entries) {
  const parts = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'); const raw = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const comp = zlib.deflateRawSync(raw); const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

// ---------------- XLSX đọc ----------------
const xmlDecode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e.toLowerCase()]);
const attr = (s, name) => s.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`))?.[1];
const textOf = (xml) => [...xml.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => xmlDecode(m[1])).join('');
function refToRC(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref || ''); if (!m) return null;
  let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: Number(m[2]) - 1, c: c - 1 };
}

/** Đọc trang tính đầu tiên của file .xlsx thành lưới chuỗi (rows[r][c]); ô gộp lấy giá trị ở ô trên-trái. */
export function readXlsx(buf) {
  const files = unzip(buf);
  const get = (n) => { const f = files.get(n); return f ? f().toString('utf8') : null; };
  const wb = get('xl/workbook.xml');
  if (!wb) throw new MatrixFileError('Không phải file Excel .xlsx (thiếu xl/workbook.xml). File .ods hoặc .xls cần lưu lại dạng .xlsx hoặc CSV.');
  const firstSheet = wb.match(/<(?:\w+:)?sheet\b[^>]*>/)?.[0] || '';
  const rid = attr(firstSheet, 'r:id') || attr(firstSheet, '[\\w]+:id');
  let target = 'worksheets/sheet1.xml';
  const rels = get('xl/_rels/workbook.xml.rels');
  if (rels && rid) for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) if (attr(m[0], 'Id') === rid) target = attr(m[0], 'Target');
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = get(sheetPath);
  if (!sheet) throw new MatrixFileError('Không đọc được trang tính đầu tiên của file .xlsx');
  const sst = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)) sst.push(textOf(m[1].replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '')));
  const rows = [];
  let rIdx = -1;
  for (const rm of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    rIdx = attr(rm[1], 'r') ? Number(attr(rm[1], 'r')) - 1 : rIdx + 1;
    let cIdx = -1;
    for (const cm of (rm[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const pos = refToRC(attr(cm[1], 'r'));
      cIdx = pos ? pos.c : cIdx + 1;
      const t = attr(cm[1], 't'); const inner = cm[2] || '';
      const v = inner.match(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let val = '';
      if (t === 's') val = sst[Number(v)] ?? '';
      else if (t === 'inlineStr') val = textOf(inner.match(/<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/)?.[1] || '');
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      else if (t === 'e') val = v != null ? `#${xmlDecode(v)}` : '#ERR';
      else val = v != null ? xmlDecode(v) : '';
      (rows[rIdx] ||= [])[cIdx] = val;
    }
  }
  for (const mm of sheet.matchAll(/<(?:\w+:)?mergeCell\b[^>]*ref="([A-Z]+\d+):([A-Z]+\d+)"/g)) {
    const a = refToRC(mm[1]); const b = refToRC(mm[2]); if (!a || !b) continue;
    const v = rows[a.r]?.[a.c] ?? '';
    for (let r = a.r; r <= b.r; r++) for (let c = a.c; c <= b.c; c++) if (r !== a.r || c !== a.c) (rows[r] ||= [])[c] = v;
  }
  return Array.from(rows, (r) => Array.from(r || [], (x) => x ?? ''));
}

// ---------------- Lưới → ma trận ----------------
export class MatrixFileError extends Error { constructor(m) { super(m); this.status = 400; } }

function lessonMatcher(catalog) {
  const lessons = []; const chapters = [];
  for (const ch of catalog.chuong || []) {
    const cn = norm(ch.ten); const cp = splitPrefix(cn, 'chuong|chu de|phan');
    chapters.push({ ma: ch.ma, ten: ch.ten, n: cn, num: cp.num, rest: cp.rest });
    for (const b of ch.bai) {
      const n = norm(b.ten); const p = splitPrefix(n, 'bai|tiet');
      lessons.push({ ma: b.ma, ten: b.ten, chuong: ch.ma, n, num: p.num, rest: p.rest });
    }
  }
  const findChapter = (s) => {
    const raw = String(s).trim(); const n = norm(raw); const p = splitPrefix(n, 'chuong|chu de|phan');
    return chapters.find((c) => c.ma === raw) || chapters.find((c) => c.n === n)
      || (p.rest && chapters.find((c) => c.rest === p.rest))
      || (p.num != null && chapters.find((c) => c.num === p.num && (!p.rest || c.rest.startsWith(p.rest) || p.rest.startsWith(c.rest))))
      || (!p.num && n && chapters.find((c) => c.rest === n)) || null;
  };
  /** Trả { lesson } hoặc { error }. */
  const findLesson = (s, ma) => {
    if (ma) { const byMa = lessons.find((l) => l.ma === String(ma).trim()); if (byMa) return { lesson: byMa }; }
    const raw = String(s).trim(); const n = norm(raw);
    const byMa = lessons.find((l) => l.ma === raw); if (byMa) return { lesson: byMa };
    const exact = lessons.find((l) => l.n === n); if (exact) return { lesson: exact };
    const p = splitPrefix(n, 'bai|tiet');
    if (p.num != null) {
      const l = lessons.find((x) => x.num === p.num);
      if (l && (!p.rest || l.rest === p.rest || l.rest.startsWith(p.rest) || p.rest.startsWith(l.rest))) return { lesson: l };
      if (l) return { error: `tên bài "${raw}" không khớp với "${l.ten}" trong danh mục` };
    }
    const byRest = lessons.filter((l) => l.rest === n || (p.rest && l.rest === p.rest));
    if (byRest.length === 1) return { lesson: byRest[0] };
    return { error: `không tìm thấy bài "${raw}" trong danh mục khối ${catalog.lop}` };
  };
  return { findChapter, findLesson, lessons };
}

function parseCount(s) {
  const v = String(s ?? '').trim();
  if (v === '' || v === '-' || v === '·' || v === '–') return { n: 0 };
  if (/^[+-]?\d+(?:[.,]0+)?$/.test(v)) {
    const n = Number(v.replace(',', '.'));
    if (n < 0) return { error: `số âm (${v})` };
    if (n > MAX_CELL) return { error: `${n} câu là quá nhiều (tối đa ${MAX_CELL} mỗi ô)` };
    return { n };
  }
  if (/^[+-]?\d*[.,]\d+$/.test(v)) return Number(v.replace(',', '.')) < 0 ? { error: `số âm (${v})` } : { error: `"${v}" không phải số nguyên` };
  return { error: `"${v}" không phải số` };
}

/**
 * Chuyển lưới ô (mảng các dòng) thành ma trận theo danh mục.
 * Trả { cells, errors: [{row, msg}], warnings: [{row?, msg}], rows: số dòng bài đã đọc }.
 * row đếm từ 1 như trong Excel.
 */
export function gridToMatrix(grid, catalog) {
  const errors = []; const warnings = []; const cells = {};
  const types = catalog.loaiCau || ['TN', 'DS', 'TLN'];
  const cell = (r, c) => String(grid[r]?.[c] ?? '').trim();
  const width = Math.max(0, ...grid.map((r) => r?.length || 0));

  // 1. dòng tiêu đề: dòng đầu có ô "Bài"
  let h = -1, baiCol = -1;
  for (let r = 0; r < Math.min(grid.length, 30) && h < 0; r++) {
    for (let c = 0; c < width; c++) if (/^(bai|ten bai|bai hoc|noi dung|don vi kien thuc)$/.test(norm(cell(r, c)))) { h = r; baiCol = c; break; }
  }
  if (h < 0) return { cells, rows: 0, warnings, errors: [{ row: null, msg: 'Không tìm thấy dòng tiêu đề có cột "Bài". Hãy dùng file mẫu tải từ trang ma trận.' }] };
  let chCol = -1, maCol = -1;
  for (let c = 0; c < width; c++) {
    const n = norm(cell(h, c));
    if (c !== baiCol && /^(chuong|chu de|chuong chu de|mach kien thuc)$/.test(n)) chCol = c;
    if (/^ma bai/.test(n)) maCol = c;
  }

  // 2. cột số liệu: mức (dòng h, kéo sang phải khi ô gộp/để trống) × loại (dòng h+1)
  const typeRow = h + 1;
  const hasTypeRow = Array.from({ length: width }, (_, c) => parseType(cell(typeRow, c))).some(Boolean);
  const cols = []; let lv = null;
  for (let c = 0; c < width; c++) {
    if (c === baiCol || c === chCol || c === maCol) { lv = null; continue; }
    const top = cell(h, c); const nt = norm(top);
    if (top) lv = parseLevel(top);
    if (/^tong/.test(nt) || /^ghi chu/.test(nt)) { lv = null; continue; }
    let spec = null;
    const comb = top ? parseCombined(top) : null;
    if (comb) spec = comb;
    else if (lv && hasTypeRow) { const t = parseType(cell(typeRow, c)); if (t) spec = { lv, t }; }
    if (!spec) continue;
    if (cols.some((x) => x.lv === spec.lv && x.t === spec.t)) { errors.push({ row: h + 1, msg: `Cột ${colName(c)}: mức ${LEVEL_LABEL[spec.lv]} · ${TYPE_LABEL[spec.t]} bị lặp` }); continue; }
    cols.push({ c, ...spec, ok: types.includes(spec.t) });
  }
  if (!cols.length) errors.push({ row: h + 1, msg: 'Không nhận ra cột mức/loại câu. Dòng tiêu đề cần các mức Biết, Hiểu, Vận dụng; dòng dưới là TN, ĐS, TLN' + (types.includes('TL') ? ', TL' : '') + '.' });
  for (const lvl of LEVELS) for (const t of types) if (cols.length && !cols.some((x) => x.lv === lvl && x.t === t)) warnings.push({ msg: `Không có cột ${LEVEL_LABEL[lvl]} · ${TYPE_LABEL[t]}: coi như 0 câu` });
  const badType = [...new Set(cols.filter((x) => !x.ok).map((x) => x.t))];
  if (badType.length) warnings.push({ msg: `Khối ${catalog.lop} không dùng loại ${badType.map((t) => TYPE_LABEL[t]).join(', ')}: cột này phải để trống` });

  // 3. dòng dữ liệu
  const { findChapter, findLesson } = lessonMatcher(catalog);
  const start = hasTypeRow ? typeRow + 1 : h + 1;
  let curChapter = null; let curChapterText = ''; const seen = new Map(); let nRows = 0;
  for (let r = start; r < grid.length; r++) {
    const row = r + 1;
    const chText = chCol >= 0 ? cell(r, chCol) : ''; const baiText = cell(r, baiCol); const maText = maCol >= 0 ? cell(r, maCol) : '';
    const nums = cols.map((x) => ({ ...x, raw: cell(r, x.c) }));
    if (!chText && !baiText && !maText && nums.every((x) => !x.raw)) continue;
    if (/^tong/.test(norm(chText)) || /^tong/.test(norm(baiText))) continue;
    if (chText && chText !== curChapterText) {
      curChapterText = chText; curChapter = findChapter(chText);
      if (!curChapter) errors.push({ row, msg: `không tìm thấy chương "${chText}" trong danh mục khối ${catalog.lop}` });
    }
    if (!baiText && !maText) {
      if (nums.some((x) => x.raw)) errors.push({ row, msg: 'có số câu nhưng thiếu tên bài' });
      continue;
    }
    const f = findLesson(baiText, maText);
    if (f.error) { errors.push({ row, msg: f.error }); continue; }
    const l = f.lesson; nRows++;
    if (maText && baiText) {
      const byText = findLesson(baiText);
      if (byText.lesson && byText.lesson.ma !== l.ma) errors.push({ row, msg: `mã bài ${maText} là "${l.ten}" nhưng tên bài ghi "${baiText}"` });
    }
    if (curChapter && l.chuong !== curChapter.ma) errors.push({ row, msg: `"${l.ten}" không thuộc "${curChapter.ten}"` });
    if (seen.has(l.ma)) warnings.push({ row, msg: `"${l.ten}" đã có ở dòng ${seen.get(l.ma)}: số câu được cộng dồn` });
    else seen.set(l.ma, row);
    for (const x of nums) {
      const p = parseCount(x.raw);
      if (p.error) { errors.push({ row, msg: `ô ${colName(x.c)}${row} (${LEVEL_LABEL[x.lv]} · ${TYPE_LABEL[x.t]}): ${p.error}` }); continue; }
      if (!p.n) continue;
      if (!x.ok) { errors.push({ row, msg: `ô ${colName(x.c)}${row}: khối ${catalog.lop} không có loại ${TYPE_LABEL[x.t]}` }); continue; }
      const k = `${l.ma}|${x.lv}|${x.t}`;
      cells[k] = (cells[k] || 0) + p.n;
      if (cells[k] > MAX_CELL) { errors.push({ row, msg: `${l.ten} · ${LEVEL_LABEL[x.lv]} · ${TYPE_LABEL[x.t]}: tổng ${cells[k]} câu vượt ${MAX_CELL}` }); }
    }
  }
  if (!nRows && !errors.length) errors.push({ row: null, msg: 'File không có dòng bài nào' });
  return { cells, errors, warnings, rows: nRows };
}

/** Đọc file (Buffer) .xlsx hoặc .csv thành ma trận. */
export function importMatrixFile(buf, catalog, filename = '') {
  if (!buf?.length) throw new MatrixFileError('File rỗng');
  let grid, format;
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    try { grid = readXlsx(buf); } catch (e) { throw e instanceof MatrixFileError ? e : new MatrixFileError('File .xlsx bị hỏng hoặc không đọc được: hãy mở bằng Excel rồi lưu lại.'); }
    format = 'xlsx';
  }
  else if (buf[0] === 0xd0 && buf[1] === 0xcf) throw new MatrixFileError('File Excel .xls đời cũ chưa hỗ trợ: mở bằng Excel rồi lưu lại dạng .xlsx hoặc CSV UTF-8.');
  else { grid = parseCsv(decodeText(buf)); format = 'csv'; }
  return { format, filename, ...gridToMatrix(grid, catalog) };
}

// ---------------- Ma trận → bảng (file mẫu) ----------------
function layout(catalog) {
  const types = catalog.loaiCau || ['TN', 'DS', 'TLN'];
  const cols = LEVELS.flatMap((lv) => types.map((t) => ({ lv, t })));
  return { types, cols };
}

export function matrixToCsv(catalog, cells = {}, { ten } = {}) {
  const { types, cols } = layout(catalog);
  const esc = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [];
  lines.push([`Ma trận: ${ten || `Toán ${catalog.lop}`} · Khối ${catalog.lop}`]);
  lines.push(['Chương', 'Bài', ...LEVELS.flatMap((lv) => types.map((_, i) => (i ? '' : LEVEL_LABEL[lv]))), 'Tổng', 'Mã bài']);
  lines.push(['', '', ...cols.map((x) => TYPE_LABEL[x.t]), '', '']);
  const colSum = cols.map(() => 0);
  for (const ch of catalog.chuong || []) for (const b of ch.bai) {
    const nums = cols.map((x, i) => { const n = cells[`${b.ma}|${x.lv}|${x.t}`] || 0; colSum[i] += n; return n || ''; });
    lines.push([ch.ten, b.ten, ...nums, nums.reduce((s, n) => s + (n || 0), 0) || '', b.ma]);
  }
  lines.push(['Tổng', '', ...colSum.map((n) => n || ''), colSum.reduce((a, b) => a + b, 0) || '', '']);
  return '\ufeff' + lines.map((l) => l.map(esc).join(';')).join('\r\n') + '\r\n';
}

const xe = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function matrixToXlsx(catalog, cells = {}, { ten } = {}) {
  const { types, cols } = layout(catalog);
  const nT = types.length; const firstNum = 2; const lastNum = firstNum + cols.length - 1;
  const sumCol = lastNum + 1; const maCol = sumCol + 1;
  // style: 0 thường, 1 tiêu đề, 2 chữ có viền, 3 số nhập, 4 Biết, 5 Hiểu, 6 VD, 7 tổng, 8 tiêu đề lớn, 9 mã bài (xám)
  const lvStyle = { B: 4, H: 5, V: 6 };
  const rows = []; const merges = [];
  const put = (r, c, v, s, f) => ((rows[r] ||= [])[c] = { v, s, f });
  put(0, 0, `Ma trận: ${ten || `Toán ${catalog.lop}`} · Khối ${catalog.lop}`, 8); merges.push(`A1:${colName(maCol)}1`);
  put(1, 0, 'Chương', 1); put(2, 0, '', 1); merges.push('A2:A3');
  put(1, 1, 'Bài', 1); put(2, 1, '', 1); merges.push('B2:B3');
  LEVELS.forEach((lv, li) => {
    const c0 = firstNum + li * nT;
    for (let i = 0; i < nT; i++) { put(1, c0 + i, i ? '' : LEVEL_LABEL[lv], lvStyle[lv]); put(2, c0 + i, TYPE_LABEL[types[i]], lvStyle[lv]); }
    if (nT > 1) merges.push(`${colName(c0)}2:${colName(c0 + nT - 1)}2`);
  });
  put(1, sumCol, 'Tổng', 1); put(2, sumCol, '', 1); merges.push(`${colName(sumCol)}2:${colName(sumCol)}3`);
  put(1, maCol, 'Mã bài', 9); put(2, maCol, '(không sửa)', 9); merges.push(`${colName(maCol)}2:${colName(maCol)}3`);
  let r = 3; const firstData = r;
  for (const ch of catalog.chuong || []) {
    const r0 = r;
    for (const b of ch.bai) {
      put(r, 0, ch.ten, 2); put(r, 1, b.ten, 2);
      let s = 0;
      cols.forEach((x, i) => { const n = cells[`${b.ma}|${x.lv}|${x.t}`] || 0; s += n; put(r, firstNum + i, n || null, 3); });
      put(r, sumCol, s, 7, `SUM(${colName(firstNum)}${r + 1}:${colName(lastNum)}${r + 1})`);
      put(r, maCol, b.ma, 9);
      r++;
    }
    if (r - r0 > 1) merges.push(`A${r0 + 1}:A${r}`);
  }
  const lastData = r - 1;
  put(r, 0, 'Tổng', 7); put(r, 1, '', 7); merges.push(`A${r + 1}:B${r + 1}`);
  let all = 0;
  cols.forEach((x, i) => {
    const c = firstNum + i; let s = 0;
    for (const ch of catalog.chuong || []) for (const b of ch.bai) s += cells[`${b.ma}|${x.lv}|${x.t}`] || 0;
    all += s; put(r, c, s, 7, `SUM(${colName(c)}${firstData + 1}:${colName(c)}${lastData + 1})`);
  });
  put(r, sumCol, all, 7, `SUM(${colName(sumCol)}${firstData + 1}:${colName(sumCol)}${lastData + 1})`);
  put(r, maCol, '', 7);

  const cellXml = (ri, ci, x) => {
    const ref = `${colName(ci)}${ri + 1}`; const s = x.s ? ` s="${x.s}"` : '';
    if (x.f) return `<c r="${ref}"${s}><f>${x.f}</f><v>${x.v}</v></c>`;
    if (x.v == null || x.v === '') return `<c r="${ref}"${s}/>`;
    if (typeof x.v === 'number') return `<c r="${ref}"${s}><v>${x.v}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xe(x.v)}</t></is></c>`;
  };
  const widths = [30, 46, ...cols.map(() => 6.5), 7, 11];
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="3" topLeftCell="C4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.map((row, ri) => `<row r="${ri + 1}"${ri === 0 ? ' ht="22" customHeight="1"' : ''}>${row.map((x, ci) => (x ? cellXml(ri, ci, x) : '')).join('')}</row>`).join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<dataValidations count="1"><dataValidation type="whole" operator="between" allowBlank="1" showErrorMessage="1" errorTitle="Số câu" error="Nhập số nguyên từ 0 đến ${MAX_CELL} (để trống = 0)" sqref="${colName(firstNum)}${firstData + 1}:${colName(lastNum)}${lastData + 1}"><formula1>0</formula1><formula2>${MAX_CELL}</formula2></dataValidation></dataValidations>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  const help = [
    'Cách điền ma trận',
    '1. Mỗi dòng là một bài trong danh mục khối ' + catalog.lop + '. Không đổi tên chương/bài và cột "Mã bài".',
    '2. Mỗi ô ghi SỐ CÂU cho mức (Biết, Hiểu, Vận dụng) và loại câu: TN = trắc nghiệm nhiều lựa chọn, ĐS = đúng/sai, TLN = trả lời ngắn' + (types.includes('TL') ? ', TL = tự luận.' : '.'),
    '3. Ô để trống nghĩa là 0 câu. Chỉ nhập số nguyên không âm (tối đa ' + MAX_CELL + ' mỗi ô).',
    '4. Có thể xoá các dòng bài không dùng. Cột "Tổng" và dòng "Tổng" tự tính, khi nhập sẽ bỏ qua.',
    '5. Cấu trúc chuẩn của khối: ' + Object.entries(catalog.cauTruc || {}).map(([t, n]) => `${n} ${TYPE_LABEL[t]}`).join(', ') + '.',
    '6. Lưu file (.xlsx hoặc CSV UTF-8) rồi vào trang Ma trận đề → "Nhập từ file". App cho xem trước, báo lỗi theo dòng trước khi áp dụng.',
  ];
  const sheet2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="110" customWidth="1"/></cols>
<sheetData>${help.map((t, i) => `<row r="${i + 1}"><c r="A${i + 1}"${i ? '' : ' s="8"'} t="inlineStr"><is><t xml:space="preserve">${xe(t)}</t></is></c></row>`).join('')}</sheetData></worksheet>`;
  const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const b = 'applyBorder="1" borderId="1"';
  const center = '<alignment horizontal="center" vertical="center" wrapText="1"/>';
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF888888"/><name val="Calibri"/></font></fonts>
<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('E7ECF3')}${fill('E3F2E1')}${fill('E1ECF8')}${fill('FCEBD9')}${fill('F3F4F6')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB7C0CC"/></left><right style="thin"><color rgb="FFB7C0CC"/></right><top style="thin"><color rgb="FFB7C0CC"/></top><bottom style="thin"><color rgb="FFB7C0CC"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" ${b} applyFont="1" applyFill="1" applyAlignment="1" xfId="0">${center}</xf>
<xf numFmtId="0" fontId="0" fillId="0" ${b} applyAlignment="1" xfId="0"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" ${b} applyNumberFormat="1" applyAlignment="1" applyProtection="1" xfId="0"><alignment horizontal="center" vertical="center"/><protection locked="0"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" ${b} applyFont="1" applyFill="1" applyAlignment="1" xfId="0">${center}</xf>
<xf numFmtId="0" fontId="1" fillId="4" ${b} applyFont="1" applyFill="1" applyAlignment="1" xfId="0">${center}</xf>
<xf numFmtId="0" fontId="1" fillId="5" ${b} applyFont="1" applyFill="1" applyAlignment="1" xfId="0">${center}</xf>
<xf numFmtId="0" fontId="1" fillId="6" ${b} applyFont="1" applyFill="1" applyAlignment="1" xfId="0">${center}</xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1" applyAlignment="1" xfId="0"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" ${b} applyFont="1" applyAlignment="1" xfId="0">${center}</xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ma trận" sheetId="1" r:id="rId1"/><sheet name="Hướng dẫn" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2 },
  ];
  return zipFiles(files);
}

/** Tên file an toàn từ tên ma trận. */
export function fileSlug(s) {
  return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'ma-tran';
}
