import { useRef, useState } from 'react';
import { useApp } from '../app.js';
import { saveFile } from '../api.js';
import { db, replacePersist, resetPersist, storageBytes, STATE_FORMAT } from '../local/store.js';
import { Btn, Modal, useToast } from '../ui.jsx';

const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function Backup() {
  const { reloadMeta } = useApp();
  const toast = useToast();
  const file = useRef(null);
  const [pending, setPending] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [, force] = useState(0);
  const p = db.p;
  const edited = Object.values(p.tags).filter((t) => t.tagSource === 'manual' || t.review === 'da_duyet').length;

  const exportJson = () => {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    saveFile(`ngan-hang-de-sao-luu-${stamp}.json`, JSON.stringify({ ...p, exportedAt: d.toISOString() }, null, 1), 'application/json');
  };
  const pick = async (f) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j?.format !== STATE_FORMAT) throw new Error('File không phải bản sao lưu của app này');
      setPending({ name: f.name, data: j });
    } catch (e) { toast(e.message.startsWith('File') ? e.message : 'File JSON không đọc được', 'err'); }
    if (file.current) file.current.value = '';
  };
  const apply = () => {
    try { replacePersist(pending.data); toast('Đã nạp bản sao lưu'); setPending(null); reloadMeta(); force((x) => x + 1); } catch (e) { toast(e.message, 'err'); }
  };
  const reset = () => { resetPersist(); window.location.hash = '#/tong-quan'; window.location.reload(); };

  return (
    <>
      <div className="page-head">
        <div><h1>Sao lưu dữ liệu</h1><p className="muted">Bản trên trình duyệt: không có tài khoản, dữ liệu của bạn nằm trong trình duyệt đang dùng.</p></div>
      </div>
      <div className="grid2">
        <section className="card">
          <h3>Dữ liệu trên trình duyệt này</h3>
          <dl className="kv">
            <dt>Ma trận đã lưu</dt><dd>{p.matrices.length}</dd>
            <dt>Bộ đề đã tạo</dt><dd>{p.sets.length}</dd>
            <dt>Câu đã sửa nhãn / duyệt</dt><dd>{edited}</dd>
            <dt>Đề .tex tự tải lên</dt><dd>{p.uploads.length}</dd>
            <dt>Danh mục đã sửa</dt><dd>{Object.keys(p.catalogs).map((l) => `khối ${l}`).join(', ') || 'không'}</dd>
            <dt>Dung lượng</dt><dd>{kb(storageBytes())} <span className="muted small">(trình duyệt cho khoảng 5 MB)</span></dd>
          </dl>
          <p className="muted small">Xoá lịch sử duyệt web, dùng chế độ ẩn danh hoặc đổi trình duyệt/máy thì không thấy dữ liệu này. Hãy xuất file sao lưu định kỳ.</p>
        </section>
        <section className="card">
          <h3>Xuất / nhập</h3>
          <p>Xuất toàn bộ dữ liệu trên thành một file <code>.json</code>; mở app ở máy khác rồi nhập lại file đó.</p>
          <div className="row">
            <Btn kind="primary" onClick={exportJson}>⬇ Xuất file sao lưu (.json)</Btn>
            <Btn onClick={() => file.current?.click()}>⬆ Nhập từ file…</Btn>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => pick(e.target.files[0])} />
          </div>
          <hr />
          <p className="muted small">Muốn bắt đầu lại từ đầu (giữ nguyên ngân hàng câu gốc):</p>
          <Btn kind="danger-ghost" onClick={() => setConfirmReset(true)}>Xoá dữ liệu trên trình duyệt này</Btn>
        </section>
      </div>
      {pending && (
        <Modal title="Nạp bản sao lưu" onClose={() => setPending(null)} footer={<><Btn onClick={() => setPending(null)}>Huỷ</Btn><Btn kind="primary" onClick={apply}>Thay dữ liệu hiện tại</Btn></>}>
          <p>File <b>{pending.name}</b>{pending.data.exportedAt ? ` (xuất lúc ${pending.data.exportedAt.slice(0, 16).replace('T', ' ')})` : ''}: {pending.data.matrices?.length ?? 0} ma trận, {pending.data.sets?.length ?? 0} bộ đề, {Object.keys(pending.data.tags || {}).length} câu có nhãn sửa, {pending.data.uploads?.length ?? 0} đề tải lên.</p>
          <div className="alert warn">Dữ liệu đang có trên trình duyệt này sẽ được thay bằng nội dung file. Xuất sao lưu trước nếu cần giữ.</div>
        </Modal>
      )}
      {confirmReset && (
        <Modal title="Xoá dữ liệu trên trình duyệt?" onClose={() => setConfirmReset(false)} footer={<><Btn onClick={() => setConfirmReset(false)}>Huỷ</Btn><Btn kind="danger" onClick={reset}>Xoá</Btn></>}>
          <p>Mọi ma trận, bộ đề, nhãn đã sửa, đề tải lên và danh mục đã sửa trên trình duyệt này sẽ bị xoá. Ngân hàng câu gốc vẫn còn.</p>
        </Modal>
      )}
    </>
  );
}
