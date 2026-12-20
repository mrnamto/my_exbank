import { useApp, go } from '../app.js';
import { api } from '../api.js';
import { useAsync, Btn, Badge, Spinner, Empty, useToast } from '../ui.jsx';

export default function Sets() {
  const { lop } = useApp();
  const toast = useToast();
  const sets = useAsync(() => api.get('/sets'), []);
  const del = async (s) => {
    if (!window.confirm(`Xoá bộ đề "${s.ten}"?`)) return;
    await api.del(`/sets/${s.id}`); toast('Đã xoá'); sets.reload();
  };
  const list = (sets.data || []).filter((s) => s.lop === lop);
  return (
    <>
      <div className="page-head">
        <div><h1>Bộ đề đã tạo · Khối {lop}</h1><p className="muted">Mỗi bộ đề gồm một hoặc nhiều mã đề tạo từ cùng ma trận.</p></div>
        <Btn kind="primary" onClick={() => go('ma-tran')}>+ Tạo đề mới</Btn>
      </div>
      {sets.loading ? <Spinner /> : !list.length ? <Empty title="Chưa có bộ đề nào">Vào <a href="#/ma-tran">Ma trận đề</a> để lập ma trận và tạo đề.</Empty> : (
        <div className="card">
          <table className="tbl hover">
            <thead><tr><th>Tên bộ đề</th><th>Mã đề</th><th>Cách tạo</th><th>Cập nhật</th><th /></tr></thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} onClick={() => go(`bo-de/${s.id}`)} className="clickable">
                  <td><b>{s.ten}</b></td>
                  <td><Badge tone="blue">{s.soMaDe} mã đề</Badge></td>
                  <td>{s.cheDo === 'tron' ? 'Cùng câu, trộn' : 'Khác câu'}</td>
                  <td className="muted">{s.updatedAt?.replace('T', ' ').slice(0, 16)}</td>
                  <td className="right" onClick={(e) => e.stopPropagation()}><Btn small kind="danger-ghost" onClick={() => del(s)}>Xoá</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
