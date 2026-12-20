#!/usr/bin/env node
// Kiểm tra xuất Word cho toàn bộ ngân hàng câu: liệt kê câu có lệnh công thức / lệnh chữ chưa đổi được,
// hình chưa dịch. Tuỳ chọn: --docx <thư mục> ghi thử file Word cho từng đề nguồn (bản có đáp án + lời giải).
//   node tools/word-check.mjs                 # báo cáo -> data/hinh-tikz/../word-check.txt
//   node tools/word-check.mjs --docx /tmp/out # kèm file .docx từng đề
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ctx } from '../static-site/src/word/tex-blocks.js';
import { prepareQuestion, buildExamDocx } from '../static-site/src/word/export.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bank = JSON.parse(fs.readFileSync(path.join(root, 'data/bank/cau-hoi.json'), 'utf8'));
const figIndex = JSON.parse(fs.readFileSync(path.join(root, 'data/hinh-tikz/index.json'), 'utf8')).hinh;
const args = process.argv.slice(2);
const docxDir = args.includes('--docx') ? args[args.indexOf('--docx') + 1] : null;

const rows = []; const tally = new Map();
let bad = 0;
for (const q of bank.cauHoi) {
  const ctx = new Ctx();
  prepareQuestion(q, ctx);
  const miss = ctx.figs.filter((k) => !figIndex[k]?.ok);
  const issues = [...ctx.unknownMath.values()].map((u) => 'CT ' + u).concat([...ctx.unknownText.values()].map((u) => 'CHỮ ' + u), miss.map((k) => 'HÌNH ' + k));
  for (const u of issues) tally.set(u, (tally.get(u) ?? 0) + 1);
  if (issues.length) { bad++; rows.push(`${q.id}\t${issues.join(', ')}`); }
}
const report = [
  `Kiểm tra xuất Word: ${bank.cauHoi.length} câu, ${bad} câu còn lệnh chưa đổi được.`,
  '', 'Theo lệnh (số câu):', ...[...tally].sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k}: ${v}`),
  '', 'Theo câu:', ...rows, '',
].join('\n');
fs.writeFileSync(path.join(root, 'data/word-check.txt'), report);
console.log(report.split('\n').slice(0, 40).join('\n'));

if (docxDir) {
  fs.mkdirSync(docxDir, { recursive: true });
  const loadFigure = async (k) => {
    const f = figIndex[k]; if (!f?.ok) return null;
    return { png: fs.readFileSync(path.join(root, 'data/hinh-tikz', k + '.png')), svg: fs.readFileSync(path.join(root, 'data/hinh-tikz', k + '.svg')), w: f.w, h: f.h };
  };
  const loadImage = async (p) => {
    for (const ext of ['', '.jpg', '.png', '.jpeg']) { const f = path.join(root, 'data', p + ext); if (fs.existsSync(f) && fs.statSync(f).isFile()) return { bytes: fs.readFileSync(f) }; }
    return null;
  };
  const byFile = new Map();
  for (const q of bank.cauHoi) { if (!byFile.has(q.file)) byFile.set(q.file, []); byFile.get(q.file).push(q); }
  for (const [file, qs] of byFile) {
    for (const mode of args.includes('--all-modes') ? ['de', 'full', 'dapan'] : ['full']) {
      const r = await buildExamDocx({ ten: file, lop: qs[0].lop, tieuDe: {}, maDe: file, questions: qs, mode, loadFigure, loadImage });
      fs.writeFileSync(path.join(docxDir, `${file}_${mode}.docx`), r.bytes);
    }
  }
  console.log(`Đã ghi ${byFile.size} file .docx vào ${docxDir}`);
}
