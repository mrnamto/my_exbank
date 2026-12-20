// Kiểm thử cốt lõi: tách câu, trộn phương án, tạo đề đúng ma trận, xuất tex.
// Chạy: npm test (dùng CSDL tạm, không đụng var/emb.sqlite)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.VAR_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'emb-test-'));
const { parseExamFile, permuteChoices, answerOf } = await import('../src/tex/parse.mjs');
const { importRepoBank } = await import('../src/bank.mjs');
const { db } = await import('../src/db.mjs');
const { createUser } = await import('../src/auth.mjs');
const { generateVersions, compareWithMatrix, swapQuestion, expandVersion } = await import('../src/generate.mjs');
const { versionBody, answerKey } = await import('../src/texout.mjs');

const root = path.resolve(import.meta.dirname, '../..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'data/de-nguon/manifest.json'), 'utf8'));

test('mọi đề nguồn tách đúng số câu từng phần', () => {
  for (const d of manifest.de) {
    const r = parseExamFile(fs.readFileSync(path.join(root, 'data/de-nguon', d.file), 'utf8'), d.id);
    for (const p of ['I', 'II', 'III', 'IV']) assert.equal(r.counts[p], d.soCau[p] ?? 0, `${d.id} phần ${p}`);
    assert.equal(r.questions.length, r.rawCount.begin);
  }
});

test('trộn phương án giữ \\True đi theo phương án đúng', () => {
  const tex = '\\begin{ex}\nHỏi?\n\\choice\n{$1$}\n{\\True $2$}\n{$3$}\n{$4$}\n\\loigiai{Vì $2$.}\n\\end{ex}';
  const out = permuteChoices(tex, [3, 1, 0, 2]);
  const r = parseExamFile(`\\PhanI\n${out}`, 't');
  assert.deepEqual(r.questions[0].choices.map((c) => c.replace('\\True ', '')), ['$4$', '$2$', '$1$', '$3$']);
  assert.deepEqual(r.questions[0].correct, [1]);
});

test('tạo đề: đúng ma trận, các mã đề khác câu, đáp án khớp \\True sau khi trộn', () => {
  importRepoBank();
  const uid = createUser({ username: 'gv1', password: 'matkhau1', role: 'giaovien' });
  const pool = db.prepare("SELECT bai, muc, type, COUNT(*) n FROM questions WHERE lop = 12 AND missing_answer = 0 AND bai IS NOT NULL GROUP BY bai, muc, type HAVING n >= 6 LIMIT 6").all();
  const cells = Object.fromEntries(pool.map((r) => [`${r.bai}|${r.muc}|${r.type}`, 2]));
  const g = generateVersions({ matrix: { lop: 12, cells }, options: { soMaDe: 3, maDeDau: 101, cheDo: 'khac_cau', tronPhuongAn: true }, ownerId: uid });
  assert.equal(g.versions.length, 3);
  const all = g.versions.flatMap((v) => v.slots.map((s) => s.qid));
  assert.equal(new Set(all).size, all.length, 'không trùng câu giữa các mã đề khi ngân hàng đủ');
  const set = { lop: 12, ten: 'Kiểm thử', matrix: { cells }, options: { cheDo: 'khac_cau' }, versions: g.versions };
  for (const v of g.versions) {
    assert.ok(compareWithMatrix(12, cells, v).ok);
    const { tex } = versionBody(set, v);
    const back = parseExamFile(tex, 'x').questions;
    const key = answerKey({ ...set, versions: [v] })[0];
    const tn = back.filter((q) => q.type === 'TN').map((q) => answerOf(q));
    assert.deepEqual(tn, key.I);
  }
  // đổi câu: vẫn cùng ô, không trùng
  const v0 = g.versions[0]; const before = { ...v0.slots[0] };
  const next = swapQuestion(set, 0, before.qid);
  assert.notEqual(next, before.qid);
  assert.ok(!v0.slots.some((s) => s.qid === before.qid));
  assert.equal(expandVersion(v0).find((x) => x.qid === next).q.bai, before.bai);
});

test('chế độ "cùng câu": mọi mã đề cùng bộ câu', () => {
  const uid = db.prepare("SELECT id FROM users WHERE username = 'gv1'").get().id;
  const r = db.prepare("SELECT bai, muc, type FROM questions WHERE lop = 11 AND type = 'TN' AND bai IS NOT NULL AND missing_answer = 0 GROUP BY bai, muc HAVING COUNT(*) >= 3 LIMIT 3").all();
  const cells = Object.fromEntries(r.map((x) => [`${x.bai}|${x.muc}|${x.type}`, 2]));
  const g = generateVersions({ matrix: { lop: 11, cells }, options: { soMaDe: 4, cheDo: 'tron', tronCau: true }, ownerId: uid });
  const sets = g.versions.map((v) => v.slots.map((s) => s.qid).sort().join());
  assert.equal(new Set(sets).size, 1);
});

test('nhãn phân tích khối 12 được nạp, ma trận mẫu tạo được đề', async () => {
  const { seedMatrixTemplates, normalizeMatrix: norm } = await import('../src/generate.mjs');
  const n = db.prepare("SELECT COUNT(*) n FROM questions WHERE lop = 12 AND tag_source = 'phantich'").get().n;
  assert.equal(n, 396);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM questions WHERE tag_flag = 1').get().n > 0);
  createUser({ username: 'admin_mau', name: 'Quản trị', password: 'x12345678', role: 'admin' });
  await seedMatrixTemplates();
  const row = db.prepare("SELECT * FROM matrices WHERE lop = 12 AND shared = 1 AND ten LIKE 'Mẫu:%'").get();
  assert.ok(row, 'có ma trận mẫu');
  assert.equal((await seedMatrixTemplates()).added, 0, 'không thêm trùng');
  const m = JSON.parse(row.data);
  const g = generateVersions({ matrix: { ...norm(m), ten: row.ten }, options: { soMaDe: 4 }, ownerId: row.owner_id });
  assert.equal(g.versions.length, 4);
  for (const v of g.versions) assert.equal(v.shortages.length, 0, 'đủ câu mọi ô');
});
