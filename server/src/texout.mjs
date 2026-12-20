// Xuất TeX: thân đề theo quy ước exlite, file chính theo mẫu main, bảng đáp án, xem trước một câu.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { permuteChoices, answerOf } from './tex/parse.mjs';
import { resolveImage, lessonIndex } from './bank.mjs';
import { expandVersion, PART_OF_TYPE } from './generate.mjs';

const PART_CMD = { I: '\\PhanI\n\\setcounter{ex}{0}', II: '\\PhanII', III: '\\PhanIII', IV: '\\PhanIV' };
const LEVEL_NAMES = { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' };
const LETTERS = ['A', 'B', 'C', 'D'];

/** Bỏ dấu tiếng Việt cho dòng chú thích % Nguon (giống các file đề hiện có). */
const ascii = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

/** Một câu sau khi áp hoán vị phương án. */
export function questionTex(item) {
  let tex = item.q.tex;
  if (item.perm && item.q.type === 'TN') tex = permuteChoices(tex, item.perm) ?? tex;
  return tex;
}

/** Thân đề (.tex) của một mã đề, đúng quy ước exlite của dự án. */
export function versionBody(set, version, { withSourceIds = true } = {}) {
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

/** Bảng đáp án dạng dữ liệu cho mọi mã đề. */
export function answerKey(set) {
  return set.versions.map((v) => {
    const items = expandVersion(v);
    const byPart = { I: [], II: [], III: [] };
    for (const it of items) {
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

function texEscape(s) {
  return String(s ?? '').replace(/[\\{}$&#^_%~]/g, (c) => ({ '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\^{}' }[c] || '\\' + c));
}

function fillTemplate(vars) {
  const tpl = fs.readFileSync(path.join(config.texDir, 'templates/main.tex'), 'utf8');
  return tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k) => vars[k] ?? '');
}

function collectImages(items, files) {
  for (const it of items) {
    for (const img of it.q?.images ?? []) {
      const r = resolveImage(img);
      if (r) files[r.name] = { base64: fs.readFileSync(r.path).toString('base64') };
    }
  }
}

/**
 * Bộ tệp gửi dịch vụ biên dịch để in PDF.
 * which: 'all' hoặc chỉ số mã đề. solutions: in lời giải + bảng đáp án.
 */
export function buildPdfJob(set, { which = 'all', solutions = false }) {
  const h = set.options.tieuDe || {};
  const vers = which === 'all' ? set.versions : [set.versions[Number(which)]].filter(Boolean);
  const files = {};
  const body = [];
  for (const v of vers) {
    const { tex, items } = versionBody(set, v, { withSourceIds: false });
    files[`de_${v.maDe}.tex`] = { text: tex };
    collectImages(items, files);
    body.push(`\\nhapde{${v.maDe}}{de_${v.maDe}}`);
  }
  if (solutions && h.bangDapAn !== false) {
    const key = answerKey({ ...set, versions: vers });
    body.push(answerTableTex(key));
  }
  files['main.tex'] = {
    text: fillTemplate({
      KIEU_TIEU_DE: String(h.kieu || 3),
      TEN_TAI_LIEU: texEscape(h.tenTaiLieu ?? 'ĐỀ KIỂM TRA'),
      LOP_HOC: texEscape(h.lopHoc ?? `KHỐI ${set.lop}`),
      NAM_HOC: texEscape(h.namHoc ?? ''),
      CHU_DE_PHU: texEscape(h.chuDePhu ?? ''),
      HEADER_PHAI: texEscape(h.headerPhai ?? `Toán ${set.lop}`),
      NHAN_DE: 'MÃ ĐỀ',
      NHAN_DE_THUONG: 'Mã đề',
      HIEN_LOI_GIAI: solutions ? '\\hienloigiaitrue' : '\\hienloigiaifalse',
      NOI_DUNG: body.join('\n'),
    }),
  };
  return { main: 'main.tex', runs: 2, output: 'pdf', files };
}

/** Bản in thật của một câu (SVG đã cắt lề), có lời giải. */
export function buildPreviewJob(q) {
  const part = PART_OF_TYPE[q.type];
  const files = {};
  collectImages([{ q }], files);
  files['main.tex'] = {
    text: fillTemplate({
      KIEU_TIEU_DE: '3', TEN_TAI_LIEU: '', LOP_HOC: '', NAM_HOC: '', CHU_DE_PHU: '', HEADER_PHAI: '',
      NHAN_DE: '', NHAN_DE_THUONG: '', HIEN_LOI_GIAI: '\\hienloigiaitrue',
      NOI_DUNG: `\\pagestyle{empty}\\thispagestyle{empty}\n${part === 'I' ? '' : `\\setcounter{ex}{0}`}\n${q.tex}\n`,
    }).replace('\\AtEndDocument{\\clearpage', '\\AtEndDocument{'),
  };
  return { main: 'main.tex', runs: 1, output: 'svg', files };
}

/** CSV bảng đáp án (mở bằng Excel). */
export function answerCsv(set) {
  const key = answerKey(set);
  const max = (p) => Math.max(0, ...key.map((k) => k[p].length));
  const head = ['Mã đề', ...Array.from({ length: max('I') }, (_, i) => `I.${i + 1}`),
    ...Array.from({ length: max('II') }, (_, i) => `II.${i + 1}`), ...Array.from({ length: max('III') }, (_, i) => `III.${i + 1}`)];
  const rows = key.map((k) => [k.maDe, ...k.I, ...k.II, ...k.III]);
  const esc = (v) => (/[",;\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
  return '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

/** CSV đối chiếu ma trận (đặc tả): mỗi dòng một ô. */
export function matrixCsv(set, compare) {
  const idx = lessonIndex(set.lop);
  const head = ['Chương', 'Bài', 'Mức', 'Loại', 'Ma trận', ...set.versions.map((v) => `Mã ${v.maDe}`)];
  const rows = compare[0].rows.map((r, i) => [idx.get(r.bai)?.chuongTen ?? '', r.baiTen, LEVEL_NAMES[r.muc], r.type, r.matrix,
    ...compare.map((c) => c.rows[i]?.actual ?? 0)]);
  const esc = (v) => (/[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  return '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

// ---------- ZIP tối giản (không nén) để tải nhiều .tex cùng lúc ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zip(entries) {
  const parts = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'); const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const crc = crc32(buf);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(buf.length, 18); local.writeUInt32LE(buf.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, buf);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(buf.length, 20); c.writeUInt32LE(buf.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + buf.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

/** Gói .tex: thân đề từng mã đề + file chính + ảnh, để giáo viên tự dịch. */
export function texBundle(set, { solutions }) {
  const job = buildPdfJob(set, { solutions });
  const entries = Object.entries(job.files).map(([name, f]) => ({ name, data: f.base64 != null ? Buffer.from(f.base64, 'base64') : f.text }));
  for (const f of ['exlite.sty', 'gotat.sty']) entries.push({ name: f, data: fs.readFileSync(path.join(config.texDir, f)) });
  return zip(entries);
}

export { LETTERS };
