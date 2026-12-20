#!/usr/bin/env node
// Dịch sẵn mọi hình TikZ / bảng biến thiên (tkz-tab) trong ngân hàng câu thành SVG + PNG,
// để bản trên trình duyệt hiện hình thật và chèn được hình vào file Word.
// Chạy một lần sau khi ngân hàng thay đổi (cần TeX Live: pdflatex, pdftocairo, pdfinfo).
//
//   node tools/render-figures.mjs            # chỉ dịch hình mới (đã có thì bỏ qua)
//   node tools/render-figures.mjs --all      # dịch lại tất cả
//   node tools/render-figures.mjs --only tzabc123,tz...   # dịch lại vài hình
//
// Kết quả: data/hinh-tikz/<khoá>.svg, <khoá>.png, index.json (kích thước, câu dùng hình),
//          loi.txt (hình dịch lỗi hoặc quá khổ, cần sửa tay trong file đề rồi chạy lại).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { figureKey, findTikz } from '../server/src/tex/figkey.mjs';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'data/hinh-tikz');
const args = process.argv.slice(2);
const all = args.includes('--all');
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
const DPI = 200;              // PNG cho Word / LibreOffice
const MAX_W_CM = 17;          // rộng hơn khổ giấy A4 trừ lề thì báo

const PREAMBLE = String.raw`\documentclass[12pt,border=1.5pt]{standalone}
\usepackage[utf8]{inputenc}
\usepackage[T5]{fontenc}
\usepackage[utf8]{vietnam}
\usepackage{tgtermes}
\usepackage{amsmath,amssymb,amsfonts,mathtools,mathrsfs,esvect}
\usepackage{siunitx}\sisetup{locale=FR,output-decimal-marker={,}}
\usepackage{graphicx}
\usepackage{gotat}
\PassOptionsToPackage{dvipsnames,svgnames,table}{xcolor}
\usepackage{xcolor}
\definecolor{darkblue}{HTML}{0D3B80}\definecolor{mainblue}{HTML}{1565C0}
\definecolor{skyblue}{HTML}{64B5F6}\definecolor{lightblue}{HTML}{E3F2FD}
\usepackage{tikz}
\usetikzlibrary{calc,positioning,arrows.meta,shapes.geometric,backgrounds,decorations.pathmorphing,patterns,fit,angles,quotes,intersections,through,decorations.markings}
\usepackage{pgfplots}\pgfplotsset{compat=newest}
\usepackage{tkz-euclide}
\usepackage{tkz-tab}
\begin{document}
`;

fs.mkdirSync(outDir, { recursive: true });
const bank = JSON.parse(fs.readFileSync(path.join(root, 'data/bank/cau-hoi.json'), 'utf8'));
const figs = new Map();
for (const q of bank.cauHoi) {
  findTikz(q.tex).forEach((f, i) => {
    const key = figureKey(f.src);
    const e = figs.get(key) ?? { key, src: f.src, qids: [] };
    e.qids.push(`${q.id}#${i + 1}`);
    figs.set(key, e);
  });
}

const indexFile = path.join(outDir, 'index.json');
const old = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')).hinh ?? {} : {};
const todo = [...figs.values()].filter((f) => all || (only ? only.has(f.key) : !(old[f.key]?.ok && fs.existsSync(path.join(outDir, f.key + '.png')) && fs.existsSync(path.join(outDir, f.key + '.svg')))));
console.log(`${figs.size} hình trong ${bank.cauHoi.length} câu; cần dịch ${todo.length}.`);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tikz-'));
for (const f of ['gotat.sty']) fs.copyFileSync(path.join(root, 'tex', f), path.join(tmpRoot, f));

async function render(fig) {
  const dir = path.join(tmpRoot, fig.key);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(tmpRoot, 'gotat.sty'), path.join(dir, 'gotat.sty'));
  // \useasboundingbox trong đề dùng để căn chữ quanh hình; ở đây bỏ đi để khung ảnh ôm trọn nhãn (không bị cắt)
  const src = fig.src.replace(/\\useasboundingbox\b/g, '\\path');
  fs.writeFileSync(path.join(dir, 'h.tex'), PREAMBLE + src + '\n\\end{document}\n');
  try {
    await run('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', 'h.tex'], { cwd: dir, timeout: 120e3 });
  } catch (e) {
    const log = fs.existsSync(path.join(dir, 'h.log')) ? fs.readFileSync(path.join(dir, 'h.log'), 'latin1') : String(e);
    const err = log.split('\n').filter((l) => /^!|^l\.\d+/.test(l)).slice(0, 4).join(' | ');
    return { ok: false, loi: err || 'pdflatex lỗi' };
  }
  const pdf = path.join(dir, 'h.pdf');
  const info = (await run('pdfinfo', [pdf])).stdout;
  const [, w, h] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info) ?? [];
  await run('pdftocairo', ['-svg', pdf, path.join(outDir, fig.key + '.svg')]);
  await run('pdftocairo', ['-png', '-singlefile', '-r', String(DPI), pdf, path.join(outDir, fig.key)]);
  const r = { ok: true, w: +(+w).toFixed(2), h: +(+h).toFixed(2) };
  const wcm = (r.w / 72.27) * 2.54;
  if (wcm > MAX_W_CM) r.canhBao = `rộng ${wcm.toFixed(1)} cm (quá khổ giấy)`;
  if (r.w < 3 || r.h < 3) r.canhBao = 'hình gần như trống';
  return r;
}

const results = { ...old };
let done = 0;
const queue = [...todo];
const workers = Array.from({ length: Math.max(1, Math.min(4, os.cpus().length)) }, async () => {
  for (let f; (f = queue.shift());) {
    const r = await render(f);
    results[f.key] = r;
    if (++done % 10 === 0 || !r.ok) console.log(`  ${done}/${todo.length}${r.ok ? '' : `  LỖI ${f.key} (${f.qids.join(', ')}): ${r.loi}`}`);
  }
});
await Promise.all(workers);
fs.rmSync(tmpRoot, { recursive: true, force: true });

// Ghi index (chỉ giữ hình còn dùng), xoá ảnh của hình không còn trong ngân hàng
const hinh = {};
for (const f of figs.values()) hinh[f.key] = { ...results[f.key], cau: f.qids };
for (const file of fs.readdirSync(outDir)) {
  const k = file.replace(/\.(svg|png)$/, '');
  if (k !== file && !figs.has(k)) fs.rmSync(path.join(outDir, file));
}
fs.writeFileSync(indexFile, JSON.stringify({ taoLuc: new Date().toISOString(), dpi: DPI, hinh }, null, 1));
const bad = Object.entries(hinh).filter(([, v]) => !v.ok || v.canhBao);
fs.writeFileSync(path.join(outDir, 'loi.txt'), bad.length
  ? bad.map(([k, v]) => `${k}\t${v.cau.join(', ')}\t${v.ok ? 'CẢNH BÁO: ' + v.canhBao : 'LỖI: ' + v.loi}`).join('\n') + '\n'
  : 'Không có hình lỗi.\n');
const ok = Object.values(hinh).filter((v) => v.ok).length;
console.log(`Xong: ${ok}/${figs.size} hình dịch được, ${bad.length} hình lỗi/cảnh báo (xem data/hinh-tikz/loi.txt).`);
if (Object.values(hinh).some((v) => !v.ok)) process.exitCode = 1;
