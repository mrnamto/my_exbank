import { StrictMode, useEffect, useState, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { api } from './api.js';
import { ToastProvider, Spinner, Modal, Btn, useToast } from './ui.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Bank from './pages/Bank.jsx';
import MatrixPage from './pages/Matrix.jsx';
import Sets from './pages/Sets.jsx';
import SetDetail from './pages/SetDetail.jsx';
import Catalog from './pages/Catalog.jsx';
import Users from './pages/Users.jsx';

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
  { key: 'nguoi-dung', label: 'Người dùng', ico: '◉', role: 'admin' },
];

function PasswordDialog({ onClose }) {
  const toast = useToast();
  const [f, setF] = useState({ old: '', new: '', again: '' });
  const save = async () => {
    if (f.new !== f.again) return toast('Mật khẩu nhập lại không khớp', 'err');
    try { await api.post('/auth/password', { old: f.old, new: f.new }); toast('Đã đổi mật khẩu'); onClose(); } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title="Đổi mật khẩu" onClose={onClose} footer={<><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" onClick={save}>Lưu</Btn></>}>
      <div className="form">
        <label>Mật khẩu hiện tại<input type="password" value={f.old} onChange={(e) => setF({ ...f, old: e.target.value })} /></label>
        <label>Mật khẩu mới<input type="password" value={f.new} onChange={(e) => setF({ ...f, new: e.target.value })} /></label>
        <label>Nhập lại<input type="password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} /></label>
      </div>
    </Modal>
  );
}

function Shell() {
  const [user, setUser] = useState(undefined);
  const [meta, setMeta] = useState(null);
  const [lop, setLopState] = useState(() => Number(localStorage.getItem('emb.lop')) || 12);
  const [pw, setPw] = useState(false);
  const route = useHashRoute();

  const setLop = (l) => { localStorage.setItem('emb.lop', String(l)); setLopState(l); };
  const loadMeta = useCallback(() => api.get('/meta').then(setMeta).catch(() => {}), []);
  useEffect(() => { api.get('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) loadMeta(); }, [user, loadMeta]);
  useEffect(() => { const h = () => setUser(null); window.addEventListener('emb:logout', h); return () => window.removeEventListener('emb:logout', h); }, []);

  if (user === undefined) return <div className="center-screen"><Spinner label="Đang tải…" /></div>;
  if (!user) return <Login onLogin={setUser} />;
  if (!meta) return <div className="center-screen"><Spinner label="Đang tải dữ liệu…" /></div>;

  const page = route[0];
  const grade = meta.grades.find((g) => g.lop === lop) ?? meta.grades[0];
  const ctx = { user, meta, lop, setLop, grade, reloadMeta: loadMeta, route };
  const logout = async () => { await api.post('/auth/logout'); setUser(null); };

  let content;
  switch (page) {
    case 'ngan-hang': content = <Bank key={lop} />; break;
    case 'ma-tran': content = <MatrixPage key={lop + (route[1] || '')} matrixId={route[1]} />; break;
    case 'bo-de': content = route[1] ? <SetDetail key={route[1]} id={route[1]} /> : <Sets />; break;
    case 'danh-muc': content = <Catalog key={lop} />; break;
    case 'nguoi-dung': content = user.role === 'admin' ? <Users /> : null; break;
    default: content = <Dashboard />;
  }

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <aside className="side">
          <div className="brand"><span className="logo">Σ</span><div><b>Ngân hàng đề Toán</b><small>Tạo đề theo ma trận</small></div></div>
          <nav>
            {NAV.filter((n) => !n.role || n.role === user.role).map((n) => (
              <a key={n.key} href={`#/${n.key}`} className={page === n.key || (page === 'tong-quan' && n.key === 'tong-quan') ? 'on' : ''}>
                <span className="ico">{n.ico}</span>{n.label}
              </a>
            ))}
          </nav>
          <div className="side-foot">
            <div className="me"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><b>{user.name}</b><small>{{ admin: 'Quản trị', totruong: 'Tổ trưởng', giaovien: 'Giáo viên' }[user.role]}</small></div></div>
            <div className="side-links"><button onClick={() => setPw(true)}>Đổi mật khẩu</button><button onClick={logout}>Đăng xuất</button></div>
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
      {pw && <PasswordDialog onClose={() => setPw(false)} />}
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><ToastProvider><Shell /></ToastProvider></StrictMode>);
