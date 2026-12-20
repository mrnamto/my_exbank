import { useApp, go } from '../app.js';
import { api } from '../api.js';
import { useAsync, Btn, Badge, TYPE_FULL, Spinner } from '../ui.jsx';

export default function Dashboard() {
  const { grade, lop, meta } = useApp();
  const s = grade.stats;
  const sets = useAsync(() => api.get('/sets'), []);
  const cat = useAsync(() => api.get(`/catalog/${lop}`), [lop]);
  const pct = s.total ? Math.round((s.approved / s.total) * 100) : 0;
  return (
    <>
      <div className="page-head">
        <div><h1>Tổng quan · Khối {lop}</h1><p className="muted">{grade.ten}</p></div>
        <div className="row"><Btn kind="primary" onClick={() => go('ma-tran')}>+ Lập ma trận & tạo đề</Btn></div>
      </div>
      {s.total === 0 && (
        <div className="alert info">Khối {lop} chưa có câu hỏi. Tải đề .tex (đúng quy ước exlite) lên ở mục <a href="#/danh-muc">Danh mục & độ phủ</a>, hoặc thêm file vào <code>data/de-nguon</code> rồi chạy <code>npm run extract</code>.</div>
      )}
      {cat.data?._from === 'repo' && /nháp/i.test(cat.data?.ten || '') && (
        <div className="alert warn">Danh mục chương/bài đang là <b>bản nháp</b>. Khi có danh mục chính thức, cập nhật ở <a href="#/danh-muc">Danh mục & độ phủ</a> rồi chạy lại gắn nhãn tự động.</div>
      )}
      <div className="stats">
        <div className="stat"><small>Câu hỏi</small><b>{s.total}</b><span>{s.exams} đề nguồn</span></div>
        <div className="stat"><small>Đã duyệt nhãn</small><b>{s.approved}</b><div className="bar"><i style={{ width: pct + '%' }} /></div><span>{pct}% ngân hàng</span></div>
        <div className="stat"><small>Chờ duyệt</small><b>{s.pending}</b><span><a href="#/ngan-hang">Mở ngân hàng để duyệt →</a></span></div>
        <div className="stat warnish"><small>Chưa gắn bài</small><b>{s.untagged}</b><span>{s.missingAnswer ? `${s.missingAnswer} câu thiếu đáp án/hình (không dùng khi tạo đề)` : 'Không có câu thiếu đáp án/hình (không dùng khi tạo đề)'}</span></div>
      </div>
      <div className="grid2">
        <section className="card">
          <h3>Câu hỏi theo loại</h3>
          <table className="tbl">
            <tbody>
              {grade.loaiCau.map((t) => (
                <tr key={t}><td>{TYPE_FULL[t]}</td><td className="num">{s.byType[t] || 0}</td>
                  <td style={{ width: '55%' }}><div className="bar"><i style={{ width: `${Math.min(100, ((s.byType[t] || 0) / Math.max(1, s.total)) * 100)}%` }} /></div></td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h3>Bộ đề gần đây</h3>
          {sets.loading ? <Spinner /> : sets.data?.length ? (
            <ul className="list">
              {sets.data.slice(0, 6).map((x) => (
                <li key={x.id}><a href={`#/bo-de/${x.id}`}>{x.ten}</a><span><Badge>Khối {x.lop}</Badge> <Badge tone="blue">{x.soMaDe} mã đề</Badge></span></li>
              ))}
            </ul>
          ) : <p className="muted">Chưa có bộ đề nào. Bắt đầu bằng việc lập ma trận.</p>}
        </section>
      </div>
      <section className="card">
        <h3>Quy trình gợi ý</h3>
        <ol className="steps">
          <li><b>Danh mục:</b> cập nhật chương/bài (file JSON) cho từng khối.</li>
          <li><b>Ngân hàng:</b> rà nhãn tự động (bài, mức; câu đúng/sai theo từng ý), sửa và duyệt.</li>
          <li><b>Ma trận:</b> nhập số câu cho từng ô Bài × Mức × Loại; lưu thành ma trận mẫu.</li>
          <li><b>Tạo đề:</b> chọn số mã đề, khoá/đổi câu, xuất .tex và PDF (có/không lời giải).</li>
        </ol>
        <p className="muted small">Duyệt nhãn: {meta.canReview ? 'bạn có quyền duyệt.' : 'cần tài khoản tổ trưởng hoặc quản trị.'}</p>
      </section>
    </>
  );
}
