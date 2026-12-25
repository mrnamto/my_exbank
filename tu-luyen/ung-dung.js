// Web tự luyện Toán 12: chạy hoàn toàn trên trình duyệt. Bài làm chỉ lưu trong máy của học sinh (localStorage).
{
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const trang = $('#trang'), hop = $('#hop');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const THEO_ID = new Map(CAU.map((c) => [c.id, c]));
const LOAI = { T: 'Trắc nghiệm', D: 'Đúng/sai', N: 'Trả lời ngắn' };
const PHAN = { T: 'Phần I. Trắc nghiệm nhiều lựa chọn', D: 'Phần II. Đúng/sai', N: 'Phần III. Trả lời ngắn' };
const MUC = { B: 'Nhận biết', H: 'Thông hiểu', V: 'Vận dụng' };
const DIEM = { T: 0.25, D: 1, N: 0.5 }, DIEM_DS = [0, 0.1, 0.25, 0.5, 1];
const BAI = new Map(CHUONG.flatMap((c) => c.bai).map((b) => [b.so, b]));
const DE = [...new Set(CAU.map((c) => c.de))].sort();
const NGUON = { '08': 'Cụm 05, đề 02', '09': 'Cụm 06, đề 01', 10: 'Cụm 07, đề 03', 11: 'Cụm 08, đề 01', 12: 'Cụm 08, đề 02', 13: 'Cụm 09, đề 01', 14: 'Cụm 09, đề ôn HK1', 15: 'THPT Phú Quốc', 16: 'Cụm 07, đề 01', 17: 'Cụm 07, đề 02', 18: 'Cụm 06, mã 1201' };
const PHUT = 90;
const so = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
const gio = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- lưu trên máy ----------
const KHOA = 'tu-luyen-toan-12';
let kho = { phien: {}, gap: {} };
try { const d = JSON.parse(localStorage.getItem(KHOA)); if (d?.phien && d?.gap) kho = d; } catch {}
const luu = () => { try { localStorage.setItem(KHOA, JSON.stringify(kho)); } catch {} };

// ---------- ma trận và trộn đề ----------
const doiMa = (ma) => { // "1BT1-5VN2" -> {"1BT":1,"5VN":2}
  const o = {};
  for (const x of String(ma).split('-')) { const m = /^(\d+)([BHV])([TDN])(\d+)$/.exec(x); if (m && CO[m[1] + m[2] + m[3]] && +m[4]) o[m[1] + m[2] + m[3]] = Math.min(+m[4], CO[m[1] + m[2] + m[3]].length); }
  return o;
};
const khoaO = (c) => c.bai + c.muc + c.loai;
const CO = {};
for (const c of CAU) if (!c.khongTron) (CO[khoaO(c)] ||= []).push(c);
const thuTuO = (a, b) => { const p = (k) => ['TDN'.indexOf(k.at(-1)), parseInt(k), 'BHV'.indexOf(k.at(-2))]; const x = p(a), y = p(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const raMa = (o) => Object.keys(o).filter((k) => o[k]).sort(thuTuO).map((k) => k + o[k]).join('-');
const demLoai = (o) => { const r = { T: 0, D: 0, N: 0 }; for (const k in o) r[k.at(-1)] += o[k]; return r; };
const moTa = (o) => { const d = demLoai(o); return Object.keys(d).filter((k) => d[k]).map((k) => `${d[k]} ${LOAI[k].toLowerCase()}`).join(', ') || 'chưa có câu nào'; };

function ngauNhien(hat) { // số giả ngẫu nhiên từ chuỗi: cùng mã đề thì ra cùng đề trên mọi máy
  let h = 1779033703 ^ hat.length;
  for (const c of hat) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const xao = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function tronDe(hat, ma) {
  const o = doiMa(ma), r = ngauNhien(hat), nhom = new Set(), ra = [];
  // Ô ít câu chọn trước, để tránh hai câu gần giống nhau trong cùng một đề
  for (const k of Object.keys(o).sort((a, b) => CO[a].length - CO[b].length || thuTuO(a, b))) {
    const ds = xao(CO[k], r), chon = [];
    for (const c of ds) if (chon.length < o[k] && !(c.nhom != null && nhom.has(c.nhom))) { chon.push(c); if (c.nhom != null) nhom.add(c.nhom); }
    for (const c of ds) if (chon.length < o[k] && !chon.includes(c)) chon.push(c);
    ra.push(...chon);
  }
  const muc = (c) => 'BHV'.indexOf(c.muc);
  ra.sort((a, b) => 'TDN'.indexOf(a.loai) - 'TDN'.indexOf(b.loai) || muc(a) - muc(b) || a.bai - b.bai || (a.id < b.id ? -1 : 1));
  return ra.map((c) => ({ c, hv: c.loai === 'T' && !c.giuThuTu ? xao([0, 1, 2, 3], r) : null }));
}
function hatMoi(ma) { // thử nhiều đề, lấy đề có ít câu học sinh đã gặp nhất
  let tot = null;
  for (let i = 0; i < 60; i++) {
    const hat = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
    const n = tronDe(hat, ma).reduce((s, x) => s + (kho.gap[x.c.id] || 0), 0);
    if (!tot || n < tot.n) tot = { hat, n };
  }
  return tot.hat;
}

/** Đề theo mã trên thanh địa chỉ: "de-03" hoặc "tron-<hạt>-<ma trận>". */
function layDe(id) {
  let m = /^de-(\d\d)$/.exec(id);
  if (m && DE.includes(m[1])) return { id, ten: `Đề ${m[1]}`, phu: NGUON[m[1]] || 'Đề ôn tập cuối học kì 1', cau: CAU.filter((c) => c.de === m[1]).map((c) => ({ c, hv: null })) };
  m = /^tron-([a-z0-9]+)-(.+)$/.exec(id);
  if (m) { const cau = tronDe(m[1], m[2]); if (cau.length) return { id, ten: `Đề trộn ${m[1].toUpperCase()}`, phu: moTa(doiMa(m[2])), cau, ma: m[2] }; }
  return null;
}

// ---------- chấm ----------
const soTuChu = (s) => { s = String(s ?? '').trim().replace(/[−–]/g, '-').replace(/\s/g, '').replace('.', ','); return /^[+-]?\d+(,\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN; };
const daLam = (c, t) => (c.loai === 'D' ? !!t && t.some((x) => x != null) : t != null && t !== '');
const layDu = (c, t) => (c.loai === 'D' ? !!t && [0, 1, 2, 3].every((i) => t[i] != null) : daLam(c, t));
function cham(c, t) {
  if (c.loai === 'T') return t === c.dung[0] ? DIEM.T : 0;
  if (c.loai === 'N') return soTuChu(t) === soTuChu(c.dap) ? DIEM.N : 0;
  return DIEM_DS[[0, 1, 2, 3].filter((i) => t?.[i] != null && t[i] === c.dung.includes(i)).length];
}
const lopKQ = (c, t) => { const d = cham(c, t); return d === DIEM[c.loai] ? 'dung' : d ? 'phanbo' : 'sai'; };
const tongKet = (de, p) => { let d = 0, m = 0; for (const { c } of de.cau) { d += cham(c, p.tl[c.id]); m += DIEM[c.loai]; } return Math.round(d / m * 1000) / 100; };

// ---------- hiện công thức và hình ----------
const HINH = {}, dangNap = {};
window.NAP_HINH = (de, h) => { for (const k in h) HINH[k] = URL.createObjectURL(new Blob([h[k]], { type: 'image/svg+xml' })); };
const napHinh = (de) => (dangNap[de] ||= new Promise((ok, hong) => { const s = document.createElement('script'); s.src = `du-lieu/hinh-${de}.js`; s.onload = ok; s.onerror = () => { delete dangNap[de]; s.remove(); hong(); }; document.head.append(s); }));
function hienTex(e, de) {
  for (const m of $$('.m', e)) {
    try { katex.render(m.textContent, m, { throwOnError: false, strict: false }); } catch { continue; }
    // Dấu câu ngay sau công thức đi liền với công thức, không rớt xuống dòng
    const n = m.nextSibling, d = n?.nodeType === 3 && /^[.,;:!?)]+/.exec(n.data);
    if (d) { const cuoi = $$('.katex-html > .base', m).at(-1); if (cuoi) { cuoi.insertAdjacentHTML('beforeend', `<span class="dau-cau">${esc(d[0])}</span>`); n.data = n.data.slice(d[0].length); } }
  }
  const h = $$('img[data-h]', e);
  if (h.length) napHinh(de).then(() => { for (const i of h) i.src = HINH[i.dataset.h]; }, () => { for (const i of h) i.alt = 'Không tải được hình, hãy mở lại trang khi có mạng'; });
  requestAnimationFrame(() => { for (const m of $$('.m', e)) if ($$('.base', m).some((b) => b.getBoundingClientRect().width > m.parentElement.clientWidth + 1 && m.parentElement.clientWidth)) m.classList.add('dai'); });
}

// ---------- hộp thoại ----------
function hoi(tieuDe, noiDung, nut) { // nut: [[chữ, việc, chính?]]
  hop.className = '';
  hop.innerHTML = `<h2>${esc(tieuDe)}</h2><div>${noiDung}</div><div class="hang">${nut.map((n, i) => `<button class="nut${n[2] ? ' chinh' : ''}" data-i="${i}">${esc(n[0])}</button>`).join('')}</div>`;
  hop.onclick = (e) => { if (e.target === hop) return hop.close(); const b = e.target.closest('[data-i]'); if (b) { hop.close(); nut[b.dataset.i][1]?.(); } };
  hop.showModal();
}
function saoChep(tieuDe, loiDan, chu) {
  hoi(tieuDe, `<p>${esc(loiDan)}</p><input id="chuoi" readonly aria-label="${esc(tieuDe)}">`, [['Đóng']]);
  const o = $('#chuoi'); o.value = chu; o.select();
  const b = document.createElement('button'); b.className = 'nut chinh'; b.textContent = 'Sao chép';
  b.onclick = async (e) => { e.stopPropagation(); try { await navigator.clipboard.writeText(chu); } catch { o.select(); document.execCommand('copy'); } b.textContent = 'Đã sao chép'; };
  $('.hang', hop).prepend(b);
}
const link = (id) => location.href.split('#')[0] + '#' + id;
trang.addEventListener('click', (e) => {
  const i = e.target.closest('img.tikz,img.anh'); if (!i || i.closest('button') || !i.src) return;
  hop.className = 'phong'; hop.innerHTML = '<div class="scroll"></div><div class="hang"><button class="nut">Đóng</button></div>';
  const to = new Image(); to.src = i.src; to.alt = i.alt; to.onload = () => { to.style.width = Math.max(to.naturalWidth * 1.4, 300) + 'px'; }; $('.scroll', hop).append(to);
  hop.onclick = (x) => { if (x.target === hop || x.target.closest('button')) hop.close(); }; hop.showModal();
});

// ---------- trang chủ ----------
function trangChu() {
  document.title = 'Tự luyện Toán 12';
  const tt = (id) => { const p = kho.phien[id]; return !p ? '' : p.xong ? `<span class="diem">${p.diem != null ? so(p.diem) + ' điểm' : 'Đã luyện xong'}</span>` : `<span class="dodang">Đang làm dở</span>`; };
  const tron = Object.entries(kho.phien).filter(([id]) => id.startsWith('tron-')).sort((a, b) => b[1].luc - a[1].luc).slice(0, 6).map(([id]) => layDe(id)).filter(Boolean);
  trang.innerHTML = `<header class="dau"><div class="khung dau2"><div><h1>Tự luyện Toán&nbsp;12 cuối học kì 1</h1>
    <p>Làm lại ${DE.length} đề gốc hoặc trộn đề mới. Làm xong xem ngay đáp án và lời giải. Bài làm chỉ lưu trên máy của em.</p>
    <div class="hang"><button class="nut trang" id="tronngay">Trộn đề mới</button><a class="nut vien" href="#de-goc">Chọn đề gốc</a></div></div>${HINH_DAU}</div></header>
  <section class="khung muc"><h2>Trộn đề theo ma trận</h2><p class="mo">Mỗi lần trộn ra một đề khác, ưu tiên câu em chưa gặp.</p>
    <ul class="dsmt">${MA_TRAN.map((m, i) => `<li><div><h3>${esc(m.ten)}</h3><span class="mo nho">${moTa(doiMa(m.ma))}</span></div><div class="hang"><a class="nut" href="#mt-${esc(m.ma)}">Chỉnh</a><button class="nut chinh" data-mt="${i}">Trộn đề</button></div></li>`).join('')}
    <li><div><h3>Ma trận của riêng em</h3><span class="mo nho">Tự chọn bài, mức độ và số câu</span></div><a class="nut" href="#mt-moi">Tự chỉnh ma trận</a></li></ul></section>
  ${tron.length ? `<section class="khung muc"><h2>Đề trộn gần đây</h2><p></p><ul class="dsde">${tron.map((d) => `<li><a href="#${d.id}"><b>${d.ten.slice(8)}</b><span>${d.cau.length} câu</span>${tt(d.id)}</a></li>`).join('')}</ul></section>` : ''}
  <section class="khung muc" id="dsgoc"><h2>${DE.length} đề gốc</h2><p class="mo">Mỗi đề 22 câu, 90 phút, giữ nguyên thứ tự câu và phương án.</p>
    <ul class="dsde">${DE.map((d) => `<li><a href="#de-${d}"><b>${d}</b><span>${NGUON[d] || 'Đề ôn tập cuối HK1'}</span>${tt('de-' + d)}</a></li>`).join('')}</ul></section>
  <footer class="chan"><div class="khung">Không cần đăng nhập, không gửi kết quả đi đâu. <button id="xoahet">Xoá bài làm trên máy này</button></div></footer>`;
  $('#tronngay').onclick = () => { location.hash = `tron-${hatMoi(MA_TRAN[0].ma)}-${MA_TRAN[0].ma}`; };
  for (const b of $$('[data-mt]')) b.onclick = () => { const ma = MA_TRAN[b.dataset.mt].ma; location.hash = `tron-${hatMoi(ma)}-${ma}`; };
  $('#xoahet').onclick = () => hoi('Xoá bài làm?', '<p>Điểm và bài đang làm dở trên máy này sẽ mất, không lấy lại được.</p>', [['Giữ lại'], ['Xoá', () => { kho = { phien: {}, gap: {} }; luu(); trangChu(); }, 1]]);
}
const HINH_DAU = `<svg viewBox="0 0 480 270" role="img" aria-label="Đồ thị hàm số bậc ba có điểm cực đại và cực tiểu"><g stroke="#fff" fill="none" stroke-width="2"><path d="M24 168H462M452 162l10 6-10 6M216 262V12M210 22l6-10 6 10"/></g><path d="M78 262C122 20 160 20 216 120S318 262 360 168 400 60 414 14" fill="none" stroke="#ffd3d8" stroke-width="5" stroke-linecap="round"/><g stroke="#fff" stroke-dasharray="5 6" stroke-width="1.5"><path d="M147 58V168M147 58H216M305 212V168M305 212H216"/></g><circle cx="147" cy="58" r="7" fill="#fff"/><circle cx="305" cy="212" r="7" fill="#fff"/><g fill="#fff" font-family="Be Vietnam Pro,sans-serif" font-size="16"><text x="100" y="42">cực đại</text><text x="282" y="242">cực tiểu</text><text x="450" y="194">x</text><text x="228" y="24">y</text><text x="196" y="188">O</text></g></svg>`;

const thanhTren = (ten, them = '') => `<div class="tren"><div class="khung"><a href="#" aria-label="Về trang chủ">‹ Trang chủ</a><span class="ten">${esc(ten)}</span>${them}</div></div>`;

// ---------- ma trận ----------
function trangMaTran(ma) {
  document.title = 'Chỉnh ma trận';
  const o = doiMa(ma === 'moi' ? '' : ma);
  const dong = (b) => Object.keys(CO).filter((k) => parseInt(k) === b.so).sort(thuTuO).map((k) => `<div data-o="${k}"><span>${LOAI[k.at(-1)]}, ${MUC[k.at(-2)].toLowerCase()} <span class="mo nho">(có ${CO[k].length})</span></span><span class="tang"><button data-d="-1" aria-label="Bớt một câu">−</button><output>0</output><button data-d="1" aria-label="Thêm một câu">+</button></span></div>`).join('');
  trang.innerHTML = `${thanhTren('Chỉnh ma trận')}<div class="khung muc" style="padding-bottom:110px"><h2>Chọn số câu cho từng bài</h2><p class="mo">Số trong ngoặc là số câu đang có trong ${DE.length} đề.</p>
    <div class="hang" style="margin-bottom:20px">${MA_TRAN.map((m, i) => `<button class="nut" data-mau="${i}">Lấy mẫu: ${esc(m.ten)}</button>`).join('')}<button class="nut" id="xoa">Về 0 hết</button><button class="nut" id="ma">Sao chép mã ma trận</button><button class="nut" id="gui">Gửi link ma trận</button></div>
    ${CHUONG.map((c) => `<section style="margin-top:26px"><h2 style="font-size:19px;margin-bottom:14px">${esc(c.ten)}</h2>${c.bai.map((b) => `<div class="bai"><h3>Bài ${b.so}. ${esc(b.ten)}</h3><div class="o">${dong(b)}</div></div>`).join('')}</section>`).join('')}</div>
    <div class="duoi"><div class="khung" style="align-items:center"><span id="tong" class="nho" aria-live="polite"></span><button class="nut chinh" id="tron" style="flex:none">Trộn đề</button></div></div>`;
  const ve = () => {
    for (const d of $$('[data-o]')) { const n = o[d.dataset.o] || 0; $('output', d).textContent = n; d.classList.toggle('co', n > 0); $('[data-d="-1"]', d).disabled = !n; $('[data-d="1"]', d).disabled = n >= CO[d.dataset.o].length; }
    const n = Object.values(o).reduce((a, b) => a + b, 0);
    $('#tong').innerHTML = `<b>${n} câu</b>${n ? `: ${moTa(o)}` : ''}`;
    for (const i of ['tron', 'ma', 'gui']) $('#' + i).disabled = !n;
    history.replaceState(null, '', '#mt-' + (raMa(o) || 'moi'));
  };
  for (const b of $$('.tang button')) b.onclick = () => { const k = b.closest('[data-o]').dataset.o; o[k] = Math.max(0, Math.min(CO[k].length, (o[k] || 0) + +b.dataset.d)); ve(); };
  const dat = (m) => { for (const k in o) delete o[k]; Object.assign(o, doiMa(m)); ve(); };
  for (const b of $$('[data-mau]')) b.onclick = () => dat(MA_TRAN[b.dataset.mau].ma);
  $('#xoa').onclick = () => dat('');
  $('#ma').onclick = () => saoChep('Mã ma trận', 'Dán mã này vào file ma-tran.js để ma trận hiện ở trang chủ cho mọi người.', raMa(o));
  $('#gui').onclick = () => saoChep('Link ma trận', 'Ai mở link này cũng thấy đúng ma trận trên và tự trộn đề của mình.', link('mt-' + raMa(o)));
  $('#tron').onclick = () => { const m = raMa(o); location.hash = `tron-${hatMoi(m)}-${m}`; };
  ve();
}

// ---------- mở đề ----------
let dong = null; // đồng hồ
function moDe(de) {
  document.title = de.ten;
  const p = kho.phien[de.id];
  if (p && !p.xong) return lamBai(de, p);
  if (p?.xong) return ketQua(de, p);
  const d = { T: 0, D: 0, N: 0 }; for (const { c } of de.cau) d[c.loai]++;
  trang.innerHTML = `${thanhTren(de.ten)}<div class="khung muc"><h2 style="font-size:32px">${esc(de.ten)}</h2><p class="mo">${de.ma ? '' : esc(de.phu) + '. '}${de.cau.length} câu: ${Object.keys(d).filter((k) => d[k]).map((k) => `${d[k]} ${LOAI[k].toLowerCase()}`).join(', ')}.</p>
    <div class="cach"><button data-c="luyen"><h3>Luyện từng câu</h3>Không tính giờ. Làm câu nào xem đáp án và lời giải câu đó.</button><button data-c="thi"><h3>Làm như thi thật</h3>Có đồng hồ ${PHUT} phút. Nộp bài rồi mới xem điểm, đáp án và lời giải.</button></div>
    ${de.ma ? '<div class="hang"><button class="nut" id="khac">Trộn đề khác</button><button class="nut" id="gui">Gửi link đề này</button></div>' : ''}</div>`;
  for (const b of $$('[data-c]')) b.onclick = () => {
    const p = kho.phien[de.id] = { cach: b.dataset.c, luc: Date.now(), giay: 0, tl: {}, mo: {}, o: 0 };
    for (const { c } of de.cau) kho.gap[c.id] = (kho.gap[c.id] || 0) + 1;
    donBot(); luu(); lamBai(de, p); scrollTo(0, 0);
  };
  if (de.ma) { $('#khac').onclick = () => { location.replace(link(`tron-${hatMoi(de.ma)}-${de.ma}`)); }; $('#gui').onclick = () => guiDe(de); }
}
const guiDe = (de) => saoChep('Link đề này', 'Ai mở link này cũng làm đúng đề này, cùng câu và cùng thứ tự.', link(de.id));
function donBot() { const t = Object.entries(kho.phien).filter(([id]) => id.startsWith('tron-')).sort((a, b) => b[1].luc - a[1].luc); for (const [id] of t.slice(30)) delete kho.phien[id]; }

function lamBai(de, p) {
  const thi = p.cach === 'thi', n = de.cau.length;
  const hien = (c) => p.xong || !!p.mo[c.id]; // đã được xem đáp án?
  trang.innerHTML = `${thanhTren(de.ten, `${thi && !p.xong ? '<span class="gio" id="gio" aria-label="Thời gian còn lại"></span>' : ''}${p.xong ? '<button id="kq">Kết quả</button>' : `<button id="nop">${thi ? 'Nộp bài' : 'Kết thúc'}</button>`}`)}
    <div class="khung lam"><article id="cau"></article><aside class="bang"></aside></div>
    <nav class="duoi" aria-label="Chuyển câu"><div class="khung"><button class="nut" id="truoc">Trước</button><button class="nut chimobile" id="ds"></button><button class="nut chinh" id="sau">Câu sau</button></div></nav>`;
  const lopO = (c) => (hien(c) ? (daLam(c, p.tl[c.id]) ? lopKQ(c, p.tl[c.id]) : p.xong ? 'sai' : '') : daLam(c, p.tl[c.id]) ? 'lamroi' : '');
  const bangCau = () => ['T', 'D', 'N'].map((l) => { const x = de.cau.map((q, i) => [q.c, i]).filter(([c]) => c.loai === l); return x.length ? `<div class="phan">${LOAI[l]}</div><div class="luoi">${x.map(([c, i], j) => `<button data-toi="${i}" class="${lopO(c)}" aria-label="${LOAI[l]} câu ${j + 1}"${i === p.o ? ' aria-current="true"' : ''}>${j + 1}</button>`).join('')}</div>` : ''; }).join('');
  const veBang = () => { $('.bang').innerHTML = bangCau(); $('#ds').textContent = `${p.o + 1}/${n}`; $('#ds').setAttribute('aria-label', `Câu ${p.o + 1} trên ${n}, mở danh sách câu`); $('#truoc').disabled = !p.o; $('#sau').textContent = p.o < n - 1 ? 'Câu sau' : p.xong ? 'Kết quả' : thi ? 'Nộp bài' : 'Kết thúc'; };
  const toi = (i) => { p.o = i; luu(); veCau(); veBang(); scrollTo(0, 0); };

  function veCau() {
    const { c, hv } = de.cau[p.o], t = p.tl[c.id], xem = hien(c), khoa = xem ? ' disabled' : '';
    const stt = de.cau.slice(0, p.o + 1).filter((x) => x.c.loai === c.loai).length;
    let tl = '';
    if (c.loai === 'T') {
      const ngan = c.chon.every((x) => !x.includes('<img') && x.replace(/<[^>]*>/g, '').length < 42);
      tl = `<ul class="chon${ngan ? ' ngan' : ''}">${(hv || [0, 1, 2, 3]).map((g, i) => `<li><button class="pa ${xem ? (g === c.dung[0] ? 'dung' : g === t ? 'sai' : '') : g === t ? 'dachon' : ''}" data-g="${g}" aria-pressed="${g === t}"${khoa}><i>${'ABCD'[i]}</i><span class="chu tex">${c.chon[g]}</span>${xem && g === t ? '<small>Em chọn</small>' : ''}</button></li>`).join('')}</ul>`;
    } else if (c.loai === 'D') {
      tl = `<ul class="chon">${c.chon.map((x, i) => { const d = c.dung.includes(i), a = t?.[i]; return `<li class="pa menhde ${xem && a != null ? (a === d ? 'dung' : 'sai') : ''}"><i>${'abcd'[i]}</i><span class="chu tex">${x}</span>${xem ? `<small>${d ? 'Đúng' : 'Sai'}${a == null ? ', em bỏ trống' : a === d ? '' : `, em chọn ${a ? 'đúng' : 'sai'}`}</small>` : `<span class="ds" data-y="${i}"><button data-v="1" aria-pressed="${a === true}">Đúng</button><button data-v="0" aria-pressed="${a === false}">Sai</button></span>`}</li>`; }).join('')}</ul>`;
    } else {
      const ok = xem && cham(c, t) > 0;
      tl = `<div class="nhap"><label for="dapso">Đáp số</label><input id="dapso" inputmode="text" autocomplete="off" maxlength="12" placeholder="ví dụ 1,25" value="${esc(t ?? '')}"${khoa}>${xem ? `<span class="${ok ? 'dung' : daLam(c, t) ? 'sai' : 'dapan'}">Đáp án: ${esc(c.dap)}</span>` : ''}</div><p class="mo nho" id="baoso" role="status"></p>`;
    }
    const kl = xem && daLam(c, t) ? { dung: ['dung', 'Đúng rồi.'], sai: ['sai', 'Chưa đúng.'], phanbo: ['sai', `Đúng ${[0, 1, 2, 3].filter((i) => t?.[i] === c.dung.includes(i)).length} trên 4 ý.`] }[lopKQ(c, t)] : null;
    $('#cau').innerHTML = `<div class="phan">${PHAN[c.loai]}</div><h1 class="socau">Câu ${stt}</h1><div class="tex">${c.h}</div>${tl}
      ${!thi && !xem ? `<div class="hang viec"><button class="nut chinh" id="ktra"${layDu(c, t) ? '' : ' disabled'}>Kiểm tra</button><button class="nut" id="xemda">Xem đáp án</button></div>` : ''}
      ${xem ? `${kl ? `<p class="ketluan ${kl[0]}" role="status">${kl[1]}</p>` : ''}<section class="giai"><h3>Lời giải</h3><div class="tex">${c.giai}</div></section>${de.ma ? `<p class="mo nho" style="margin-top:12px">Câu này lấy từ đề ${c.de}. Bài ${c.bai}. ${esc(BAI.get(c.bai).ten)}.</p>` : ''}` : ''}`;
    hienTex($('#cau'), c.de);
    const ghi = (v) => { p.tl[c.id] = v; luu(); veBang(); if ($('#ktra')) $('#ktra').disabled = !layDu(c, v); };
    if (xem) return;
    for (const b of $$('[data-g]')) b.onclick = () => { ghi(+b.dataset.g); for (const x of $$('[data-g]')) { x.classList.toggle('dachon', x === b); x.setAttribute('aria-pressed', x === b); } };
    for (const y of $$('[data-y]')) for (const b of $$('button', y)) b.onclick = () => { const a = (p.tl[c.id] || [null, null, null, null]).slice(); a[y.dataset.y] = b.dataset.v === '1'; ghi(a); for (const x of $$('button', y)) x.setAttribute('aria-pressed', x === b); };
    const o = $('#dapso');
    if (o) {
      const bao = () => { $('#baoso').textContent = o.value.trim() && Number.isNaN(soTuChu(o.value)) ? 'Chỉ nhập một số, ví dụ -2 hoặc 1,25.' : ''; };
      o.oninput = () => { ghi(o.value.trim()); bao(); }; o.onkeydown = (e) => { if (e.key === 'Enter') { o.blur(); if (!thi && layDu(c, p.tl[c.id])) mo(); } }; bao();
    }
    const mo = () => { p.mo[c.id] = 1; luu(); veCau(); veBang(); };
    if (!thi) { $('#ktra').onclick = mo; $('#xemda').onclick = mo; }
  }

  const nop = () => { clearInterval(dong); p.xong = 1; p.luc = Date.now(); p.diem = tongKet(de, p); if (!thi) p.diem = null; luu(); ketQua(de, p); scrollTo(0, 0); };
  const hoiNop = () => { const thieu = de.cau.filter(({ c }) => !layDu(c, p.tl[c.id]) && !p.mo[c.id]).length; hoi(thi ? 'Nộp bài?' : 'Kết thúc bài luyện?', `<p>${thieu ? `Còn ${thieu} câu chưa làm xong. ` : ''}${thi ? 'Nộp rồi thì xem được điểm và lời giải, không sửa bài được nữa.' : 'Em sẽ xem được kết quả và lời giải của cả đề.'}</p>`, [['Làm tiếp'], [thi ? 'Nộp bài' : 'Kết thúc', nop, 1]]); };
  if (p.xong) $('#kq').onclick = () => { ketQua(de, p); scrollTo(0, 0); }; else $('#nop').onclick = hoiNop;
  $('#truoc').onclick = () => toi(p.o - 1);
  $('#sau').onclick = () => (p.o < n - 1 ? toi(p.o + 1) : p.xong ? (ketQua(de, p), scrollTo(0, 0)) : hoiNop());
  $('.bang').onclick = (e) => { const b = e.target.closest('[data-toi]'); if (b) toi(+b.dataset.toi); };
  $('#ds').onclick = () => { hop.className = ''; hop.innerHTML = `<h2>Danh sách câu</h2>${bangCau()}<button class="nut">Đóng</button>`; hop.onclick = (e) => { const b = e.target.closest('button'); if (e.target === hop || b) hop.close(); if (b?.dataset.toi) toi(+b.dataset.toi); }; hop.showModal(); };
  if (thi && !p.xong) {
    const ve = () => { $('#gio').textContent = gio(Math.max(0, PHUT * 60 - p.giay)); };
    clearInterval(dong); let truoc = Date.now();
    dong = setInterval(() => { // tính theo đồng hồ thật; đóng trang thì dừng, mở lại chạy tiếp
      const g = Math.floor((Date.now() - truoc) / 1000); if (g < 1) return; truoc += g * 1000; p.giay += g; ve(); if (p.giay % 5 === 0) luu();
      if (p.giay >= PHUT * 60) { if (hop.open) hop.close(); p.giay = PHUT * 60; nop(); hoi('Hết giờ', '<p>Bài đã được nộp tự động.</p>', [['Xem kết quả', null, 1]]); }
    }, 500); ve();
  }
  veCau(); veBang();
}

function ketQua(de, p) {
  clearInterval(dong);
  const thi = p.cach === 'thi', loai = { T: [0, 0, 0], D: [0, 0, 0], N: [0, 0, 0] }, bai = {};
  for (const { c } of de.cau) { const d = cham(c, p.tl[c.id]); const l = loai[c.loai]; l[0] += d; l[1] += DIEM[c.loai]; if (d === DIEM[c.loai]) l[2]++; const b = bai[c.bai] ||= [0, 0]; b[0] += d; b[1] += DIEM[c.loai]; }
  const thanh = (ten, a, b, chu) => `<li><div><span>${esc(ten)}</span><span>${chu}</span></div><i><b style="width:${a / b * 100}%"></b></i></li>`;
  const phut = Math.max(1, Math.round(p.giay / 60));
  trang.innerHTML = `${thanhTren(de.ten)}<div class="khung"><div class="kq"><div><h2>${thi ? 'Điểm của em' : 'Kết quả luyện'}</h2><div class="diemso">${so(tongKet(de, p))}<small>/10</small></div>
      <p class="mo" style="margin:8px 0 20px">${thi ? `Làm trong ${phut} phút.` : 'Tính trên câu trả lời em đã nhập.'}</p>
      <div class="hang"><button class="nut chinh" id="xem">Xem lại từng câu</button><button class="nut" id="lai">Làm lại đề này</button>${de.ma ? '<button class="nut" id="khac">Trộn đề khác</button><button class="nut" id="gui">Gửi link đề này</button>' : ''}</div></div>
    <div><h3>Theo phần</h3><ul class="thanh">${Object.keys(loai).filter((k) => loai[k][1]).map((k) => thanh(LOAI[k], loai[k][0], loai[k][1], `${so(loai[k][0])}/${so(loai[k][1])} điểm`)).join('')}</ul></div>
    <div><h3>Theo bài, yếu nhất ở trên</h3><ul class="thanh">${Object.entries(bai).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1] || a[0] - b[0]).map(([k, b]) => thanh(`Bài ${k}. ${BAI.get(+k).ten}`, b[0], b[1], `${Math.round(b[0] / b[1] * 100)}%`)).join('')}</ul></div></div></div>`;

  $('#xem').onclick = () => { p.o = 0; lamBai(de, p); scrollTo(0, 0); };
  $('#lai').onclick = () => hoi('Làm lại đề này?', '<p>Bài làm và kết quả cũ của đề này sẽ bị xoá.</p>', [['Giữ lại'], ['Làm lại', () => { delete kho.phien[de.id]; luu(); moDe(de); scrollTo(0, 0); }, 1]]);
  if (de.ma) { $('#khac').onclick = () => { location.hash = `tron-${hatMoi(de.ma)}-${de.ma}`; }; $('#gui').onclick = () => guiDe(de); }
}

function dieuHuong() {
  clearInterval(dong); if (hop.open) hop.close(); luu();
  let id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch {}
  if (id.startsWith('mt-')) trangMaTran(id.slice(3));
  else { const de = layDe(id); if (de) moDe(de); else { trangChu(); if (id === 'de-goc') { $('#dsgoc').scrollIntoView(); return; } } }
  scrollTo(0, 0);
}
addEventListener('hashchange', dieuHuong);
addEventListener('pagehide', luu);
dieuHuong();
}
