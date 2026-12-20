// Khoá nhận dạng một hình TikZ: băm mã nguồn (đã gộp khoảng trắng).
// Dùng chung cho script dịch hình (tools/render-figures.mjs) và bản trên trình duyệt,
// để câu tải lên sau này mà trùng mã hình vẫn dùng được ảnh đã dịch sẵn.
import { maskComments } from './parse.mjs';

/** cyrb53: băm 53 bit, nhanh, đủ tránh trùng cho vài nghìn hình. */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** Khoá của một khối \begin{tikzpicture}...\end{tikzpicture} (bỏ chú thích, gộp khoảng trắng). */
export function figureKey(src) {
  return 'tz' + cyrb53(maskComments(src).replace(/\s+/g, ' ').trim());
}

/** Các khối tikzpicture ngoài cùng trong một đoạn tex, theo thứ tự: [{start, end, src}]. */
export function findTikz(tex) {
  const masked = maskComments(tex);
  const out = [];
  const open = '\\begin{tikzpicture}'; const close = '\\end{tikzpicture}';
  let i = 0;
  while ((i = masked.indexOf(open, i)) >= 0) {
    let depth = 0; let j = i;
    for (;;) {
      const o = masked.indexOf(open, j); const c = masked.indexOf(close, j);
      if (c < 0) { j = -1; break; }
      if (o >= 0 && o < c) { depth++; j = o + open.length; continue; }
      depth--; j = c + close.length;
      if (depth === 0) break;
    }
    if (j < 0) break;
    out.push({ start: i, end: j, src: tex.slice(i, j) });
    i = j;
  }
  return out;
}
