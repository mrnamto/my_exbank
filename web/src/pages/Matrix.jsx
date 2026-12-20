import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, go } from '../app.js';
import { api, downloadPost } from '../api.js';
import { useAsync, Btn, Badge, Spinner, Modal, LEVELS, TYPES, TYPE_FULL, useToast } from '../ui.jsx';

const LV = ['B', 'H', 'V'];

export default function MatrixPage({ matrixId }) {
  const { lop } = useApp();
  const toast = useToast();
  const catalog = useAsync(() => api.get(`/catalog/${lop}`), [lop]);
  const [onlyApproved, setOnlyApproved] = useState(false);
  const avail = useAsync(() => api.get(`/availability/${lop}?duyet=${onlyApproved ? 1 : 0}`), [lop, onlyApproved]);
  const templates = useAsync(() => api.get(`/matrices?lop=${lop}`), [lop]);
  const [m, setM] = useState({ id: null, ten: `Ma trận Toán ${lop}`, cells: {}, shared: false, mine: true });
  const [gen, setGen] = useState(false);
  const [importing, setImporting] = useState(false);
  const exportFile = (format, empty) => downloadPost(`/matrices/export/${lop}?format=${format}`, empty ? {} : { cells: m.cells, ten: m.ten }, `ma-tran.${format}`)
    .catch((e) => toast(e.message, 'err'));

  useEffect(() => {
    if (!matrixId) return;
    api.get(`/matrices/${matrixId}`).then((x) => {
      if (x.lop !== lop) { toast(`Ma trận này của khối ${x.lop}`, 'err'); return; }
      setM({ id: x.id, ten: x.ten, cells: x.cells, shared: x.shared, mine: x.mine });
    }).catch((e) => toast(e.message, 'err'));
  }, [matrixId, lop, toast]);

  const types = catalog.data?.loaiCau ?? ['TN', 'DS', 'TLN'];
  const chapters = catalog.data?.chuong ?? [];
  const get = (bai, lv, t) => m.cells[`${bai}|${lv}|${t}`] || 0;
  const set = (bai, lv, t, v) => {
    const n = Math.max(0, Math.min(50, Math.floor(Number(v) || 0)));
    setM((x) => { const cells = { ...x.cells }; const k = `${bai}|${lv}|${t}`; if (n) cells[k] = n; else delete cells[k]; return { ...x, cells }; });
  };
  const a = avail.data || {};

  const totals = useMemo(() => {
    const col = {}; const byType = {}; const byLevel = {}; let all = 0; const short = [];
    for (const [k, n] of Object.entries(m.cells)) {
      const [bai, lv, t] = k.split('|');
      col[`${lv}|${t}`] = (col[`${lv}|${t}`] || 0) + n; byType[t] = (byType[t] || 0) + n; byLevel[lv] = (byLevel[lv] || 0) + n; all += n;
      if ((a[k] || 0) < n) short.push({ k, bai, lv, t, n, have: a[k] || 0 });
    }
    return { col, byType, byLevel, all, short };
  }, [m.cells, a]);

  const save = async (asNew) => {
    try {
      const body = { lop, ten: m.ten, cells: m.cells, shared: m.shared };
      if (m.id && !asNew && m.mine) { await api.put(`/matrices/${m.id}`, body); toast('Đã lưu ma trận'); }
      else { const r = await api.post('/matrices', body); setM({ ...m, id: r.id, mine: true }); toast('Đã lưu thành ma trận mẫu mới'); go(`ma-tran/${r.id}`); }
      templates.reload();
    } catch (e) { toast(e.message, 'err'); }
  };
  const remove = async () => {
    if (!m.id || !window.confirm(`Xoá ma trận "${m.ten}"?`)) return;
    await api.del(`/matrices/${m.id}`); toast('Đã xoá'); templates.reload(); go('ma-tran');
    setM({ id: null, ten: `Ma trận Toán ${lop}`, cells: {}, shared: false, mine: true });
  };

  const struct = catalog.data?.cauTruc || {};
  if (catalog.loading) return <Spinner />;

  return (
    <>
      <div className="page-head">
        <div><h1>Ma trận đề · Khối {lop}</h1><p className="muted">Nhập số câu cho từng ô. Số nhỏ cạnh ô là số câu sẵn có trong ngân hàng; ô đỏ là không đủ câu.</p></div>
        <div className="row">
          <Btn small onClick={() => setImporting(true)} title="Đọc ma trận từ file Excel (.xlsx) hoặc CSV">⬆ Nhập từ file</Btn>
          <select className="sm" style={{ width: "auto" }} value="" aria-label="Tải file" onChange={(e) => { const [f, empty] = e.target.value.split('|'); e.target.value = ''; if (f) exportFile(f, empty === '1'); }}>
            <option value="">⬇ Tải file…</option>
            <option value="xlsx|1">File mẫu trống Excel (.xlsx)</option>
            <option value="csv|1">File mẫu trống CSV</option>
            {totals.all > 0 && <option value="xlsx|0">Ma trận đang mở ra Excel (.xlsx)</option>}
            {totals.all > 0 && <option value="csv|0">Ma trận đang mở ra CSV</option>}
          </select>
          <select value={m.id ?? ''} onChange={(e) => (e.target.value ? go(`ma-tran/${e.target.value}`) : (go('ma-tran'), setM({ id: null, ten: `Ma trận Toán ${lop}`, cells: {}, shared: false, mine: true })))}>
            <option value="">+ Ma trận mới</option>
            {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.ten}{t.mine ? '' : ` (của ${t.ownerName})`} · {t.totals.all} câu</option>)}
          </select>
        </div>
      </div>

      <div className="card matrix-bar">
        <input className="title-input" value={m.ten} onChange={(e) => setM({ ...m, ten: e.target.value })} aria-label="Tên ma trận" />
        <label className="switch"><input type="checkbox" checked={m.shared} onChange={(e) => setM({ ...m, shared: e.target.checked })} /> Chia sẻ cho tổ</label>
        <label className="switch"><input type="checkbox" checked={onlyApproved} onChange={(e) => setOnlyApproved(e.target.checked)} /> Chỉ tính câu đã duyệt</label>
        <span className="grow" />
        <Btn small onClick={() => setM({ ...m, cells: {} })}>Xoá trắng</Btn>
        {m.id && m.mine && <Btn small kind="danger-ghost" onClick={remove}>Xoá ma trận</Btn>}
        {m.id && <Btn small onClick={() => save(true)}>Lưu thành bản mới</Btn>}
        <Btn small kind="secondary" onClick={() => save(false)}>{m.id && m.mine ? 'Lưu' : 'Lưu ma trận mẫu'}</Btn>
        <Btn kind="primary" disabled={!totals.all} onClick={() => setGen(true)}>Tạo đề →</Btn>
      </div>

      <div className="matrix-wrap card">
        <table className="matrix">
          <thead>
            <tr>
              <th rowSpan={2} className="ch">Chương</th>
              <th rowSpan={2} className="bai">Bài</th>
              {LV.map((lv) => <th key={lv} colSpan={types.length} className={`lv lv-${lv}`}>{LEVELS[lv]}</th>)}
              <th rowSpan={2} className="sum">Tổng</th>
            </tr>
            <tr>{LV.map((lv) => types.map((t) => <th key={lv + t} className={`t lv-${lv}`} title={TYPE_FULL[t]}>{TYPES[t]}</th>))}</tr>
          </thead>
          <tbody>
            {chapters.map((ch) => ch.bai.map((b, bi) => {
              const rowSum = LV.reduce((s, lv) => s + types.reduce((ss, t) => ss + get(b.ma, lv, t), 0), 0);
              return (
                <tr key={b.ma}>
                  {bi === 0 && <td rowSpan={ch.bai.length} className="ch">{ch.ten}</td>}
                  <td className="bai">{b.ten}</td>
                  {LV.map((lv) => types.map((t) => {
                    const k = `${b.ma}|${lv}|${t}`; const v = get(b.ma, lv, t); const have = a[k] || 0;
                    return (
                      <td key={k} className={`cell lv-${lv}${v ? ' has' : ''}${v > have ? ' short' : ''}${!have ? ' none' : ''}`}>
                        <input type="number" min="0" max="50" value={v || ''} placeholder="·" onChange={(e) => set(b.ma, lv, t, e.target.value)}
                          title={`${b.ten} · ${LEVELS[lv]} · ${TYPE_FULL[t]}: có ${have} câu`} />
                        <small>{have}</small>
                      </td>
                    );
                  }))}
                  <td className="sum">{rowSum || ''}</td>
                </tr>
              );
            }))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="right">Tổng số câu</td>
              {LV.map((lv) => types.map((t) => <td key={lv + t} className="num">{totals.col[`${lv}|${t}`] || ''}</td>))}
              <td className="sum">{totals.all}</td>
            </tr>
            <tr>
              <td colSpan={2} className="right">Theo mức</td>
              {LV.map((lv) => <td key={lv} colSpan={types.length} className="num">{totals.byLevel[lv] || 0} câu{totals.all ? ` (${Math.round(((totals.byLevel[lv] || 0) / totals.all) * 100)}%)` : ''}</td>)}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid2">
        <section className="card">
          <h3>Theo loại câu (so với cấu trúc chuẩn)</h3>
          <div className="type-sum">
            {types.map((t) => {
              const n = totals.byType[t] || 0; const want = struct[t];
              return <div key={t} className={want != null && n !== want ? 'off' : 'ok'}><small>{TYPE_FULL[t]}</small><b>{n}{want != null && <em>/{want}</em>}</b></div>;
            })}
          </div>
        </section>
        <section className="card">
          <h3>Cảnh báo thiếu câu</h3>
          {!totals.short.length ? <p className="ok-text">✓ Ngân hàng đủ câu cho mọi ô đã nhập.</p> : (
            <ul className="warn-list">{totals.short.map((s) => (
              <li key={s.k}><b>{chapters.flatMap((c) => c.bai).find((b) => b.ma === s.bai)?.ten}</b> · {LEVELS[s.lv]} · {TYPE_FULL[s.t]}: cần {s.n}, có {s.have}</li>
            ))}</ul>
          )}
        </section>
      </div>

      {importing && <ImportDialog lop={lop} onlyApproved={onlyApproved} chapters={chapters} types={types} hasCells={totals.all > 0}
        onDownload={(f) => exportFile(f, true)} onClose={() => setImporting(false)}
        onApply={(cells, fileName) => {
          setM((x) => ({ ...x, cells, ten: !x.id && !Object.keys(x.cells).length && fileName ? fileName : x.ten }));
          setImporting(false); toast('Đã áp dụng ma trận từ file. Nhớ bấm Lưu nếu muốn giữ lại.');
        }} />}
      {gen && <GenerateDialog lop={lop} matrix={{ lop, cells: m.cells, ten: m.ten }} onlyApproved={onlyApproved} short={totals.short.length} onClose={() => setGen(false)} />}
    </>
  );
}

export function GenerateDialog({ lop, matrix, onlyApproved, short, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [o, setO] = useState({
    ten: `${matrix.ten} · ${new Date().toLocaleDateString('vi-VN')}`,
    soMaDe: 4, maDeDau: lop * 100 + 1, cheDo: 'khac_cau', tronCau: false, tronPhuongAn: true, chiCauDaDuyet: onlyApproved, uuTienCauMoi: true,
    tieuDe: { tenTaiLieu: 'ĐỀ KIỂM TRA', lopHoc: `KHỐI ${lop}`, namHoc: '2026-2027', chuDePhu: 'Cuối học kì 1 | Thời gian: 90 phút', headerPhai: `Kiểm tra cuối học kì 1 - Toán ${lop}`, kieu: 3 },
  });
  const T = (k, v) => setO({ ...o, tieuDe: { ...o.tieuDe, [k]: v } });
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post('/sets', { ten: o.ten, matrix, options: o });
      toast(`Đã tạo ${r.versions.length} mã đề`); go(`bo-de/${r.id}`);
    } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };
  return (
    <Modal wide title="Tạo đề từ ma trận" onClose={onClose}
      footer={<><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" disabled={busy} onClick={submit}>{busy ? 'Đang tạo…' : 'Tạo đề'}</Btn></>}>
      {short > 0 && <div className="alert warn">Có {short} ô không đủ câu: các ô đó sẽ lấy hết số câu hiện có.</div>}
      <div className="form two">
        <label className="span2">Tên bộ đề<input value={o.ten} onChange={(e) => setO({ ...o, ten: e.target.value })} /></label>
        <label>Số mã đề<input type="number" min="1" max="24" value={o.soMaDe} onChange={(e) => setO({ ...o, soMaDe: e.target.value })} /></label>
        <label>Mã đề bắt đầu<input type="number" value={o.maDeDau} onChange={(e) => setO({ ...o, maDeDau: e.target.value })} /></label>
        <fieldset className="span2">
          <legend>Cách tạo các mã đề</legend>
          <label className="radio"><input type="radio" checked={o.cheDo === 'khac_cau'} onChange={() => setO({ ...o, cheDo: 'khac_cau' })} /> <b>Mỗi mã đề một bộ câu khác nhau</b> <span className="muted">(cùng ma trận, tránh trùng câu khi đủ)</span></label>
          <label className="radio"><input type="radio" checked={o.cheDo === 'tron'} onChange={() => setO({ ...o, cheDo: 'tron' })} /> <b>Cùng bộ câu, trộn thứ tự</b> <span className="muted">(mã đầu giữ thứ tự gốc)</span></label>
        </fieldset>
        <label className="switch"><input type="checkbox" checked={o.tronCau} onChange={(e) => setO({ ...o, tronCau: e.target.checked })} /> Trộn thứ tự câu trong từng phần</label>
        <label className="switch"><input type="checkbox" checked={o.tronPhuongAn} onChange={(e) => setO({ ...o, tronPhuongAn: e.target.checked })} /> Trộn phương án A–D (bỏ qua câu có lời giải gọi tên phương án)</label>
        <label className="switch"><input type="checkbox" checked={o.chiCauDaDuyet} onChange={(e) => setO({ ...o, chiCauDaDuyet: e.target.checked })} /> Chỉ dùng câu đã duyệt nhãn</label>
        <label className="switch"><input type="checkbox" checked={o.uuTienCauMoi} onChange={(e) => setO({ ...o, uuTienCauMoi: e.target.checked })} /> Ưu tiên câu chưa dùng trong các bộ đề trước của tôi</label>
      </div>
      <h4 className="mt">Tiêu đề in trên PDF</h4>
      <div className="form two">
        <label>Tên tài liệu<input value={o.tieuDe.tenTaiLieu} onChange={(e) => T('tenTaiLieu', e.target.value)} /></label>
        <label>Khối/lớp<input value={o.tieuDe.lopHoc} onChange={(e) => T('lopHoc', e.target.value)} /></label>
        <label>Năm học<input value={o.tieuDe.namHoc} onChange={(e) => T('namHoc', e.target.value)} /></label>
        <label>Dòng phụ<input value={o.tieuDe.chuDePhu} onChange={(e) => T('chuDePhu', e.target.value)} /></label>
        <label className="span2">Đầu trang (bên phải)<input value={o.tieuDe.headerPhai} onChange={(e) => T('headerPhai', e.target.value)} /></label>
      </div>
    </Modal>
  );
}

function ImportDialog({ lop, onlyApproved, chapters, types, hasCells, onApply, onDownload, onClose }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [r, setR] = useState(null);
  const read = async (f) => {
    if (!f) return;
    setFile(f); setR(null); setBusy(true);
    try {
      const buf = await f.arrayBuffer();
      setR(await api.uploadFile(`/matrices/import/${lop}?duyet=${onlyApproved ? 1 : 0}&ten=${encodeURIComponent(f.name)}`, buf));
    } catch (e) { toast(e.message, 'err'); setFile(null); }
    setBusy(false);
  };
  const lessons = chapters.flatMap((c) => c.bai);
  const used = r ? lessons.filter((b) => LV.some((lv) => types.some((t) => r.cells[`${b.ma}|${lv}|${t}`]))) : [];
  const shortMap = Object.fromEntries((r?.short || []).map((x) => [x.k, x]));
  const struct = r?.cauTruc || {};
  const baseName = file?.name.replace(/\.(xlsx|csv|txt)$/i, '');
  return (
    <Modal wide title={`Nhập ma trận từ file · Khối ${lop}`} onClose={onClose}
      footer={<>
        <span className="grow muted">{r && hasCells ? 'Áp dụng sẽ thay toàn bộ số câu đang nhập trên trang.' : ''}</span>
        <Btn onClick={onClose}>Huỷ</Btn>
        <Btn kind="primary" disabled={!r || r.errors.length > 0 || !r.totals.all} onClick={() => onApply(r.cells, baseName)}>Áp dụng vào ma trận</Btn>
      </>}>
      <div className="import-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); read(e.dataTransfer.files[0]); }}>
        <input ref={input} type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden onChange={(e) => { read(e.target.files[0]); e.target.value = ''; }} />
        <Btn kind="secondary" onClick={() => input.current?.click()}>{file ? 'Chọn file khác…' : 'Chọn file .xlsx hoặc .csv…'}</Btn>
        <span className="muted">{busy ? 'Đang đọc…' : file ? file.name : 'hoặc kéo thả file vào đây'}</span>
      </div>
      <p className="muted small">
        Bố cục: Chương | Bài | Biết | Hiểu | Vận dụng, mỗi mức chia cột {types.map((t) => TYPES[t]).join(', ')}; ô ghi số câu, để trống là 0.
        Tên chương, bài phải khớp danh mục (không phân biệt hoa thường, dấu, khoảng trắng; ghi "Bài 3" cũng được).
        Chưa có file? Tải <a href="#" onClick={(e) => { e.preventDefault(); onDownload('xlsx'); }}>file mẫu Excel</a> hoặc <a href="#" onClick={(e) => { e.preventDefault(); onDownload('csv'); }}>CSV</a>.
      </p>
      {r && <>
        {r.errors.length > 0 && (
          <div className="alert err">
            <b>{r.errors.length} lỗi, sửa trong file rồi chọn lại:</b>
            <ul className="row-errors">{r.errors.slice(0, 60).map((e, i) => <li key={i}>{e.row ? <b>Dòng {e.row}: </b> : null}{e.msg}</li>)}</ul>
            {r.errors.length > 60 && <em>… và {r.errors.length - 60} lỗi khác</em>}
          </div>
        )}
        {r.warnings.length > 0 && (
          <div className="alert warn"><ul className="row-errors">{r.warnings.map((w, i) => <li key={i}>{w.row ? <b>Dòng {w.row}: </b> : null}{w.msg}</li>)}</ul></div>
        )}
        <p>Đọc {r.rows} dòng bài từ file {r.format.toUpperCase()} · <b>{r.totals.all} câu</b>
          {' · '}{LV.map((lv) => `${LEVELS[lv]} ${r.totals.byLevel[lv] || 0}`).join(', ')}</p>
        <div className="type-sum">
          {types.map((t) => {
            const n = r.totals.byType[t] || 0; const want = struct[t];
            return <div key={t} className={want != null && n !== want ? 'off' : 'ok'}><small>{TYPE_FULL[t]}</small><b>{n}{want != null && <em>/{want}</em>}</b></div>;
          })}
        </div>
        {used.length > 0 && (
          <div className="scroll-x mt">
            <table className="matrix preview">
              <thead>
                <tr><th rowSpan={2} className="bai">Bài</th>{LV.map((lv) => <th key={lv} colSpan={types.length} className={`lv lv-${lv}`}>{LEVELS[lv]}</th>)}</tr>
                <tr>{LV.map((lv) => types.map((t) => <th key={lv + t} className={`t lv-${lv}`}>{TYPES[t]}</th>))}</tr>
              </thead>
              <tbody>{used.map((b) => (
                <tr key={b.ma}><td className="bai">{b.ten}</td>
                  {LV.map((lv) => types.map((t) => {
                    const k = `${b.ma}|${lv}|${t}`; const n = r.cells[k]; const sh = shortMap[k];
                    return <td key={k} className={`cell lv-${lv}${n ? ' has' : ''}${sh ? ' short' : ''}`} title={sh ? `Cần ${sh.n}, ngân hàng có ${sh.have}` : ''}>{n || ''}{sh && <small> /{sh.have}</small>}</td>;
                  }))}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {r.short.length > 0 ? (
          <div className="alert warn mt"><b>Ngân hàng thiếu câu ở {r.short.length} ô</b> (vẫn áp dụng được; khi tạo đề các ô này lấy hết số câu hiện có):
            <ul className="row-errors">{r.short.map((x) => { const [bai, lv, t] = x.k.split('|'); return <li key={x.k}>{lessons.find((b) => b.ma === bai)?.ten} · {LEVELS[lv]} · {TYPE_FULL[t]}: cần {x.n}, có {x.have}</li>; })}</ul>
          </div>
        ) : r.totals.all > 0 && <p className="ok-text mt">✓ Ngân hàng đủ câu cho mọi ô.</p>}
      </>}
    </Modal>
  );
}
