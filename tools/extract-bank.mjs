#!/usr/bin/env node
// Tách các file đề trong data/de-nguon thành ngân hàng câu hỏi data/bank/cau-hoi.json.
// Kiểm tra: số \begin{ex} = số \end{ex}; số câu mỗi phần khớp manifest; TN có đúng 1 \True;
// ĐS có 4 ý; TLN có \shortans; mọi câu có \loigiai. Có lỗi thì thoát với mã 1.
//
//   node tools/extract-bank.mjs            # tách và ghi file
//   node tools/extract-bank.mjs --check    # chỉ kiểm tra, không ghi

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseExamFile } from '../server/src/tex/parse.mjs';
import { prepareCatalog, autoTag } from '../server/src/tex/autotag.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'data/de-nguon');
const outFile = path.join(root, 'data/bank/cau-hoi.json');
const checkOnly = process.argv.includes('--check');

const manifest = JSON.parse(fs.readFileSync(path.join(srcDir, 'manifest.json'), 'utf8'));
const catalogs = {};
for (const f of fs.readdirSync(path.join(root, 'data/danh-muc'))) {
  if (!f.endsWith('.json')) continue;
  const c = JSON.parse(fs.readFileSync(path.join(root, 'data/danh-muc', f), 'utf8'));
  catalogs[c.lop] = prepareCatalog(c);
}

// Nhãn phân tích (data/bank/nhan-*.json): ghi đè nhãn từ khoá cho các câu có trong đó
const labels = {};
for (const f of fs.readdirSync(path.join(root, 'data/bank'))) {
  if (!/^nhan-.*\.json$/.test(f)) continue;
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'data/bank', f), 'utf8'));
  for (const [id, t] of Object.entries(doc.nhan ?? {})) labels[id] = { ...t, nguon: doc.nguon ?? 'phan-tich' };
}

const all = [];
const exams = [];
let errors = 0;
let totalWarn = 0;
const rows = [];
for (const d of manifest.de) {
  const file = path.join(srcDir, d.file);
  if (!fs.existsSync(file)) { console.error(`✗ ${d.id}: không thấy file ${d.file}`); errors++; continue; }
  const tex = fs.readFileSync(file, 'utf8');
  const r = parseExamFile(tex, d.id);
  const problems = [];
  if (r.rawCount.begin !== r.rawCount.end) problems.push(`begin{ex}=${r.rawCount.begin} ≠ end{ex}=${r.rawCount.end}`);
  if (r.questions.length !== r.rawCount.begin) problems.push(`tách được ${r.questions.length}/${r.rawCount.begin} câu`);
  for (const p of ['I', 'II', 'III', 'IV']) {
    const want = d.soCau?.[p] ?? 0;
    if (r.counts[p] !== want) problems.push(`Phần ${p}: ${r.counts[p]} câu, manifest ghi ${want}`);
  }
  const warns = [];
  for (const q of r.questions) {
    for (const pr of q.problems) problems.push(`${q.id}: ${pr}`);
    for (const w of q.warnings) warns.push(`${q.id}: ${w}`);
    if (q.type === 'DS' && q.choices?.length !== 4) problems.push(`${q.id}: ĐS không đủ 4 ý`);
    for (const img of q.images) {
      if (!fs.existsSync(path.join(root, 'data', img + '.jpg')) && !fs.existsSync(path.join(root, 'data', img + '.png')) && !fs.existsSync(path.join(root, 'data', img))) {
        problems.push(`${q.id}: thiếu ảnh ${img}`);
      }
    }
  }
  const total = r.questions.length;
  rows.push(`${problems.length ? '✗' : '✓'} ${d.id.padEnd(10)} I=${r.counts.I} II=${r.counts.II} III=${r.counts.III} IV=${r.counts.IV}  tổng ${total}`);
  for (const p of problems) rows.push(`    - LỖI ${p}`);
  if (warns.length) {
    const missing = r.questions.filter((q) => q.thieuDapAn).length;
    rows.push(`    ! cảnh báo: ${warns.length} (${missing} câu thiếu đáp án hoặc hình, sẽ không được dùng khi tạo đề cho tới khi bổ sung)`);
    if (process.argv.includes('--verbose')) for (const w of warns) rows.push(`      · ${w}`);
  }
  totalWarn += warns.length;
  errors += problems.length;

  const lessons = catalogs[d.lop] ?? [];
  exams.push({ id: d.id, lop: d.lop, ten: d.ten, nguon: r.source, file: d.file, soCau: r.counts });
  for (const q of r.questions) {
    const lb = labels[q.id];
    const tag = lb
      ? { bai: lb.bai, muc: lb.muc, items: lb.items ?? null, source: 'phantich', doTinCay: lb.doTinCay ?? null, canDuyet: !!lb.canDuyet, ghiChu: lb.ghiChu ?? null }
      : autoTag(q, lessons, r.counts[q.part]);
    const { problems: _p, warnings, qTex: _q, stemTex: _s, ...rest } = q;
    all.push({ ...rest, canhBao: warnings, lop: d.lop, tag });
  }
}

console.log(rows.join('\n'));
const byType = all.reduce((a, q) => ((a[q.type] = (a[q.type] || 0) + 1), a), {});
const untagged = all.filter((q) => !q.tag.bai).length;
console.log(`\nTổng: ${exams.length} đề, ${all.length} câu`, byType, `| nhãn phân tích: ${all.filter((q) => q.tag.source === 'phantich').length} (cần duyệt ${all.filter((q) => q.tag.canDuyet).length}) | chưa gắn được bài: ${untagged} | thiếu đáp án: ${all.filter((q) => q.thieuDapAn).length} | cảnh báo: ${totalWarn}`);

if (errors) {
  console.error(`\n${errors} lỗi. Không ghi file.`);
  process.exit(1);
}
if (!checkOnly) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ taoLuc: new Date().toISOString(), de: exams, cauHoi: all }, null, 1));
  console.log(`Đã ghi ${path.relative(root, outFile)}`);
}
