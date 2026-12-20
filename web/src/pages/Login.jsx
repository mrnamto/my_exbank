import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api.post('/auth/login', f); onLogin(r.user); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <div className="login-art">
        <div className="login-art-inner">
          <span className="logo big">Σ</span>
          <h1>Ngân hàng đề Toán</h1>
          <p>Gắn nhãn câu hỏi theo chương, bài, mức độ. Lập ma trận, tạo nhiều mã đề, xuất TeX và PDF đúng mẫu của tổ.</p>
          <ul><li>Ma trận Biết · Hiểu · Vận dụng theo TN, ĐS, TLN, TL</li><li>Khoá, đổi câu, trộn phương án</li><li>PDF có/không lời giải, bảng đáp án</li></ul>
        </div>
      </div>
      <form className="login-form" onSubmit={submit}>
        <h2>Đăng nhập</h2>
        <label>Tên đăng nhập<input autoFocus autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
        <label>Mật khẩu<input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <div className="alert err">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        <p className="muted small">Chưa có tài khoản? Nhờ quản trị tạo trong mục Người dùng.</p>
      </form>
    </div>
  );
}
