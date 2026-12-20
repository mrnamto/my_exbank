import './shims/polyfill.js';
import { StrictMode, useEffect, useState, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { api } from './api.js';
import { ToastProvider, Spinner } from './ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Bank from './pages/Bank.jsx';
import MatrixPage from './pages/Matrix.jsx';
import Sets from './pages/Sets.jsx';
import SetDetail from './pages/SetDetail.jsx';
import Catalog from './pages/Catalog.jsx';
import Backup from './pages/Backup.jsx';

import { AppCtx } from './app.js';

function useHashRoute() {
  const parse = () => (window.location.hash.replace(/^#\/?/, '') || 'tong-quan').split('?')[0].split('/');
  const [route, setRoute] = useState(parse);
  useEffect(() => { const h = () => setRoute(parse()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  return route;
}

const NAV = [
  { key: 'tong-quan', label: 'Tổng quan', ico: '◧' },
  { key: 'ngan-hang', label: 'Ngân hàng câu', ico: '☰' },
  { key: 'ma-tran', label: 'Ma trận đề', ico: '▦' },
  { key: 'bo-de', label: 'Bộ đề đã tạo', ico: '❏' },
  { key: 'danh-muc', label: 'Danh mục & độ phủ', ico: '⌗' },
  { key: 'sao-luu', label: 'Sao lưu dữ liệu', ico: '⇅' },
];

// Bản tĩnh không có đăng nhập: mọi người dùng có đủ quyền (sửa nhãn, duyệt, sửa danh mục, tải đề lên).
const USER = { name: 'Giáo viên', role: 'admin' };

function Shell() {
  const [meta, setMeta] = useState(null);
  const [err, setErr] = useState(null);
  const [lop, setLopState] = useState(() => Number(localStorage.getItem('emb.lop')) || 12);
  const route = useHashRoute();

  const setLop = (l) => { localStorage.setItem('emb.lop', String(l)); setLopState(l); };
  const loadMeta = useCallback(() => api.get('/meta').then((m) => { setMeta(m); setErr(null); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  if (err && !meta) {
    return (
      <div className="center-screen"><div className="alert err" style={{ maxWidth: 560 }}>
        <b>Không tải được dữ liệu ngân hàng câu.</b><br />{err}<br />
        <small>Trang cần được mở qua một địa chỉ web (GitHub Pages hoặc <code>npm run preview</code>), không mở trực tiếp file index.html.</small>
      </div></div>
    );
  }
  if (!meta) return <div className="center-screen"><Spinner label="Đang tải ngân hàng câu…" /></div>;

  const page = route[0];
  const grade = meta.grades.find((g) => g.lop === lop) ?? meta.grades[0];
  const ctx = { user: USER, meta, lop, setLop, grade, reloadMeta: loadMeta, route };

  let content;
  switch (page) {
    case 'ngan-hang': content = <Bank key={lop} />; break;
    case 'ma-tran': content = <MatrixPage key={lop + (route[1] || '')} matrixId={route[1]} />; break;
    case 'bo-de': content = route[1] ? <SetDetail key={route[1]} id={route[1]} /> : <Sets />; break;
    case 'danh-muc': content = <Catalog key={lop} />; break;
    case 'sao-luu': content = <Backup />; break;
    default: content = <Dashboard />;
  }

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <aside className="side">
          <div className="brand"><span className="logo">Σ</span><div><b>Ngân hàng đề Toán</b><small>Tạo đề theo ma trận</small></div></div>
          <nav>
            {NAV.map((n) => (
              <a key={n.key} href={`#/${n.key}`} className={page === n.key || (page === 'tong-quan' && n.key === 'tong-quan') ? 'on' : ''}>
                <span className="ico">{n.ico}</span>{n.label}
              </a>
            ))}
          </nav>
          <div className="side-foot">
            <div className="local-note">Dữ liệu bạn tạo (ma trận, bộ đề, nhãn đã sửa) lưu ngay trong trình duyệt này. <a href="#/sao-luu">Sao lưu ra file</a> để chuyển máy hoặc giữ lâu dài.</div>
          </div>
        </aside>
        <main className="main">
          <div className="topbar">
            <div className="grade-switch" role="tablist" aria-label="Khối lớp">
              {meta.grades.map((g) => (
                <button key={g.lop} className={g.lop === lop ? 'on' : ''} onClick={() => setLop(g.lop)}>
                  Khối {g.lop}<small>{g.stats.total} câu</small>
                </button>
              ))}
            </div>
          </div>
          <div className="page">{content}</div>
        </main>
      </div>
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><ToastProvider><Shell /></ToastProvider></StrictMode>);
