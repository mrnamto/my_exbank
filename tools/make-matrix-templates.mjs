// Sinh file mẫu nhập ma trận vào thư mục mau/: mẫu trống theo danh mục từng khối
// và các ma trận mẫu trong data/ma-tran-mau (điền sẵn số câu). Chạy: npm run mau
import fs from 'node:fs';
import path from 'node:path';
import { matrixToCsv, matrixToXlsx } from '../server/src/matrixio.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'mau');
fs.mkdirSync(out, { recursive: true });
const catalog = (lop) => JSON.parse(fs.readFileSync(path.join(root, 'data/danh-muc', `lop${lop}.json`), 'utf8'));
const write = (name, cat, cells, ten) => {
  fs.writeFileSync(path.join(out, `${name}.xlsx`), matrixToXlsx(cat, cells, { ten }));
  fs.writeFileSync(path.join(out, `${name}.csv`), matrixToCsv(cat, cells, { ten }));
  console.log('mau/' + name + '.xlsx, .csv');
};
for (const lop of [10, 11, 12]) write(`mau-trong-lop${lop}`, catalog(lop), {}, `Ma trận Toán ${lop} (mẫu trống)`);
const dir = path.join(root, 'data/ma-tran-mau');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  write(`ma-tran-${path.basename(f, '.json')}`, catalog(t.lop), t.cells, t.ten);
}
