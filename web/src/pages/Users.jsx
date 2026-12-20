import { useState } from 'react';
import { useApp } from '../app.js';
import { api } from '../api.js';
import { useAsync, Btn, Badge, Spinner, Modal, useToast } from '../ui.jsx';

export default function Users() {
  const { user } = useApp();
  const toast = useToast();
  const u = useAsync(() => api.get('/users'), []);
  const [form, setForm] = useState(null);

  const save = async () => {
    try {
      if (form.id) await api.patch(`/users/${form.id}`, { name: form.name, role: form.role, ...(form.password ? { password: form.password } : {}) });
      else await api.post('/users', form);
      toast('Đã lưu'); setForm(null); u.reload();
    } catch (e) { toast(e.message, 'err'); }
  };
  const toggle = async (x) => { try { await api.patch(`/users/${x.id}`, { active: !x.active }); u.reload(); } catch (e) { toast(e.message, 'err'); } };

  if (u.loading) return <Spinner />;
  const roles = u.data.roles;
  return (
    <>
      <div className="page-head">
        <div><h1>Người dùng</h1><p className="muted">Giáo viên: tạo ma trận, bộ đề, sửa nhãn. Tổ trưởng: thêm quyền duyệt nhãn, sửa danh mục, tải đề lên. Quản trị: toàn quyền.</p></div>
        <Btn kind="primary" onClick={() => setForm({ username: '', name: '', password: '', role: 'giaovien' })}>+ Thêm người dùng</Btn>
      </div>
      <div className="card">
        <table className="tbl">
          <thead><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>{u.data.users.map((x) => (
            <tr key={x.id}>
              <td><code>{x.username}</code></td><td>{x.name}</td><td>{roles[x.role]}</td>
              <td>{x.active ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="red">Đã khoá</Badge>}</td>
              <td className="right">
                <Btn small onClick={() => setForm({ ...x, password: '' })}>Sửa</Btn>{' '}
                {x.id !== user.id && <Btn small kind="danger-ghost" onClick={() => toggle(x)}>{x.active ? 'Khoá' : 'Mở khoá'}</Btn>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? `Sửa ${form.username}` : 'Thêm người dùng'} onClose={() => setForm(null)} footer={<><Btn onClick={() => setForm(null)}>Huỷ</Btn><Btn kind="primary" onClick={save}>Lưu</Btn></>}>
          <div className="form">
            {!form.id && <label>Tên đăng nhập<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>}
            <label>Họ tên<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Vai trò<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>{form.id ? 'Đặt lại mật khẩu (để trống nếu giữ nguyên)' : 'Mật khẩu'}<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          </div>
        </Modal>
      )}
    </>
  );
}
