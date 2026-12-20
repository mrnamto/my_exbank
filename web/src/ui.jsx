import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { renderQuestion, typeset } from './tex.js';
import { api, compileAndWait } from './api.js';

// ---------------- Thông báo ----------------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'err' ? 9000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

// ---------------- Khối cơ bản ----------------
export const Btn = ({ kind = 'default', small, children, ...p }) =>
  <button type="button" className={`btn ${kind}${small ? ' sm' : ''}`} {...p}>{children}</button>;

export const Badge = ({ tone = 'gray', children, title }) => <span className={`badge ${tone}`} title={title}>{children}</span>;

export function Spinner({ label }) { return <div className="spinner"><span />{label && <em>{label}</em>}</div>; }

export function Empty({ title, children }) {
  return <div className="empty"><div className="empty-ico">∅</div><b>{title}</b>{children && <p>{children}</p>}</div>;
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal${wide ? ' wide' : ''}`}>
        <header><h3>{title}</h3><button className="x" onClick={onClose} aria-label="Đóng">×</button></header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Drawer({ title, onClose, children, actions }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay to-right" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <aside className="drawer">
        <header><h3>{title}</h3><div className="drawer-actions">{actions}</div><button className="x" onClick={onClose} aria-label="Đóng">×</button></header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs">{tabs.map((t) => <button key={t.value} className={t.value === value ? 'on' : ''} onClick={() => onChange(t.value)}>{t.label}</button>)}</div>;
}

// ---------------- Hiển thị TeX ----------------
export function Tex({ html, className = '', as: As = 'div' }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) { ref.current.innerHTML = html; typeset(ref.current); } }, [html]);
  return <As ref={ref} className={`tex ${className}`} />;
}

/** Câu hỏi xem nhanh: lời đề + phương án (+ lời giải). */
export function QuestionView({ tex, type, showAnswer = true, showSolution = false, correctOverride, compact }) {
  const r = useMemo(() => renderQuestion(tex, { type, correctOverride }), [tex, type, correctOverride]);
  return (
    <div className={`qview${showAnswer ? ' show-ans' : ''}${compact ? ' compact' : ''}`}>
      <Tex html={r.stemHtml} />
      {r.shortans != null && showAnswer && <div className="qv-short">Đáp số: <b>{r.shortans || '(trống)'}</b></div>}
      {showSolution && r.solutionHtml && <div className="qv-sol"><b>Lời giải.</b><Tex html={r.solutionHtml} /></div>}
    </div>
  );
}

/** Bản in thật (biên dịch pdflatex, cắt lề, SVG). */
export function PrintPreview({ qid }) {
  const [state, setState] = useState({ status: 'idle' });
  const run = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const j = await compileAndWait(() => api.post(`/questions/${encodeURIComponent(qid)}/preview`), (s) => setState({ status: 'loading', pos: s.position }));
      setState({ status: 'done', src: `/api/compile/${j.id}/result` });
    } catch (e) { setState({ status: 'error', error: e.message }); }
  }, [qid]);
  if (state.status === 'idle') return <Btn small onClick={run}>Xem bản in (có hình)</Btn>;
  if (state.status === 'loading') return <Spinner label={state.pos ? `Đang chờ biên dịch (thứ ${state.pos})…` : 'Đang biên dịch…'} />;
  if (state.status === 'error') return <div className="alert err"><pre>{state.error}</pre><Btn small onClick={run}>Thử lại</Btn></div>;
  return <div className="print-preview"><img src={state.src} alt="Bản in của câu hỏi" /></div>;
}

export const LEVELS = { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' };
export const TYPES = { TN: 'TN', DS: 'ĐS', TLN: 'TLN', TL: 'TL' };
export const TYPE_FULL = { TN: 'Trắc nghiệm', DS: 'Đúng/Sai', TLN: 'Trả lời ngắn', TL: 'Tự luận' };

export function useAsync(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(() => {
    setS((x) => ({ ...x, loading: true }));
    return fn().then((data) => setS({ loading: false, data, error: null })).catch((error) => setS({ loading: false, data: null, error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...s, reload, setData: (d) => setS((x) => ({ ...x, data: typeof d === 'function' ? d(x.data) : d })) };
}

/** Danh sách bài dạng <select> nhóm theo chương. */
export function LessonSelect({ catalog, value, onChange, allowEmpty = true, emptyLabel = '— Chưa gắn bài —', className }) {
  return (
    <select className={className} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {catalog?.chuong?.map((ch) => (
        <optgroup key={ch.ma} label={ch.ten}>
          {ch.bai.map((b) => <option key={b.ma} value={b.ma}>{b.ten}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export function lessonName(catalog, ma) {
  for (const ch of catalog?.chuong ?? []) for (const b of ch.bai) if (b.ma === ma) return b.ten;
  return ma || 'Chưa gắn bài';
}
