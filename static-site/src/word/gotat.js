// Khai triển các lệnh gõ tắt của gói gotat (tex/gotat.sty) thành LaTeX chuẩn,
// để bộ chuyển công thức sang Word hiểu được. Quy ước giống gotat.sty:
//   ;  ngăn các phần (khoảng, phân số...)   @  ngăn các dòng (hệ, ma trận), & ngăn cột
//   *  sau tên lệnh khoảng/đoạn = không dùng \left..\right

function readGroup(s, i, open = '{', close = '}') {
  if (s[i] !== open) return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === open) depth++;
    else if (s[j] === close && --depth === 0) return { end: j + 1, inner: s.slice(i + 1, j) };
  }
  return null;
}
/** Tách theo ; hoặc @ ở mức ngoài cùng (giống gotat: có @ thì tách theo @). */
function split(s, n) {
  const sep = topLevelHas(s, '@') ? '@' : ';';
  const parts = []; let depth = 0; let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { cur += c + (s[i + 1] ?? ''); i++; continue; }
    if (c === '{') depth++; if (c === '}') depth--;
    if (c === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  while (parts.length < n) parts.push('');
  return parts.map((p) => p.trim());
}
function topLevelHas(s, ch) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++; else if (s[i] === '}') depth--; else if (s[i] === ch && depth === 0) return true;
  }
  return false;
}
const rows = (s) => split(s, 1).filter((r, i, a) => r || i < a.length - 1);
const iv = (l, r) => (star, a) => { const [x, y] = split(a, 2); return star ? `${l}${x};${y}${r}` : `\\left${l}${x};${y}\\right${r}`; };

const SPEC = {
  khoang: [1, iv('(', ')')], doan: [1, iv('[', ']')],
  nuadoantrai: [1, iv('[', ')')], nuadoanphai: [1, iv('(', ']')], nuakhoangtrai: [1, iv('[', ')')], nuakhoangphai: [1, iv('(', ']')],
  tapnghiem: [1, (st, a) => (st ? `\\{${a}\\}` : `\\left\\{${a}\\right\\}`)], tn: [1, (st, a) => (st ? `\\{${a}\\}` : `\\left\\{${a}\\right\\}`)],
  tapN: [0, () => '\\mathbb{N}'], tapZ: [0, () => '\\mathbb{Z}'], tapQ: [0, () => '\\mathbb{Q}'], tapR: [0, () => '\\mathbb{R}'], tapC: [0, () => '\\mathbb{C}'],
  tapNs: [0, () => '\\mathbb{N}^{*}'], tapZs: [0, () => '\\mathbb{Z}^{*}'], tapQs: [0, () => '\\mathbb{Q}^{*}'], tapRs: [0, () => '\\mathbb{R}^{*}'],
  tapRduong: [0, () => '\\mathbb{R}^{+}'], tapRam: [0, () => '\\mathbb{R}^{-}'],
  dv: [1, (_, a) => `\\,\\mathrm{${a}}`], sodo: [1, (_, a) => `{${a}}^{\\circ}`],
  phanso: [1, (_, a) => { const [x, y] = split(a, 2); return `\\dfrac{${x}}{${y}}`; }],
  phansonho: [1, (_, a) => { const [x, y] = split(a, 2); return `\\tfrac{${x}}{${y}}`; }],
  tichphan: [1, (_, a) => { const [lo, hi, f, v] = split(a, 4); return `\\int${lo ? `_{${lo}}` : ''}${hi ? `^{${hi}}` : ''}{${f}}${v ? `\\,\\mathrm{d}${v}` : ''}`; }],
  thaycan: [1, (_, a) => { const [f, lo, hi] = split(a, 3); return `\\left.${f}\\right|_{${lo}}^{${hi}}`; }],
  heva: [1, (_, a) => `\\begin{cases}${rows(a).join('\\\\')}\\end{cases}`],
  hoac: [1, (_, a) => `\\left[\\begin{aligned}${rows(a).join('\\\\')}\\end{aligned}\\right.`],
  matran: [1, (_, a) => `\\begin{pmatrix}${rows(a).join('\\\\')}\\end{pmatrix}`],
  matranv: [1, (_, a) => `\\begin{bmatrix}${rows(a).join('\\\\')}\\end{bmatrix}`],
  dinhthuc: [1, (_, a) => `\\begin{vmatrix}${rows(a).join('\\\\')}\\end{vmatrix}`],
  sr: [0, () => '\\Rightarrow '], suyra: [0, () => '\\Rightarrow '], td: [0, () => '\\Leftrightarrow '], tuongduong: [0, () => '\\Leftrightarrow '],
  thuoc: [0, () => '\\in '], khongthuoc: [0, () => '\\notin '], tapcon: [0, () => '\\subset '], rong: [0, () => '\\varnothing '],
  song: [0, () => '\\parallel '], vuong: [0, () => '\\perp '],
  vt: [1, (_, a) => `\\overrightarrow{${a}}`], goc: [1, (_, a) => `\\widehat{${a}}`], cung: [1, (_, a) => `\\overset{\\frown}{${a}}`],
  abs: [1, (_, a) => `\\left|${a}\\right|`],
  gioihan: [1, (_, a) => { const [x, f] = split(a, 2); return `\\lim\\limits_{${x}}{${f}}`; }],
  logc: [1, (_, a) => { const [b, x] = split(a, 2); return `\\log_{${b}}{${x}}`; }],
  tohop: [1, (_, a) => { const [n, k] = split(a, 2); return `\\mathrm{C}_{${n}}^{${k}}`; }],
  chinhhop: [1, (_, a) => { const [n, k] = split(a, 2); return `\\mathrm{A}_{${n}}^{${k}}`; }],
  hoanvi: [1, (_, a) => `P_{${a}}`], xs: [1, (_, a) => `\\mathrm{P}\\left(${a}\\right)`],
  gtnn: [1, (_, a) => { const [d, f] = split(a, 2); return `\\min\\limits${d ? `_{${d}}` : ''}{${f}}`; }],
  gtln: [1, (_, a) => { const [d, f] = split(a, 2); return `\\max\\limits${d ? `_{${d}}` : ''}{${f}}`; }],
  taphop: [1, (st, a, opt) => { const [x, c] = split(a, 2); const sep = opt ?? '|'; return st ? `\\{${x}\\mid ${c}\\}` : `\\left\\{${x}\\;${sep === '|' ? '\\middle|' : sep}\\;${c}\\right\\}`; }],
};
const NAMES = Object.keys(SPEC).sort((a, b) => b.length - a.length);
const RE = new RegExp(`\\\\(${NAMES.join('|')})(?![A-Za-z])`, 'g');

/** Khai triển lệnh gotat (lặp đến khi không còn, tối đa 6 lượt cho lệnh lồng nhau). */
export function expandGotat(src) {
  let s = src;
  for (let pass = 0; pass < 6 && RE.test(s); pass++) {
    RE.lastIndex = 0;
    let out = ''; let last = 0; let m;
    while ((m = RE.exec(s))) {
      const [nArgs, fn] = SPEC[m[1]];
      let i = m.index + m[0].length;
      let star = false; let opt = null;
      if (s[i] === '*') { star = true; i++; }
      while (s[i] === ' ') i++;
      if (s[i] === '[') { const g = readGroup(s, i, '[', ']'); if (g) { opt = g.inner; i = g.end; } }
      let arg = '';
      if (nArgs) {
        while (s[i] === ' ') i++;
        const g = readGroup(s, i);
        if (!g) continue;
        arg = g.inner; i = g.end;
      }
      out += s.slice(last, m.index) + fn(star, arg, opt);
      last = i; RE.lastIndex = i;
    }
    s = out + s.slice(last);
    RE.lastIndex = 0;
  }
  return s;
}
