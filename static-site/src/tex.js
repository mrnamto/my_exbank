// Chuyển câu hỏi exlite sang HTML để xem nhanh (công thức do MathJax hiển thị).
// Hình TikZ/bảng biến thiên hiện ô giữ chỗ; bản in thật lấy từ dịch vụ biên dịch.
import { maskComments, findCommand, readGroup } from '../../server/src/tex/parse.mjs';
import { figureKey } from '../../server/src/tex/figkey.mjs';
import { BASE } from './local/store.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Tách văn bản thành các đoạn công thức $...$ và chữ thường. */
function splitMath(s) {
  const out = []; let i = 0; let buf = '';
  while (i < s.length) {
    if (s[i] === '\\' && s[i + 1] === '$') { buf += '\\$'; i += 2; continue; }
    if (s[i] === '$') {
      let j = i + 1;
      while (j < s.length && !(s[j] === '$' && s[j - 1] !== '\\')) j++;
      if (buf) out.push({ text: buf }); buf = '';
      out.push({ math: s.slice(i, j + 1) });
      i = j + 1; continue;
    }
    buf += s[i++];
  }
  if (buf) out.push({ text: buf });
  return out;
}

const SIMPLE = { textbf: 'b', textit: 'i', emph: 'em', underline: 'u', textsf: 'span', texttt: 'code', text: 'span', mbox: 'span' };

/** Lệnh chữ thường (ngoài công thức). */
function textToHtml(t) {
  let s = t;
  s = s.replace(/\\(?:scriptsize|footnotesize|small|tiny|normalsize|large|Large|centering|noindent|medskip|smallskip|bigskip|hfill|newline)\b\s*/g, (m) => (/newline/.test(m) ? '\n<br>' : ''));
  s = s.replace(/\\(?:vspace|hspace)\*?\{[^}]*\}/g, ' ');
  s = s.replace(/\\setcounter\{[^}]*\}\{[^}]*\}/g, '');
  s = s.replace(/(^|[^\\])[{}]+/g, '$1').replace(/^[{}]+/, '');
  if (/^\\[A-Za-z]+$/.test(s.trim())) return ' ';
  s = esc(s);
  s = s.replace(/\\\\(\[[^\]]*\])?/g, '<br>');
  s = s.replace(/\\(%|&amp;|#|_|\{|\})/g, (_, c) => (c === '&amp;' ? '&amp;' : c));
  s = s.replace(/~/g, '&nbsp;').replace(/\\,|\\;|\\quad|\\qquad|\\ /g, ' ');
  s = s.replace(/\\ldots|\\dots/g, '…');
  s = s.replace(/``|''/g, '"');
  s = s.replace(/\n\s*\n/g, '<br><br>');
  return s;
}

/** Thay các lệnh có đối số {..} bằng thẻ HTML (đệ quy, giữ công thức). */
function convert(src, ctx) {
  let out = ''; let i = 0;
  const s = src;
  while (i < s.length) {
    // Công thức
    if (s[i] === '$') {
      let j = i + 1;
      while (j < s.length && !(s[j] === '$' && s[j - 1] !== '\\')) j++;
      out += esc(s.slice(i, j + 1)); i = j + 1; continue;
    }
    if (s[i] === '\u0001') { out += ctx.choicesHtml || ''; i++; continue; }
    if (s[i] === '\\') {
      const m = /^\\([A-Za-z]+)\*?/.exec(s.slice(i));
      if (m) {
        const name = m[1];
        // Môi trường
        if (name === 'begin') {
          const g = readGroup(s, i + m[0].length);
          const env = g?.inner;
          const endTag = `\\end{${env}}`;
          const endPos = env ? findEnd(s, g.end, env) : -1;
          if (env && endPos >= 0) {
            const inner = s.slice(g.end, endPos);
            out += envToHtml(env, inner, ctx);
            i = endPos + endTag.length; continue;
          }
        }
        if (name === 'immini' || name === 'imminiL') {
          const c = findCommand(s.slice(i), name, 2);
          if (c && !c.incomplete) {
            const a = convert(c.args[0].inner, ctx); const b = convert(c.args[1].inner, ctx);
            out += `<div class="tx-immini${name === 'imminiL' ? ' left' : ''}"><div class="tx-immini-text">${a}</div><div class="tx-immini-fig">${b}</div></div>`;
            i += c.end; continue;
          }
        }
        if (name === 'includegraphics') {
          const c = findCommand(s.slice(i), name, 1);
          if (c && !c.incomplete) { out += `<div class="tx-fig">Ảnh: ${esc(c.args[0].inner)}</div>`; i += c.end; continue; }
        }
        if (SIMPLE[name]) {
          const g = readGroup(s, i + m[0].length);
          if (g) { const tag = SIMPLE[name]; out += `<${tag}>${convert(g.inner, ctx)}</${tag}>`; i = g.end; continue; }
        }
        if (name === 'True') { i += m[0].length; continue; }
        if (name === 'textcolor' || name === 'color') {
          const g1 = readGroup(s, i + m[0].length);
          const g2 = g1 && name === 'textcolor' ? readGroup(s, g1.end) : null;
          if (g2) { out += convert(g2.inner, ctx); i = g2.end; continue; }
          if (g1) { i = g1.end; continue; }
        }
      }
      // Lệnh khác: để nguyên dạng chữ (sẽ qua textToHtml)
    }
    // Đoạn chữ tới ký tự đặc biệt tiếp theo
    let j = i + 1;
    while (j < s.length && s[j] !== '$' && s[j] !== '\\' && s[j] !== '\u0001') j++;
    if (s[i] === '\\') {
      const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
      j = i + (m ? m[0].length : 1);
    }
    out += textToHtml(s.slice(i, j));
    i = j;
  }
  return out;
}

function findEnd(s, from, env) {
  const open = `\\begin{${env}}`; const close = `\\end{${env}}`;
  let depth = 1; let i = from;
  while (i < s.length) {
    const o = s.indexOf(open, i); const c = s.indexOf(close, i);
    if (c < 0) return -1;
    if (o >= 0 && o < c) { depth++; i = o + open.length; continue; }
    depth--; if (depth === 0) return c; i = c + close.length;
  }
  return -1;
}

function envToHtml(env, inner, ctx) {
  if (env === 'tikzpicture') {
    // Ảnh SVG dịch sẵn (tools/render-figures.mjs); chưa có thì hiện ô giữ chỗ
    const kind = /\\tkzTab/.test(inner) ? 'Bảng biến thiên / xét dấu' : 'Hình vẽ TikZ';
    const key = figureKey(`\\begin{tikzpicture}${inner}\\end{tikzpicture}`);
    return `<img class="tx-tikz" src="${BASE}data/hinh-tikz/${key}.svg" alt="${kind}" onerror="this.outerHTML='<span class=&quot;tx-fig&quot;>${kind} (chưa dịch sẵn)</span>'">`;
  }
  if (env === 'center') return `<div class="tx-center">${convert(inner, ctx)}</div>`;
  if (env === 'itemize' || env === 'enumerate') {
    const items = inner.split(/\\item\b/).slice(1).map((x) => `<li>${convert(x, ctx)}</li>`).join('');
    return env === 'itemize' ? `<ul>${items}</ul>` : `<ol>${items}</ol>`;
  }
  if (env === 'tabular' || env === 'tabularx' || env === 'array') {
    let body = inner;
    const g = readGroup(body, body.search(/\S/));
    if (g) body = body.slice(g.end);
    if (env === 'tabularx') { const g2 = readGroup(body, body.search(/\S/)); if (g2) body = body.slice(g2.end); }
    const rows = body.replace(/\\hline|\\cline\{[^}]*\}/g, '').split(/\\\\/).map((r) => r.trim()).filter(Boolean);
    return `<table class="tx-table">${rows.map((r) => `<tr>${splitCells(r).map((c) => `<td>${convert(c.replace(/\\multicolumn\{\d+\}\{[^}]*\}/g, ''), ctx)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  if (env === 'align' || env === 'align*' || env === 'cases' || env === 'aligned') return esc(`$\\begin{aligned}${inner}\\end{aligned}$`);
  return convert(inner, ctx);
}

function splitCells(row) {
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

const LET = ['A', 'B', 'C', 'D']; const let2 = ['a', 'b', 'c', 'd'];

/**
 * Phân tích câu để hiển thị.
 * @returns {{type, stemHtml, choices: string[]|null, correct: number[], shortans, solutionHtml}}
 */
export function renderQuestion(tex, { type, correctOverride } = {}) {
  let body = tex.replace(/^\s*\\begin\{ex\}/, '').replace(/\\end\{ex\}\s*$/, '');
  body = maskComments(body);
  let solution = '';
  const sol = findCommand(body, 'loigiai', 1);
  if (sol && sol.args[0]) { solution = sol.args[0].inner; body = body.slice(0, sol.start) + body.slice(sol.end); }
  let choices = null; let correct = [];
  for (const cmd of ['choiceTF', 'choice']) {
    const c = findCommand(body, cmd, 4);
    if (c && !c.incomplete) {
      choices = c.args.map((a) => a.inner.trim());
      correct = choices.map((t, i) => (/^\\True\b/.test(t) ? i : -1)).filter((i) => i >= 0);
      type ||= cmd === 'choice' ? 'TN' : 'DS';
      body = body.slice(0, c.start) + '\u0001' + body.slice(c.end);
      break;
    }
  }
  if (correctOverride) correct = correctOverride;
  let shortans = null;
  const sa = findCommand(body, 'shortans', 1);
  if (sa && sa.args[0]) { shortans = sa.args[0].inner; body = body.slice(0, sa.start) + body.slice(sa.end); type ||= 'TLN'; }
  const ctx = {};
  const choiceHtml = (choices || []).map((c) => convert(c.replace(/^\\True\s*/, ''), ctx));
  const labels = type === 'DS' ? let2.map((l) => l + ')') : LET.map((l) => l + '.');
  ctx.choicesHtml = choices
    ? `<div class="tx-choices ${type === 'DS' ? 'tf' : 'mc'} ${choiceHtml.some((h) => h.length > 60) ? 'long' : ''}">${choiceHtml.map((h, i) =>
      `<div class="tx-choice${correct.includes(i) ? ' is-true' : ''}"><span class="tx-lbl">${labels[i]}</span><span>${h}</span>${type === 'DS' ? `<span class="tx-tf">${correct.includes(i) ? 'Đ' : 'S'}</span>` : ''}</div>`).join('')}</div>`
    : '';
  let stemHtml = convert(body.trim(), ctx);
  if (choices && !body.includes('\u0001')) stemHtml += ctx.choicesHtml;
  return {
    type, choices: choiceHtml, correct, shortans,
    stemHtml,
    solutionHtml: solution ? convert(solution.trim(), {}) : '',
  };
}

/** Đặt lại MathJax cho một phần tử. */
export function typeset(el) {
  const MJ = window.MathJax;
  if (!el || !MJ?.typesetPromise) return;
  MJ.typesetClear?.([el]);
  MJ.typesetPromise([el]).catch(() => {});
}
