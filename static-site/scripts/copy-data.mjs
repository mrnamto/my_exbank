// Chép dữ liệu (ngân hàng câu, danh mục, ma trận mẫu, ảnh, gói TeX) và MathJax vào public/
// để bản tĩnh tự chứa mọi thứ, không cần máy chủ. Chạy tự động trước "vite" và "vite build".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const root = path.resolve(site, '..');
const pub = path.join(site, 'public');
const out = path.join(pub, 'data');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); };
const jsonFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []);

// Ngân hàng câu: bỏ trường không dùng để nhẹ hơn
const bank = JSON.parse(fs.readFileSync(path.join(root, 'data/bank/cau-hoi.json'), 'utf8'));
fs.writeFileSync(path.join(out, 'cau-hoi.json'), JSON.stringify(bank));

const manifest = { taoLuc: bank.taoLuc, danhMuc: [], maTranMau: [], hinh: [] };
for (const f of jsonFiles(path.join(root, 'data/danh-muc'))) { copy(path.join(root, 'data/danh-muc', f), path.join(out, 'danh-muc', f)); manifest.danhMuc.push(f); }
for (const f of jsonFiles(path.join(root, 'data/ma-tran-mau'))) { copy(path.join(root, 'data/ma-tran-mau', f), path.join(out, 'ma-tran-mau', f)); manifest.maTranMau.push(f); }
const hinh = path.join(root, 'data/hinh');
if (fs.existsSync(hinh)) for (const f of fs.readdirSync(hinh)) { copy(path.join(hinh, f), path.join(out, 'hinh', f)); manifest.hinh.push('hinh/' + f); }
// Hình TikZ / bảng biến thiên đã dịch sẵn (node tools/render-figures.mjs): SVG để xem, PNG + SVG để chèn vào Word
const tikz = path.join(root, 'data/hinh-tikz');
let soHinhTikz = 0;
if (fs.existsSync(tikz)) for (const f of fs.readdirSync(tikz)) if (/\.(svg|png)$|^index\.json$/.test(f)) { copy(path.join(tikz, f), path.join(out, 'hinh-tikz', f)); if (f.endsWith('.svg')) soHinhTikz++; }
for (const f of ['exlite.sty', 'gotat.sty', 'templates/main.tex']) copy(path.join(root, 'tex', f), path.join(out, 'tex', f));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));

// MathJax (tự phục vụ, không phụ thuộc CDN): chỉ các phần cần cho tex-svg
const nm = path.join(site, 'node_modules');
const vendor = path.join(pub, 'vendor');
fs.rmSync(vendor, { recursive: true, force: true });
for (const p of ['tex-svg.js', 'input', 'output', 'ui', 'a11y', 'adaptors', 'sre']) copy(path.join(nm, 'mathjax', p), path.join(vendor, 'mathjax', p));
for (const p of ['svg', 'svg.js', 'package.json']) copy(path.join(nm, '@mathjax/mathjax-newcm-font', p), path.join(vendor, '@mathjax/mathjax-newcm-font', p));

console.log(`Đã chép dữ liệu: ${bank.cauHoi.length} câu, ${bank.de.length} đề, ${manifest.danhMuc.length} danh mục, ${manifest.maTranMau.length} ma trận mẫu, ${manifest.hinh.length} ảnh, ${soHinhTikz} hình TikZ dịch sẵn.`);
