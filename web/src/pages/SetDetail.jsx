import { useState } from 'react';
import { useApp, go } from '../app.js';
import { api, compileAndWait, download } from '../api.js';
import { useAsync, Btn, Badge, Spinner, Modal, QuestionView, PrintPreview, Tabs, LEVELS, TYPES, TYPE_FULL, lessonName, useToast } from '../ui.jsx';

const PART_NAMES = { TN: 'Phần I. Trắc nghiệm nhiều lựa chọn', DS: 'Phần II. Đúng/Sai', TLN: 'Phần III. Trả lời ngắn', TL: 'Phần IV. Tự luận' };

export default function SetDetail({ id }) {
  const { lop } = useApp();
  const toast = useToast();
  const set = useAsync(() => api.get(`/sets/${id}`), [id]);
  const catalog = useAsync(() => api.get(`/catalog/${set.data?.lop ?? lop}`), [set.data?.lop, lop]);
  const [vi, setVi] = useState(0);
  const [view, setView] = useState('de');
  const [showAns, setShowAns] = useState(true);
  const [showSol, setShowSol] = useState(false);
  const [pick, setPick] = useState(null);
  const [printQ, setPrintQ] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [regen, setRegen] = useState(false);
  const [title, setTitle] = useState(false);

  if (set.loading && !set.data) return <Spinner label="Đang tải bộ đề…" />;
  if (set.error) return <div className="alert err">{set.error.message}</div>;
  const s = set.data;
  const v = s.versions[vi] ?? s.versions[0];
  const tron = s.options.cheDo === 'tron';

  const act = async (fn, msg) => { try { const r = await fn(); set.setData(r); if (msg) toast(msg); } catch (e) { toast(e.message, 'err'); } };
  const lock = (it) => act(() => api.post(`/sets/${id}/versions/${vi}/lock`, { qid: it.qid, locked: !it.locked }));
  const swap = (it, replacement) => act(() => api.post(`/sets/${id}/versions/${vi}/swap`, { qid: it.qid, replacement }), 'Đã đổi câu');

  const makePdf = async (loigiai, which) => {
    const name = `${s.ten}${which === 'all' ? '' : '_' + s.versions[which].maDe}${loigiai ? '_loi_giai' : ''}.pdf`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^A-Za-z0-9_.]+/g, '_');
    setPdf({ status: 'run', label: loigiai ? 'PDF có lời giải' : 'PDF đề' });
    try {
      const j = await compileAndWait(() => api.post(`/sets/${id}/pdf`, { loigiai, v: which }), (st) => setPdf({ status: 'run', label: st.status === 'queued' ? `Đang chờ (thứ ${st.position})` : 'Đang biên dịch (khoảng 10–40 giây)…' }));
      setPdf({ status: 'done', url: `/api/compile/${j.id}/result?name=${encodeURIComponent(name)}`, name });
    } catch (e) { setPdf({ status: 'error', error: e.message }); }
  };

  let n = 0; let lastType = null;
  return (
    <>
      <div className="page-head">
        <div>
          <a href="#/bo-de" className="back">← Bộ đề</a>
          <h1>{s.ten}</h1>
          <p className="muted">Khối {s.lop} · {s.versions.length} mã đề · {tron ? 'cùng bộ câu, trộn thứ tự' : 'mỗi mã đề một bộ câu'}{s.options.tronPhuongAn ? ' · trộn phương án' : ''}</p>
        </div>
        <div className="row">
          <Btn onClick={() => setTitle(true)}>Tiêu đề in</Btn>
          <Btn onClick={() => setRegen(true)}>Tạo lại (giữ câu khoá)</Btn>
        </div>
      </div>

      <div className="export card">
        <div className="export-group"><small>PDF theo mẫu file main</small>
          <Btn kind="primary" small onClick={() => makePdf(false, 'all')}>Đề (tất cả mã)</Btn>
          <Btn kind="secondary" small onClick={() => makePdf(true, 'all')}>Có lời giải + đáp án</Btn>
          <Btn small onClick={() => makePdf(false, vi)}>Chỉ mã {v.maDe}</Btn>
        </div>
        <div className="export-group"><small>TeX (exlite)</small>
          <Btn small onClick={() => download(`/sets/${id}/tex?v=${vi}`)}>Thân đề mã {v.maDe}</Btn>
          <Btn small onClick={() => download(`/sets/${id}/tex?v=all`)}>Thân đề tất cả (.zip)</Btn>
          <Btn small onClick={() => download(`/sets/${id}/bundle?loigiai=0`)}>Trọn bộ để tự dịch (.zip)</Btn>
        </div>
        <div className="export-group"><small>Bảng</small>
          <Btn small onClick={() => download(`/sets/${id}/answers?format=csv`)}>Đáp án (.csv)</Btn>
          <Btn small onClick={() => download(`/sets/${id}/matrix.csv`)}>Đối chiếu ma trận (.csv)</Btn>
        </div>
      </div>
      {pdf && (
        <div className={`alert ${pdf.status === 'error' ? 'err' : 'info'} pdf-status`}>
          {pdf.status === 'run' && <Spinner label={pdf.label} />}
          {pdf.status === 'done' && <>✓ Đã tạo <b>{pdf.name}</b> <a className="btn small primary" href={pdf.url} target="_blank" rel="noreferrer">Mở PDF</a> <a className="btn small" href={pdf.url + '&dl=1'}>Tải về</a></>}
          {pdf.status === 'error' && <pre>{pdf.error}</pre>}
          <button className="x" onClick={() => setPdf(null)}>×</button>
        </div>
      )}

      <div className="version-tabs">
        {s.versions.map((x, i) => (
          <button key={x.maDe} className={i === vi ? 'on' : ''} onClick={() => setVi(i)}>
            Mã {x.maDe}{!x.compare.ok && <span className="dot warn" title="Lệch ma trận" />}
          </button>
        ))}
        <span className="grow" />
        <Tabs value={view} onChange={setView} tabs={[{ value: 'de', label: 'Đề' }, { value: 'doichieu', label: 'Đối chiếu ma trận' }, { value: 'dapan', label: 'Bảng đáp án' }]} />
      </div>

      {v.shortages?.length > 0 && <div className="alert warn">Mã {v.maDe} thiếu câu ở {v.shortages.length} ô (ngân hàng không đủ). Xem tab Đối chiếu ma trận.</div>}

      {view === 'de' && (
        <>
          <div className="list-head">
            <span className="muted">{v.items.length} câu · bấm 🔒 để giữ câu khi tạo lại, ⟳ để đổi ngẫu nhiên, ⇄ để chọn câu thay{tron ? ' (áp dụng cho mọi mã đề)' : ''}</span>
            <div className="row">
              <label className="switch"><input type="checkbox" checked={showAns} onChange={(e) => setShowAns(e.target.checked)} /> Đáp án</label>
              <label className="switch"><input type="checkbox" checked={showSol} onChange={(e) => setShowSol(e.target.checked)} /> Lời giải</label>
            </div>
          </div>
          <div className="exam-paper">
            {v.items.map((it) => {
              const head = it.type !== lastType ? <h3 className="part-head" key={'h' + it.type}>{PART_NAMES[it.type]}</h3> : null;
              if (it.type !== lastType) { n = 0; lastType = it.type; }
              n++;
              return (
                <div key={it.qid}>
                  {head}
                  <div className={`exam-q${it.locked ? ' locked' : ''}`}>
                    <div className="exam-q-head">
                      <span className="qno">Câu {n}</span>
                      <Badge tone={it.muc === 'B' ? 'green' : it.muc === 'H' ? 'amber' : 'red'}>{LEVELS[it.muc]}</Badge>
                      <span className="lesson">{lessonName(catalog.data, it.bai)}</span>
                      <code className="qid">{it.qid}</code>
                      {it.perm && <Badge tone="violet" title="Phương án đã được trộn">trộn PA</Badge>}
                      {it.q?.review !== 'da_duyet' && <Badge tone="gray">chưa duyệt</Badge>}
                      <span className="grow" />
                      <button className={`icon${it.locked ? ' on' : ''}`} title={it.locked ? 'Mở khoá' : 'Khoá câu'} onClick={() => lock(it)}>{it.locked ? '🔒' : '🔓'}</button>
                      <button className="icon" title="Đổi câu khác cùng bài, mức, loại" disabled={it.locked} onClick={() => swap(it)}>⟳</button>
                      <button className="icon" title="Chọn câu thay" disabled={it.locked} onClick={() => setPick(it)}>⇄</button>
                      <button className="icon" title="Xem bản in" onClick={() => setPrintQ(it.qid)}>🖨</button>
                    </div>
                    {it.missing ? <div className="alert err">Câu {it.qid} không còn trong ngân hàng</div>
                      : <QuestionView tex={it.q.tex} type={it.type} showAnswer={showAns} showSolution={showSol} />}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {view === 'doichieu' && <CompareView s={s} catalog={catalog.data} />}
      {view === 'dapan' && <AnswerView id={id} />}

      {pick && <PickDialog id={id} vi={vi} item={pick} catalog={catalog.data} onClose={() => setPick(null)} onPick={(rid) => { swap(pick, rid); setPick(null); }} />}
      {printQ && <Modal wide title={`Bản in · ${printQ}`} onClose={() => setPrintQ(null)}><PrintPreview key={printQ} qid={printQ} /></Modal>}
      {regen && <RegenDialog s={s} onClose={() => setRegen(false)} onDone={(r) => { set.setData(r); setRegen(false); toast('Đã tạo lại các câu chưa khoá'); }} />}
      {title && <TitleDialog s={s} onClose={() => setTitle(false)} onDone={(r) => { set.setData(r); setTitle(false); toast('Đã lưu tiêu đề'); }} />}
    </>
  );
}

function CompareView({ s, catalog }) {
  const rows = s.versions[0].compare.rows;
  return (
    <div className="card">
      <p className="muted">Số câu theo ma trận so với số câu thực có trong từng mã đề (theo bài chính và mức chính của câu).</p>
      <table className="tbl compare">
        <thead><tr><th>Bài</th><th>Mức</th><th>Loại</th><th className="num">Ma trận</th>{s.versions.map((v) => <th key={v.maDe} className="num">Mã {v.maDe}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.cell}>
              <td>{lessonName(catalog, r.bai)}</td><td>{LEVELS[r.muc]}</td><td>{TYPE_FULL[r.type]}</td><td className="num"><b>{r.matrix}</b></td>
              {s.versions.map((v) => { const a = v.compare.rows[i]?.actual ?? 0; return <td key={v.maDe} className={`num ${a === r.matrix ? 'ok-text' : 'bad-text'}`}>{a}</td>; })}
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={3}>Tổng</td><td className="num"><b>{rows.reduce((x, r) => x + r.matrix, 0)}</b></td>{s.versions.map((v) => <td key={v.maDe} className="num">{v.items.length}</td>)}</tr></tfoot>
      </table>
    </div>
  );
}

function AnswerView({ id }) {
  const a = useAsync(() => api.get(`/sets/${id}/answers`), [id]);
  if (a.loading) return <Spinner />;
  const max = (p) => Math.max(0, ...a.data.map((k) => k[p].length));
  const part = (p, title) => max(p) > 0 && (
    <div className="card" key={p}>
      <h3>{title}</h3>
      <div className="scroll-x">
        <table className="tbl answers">
          <thead><tr><th>Mã đề</th>{Array.from({ length: max(p) }, (_, i) => <th key={i}>{i + 1}</th>)}</tr></thead>
          <tbody>{a.data.map((k) => <tr key={k.maDe}><td><b>{k.maDe}</b></td>{k[p].map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
  return <>{part('I', 'Phần I. Trắc nghiệm')}{part('II', 'Phần II. Đúng/Sai (ý a, b, c, d)')}{part('III', 'Phần III. Trả lời ngắn')}</>;
}

function PickDialog({ id, vi, item, catalog, onClose, onPick }) {
  const c = useAsync(() => api.get(`/sets/${id}/versions/${vi}/candidates?qid=${encodeURIComponent(item.qid)}`), [item.qid]);
  const [preview, setPreview] = useState(null);
  return (
    <Modal wide title={`Chọn câu thay · ${lessonName(catalog, item.bai)} · ${LEVELS[item.muc]} · ${TYPE_FULL[item.type]}`} onClose={onClose}>
      {c.loading ? <Spinner /> : !c.data.length ? <p className="muted">Không còn câu nào khác cùng bài, mức và loại.</p> : (
        <div className="pick-grid">
          <ul className="pick-list">
            {c.data.map((q) => (
              <li key={q.id} className={preview === q.id ? 'on' : ''} onClick={() => setPreview(q.id)}>
                <code>{q.id}</code> {q.review === 'da_duyet' && <Badge tone="green">duyệt</Badge>} {q.hasFigure && <Badge tone="violet">hình</Badge>}
                <p>{q.plain}</p>
              </li>
            ))}
          </ul>
          <div className="pick-preview">
            {preview ? <><PickPreview qid={preview} /><Btn kind="primary" onClick={() => onPick(preview)}>Dùng câu này</Btn></> : <p className="muted">Chọn một câu để xem.</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}
function PickPreview({ qid }) {
  const q = useAsync(() => api.get(`/questions/${encodeURIComponent(qid)}`), [qid]);
  return q.data ? <QuestionView tex={q.data.tex} type={q.data.type} showSolution /> : <Spinner />;
}

function RegenDialog({ s, onClose, onDone }) {
  const toast = useToast();
  const [o, setO] = useState({ soMaDe: s.versions.length, tronCau: !!s.options.tronCau, tronPhuongAn: !!s.options.tronPhuongAn, chiCauDaDuyet: !!s.options.chiCauDaDuyet, uuTienCauMoi: !!s.options.uuTienCauMoi });
  const run = async () => { try { onDone(await api.post(`/sets/${s.id}/regenerate`, { options: o })); } catch (e) { toast(e.message, 'err'); } };
  const locked = s.versions.reduce((a, v) => a + v.items.filter((i) => i.locked).length, 0);
  return (
    <Modal title="Tạo lại bộ đề" onClose={onClose} footer={<><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" onClick={run}>Tạo lại</Btn></>}>
      <p>Giữ nguyên <b>{locked}</b> câu đang khoá, chọn lại các câu còn lại theo ma trận.</p>
      <div className="form">
        <label>Số mã đề<input type="number" min="1" max="24" value={o.soMaDe} onChange={(e) => setO({ ...o, soMaDe: e.target.value })} /></label>
        <label className="switch"><input type="checkbox" checked={o.tronCau} onChange={(e) => setO({ ...o, tronCau: e.target.checked })} /> Trộn thứ tự câu</label>
        <label className="switch"><input type="checkbox" checked={o.tronPhuongAn} onChange={(e) => setO({ ...o, tronPhuongAn: e.target.checked })} /> Trộn phương án</label>
        <label className="switch"><input type="checkbox" checked={o.chiCauDaDuyet} onChange={(e) => setO({ ...o, chiCauDaDuyet: e.target.checked })} /> Chỉ câu đã duyệt</label>
        <label className="switch"><input type="checkbox" checked={o.uuTienCauMoi} onChange={(e) => setO({ ...o, uuTienCauMoi: e.target.checked })} /> Ưu tiên câu chưa dùng</label>
      </div>
    </Modal>
  );
}

function TitleDialog({ s, onClose, onDone }) {
  const toast = useToast();
  const [ten, setTen] = useState(s.ten);
  const [t, setT] = useState({ tenTaiLieu: 'ĐỀ KIỂM TRA', lopHoc: `KHỐI ${s.lop}`, namHoc: '', chuDePhu: '', headerPhai: `Toán ${s.lop}`, kieu: 3, ...(s.options.tieuDe || {}) });
  const save = async () => { try { onDone(await api.patch(`/sets/${s.id}`, { ten, tieuDe: t })); } catch (e) { toast(e.message, 'err'); } };
  const F = (k, label, span) => <label className={span ? 'span2' : ''}>{label}<input value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></label>;
  return (
    <Modal wide title="Tiêu đề in trên PDF" onClose={onClose} footer={<><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" onClick={save}>Lưu</Btn></>}>
      <div className="form two">
        <label className="span2">Tên bộ đề<input value={ten} onChange={(e) => setTen(e.target.value)} /></label>
        {F('tenTaiLieu', 'Tên tài liệu')}{F('lopHoc', 'Khối/lớp')}{F('namHoc', 'Năm học')}{F('chuDePhu', 'Dòng phụ (vd: thời gian làm bài)')}{F('headerPhai', 'Đầu trang bên phải', true)}
        <label>Kiểu khung tiêu đề
          <select value={t.kieu} onChange={(e) => setT({ ...t, kieu: Number(e.target.value) })}>
            <option value={1}>A · khung vát góc</option><option value={2}>B · hộp có tiêu đề</option><option value={3}>C · hai cột (mặc định)</option><option value={4}>D · thẻ có bóng</option><option value={5}>E · nền xanh</option>
          </select>
        </label>
        <label className="switch"><input type="checkbox" checked={t.bangDapAn !== false} onChange={(e) => setT({ ...t, bangDapAn: e.target.checked })} /> In bảng đáp án ở bản có lời giải</label>
      </div>
    </Modal>
  );
}
