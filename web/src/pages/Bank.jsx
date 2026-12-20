import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../app.js';
import { api } from '../api.js';
import {
  useAsync, Btn, Badge, Spinner, Empty, Drawer, QuestionView, PrintPreview, LessonSelect, lessonName, LEVELS, TYPES, TYPE_FULL, useToast, Tabs,
} from '../ui.jsx';

const PAGE = 30;

const TAG_SRC = { auto: 'Nhãn tự động', phantich: 'Nhãn phân tích', manual: 'Đã sửa · chờ duyệt' };
const CONF = { cao: 'cao', trung_binh: 'trung bình', thap: 'thấp' };

export default function Bank() {
  const { lop, meta, reloadMeta } = useApp();
  const toast = useToast();
  const catalog = useAsync(() => api.get(`/catalog/${lop}`), [lop]);
  const exams = useAsync(() => api.get(`/exams?lop=${lop}`), [lop]);
  const [f, setF] = useState(() => {
    const exam = sessionStorage.getItem('emb.exam') || '';
    sessionStorage.removeItem('emb.exam');
    return { chuong: '', bai: '', type: '', muc: '', review: '', canduyet: '', hinh: '', exam, q: '' };
  });
  const [qText, setQText] = useState('');
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState(new Set());
  const [open, setOpen] = useState(null);
  const [showAns, setShowAns] = useState(true);

  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, q: qText })), 350); return () => clearTimeout(t); }, [qText]);
  useEffect(() => { setOffset(0); setSel(new Set()); }, [f]);

  const qs = new URLSearchParams({ lop, limit: PAGE, offset, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString();
  const list = useAsync(() => api.get(`/questions?${qs}`), [qs]);

  const chapters = catalog.data?.chuong ?? [];
  const lessonsOfChapter = useMemo(() => (f.chuong ? chapters.find((c) => c.ma === f.chuong)?.bai ?? [] : chapters.flatMap((c) => c.bai)), [f.chuong, chapters]);

  const bulk = async (approve) => {
    try {
      const r = await api.post('/questions/review', { ids: [...sel], approve });
      toast(`${approve ? 'Đã duyệt' : 'Đã bỏ duyệt'} ${r.updated} câu${approve && r.updated < sel.size ? ' (câu chưa gắn bài thì không duyệt được)' : ''}`);
      setSel(new Set()); list.reload(); reloadMeta();
    } catch (e) { toast(e.message, 'err'); }
  };

  const onSaved = (q) => { list.setData((d) => d && ({ ...d, items: d.items.map((x) => (x.id === q.id ? q : x)) })); reloadMeta(); };

  const total = list.data?.total ?? 0;
  return (
    <>
      <div className="page-head">
        <div><h1>Ngân hàng câu hỏi · Khối {lop}</h1><p className="muted">Mỗi câu tách từ một khối <code>\begin{'{ex}'}…\end{'{ex}'}</code>, giữ nguyên lời giải, <code>\True</code>, hình TikZ.</p></div>
        <div className="row">
          <label className="switch"><input type="checkbox" checked={showAns} onChange={(e) => setShowAns(e.target.checked)} /> Hiện đáp án</label>
        </div>
      </div>

      <div className="filters card">
        <input className="grow" placeholder="Tìm theo nội dung hoặc mã câu…" value={qText} onChange={(e) => setQText(e.target.value)} />
        <select value={f.chuong} onChange={(e) => setF({ ...f, chuong: e.target.value, bai: '' })}>
          <option value="">Mọi chương</option>
          {chapters.map((c) => <option key={c.ma} value={c.ma}>{c.ten}</option>)}
        </select>
        <select value={f.bai} onChange={(e) => setF({ ...f, bai: e.target.value })}>
          <option value="">Mọi bài</option>
          <option value="__none">— Chưa gắn bài —</option>
          {lessonsOfChapter.map((b) => <option key={b.ma} value={b.ma}>{b.ten}</option>)}
        </select>
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          <option value="">Mọi loại</option>
          {(catalog.data?.loaiCau ?? Object.keys(TYPES)).map((t) => <option key={t} value={t}>{TYPE_FULL[t]}</option>)}
        </select>
        <select value={f.muc} onChange={(e) => setF({ ...f, muc: e.target.value })}>
          <option value="">Mọi mức</option>
          {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={f.review} onChange={(e) => setF({ ...f, review: e.target.value })}>
          <option value="">Duyệt: tất cả</option><option value="cho_duyet">Chờ duyệt</option><option value="da_duyet">Đã duyệt</option>
        </select>
        <select value={f.canduyet} onChange={(e) => setF({ ...f, canduyet: e.target.value })}>
          <option value="">Nhãn: tất cả</option><option value="1">⚑ Nhãn cần xem lại</option>
        </select>
        <select value={f.hinh} onChange={(e) => setF({ ...f, hinh: e.target.value })}>
          <option value="">Hình: tất cả</option><option value="1">Có hình</option><option value="0">Không hình</option>
        </select>
        <select value={f.exam} onChange={(e) => setF({ ...f, exam: e.target.value })}>
          <option value="">Mọi đề nguồn</option>
          {exams.data?.map((e) => <option key={e.id} value={e.id}>{e.id}</option>)}
        </select>
      </div>

      <div className="list-head">
        <span><b>{total}</b> câu{sel.size ? ` · đã chọn ${sel.size}` : ''}</span>
        <div className="row">
          {list.data?.items?.length > 0 && <Btn small onClick={() => setSel(sel.size ? new Set() : new Set(list.data.items.map((q) => q.id)))}>{sel.size ? 'Bỏ chọn' : 'Chọn cả trang'}</Btn>}
          {meta.canReview && sel.size > 0 && <><Btn small kind="primary" onClick={() => bulk(true)}>Duyệt {sel.size} câu</Btn><Btn small onClick={() => bulk(false)}>Bỏ duyệt</Btn></>}
        </div>
      </div>

      {list.loading && !list.data ? <Spinner label="Đang tải câu hỏi…" /> : !list.data?.items?.length ? (
        <Empty title="Không có câu nào khớp bộ lọc" />
      ) : (
        <div className={`qlist${list.loading ? ' dim' : ''}`}>
          {list.data.items.map((q) => (
            <article key={q.id} className={`qcard${sel.has(q.id) ? ' selected' : ''}`}>
              <div className="qcard-side">
                <input type="checkbox" checked={sel.has(q.id)} onChange={() => { const s = new Set(sel); s.has(q.id) ? s.delete(q.id) : s.add(q.id); setSel(s); }} aria-label="Chọn câu" />
              </div>
              <div className="qcard-main" onClick={() => setOpen(q.id)}>
                <div className="qcard-meta">
                  <code className="qid">{q.id}</code>
                  <Badge tone="blue">{TYPES[q.type]}</Badge>
                  <Badge tone={q.muc === 'B' ? 'green' : q.muc === 'H' ? 'amber' : 'red'}>{LEVELS[q.muc]}</Badge>
                  <span className={`lesson${q.bai ? '' : ' none'}`}>{lessonName(catalog.data, q.bai)}</span>
                  {q.hasFigure && <Badge tone="violet">Có hình</Badge>}
                  {q.missingAnswer && <Badge tone="red" title={q.warnings?.join(' · ')}>Chưa đủ: thiếu đáp án/hình</Badge>}
                  <span className="grow" />
                  {q.tagFlag && q.review !== 'da_duyet' && <Badge tone="red" title={q.tagNote || 'Nhãn chưa chắc, cần giáo viên xem lại'}>⚑ Cần xem lại</Badge>}
                  {q.review === 'da_duyet' ? <Badge tone="green">✓ Đã duyệt</Badge> : <Badge tone={q.tagSource === 'manual' ? 'amber' : 'gray'} title={q.tagSource === 'phantich' && q.tagConfidence ? `Độ tin cậy: ${CONF[q.tagConfidence] ?? q.tagConfidence}${q.tagNote ? ' · ' + q.tagNote : ''}` : undefined}>{TAG_SRC[q.tagSource] ?? q.tagSource}</Badge>}
                </div>
                <QuestionView tex={q.tex} type={q.type} showAnswer={showAns} compact />
              </div>
            </article>
          ))}
        </div>
      )}

      {total > PAGE && (
        <div className="pager">
          <Btn small disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>← Trước</Btn>
          <span>{offset + 1}–{Math.min(total, offset + PAGE)} / {total}</span>
          <Btn small disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Sau →</Btn>
        </div>
      )}

      {open && <QuestionEditor id={open} catalog={catalog.data} onClose={() => setOpen(null)} onSaved={onSaved}
        onNav={(d) => { const items = list.data.items; const i = items.findIndex((x) => x.id === open); const n = items[i + d]; if (n) setOpen(n.id); }} />}
    </>
  );
}

function QuestionEditor({ id, catalog, onClose, onSaved, onNav }) {
  const { meta } = useApp();
  const toast = useToast();
  const q = useAsync(() => api.get(`/questions/${encodeURIComponent(id)}`), [id]);
  const [tag, setTag] = useState(null);
  const [tab, setTab] = useState('xem');
  useEffect(() => { if (q.data) setTag({ bai: q.data.bai, muc: q.data.muc, items: q.data.items, note: q.data.note || '' }); }, [q.data]);

  const save = async (approve) => {
    try {
      const r = await api.patch(`/questions/${encodeURIComponent(id)}`, { ...tag, approve });
      q.setData(r); onSaved(r); toast(approve ? 'Đã lưu và duyệt' : 'Đã lưu nhãn');
      if (approve) onNav(1);
    } catch (e) { toast(e.message, 'err'); }
  };
  const d = q.data;
  return (
    <Drawer title={<><code>{id}</code></>} onClose={onClose}
      actions={<><Btn small onClick={() => onNav(-1)} title="Câu trước">↑</Btn><Btn small onClick={() => onNav(1)} title="Câu sau">↓</Btn></>}>
      {!d || !tag ? <Spinner /> : (
        <>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'xem', label: 'Xem nhanh' }, { value: 'in', label: 'Bản in' }, { value: 'tex', label: 'Mã TeX' }]} />
          <div className="drawer-section">
            {tab === 'xem' && <QuestionView tex={d.tex} type={d.type} showSolution />}
            {tab === 'in' && <PrintPreview qid={d.id} />}
            {tab === 'tex' && <pre className="code">{d.tex}</pre>}
          </div>
          {d.warnings?.length > 0 && <div className="alert warn">{d.warnings.join(' · ')}</div>}
          <div className="drawer-section tagbox">
            <h4>Nhãn</h4>
            <div className="form two">
              <label>Bài{d.type === 'DS' ? ' chính (tính vào ma trận)' : ''}<LessonSelect catalog={catalog} value={tag.bai} onChange={(v) => setTag({ ...tag, bai: v })} /></label>
              <label>Mức{d.type === 'DS' ? ' chính' : ''}
                <div className="seg">{Object.entries(LEVELS).map(([k, v]) => <button key={k} className={tag.muc === k ? 'on' : ''} onClick={() => setTag({ ...tag, muc: k })}>{v}</button>)}</div>
              </label>
            </div>
            {d.type === 'DS' && (
              <div className="items">
                <p className="muted small">Câu đúng/sai: gắn bài và mức cho từng ý. Ma trận đếm câu theo bài chính và mức chính ở trên.</p>
                {[0, 1, 2, 3].map((i) => {
                  const it = tag.items?.[i] ?? { bai: tag.bai, muc: 'H' };
                  const upd = (patch) => { const items = [0, 1, 2, 3].map((k) => ({ ...(tag.items?.[k] ?? { bai: tag.bai, muc: 'H' }) })); items[i] = { ...items[i], ...patch }; setTag({ ...tag, items }); };
                  return (
                    <div key={i} className="item-row">
                      <b>{'abcd'[i]})</b>
                      <LessonSelect catalog={catalog} value={it.bai} onChange={(v) => upd({ bai: v })} emptyLabel="— Theo bài chính —" />
                      <div className="seg sm">{Object.entries(LEVELS).map(([k, v]) => <button key={k} className={it.muc === k ? 'on' : ''} onClick={() => upd({ muc: k })}>{v}</button>)}</div>
                    </div>
                  );
                })}
              </div>
            )}
            <label className="block">Ghi chú<input value={tag.note} onChange={(e) => setTag({ ...tag, note: e.target.value })} placeholder="vd: số liệu cần xem lại" /></label>
            <div className="row end">
              <span className="muted small grow">{d.review === 'da_duyet' ? `Đã duyệt ${d.reviewedAt?.slice(0, 10) ?? ''}` : 'Chờ duyệt'} · nguồn: {d.examId}
                {d.tagSource === 'phantich' && <> · nhãn phân tích, tin cậy {CONF[d.tagConfidence] ?? '?'}{d.tagNote ? ` (${d.tagNote})` : ''}</>}</span>
              <Btn onClick={() => save(false)}>Lưu nhãn</Btn>
              {meta.canReview && <Btn kind="primary" onClick={() => save(true)}>Lưu & duyệt →</Btn>}
            </div>
          </div>
        </>
      )}
    </Drawer>
  );
}
