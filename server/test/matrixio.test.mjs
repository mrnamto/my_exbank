// Kiểm thử nhập/xuất ma trận từ file CSV, XLSX (module thuần, không cần CSDL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { importMatrixFile, gridToMatrix, matrixToCsv, matrixToXlsx, parseCsv, readXlsx, norm } from '../src/matrixio.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const cat = (lop) => JSON.parse(fs.readFileSync(path.join(root, 'data/danh-muc', `lop${lop}.json`), 'utf8'));
const sample = JSON.parse(fs.readFileSync(path.join(root, 'data/ma-tran-mau/lop12-cuoi-hk1-2025.json'), 'utf8'));
const fixture = (f) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', f));
const msgs = (r) => r.errors.map((e) => `${e.row}: ${e.msg}`).join('\n');

test('chuẩn hoá tên: bỏ dấu, hoa thường, dấu câu, khoảng trắng', () => {
  assert.equal(norm('  Bài 1.   Tính ĐƠN điệu\u00a0và cực trị '), 'bai 1 tinh don dieu va cuc tri');
  assert.equal(norm('Chương II. Dãy số. Cấp số cộng'), 'chuong ii day so cap so cong');
});

test('xuất XLSX rồi nhập lại được đúng ma trận mẫu khối 12', () => {
  const r = importMatrixFile(matrixToXlsx(cat(12), sample.cells, { ten: sample.ten }), cat(12));
  assert.equal(r.format, 'xlsx');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cells, sample.cells);
  assert.equal(r.rows, 10);
});

test('xuất CSV (BOM, dấu ;) rồi nhập lại được đúng ma trận', () => {
  const csv = matrixToCsv(cat(12), sample.cells, { ten: sample.ten });
  assert.ok(csv.startsWith('\ufeff'));
  const r = importMatrixFile(Buffer.from(csv, 'utf8'), cat(12));
  assert.equal(r.format, 'csv');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cells, sample.cells);
});

test('đọc XLSX do LibreOffice lưu lại (sharedStrings, ô gộp)', () => {
  const r = importMatrixFile(fixture('lop12-mau-luu-bang-libreoffice.xlsx'), cat(12));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cells, sample.cells);
});

test('CSV dấu phẩy, không dấu tiếng Việt, tên bài rút gọn, không có cột Mã bài', () => {
  const csv = [
    'Chuong,Bai,Biet,,,Hieu,,,Van dung,,',
    ',,TN,DS,TLN,TN,DS,TLN,TN,DS,TLN',
    'chuong i,"bai 1. tinh don dieu va cuc tri cua ham so",2,,,1,,,,,',
    ',Bài 5,,,,,1,,,,2',
    'Chương III,Phương sai và độ lệch chuẩn,1,,,,,,,,',
    'Tổng,,3,,,1,1,,,,2',
  ].join('\n');
  const r = importMatrixFile(Buffer.from(csv), cat(12));
  assert.equal(msgs(r), '');
  assert.deepEqual(r.cells, { '12.C1.B1|B|TN': 2, '12.C1.B1|H|TN': 1, '12.C1.B5|H|DS': 1, '12.C1.B5|V|TLN': 2, '12.C3.B10|B|TN': 1 });
});

test('báo lỗi theo dòng: bài không có, số âm, chữ, số lẻ, sai chương', () => {
  const r = importMatrixFile(fixture('tu-lam-co-loi.xlsx'), cat(12));
  const m = msgs(r);
  assert.match(m, /^5: "Bài 6\. Vectơ trong không gian" không thuộc "Chương I/m);
  assert.match(m, /^5: ô C5 \(Biết · TN\): số âm/m);
  assert.match(m, /^6: không tìm thấy bài "Bài 99\. Không có"/m);
  assert.match(m, /^7: ô C7 \(Biết · TN\): "abc" không phải số$/m);
  assert.match(m, /^7: ô K7 \(Vận dụng · TLN\): "1\.5" không phải số nguyên$/m);
  // các dòng đúng vẫn được đọc (dòng 3: tên không dấu, dòng 4: "Bài 3")
  assert.equal(r.cells['12.C1.B1|B|TN'], 2);
  assert.equal(r.cells['12.C1.B1|H|TN'], 1);
  assert.equal(r.cells['12.C1.B3|B|TN'], 1);
});

test('khối 11 có cột TL; khối 12 không nhận TL', () => {
  const r11 = importMatrixFile(matrixToXlsx(cat(11), { '11.C1.B1|H|TL': 1, '11.C2.B6|V|TL': 2, '11.C1.B4|B|DS': 1 }), cat(11));
  assert.deepEqual(r11.errors, []);
  assert.deepEqual(r11.cells, { '11.C1.B1|H|TL': 1, '11.C2.B6|V|TL': 2, '11.C1.B4|B|DS': 1 });
  const csv = 'Chương;Bài;Biết;;;;\n;;TN;ĐS;TLN;TL\n;Bài 1;;;;1\n';
  const r12 = importMatrixFile(Buffer.from(csv), cat(12));
  assert.match(msgs(r12), /khối 12 không có loại TL/);
});

test('tiêu đề gộp một dòng "Biết - TN"; ô trống = 0; bài lặp được cộng dồn', () => {
  const grid = parseCsv('Bài;Biết - TN;Hiểu TN;Vận dụng - TLN\nBài 2;1;;\nBài 2;2;1;\nBài 9;;;3\n');
  const r = gridToMatrix(grid, cat(12));
  assert.equal(msgs(r), '');
  assert.deepEqual(r.cells, { '12.C1.B2|B|TN': 3, '12.C1.B2|H|TN': 1, '12.C3.B9|V|TLN': 3 });
  assert.ok(r.warnings.some((w) => /cộng dồn/.test(w.msg)));
});

test('mã bài và tên bài mâu thuẫn thì báo lỗi', () => {
  const r = gridToMatrix(parseCsv('Bài;Biết;Mã bài\n;TN;\nBài 3. Đường tiệm cận của đồ thị hàm số;1;12.C1.B1\n'), cat(12));
  assert.match(msgs(r), /mã bài 12\.C1\.B1/);
});

test('file không đúng dạng: không có cột Bài, CSV không phải UTF-8, .xls cũ', () => {
  assert.match(msgs(importMatrixFile(Buffer.from('a;b\n1;2\n'), cat(12))), /cột "Bài"/);
  assert.throws(() => importMatrixFile(Buffer.from([0x42, 0xe0, 0x69, 0x3b, 0x31, 0x0a]), cat(12)), /UTF-8/);
  assert.throws(() => importMatrixFile(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), cat(12)), /\.xls/);
  assert.throws(() => importMatrixFile(Buffer.from('PK\u0003\u0004rac'), cat(12)), /hỏng/);
});

test('CSV UTF-16 (Excel "Unicode text", tab)', () => {
  const text = 'Bài\tBiết\n\tTN\nBài 4\t2\n';
  const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  assert.deepEqual(importMatrixFile(buf, cat(12)).cells, { '12.C1.B4|B|TN': 2 });
});

test('file mẫu trong thư mục mau/ khớp danh mục hiện tại', () => {
  const dir = path.join(root, 'mau');
  for (const f of fs.readdirSync(dir)) {
    const lop = Number(f.match(/lop(\d+)/)[1]);
    const r = importMatrixFile(fs.readFileSync(path.join(dir, f)), cat(lop));
    assert.deepEqual(r.errors, [], f);
    if (f.startsWith('ma-tran-lop12-cuoi-hk1-2025')) assert.deepEqual(r.cells, sample.cells, f);
  }
  assert.ok(readXlsx(fs.readFileSync(path.join(dir, 'mau-trong-lop11.xlsx'))).length > 10);
});
