// Chuyển đoạn LaTeX (exlite) thành các khối trung gian để dựng file Word:
//   khối:  {t:'p', inl, align}  {t:'table', rows, aligns}  {t:'fig', key|img, opt}  {t:'immini', left, right, ratio}
//          {t:'choices'} (chỗ đặt phương án)
//   inline: {t:'text', s, b, i, u}  {t:'math', xml}  {t:'br'}
import { maskComments, readGroup, findCommand } from '../../../server/src/tex/parse.mjs';
import { figureKey } from '../../../server/src/tex/figkey.mjs';
import { latexToOmml } from './latex-omml.js';

const TEXT_SYM = {
  ldots: '…', dots: '…', cdots: '⋯', textendash: '–', textemdash: '—', textdegree: '°', degree: '°', S: '§', textbullet: '•',
  quad: '\u2003', qquad: '\u2003\u2003', enspace: '\u2002', LaTeX: 'LaTeX', TeX: 'TeX', textbackslash: '\\', checkmark: '✓',
  ',': '\u2009', ';': ' ', ' ': ' ', '%': '%', '&': '&', '#': '#', '_': '_', '{': '{', '}': '}', '$': '$', '\\': '\n',
};
const STYLE_CMD = { textbf: { b: true }, bfseries: null, textit: { i: true }, emph: { i: true }, textsl: { i: true }, underline: { u: true }, uline: { u: true },
  textup: {}, textrm: {}, textsf: {}, texttt: {}, textnormal: {}, text: {}, mbox: {}, makebox: {}, fbox: {}, framebox: {}, hbox: {}, textsc: {}, MakeUppercase: { upper: true } };
const DROP = new Set(['centering', 'noindent', 'indent', 'par', 'medskip', 'smallskip', 'bigskip', 'hfill', 'vfill', 'newpage', 'clearpage', 'scriptsize', 'footnotesize',
  'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge', 'tiny', 'bfseries', 'itshape', 'normalfont', 'raggedright', 'raggedleft', 'selectfont', 'True',
  'allowdisplaybreaks', 'relax', 'protect', 'displaystyle', 'nointerlineskip', 'linebreak', 'pagebreak', 'nopagebreak', 'hline', 'toprule', 'midrule', 'bottomrule', 'ignorespaces']);
const DROP_ARG = { vspace: 1, hspace: 1, setcounter: 2, addtocounter: 2, label: 1, setlength: 2, renewcommand: 2, color: 1, rule: 2, phantom: 1, hphantom: 1, vphantom: 1, cline: 1, needspace: 1, addlinespace: 0 };

function findEnd(s, from, env) {
  const open = `\\begin{${env}}`; const close = `\\end{${env}}`;
  let depth = 1; let i = from;
  while (i < s.length) {
    const o = s.indexOf(open, i); const c = s.indexOf(close, i);
    if (c < 0) return -1;
    if (o >= 0 && o < c) { depth++; i = o + open.length; continue; }
    if (--depth === 0) return c;
    i = c + close.length;
  }
  return -1;
}

/** Đọc $...$ bắt đầu tại s[i] === '$'. */
function readMath(s, i) {
  let j = i + 1;
  while (j < s.length && !(s[j] === '$' && s[j - 1] !== '\\')) j++;
  return { inner: s.slice(i + 1, j), end: Math.min(s.length, j + 1) };
}

export function splitCells(row) {
  const cells = []; let depth = 0; let cur = ''; let math = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '\\') { cur += ch + (row[i + 1] ?? ''); i++; continue; }
    if (ch === '$') math = !math;
    if (ch === '{') depth++; if (ch === '}') depth--;
    if (ch === '&' && depth === 0 && !math) { cells.push(cur); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur);
  return cells;
}
function splitRows(body) {
  const rows = []; let depth = 0; let cur = ''; let math = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && body[i + 1] === '\\' && depth === 0 && !math) { rows.push(cur); cur = ''; i++; while (body[i + 1] === '[') { const g = readGroup(body, i + 1, '[', ']'); if (!g) break; i = g.end - 1; } continue; }
    if (ch === '\\') { cur += ch + (body[i + 1] ?? ''); i++; continue; }
    if (ch === '$') math = !math;
    if (ch === '{') depth++; if (ch === '}') depth--;
    cur += ch;
  }
  rows.push(cur);
  return rows;
}

/** Ngữ cảnh chuyển: gom lệnh chưa đổi được, công thức lỗi, hình cần chèn. */
export class Ctx {
  constructor() { this.unknownMath = new Set(); this.unknownText = new Set(); this.figs = []; this.choices = null; }
  math(src) {
    const r = latexToOmml(src);
    r.unknown.forEach((u) => this.unknownMath.add(u));
    return { t: 'math', xml: r.xml };
  }
}

/**
 * LaTeX -> danh sách khối.
 * @param {string} src
 * @param {Ctx} ctx
 * @param {object} style kiểu chữ kế thừa {b,i,u}
 */
export function texToBlocks(src, ctx, style = {}, align = null) {
  const s = maskComments(src);
  src = s;
  const blocks = [];
  let inl = [];
  const flush = () => {
    // bỏ khoảng trắng đầu/cuối đoạn
    while (inl.length && inl[0].t === 'text' && !inl[0].s.trim()) inl.shift();
    while (inl.length && (inl[inl.length - 1].t === 'br' || (inl[inl.length - 1].t === 'text' && !inl[inl.length - 1].s.trim()))) inl.pop();
    if (inl.length) {
      if (inl[0].t === 'text') inl[0] = { ...inl[0], s: inl[0].s.replace(/^\s+/, '') };
      const L = inl.length - 1; if (inl[L].t === 'text') inl[L] = { ...inl[L], s: inl[L].s.replace(/\s+$/, '') };
      blocks.push({ t: 'p', inl, align });
    }
    inl = [];
  };
  const addText = (txt, st = style) => {
    if (!txt) return;
    const t = txt.replace(/\s+/g, ' ');
    const last = inl[inl.length - 1];
    if (last?.t === 'text' && !!last.b === !!st.b && !!last.i === !!st.i && !!last.u === !!st.u && !!last.upper === !!st.upper) last.s += t;
    else inl.push({ t: 'text', s: t, ...st });
  };
  const pushBlocks = (bs) => { flush(); blocks.push(...bs); };
  const inlineFrom = (bs) => { // nội dung lệnh kiểu chữ: giữ inline nếu chỉ là 1 đoạn
    if (bs.length === 1 && bs[0].t === 'p') { inl.push(...bs[0].inl); return; }
    if (!bs.length) return;
    pushBlocks(bs);
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\u0001') { flush(); blocks.push({ t: 'choices' }); i++; continue; }
    if (c === '$') {
      if (s[i + 1] === '$') { const j = s.indexOf('$$', i + 2); const inner = s.slice(i + 2, j < 0 ? s.length : j); flush(); blocks.push({ t: 'p', inl: [ctx.math(inner)], align: 'center' }); i = j < 0 ? s.length : j + 2; continue; }
      const m = readMath(s, i); inl.push(ctx.math(m.inner)); i = m.end; continue;
    }
    if (c === '\n' && /^\n[ \t]*\n/.test(s.slice(i))) { flush(); i = s.slice(i).match(/^\n[ \t]*\n\s*/)[0].length + i; continue; }
    if (c === '~') { addText('\u00A0'); i++; continue; }
    if (c === '{' || c === '}') { // nhóm thường: mở nhóm có \bfseries...
      if (c === '{') {
        const g = readGroup(s, i);
        if (g) {
          const st = { ...style };
          let inner = g.inner;
          if (/^\s*\\bfseries\b/.test(inner)) st.b = true;
          if (/^\s*\\(itshape|em)\b/.test(inner)) st.i = true;
          inner = inner.replace(/^\s*\\(bfseries|itshape|em|centering)\b/, '');
          inlineFrom(texToBlocks(inner, ctx, st, align)); i = g.end; continue;
        }
      }
      i++; continue;
    }
    if (c === '-' && s[i + 1] === '-') { addText(s[i + 2] === '-' ? '—' : '–'); i += s[i + 2] === '-' ? 3 : 2; continue; }
    if (c === '`' && s[i + 1] === '`') { addText('“'); i += 2; continue; }
    if (c === "'" && s[i + 1] === "'") { addText('”'); i += 2; continue; }
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)\*?|^\\(.)/s.exec(s.slice(i));
      if (!m) { i++; continue; }
      if (m[2] !== undefined) {
        if (m[2] === '\\') { i += 2; if (s[i] === '[') { const g = readGroup(s, i, '[', ']'); if (g) i = g.end; } inl.push({ t: 'br' }); continue; }
        addText(TEXT_SYM[m[2]] ?? m[2]); i += m[0].length; continue;
      }
      const name = m[1];
      let j = i + m[0].length;
      if (name === 'begin') {
        const g = readGroup(s, j);
        const env = g?.inner;
        const endPos = env ? findEnd(s, g.end, env) : -1;
        if (endPos < 0) { i = j; continue; }
        const inner = s.slice(g.end, endPos);
        const raw = src.slice(i, endPos + `\\end{${env}}`.length);
        i = endPos + `\\end{${env}}`.length;
        if (env === 'tikzpicture') { flush(); blocks.push({ t: 'fig', key: figureKey(raw), align: align ?? 'center' }); ctx.figs.push(figureKey(raw)); continue; }
        if (env === 'center' || env === 'flushleft' || env === 'flushright') {
          pushBlocks(texToBlocks(inner, ctx, style, env === 'center' ? 'center' : env === 'flushright' ? 'right' : 'left')); continue;
        }
        if (env === 'tabular' || env === 'tabularx' || env === 'array' || env === 'tabular*') { flush(); blocks.push(tableBlock(env, inner, ctx, style)); continue; }
        if (env === 'itemize' || env === 'enumerate') {
          const items = inner.split(/\\item\b/).slice(1);
          flush();
          items.forEach((it, k) => {
            const lab = /^\s*\[([^\]]*)\]/.exec(it);
            const body = lab ? it.slice(lab[0].length) : it;
            const bs = texToBlocks(body, ctx, style, align);
            const prefix = { t: 'text', s: (lab ? lab[1] : env === 'itemize' ? '•' : `${k + 1}.`) + ' ', ...style };
            if (bs[0]?.t === 'p') bs[0] = { ...bs[0], inl: [prefix, ...bs[0].inl], indent: true }; else bs.unshift({ t: 'p', inl: [prefix], indent: true });
            blocks.push(...bs);
          });
          continue;
        }
        if (/^(align|equation|gather|multline|eqnarray|displaymath)\*?$/.test(env)) {
          flush(); blocks.push({ t: 'p', inl: [ctx.math(env.startsWith('equation') || env === 'displaymath' ? inner : `\\begin{aligned}${inner}\\end{aligned}`)], align: 'center' }); continue;
        }
        if (env === 'minipage' || env === 'varwidth') { const g2 = readGroup(inner, inner.search(/\S/)); inlineFrom(texToBlocks(g2 ? inner.slice(g2.end) : inner, ctx, style, align)); continue; }
        if (env === 'cases' || env === 'aligned' || env === 'matrix') { inl.push(ctx.math(raw)); continue; }
        ctx.unknownText.add(`\\begin{${env}}`);
        inlineFrom(texToBlocks(inner, ctx, style, align));
        continue;
      }
      if (name === 'end') { const g = readGroup(s, j); i = g ? g.end : j; continue; }
      if (name === 'immini' || name === 'imminiL') {
        const cmd = findCommand(s.slice(i), name, 2);
        if (cmd && !cmd.incomplete) {
          flush();
          const ratio = cmd.opt ? parseFloat(cmd.opt.inner) || 0.6 : 0.6;
          const left = texToBlocks(src.slice(i).slice(cmd.args[0].start + 1, cmd.args[0].end - 1), ctx, style);
          const right = texToBlocks(src.slice(i).slice(cmd.args[1].start + 1, cmd.args[1].end - 1), ctx, style, 'center');
          blocks.push({ t: 'immini', left: name === 'imminiL' ? right : left, right: name === 'imminiL' ? left : right, ratio: name === 'imminiL' ? 1 - ratio : ratio, figLeft: name === 'imminiL' });
          i += cmd.end; continue;
        }
      }
      if (name === 'includegraphics') {
        const cmd = findCommand(s.slice(i), name, 1);
        if (cmd && !cmd.incomplete) {
          flush(); blocks.push({ t: 'fig', img: cmd.args[0].inner.trim(), opt: cmd.opt?.inner ?? '', align: align ?? 'center' });
          i += cmd.end; continue;
        }
      }
      if (name in STYLE_CMD && STYLE_CMD[name] !== null) {
        let k = j;
        if (name === 'makebox' || name === 'framebox') while (s[k] === '[') { const o = readGroup(s, k, '[', ']'); if (!o) break; k = o.end; }
        while (s[k] === ' ') k++;
        const g = readGroup(s, k);
        if (g) { inlineFrom(texToBlocks(src.slice(g.start + 1, g.end - 1), ctx, { ...style, ...STYLE_CMD[name] }, align)); i = g.end; continue; }
      }
      if (name === 'textcolor') {
        const g1 = readGroup(s, j); const g2 = g1 && readGroup(s, g1.end);
        if (g2) { inlineFrom(texToBlocks(src.slice(g2.start + 1, g2.end - 1), ctx, style, align)); i = g2.end; continue; }
      }
      if (name === 'multicolumn') {
        const g1 = readGroup(s, j); const g2 = g1 && readGroup(s, g1.end); const g3 = g2 && readGroup(s, g2.end);
        if (g3) { inlineFrom(texToBlocks(src.slice(g3.start + 1, g3.end - 1), ctx, style, align)); i = g3.end; continue; }
      }
      if (name === 'newline' || name === 'linebreak') { inl.push({ t: 'br' }); i = j; continue; }
      if (name === 'par') { flush(); i = j; continue; }
      if (DROP.has(name)) { i = j; while (s[i] === ' ') i++; continue; }
      if (name in DROP_ARG) {
        let k = j;
        if (s[k] === '*') k++;
        if (s[k] === '[') { const o = readGroup(s, k, '[', ']'); if (o) k = o.end; }
        for (let n = 0; n < DROP_ARG[name]; n++) { while (s[k] === ' ') k++; const g = readGroup(s, k); if (!g) break; k = g.end; }
        if (name === 'hspace') addText(' ');
        i = k; continue;
      }
      if (TEXT_SYM[name] !== undefined) { addText(TEXT_SYM[name]); i = j; if (/^[A-Za-z]/.test(name)) while (s[i] === ' ' && s[i + 1] !== ' ') { i++; break; } continue; }
      if (name === 'shortans') { const g = readGroup(s, j); i = g ? g.end : j; continue; }
      ctx.unknownText.add('\\' + name);
      i = j; continue;
    }
    // Chữ thường
    let k = i + 1;
    while (k < s.length && !'$\\{}~\u0001\n-`\''.includes(s[k])) k++;
    if (k === i + 1 && s[i] === '\n') { addText(' '); i++; continue; }
    addText(src.slice(i, k));
    i = k;
  }
  flush();
  return blocks;
}

function tableBlock(env, inner, ctx, style) {
  let body = inner.trimStart();
  if (env === 'tabularx' || env === 'tabular*') { const w = readGroup(body, 0); if (w) body = body.slice(w.end).trimStart(); }
  const spec = readGroup(body, 0);
  let aligns = [];
  let border = false;
  if (spec) {
    border = spec.inner.includes('|');
    const sp = spec.inner.replace(/[@>!<]\{[^}]*\}/g, '').replace(/\*\{(\d+)\}\{([^}]*)\}/g, (_, n, x) => x.repeat(+n)).replace(/\{[^}]*\}/g, '');
    aligns = [...sp].filter((ch) => /[lcrpXmb]/.test(ch)).map((ch) => (ch === 'c' ? 'center' : ch === 'r' ? 'right' : 'left'));
    body = body.slice(spec.end);
  }
  border = border || /\\hline/.test(body);
  const rows = splitRows(body)
    .map((r) => r.replace(/\\(hline|toprule|midrule|bottomrule)\b|\\cline\{[^}]*\}/g, '').trim())
    .filter((r) => r.length)
    .map((r) => splitCells(r).map((cell) => {
      const mc = /^\s*\\multicolumn\{(\d+)\}\{([^}]*)\}/.exec(cell);
      const bs = texToBlocks(cell.trim(), ctx, style);
      return { blocks: bs, span: mc ? +mc[1] : 1, align: mc ? (mc[2].includes('c') ? 'center' : mc[2].includes('r') ? 'right' : 'left') : null };
    }));
  return { t: 'table', rows, aligns, border };
}

/**
 * Tách một câu exlite thành phần: lời dẫn (có chỗ đặt phương án), phương án, đáp số, lời giải.
 * @returns {{stem, choices: string[]|null, correct: number[], shortans, solution}}
 */
export function splitQuestion(tex) {
  let body = tex.replace(/^\s*\\begin\{ex\}(\[[^\]]*\])?/, '').replace(/\\end\{ex\}\s*$/, '');
  body = maskComments(body);
  let solution = '';
  const sol = findCommand(body, 'loigiai', 1);
  if (sol && sol.args[0]) { solution = sol.args[0].inner; body = body.slice(0, sol.start) + body.slice(sol.end); }
  let choices = null; let correct = [];
  for (const cmd of ['choiceTF', 'choice']) {
    const c = findCommand(body, cmd, 4);
    if (c && !c.incomplete) {
      choices = c.args.map((a) => a.inner.trim());
      correct = choices.map((t, k) => (/^\\True\b/.test(t) ? k : -1)).filter((k) => k >= 0);
      choices = choices.map((t) => t.replace(/^\\True\s*/, ''));
      body = body.slice(0, c.start) + '\u0001' + body.slice(c.end);
      break;
    }
  }
  let shortans = null;
  const sa = findCommand(body, 'shortans', 1);
  if (sa && sa.args[0]) { shortans = sa.args[0].inner.trim(); body = body.slice(0, sa.start) + body.slice(sa.end); }
  return { stem: body.trim(), choices, correct, shortans, solution: solution.trim() };
}
