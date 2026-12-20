import { useState } from 'react';
import { useApp } from '../app.js';
import { api } from '../api.js';
import { useAsync, Btn, Badge, Spinner, Tabs, Modal, LEVELS, TYPES, TYPE_FULL, useToast } from '../ui.jsx';

export default function Catalog() {
  const { lop, reloadMeta } = useApp();
  const toast = useToast();
  const catalog = useAsync(() => api.get(`/catalog/${lop}`), [lop]);
  const cov = useAsync(() => api.get(`/coverage/${lop}`), [lop]);
  const exams = useAsync(() => api.get(`/exams?lop=${lop}`), [lop]);
  const [tab, setTab] = useState('phu');
  const [edit, setEdit] = useState(null);
  const [upload, setUpload] = useState(false);
  const canEdit = true;

  const save = async (retag) => {
    let obj;
    try { obj = JSON.parse(edit); } catch (e) { return toast('JSON không hợp lệ: ' + e.message, 'err'); }
    try {
      const r = await api.put(`/catalog/${lop}${retag ? '?retag=1' : ''}`, obj);
      toast(`Đã lưu danh mục${r.orphaned ? `, ${r.orphaned} câu mất nhãn bài (bài không còn)` : ''}${r.retag ? `, gắn lại ${r.retag.retagged} câu` : ''}`);
      setEdit(null); catalog.reload(); cov.reload(); reloadMeta();
    } catch (e) { toast(e.message, 'err'); }
  };
  const retag = async () => {
    if (!window.confirm('Gắn nhãn tự động lại cho các câu chưa sửa tay và chưa duyệt?')) return;
    try { const r = await api.post(`/catalog/${lop}/retag`); toast(`Đã gắn lại ${r.retagged} câu`); cov.reload(); reloadMeta(); } catch (e) { toast(e.message, 'err'); }
  };
  const restore = async () => {
    if (!window.confirm('Bỏ bản sửa trên trình duyệt, dùng lại danh mục gốc?')) return;
    try { await api.del(`/catalog/${lop}`); toast('Đã dùng lại danh mục gốc'); catalog.reload(); cov.reload(); reloadMeta(); } catch (e) { toast(e.message, 'err'); }
  };
  const removeExam = async (e) => {
    if (!window.confirm(`Xoá đề tải lên ${e.id} (${e.n} câu) khỏi trình duyệt này?`)) return;
    try { await api.del(`/exams/${encodeURIComponent(e.id)}`); toast('Đã xoá đề'); exams.reload(); cov.reload(); reloadMeta(); } catch (x) { toast(x.message, 'err'); }
  };
  const downloadJson = () => {
    const { _from, ...c } = catalog.data;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(c, null, 1)], { type: 'application/json' }));
    a.download = `lop${lop}.json`; a.click();
  };

  if (catalog.loading) return <Spinner />;
  const c = catalog.data;
  const types = c.loaiCau;
  return (
    <>
      <div className="page-head">
        <div><h1>Danh mục & độ phủ · Khối {lop}</h1><p className="muted">{c.ten} <Badge tone={c._from === 'web' ? 'green' : 'gray'}>{c._from === 'web' ? 'đã sửa trên trình duyệt này' : 'danh mục gốc (data/danh-muc)'}</Badge></p></div>
        <div className="row">
          <Btn small onClick={downloadJson}>Tải JSON</Btn>
          {c._from === 'web' && <Btn small onClick={restore}>Dùng lại danh mục gốc</Btn>}
          {canEdit && <><Btn small onClick={() => setEdit(JSON.stringify((({ _from, ...x }) => x)(c), null, 1))}>Sửa danh mục (JSON)</Btn>
            <Btn small onClick={retag}>Gắn nhãn tự động lại</Btn>
            <Btn small kind="primary" onClick={() => setUpload(true)}>Tải đề .tex lên</Btn></>}
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'phu', label: 'Độ phủ bài' }, { value: 'cay', label: 'Cây danh mục' }, { value: 'de', label: `Đề nguồn (${exams.data?.length ?? 0})` }]} />

      {tab === 'phu' && (cov.loading ? <Spinner /> : (
        <div className="card matrix-wrap">
          <p className="muted small">Số câu có thể dùng (đủ đáp án) theo bài chính × mức × loại. Cột "Ý ĐS" đếm từng ý a–d của câu đúng/sai theo nhãn riêng của ý. Ô trống tô nhạt là chưa có câu.</p>
          <table className="matrix coverage">
            <thead>
              <tr><th rowSpan={2} className="bai">Bài</th>{Object.keys(LEVELS).map((lv) => <th key={lv} colSpan={types.length + 1} className={`lv lv-${lv}`}>{LEVELS[lv]}</th>)}<th rowSpan={2} className="sum">Tổng câu</th></tr>
              <tr>{Object.keys(LEVELS).map((lv) => [...types.map((t) => <th key={lv + t} className={`t lv-${lv}`}>{TYPES[t]}</th>), <th key={lv + 'i'} className={`t lv-${lv} it`} title="Số ý đúng/sai">Ý ĐS</th>])}</tr>
            </thead>
            <tbody>
              {[...c.chuong.flatMap((ch) => [{ head: ch }, ...ch.bai]), { ma: '__none', ten: 'Chưa gắn bài' }].map((b) => b.head ? (
                <tr key={b.head.ma} className="chrow"><td colSpan={2 + 4 * (types.length + 1)}>{b.head.ten}</td></tr>
              ) : (() => {
                let sum = 0;
                const tds = Object.keys(LEVELS).flatMap((lv) => [...types.map((t) => {
                  const n = cov.data.cells[`${b.ma}|${lv}|${t}`] || 0; sum += n;
                  return <td key={lv + t} className={`num lv-${lv}${n ? '' : ' zero'}`}>{n || ''}</td>;
                }), <td key={lv + 'i'} className={`num it lv-${lv}`}>{cov.data.dsItems[`${b.ma}|${lv}`] || ''}</td>]);
                if (b.ma === '__none' && !sum) return null;
                return <tr key={b.ma} className={b.ma === '__none' ? 'none-row' : ''}><td className="bai">{b.ten}</td>{tds}<td className="sum">{sum}</td></tr>;
              })())}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'cay' && (
        <div className="card">
          <p className="muted small">Loại câu dùng trong ma trận: {types.map((t) => TYPE_FULL[t]).join(', ')}. Cấu trúc chuẩn: {Object.entries(c.cauTruc || {}).map(([k, v]) => `${TYPES[k]} ${v}`).join(' · ') || 'chưa đặt'}.</p>
          {c.chuong.map((ch) => (
            <div key={ch.ma} className="tree-ch">
              <h4><code>{ch.ma}</code> {ch.ten}</h4>
              <ul>{ch.bai.map((b) => <li key={b.ma}><code>{b.ma}</code> {b.ten} {b.tukhoa?.length ? <span className="muted small">· từ khoá: {b.tukhoa.slice(0, 5).join(', ')}{b.tukhoa.length > 5 ? '…' : ''}</span> : null}</li>)}</ul>
            </div>
          ))}
        </div>
      )}

      {tab === 'de' && (
        <div className="card">
          {exams.loading ? <Spinner /> : (
            <table className="tbl">
              <thead><tr><th>Mã</th><th>Nguồn</th><th className="num">I</th><th className="num">II</th><th className="num">III</th><th className="num">IV</th><th>Gốc</th><th /></tr></thead>
              <tbody>{exams.data.map((e) => (
                <tr key={e.id}><td><a href="#/ngan-hang" onClick={() => sessionStorage.setItem('emb.exam', e.id)}><code>{e.id}</code></a></td><td className="small">{e.nguon || e.ten}</td>
                  {['I', 'II', 'III', 'IV'].map((p) => <td key={p} className="num">{e.soCau?.[p] || ''}</td>)}<td><Badge tone={e.origin === 'upload' ? 'blue' : 'gray'}>{e.origin === 'upload' ? 'tải lên' : 'gốc'}</Badge></td>
                  <td>{e.origin === 'upload' && <Btn small kind="danger-ghost" onClick={() => removeExam(e)}>Xoá</Btn>}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {edit != null && (
        <Modal wide title={`Sửa danh mục khối ${lop}`} onClose={() => setEdit(null)}
          footer={<><Btn onClick={() => setEdit(null)}>Huỷ</Btn><Btn onClick={() => save(false)}>Lưu</Btn><Btn kind="primary" onClick={() => save(true)}>Lưu & gắn nhãn tự động lại</Btn></>}>
          <p className="muted small">Cấu trúc: <code>{'{ lop, ten, loaiCau: ["TN","DS","TLN","TL"], cauTruc: {TN:12,...}, chuong: [{ ma, ten, bai: [{ ma, ten, tukhoa: [...], tukhoaPhu: [...] }] }] }'}</code>. Mã bài phải duy nhất; câu đang gắn mã bài bị xoá sẽ về "chưa gắn bài".</p>
          <textarea className="code-edit" spellCheck={false} value={edit} onChange={(e) => setEdit(e.target.value)} />
        </Modal>
      )}
      {upload && <UploadDialog lop={lop} onClose={() => setUpload(false)} onDone={() => { setUpload(false); exams.reload(); cov.reload(); reloadMeta(); }} />}
    </>
  );
}

function UploadDialog({ lop, onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [ten, setTen] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const r = await api.upload(`/exams/upload?lop=${lop}&ten=${encodeURIComponent(ten || file.name)}`, text);
      setRes(r); toast(`Đã thêm ${Object.values(r.counts).reduce((a, b) => a + b, 0)} câu`);
    } catch (e) { setRes({ error: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Tải đề .tex lên · khối ${lop}`} onClose={res && !res.error ? onDone : onClose}
      footer={res && !res.error ? <Btn kind="primary" onClick={onDone}>Xong</Btn> : <><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" disabled={!file || busy} onClick={send}>{busy ? 'Đang tách…' : 'Tách câu'}</Btn></>}>
      <p className="muted small">File thân đề đúng quy ước exlite: <code>\PhanI … \begin{'{ex}'} … \choice … \loigiai{'{…}'} \end{'{ex}'}</code>. Câu được gắn nhãn tự động, ở trạng thái chờ duyệt, và chỉ lưu trên trình duyệt này (nhớ sao lưu). Hình dùng <code>\\includegraphics</code> không có sẵn sẽ phải tự thêm khi biên dịch.</p>
      <div className="form">
        <label>File .tex<input type="file" accept=".tex,text/plain" onChange={(e) => setFile(e.target.files[0])} /></label>
        <label>Tên đề<input value={ten} onChange={(e) => setTen(e.target.value)} placeholder="vd: Đề KT giữa kì 1 - Toán 10 - Cụm 01" /></label>
      </div>
      {res?.error && <div className="alert err"><pre>{res.error}</pre></div>}
      {res && !res.error && <div className="alert info">Đã thêm đề <code>{res.id}</code>: I={res.counts.I}, II={res.counts.II}, III={res.counts.III}, IV={res.counts.IV}.{res.warnings.length ? <> Cảnh báo: {res.warnings.slice(0, 5).join('; ')}{res.warnings.length > 5 ? '…' : ''}</> : ''}</div>}
    </Modal>
  );
}
