// Dựng file Word cho một mã đề: đề, đề kèm đáp án + lời giải, hoặc đáp án + lời giải riêng.
import { DocxWriter, TEXT_W } from './docx.js';
import { texToBlocks, splitQuestion, Ctx } from './tex-blocks.js';

const RED = 'C00000'; const BLUE = '0D3B80';
const LETTERS = ['A', 'B', 'C', 'D']; const SMALL = ['a', 'b', 'c', 'd'];
export const PART_OF = { TN: 'I', DS: 'II', TLN: 'III', TL: 'IV' };
const PART_HEAD = {
  I: ['PHẦN I. ', 'Câu trắc nghiệm nhiều phương án lựa chọn. Thí sinh trả lời từ câu 1 đến câu {n}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.'],
  II: ['PHẦN II. ', 'Câu trắc nghiệm đúng sai. Thí sinh trả lời từ câu 1 đến câu {n}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.'],
  III: ['PHẦN III. ', 'Câu trắc nghiệm trả lời ngắn. Thí sinh trả lời từ câu 1 đến câu {n}.'],
  IV: ['PHẦN IV. ', 'Tự luận. Thí sinh trình bày lời giải từ câu 1 đến câu {n}.'],
};

/** Ước lượng bề rộng (twip) của một đoạn để chọn cách xếp phương án. */
function inlineWidth(inl) {
  let w = 0;
  for (const n of inl) {
    if (n.t === 'text') w += n.s.length * 105;
    else if (n.t === 'math') {
      // phân số: lấy phần dài hơn của tử/mẫu; còn lại đếm ký tự
      const flat = n.xml.replace(/<m:den>.*?<\/m:den>/g, '').replace(/<m:(sub|sup|lim|deg)>.*?<\/m:\1>/g, (s) => '¸'.repeat(Math.ceil(s.replace(/<[^>]+>/g, '').length * 0.6)));
      w += flat.replace(/<[^>]+>/g, '').length * 125 + 60;
    } else if (n.t === 'br') w += 99999;
  }
  return w;
}

/**
 * Câu hỏi đã tách sẵn thành khối.
 * @param {{type:string, tex:string, correct?:number[]}} q
 */
export function prepareQuestion(q, ctx) {
  const sp = splitQuestion(q.tex);
  const correct = q.correct ?? sp.correct;
  return {
    type: q.type,
    stem: texToBlocks(sp.stem, ctx),
    choices: sp.choices?.map((c) => texToBlocks(c, ctx)) ?? null,
    correct,
    shortans: sp.shortans,
    shortansBlocks: sp.shortans != null ? texToBlocks(sp.shortans, ctx) : null,
    solution: sp.solution ? texToBlocks(sp.solution, ctx) : [],
  };
}

function choicesXml(w, pq, { mark, maxW }) {
  const isTF = pq.type === 'DS';
  const lab = (k) => {
    const ok = pq.correct.includes(k);
    const t = isTF ? `${SMALL[k]})` : `${LETTERS[k]}.`;
    return w.run(t, { b: true, color: mark && ok ? RED : BLUE, u: mark && ok && !isTF }) + w.run(' ');
  };
  const tfMark = (k) => (mark ? w.run(pq.correct.includes(k) ? '  (Đúng)' : '  (Sai)', { b: true, i: true, color: pq.correct.includes(k) ? RED : '595959' }) : '');
  const simple = pq.choices.every((bs) => bs.length <= 1 && bs.every((b) => b.t === 'p'));
  if (isTF) {
    return pq.choices.map((bs, k) => (simple
      ? w.para(lab(k) + w.inlines(bs[0]?.inl ?? []) + tfMark(k), { hanging: 340, align: 'justify' })
      : w.blocks(bs, { maxW: maxW - 340, first: lab(k) }) + (mark ? w.para(tfMark(k)) : ''))).join('');
  }
  if (simple) {
    const wid = Math.max(...pq.choices.map((bs) => inlineWidth(bs[0]?.inl ?? []))) + 420;
    const per = wid <= maxW / 4 - 60 ? 4 : wid <= maxW / 2 - 60 ? 2 : 1;
    const colW = maxW / per;
    const tabs = Array.from({ length: per - 1 }, (_, k) => colW * (k + 1));
    const out = [];
    for (let r = 0; r < 4; r += per) {
      const parts = [];
      for (let k = r; k < r + per; k++) parts.push((k > r ? '<w:r><w:tab/></w:r>' : '') + lab(k) + w.inlines(pq.choices[k][0]?.inl ?? []));
      out.push(w.para(parts.join(''), { tabs, hanging: per === 1 ? 340 : 0 }));
    }
    return out.join('');
  }
  // Phương án có hình/bảng: bảng không viền 4 hoặc 2 cột
  const hasBig = pq.choices.some((bs) => bs.some((b) => b.t === 'fig' && b.key && (w.figure(b.key)?.w ?? 0) * 20 > maxW / 4 - 200));
  const per = hasBig ? 2 : 4;
  const colW = maxW / per;
  const rows = [];
  for (let r = 0; r < 4; r += per) {
    rows.push(Array.from({ length: per }, (_, j) => ({ xml: w.blocks(pq.choices[r + j], { maxW: colW - 160, first: lab(r + j), align: 'left' }) })));
  }
  return w.simpleTable(rows, Array(per).fill(colW), { border: false, center: false });
}

function questionXml(w, pq, n, { mark, solutions }) {
  const lead = w.run(`Câu ${n}. `, { b: true, color: BLUE });
  const choices = pq.choices ? (maxW) => choicesXml(w, pq, { mark, maxW }) : null;
  let xml = w.blocks(pq.stem, { first: lead, choices });
  if (pq.choices && !hasChoicesInside(pq.stem)) xml += choicesXml(w, pq, { mark, maxW: TEXT_W });
  if (mark && pq.type === 'TLN') {
    xml += w.para(w.run('Đáp số: ', { b: true, color: RED }) + w.inlines(pq.shortansBlocks?.[0]?.inl ?? [{ t: 'text', s: pq.shortans ?? '?' }], { b: true, color: RED }));
  }
  if (solutions && pq.solution.length) {
    xml += w.blocks(pq.solution, { first: w.run('Lời giải. ', { b: true, i: true, color: BLUE }) });
  }
  return xml;
}
function hasChoicesInside(bs) { return bs.some((b) => b.t === 'choices' || (b.t === 'immini' && (hasChoicesInside(b.left) || hasChoicesInside(b.right)))); }

function headerXml(w, { tieuDe, maDe, lop, ten, mode }) {
  const t = tieuDe || {};
  const left = [
    w.para(w.run(t.headerPhai || `Toán ${lop}`, { b: true, caps: true }), { align: 'center', after: 0 }),
    w.para(w.run(t.lopHoc || `KHỐI ${lop}`, { b: true }), { align: 'center', after: 0 }),
    w.para(w.run('———————', {}), { align: 'center', after: 0 }),
  ].join('');
  const title = mode === 'dapan' ? 'ĐÁP ÁN VÀ LỜI GIẢI' : (t.tenTaiLieu || 'ĐỀ KIỂM TRA');
  const right = [
    w.para(w.run(title, { b: true, sz: 28 }), { align: 'center', after: 0 }),
    t.namHoc ? w.para(w.run(`Năm học ${t.namHoc}`, { b: true }), { align: 'center', after: 0 }) : '',
    w.para(w.run(t.chuDePhu || ten || '', { i: true }), { align: 'center', after: 0 }),
  ].join('');
  w.add(w.simpleTable([[{ xml: left }, { xml: right }]], [TEXT_W * 0.4, TEXT_W * 0.6], { border: false }));
  w.add(w.para('', { after: 60 }));
  const ma = w.simpleTable([[{ xml: w.para(w.run(`Mã đề ${maDe}`, { b: true }), { align: 'center', after: 0 }) }]], [1800], { border: true, center: false });
  if (mode === 'dapan') { w.add(ma); w.add(w.para('', { after: 60 })); return; }
  w.add(w.simpleTable([[{ xml: w.para(w.run('Họ và tên thí sinh: ……………………………………', {}) + w.run('\tSố báo danh: …………', {}), { tabs: [5600], after: 0 }) }, { xml: w.para(w.run(`Mã đề ${maDe}`, { b: true }), { align: 'center', after: 0 }) }]],
    [TEXT_W - 1800, 1800], { border: false }));
  w.add(w.para('', { after: 60 }));
}

function answerTableXml(w, preps, maDe) {
  const byPart = { I: [], II: [], III: [] };
  for (const pq of preps) {
    const p = PART_OF[pq.type];
    if (p === 'I') byPart.I.push(pq.correct.length ? LETTERS[pq.correct[0]] : '?');
    if (p === 'II') byPart.II.push(SMALL.map((l, k) => `${l}) ${pq.correct.includes(k) ? 'Đ' : 'S'}`).join('  '));
    if (p === 'III') byPart.III.push(pq.shortans ?? '?');
  }
  const cellP = (s, b) => w.para(w.run(s, { b }), { align: 'center', after: 0 });
  const block = (title, list, per) => {
    if (!list.length) return;
    w.add(w.para(w.run(title, { b: true, color: BLUE }), { before: 120, keepNext: true }));
    for (let s = 0; s < list.length; s += per) {
      const chunk = list.slice(s, s + per);
      const first = 1100; const cw = (TEXT_W - first) / per;
      w.add(w.simpleTable([
        [{ xml: cellP('Câu', true), shade: 'E3F2FD' }, ...chunk.map((_, k) => ({ xml: cellP(String(s + k + 1), true), shade: 'E3F2FD' }))],
        [{ xml: cellP('Đáp án', true) }, ...chunk.map((a) => ({ xml: cellP(a, false) }))],
      ], [first, ...Array(chunk.length).fill(cw)], { center: false }));
    }
  };
  w.add(w.para(w.run(`BẢNG ĐÁP ÁN — MÃ ĐỀ ${maDe}`, { b: true, sz: 26, color: BLUE }), { align: 'center', before: 120 }));
  block('Phần I. Trắc nghiệm nhiều phương án lựa chọn', byPart.I, 12);
  block('Phần II. Đúng/Sai', byPart.II, 4);
  block('Phần III. Trả lời ngắn', byPart.III, 6);
}

/**
 * @param {object} o
 * @param {string} o.ten tên bộ đề
 * @param {number|string} o.lop
 * @param {object} o.tieuDe tiêu đề in (set.options.tieuDe)
 * @param {string} o.maDe
 * @param {{type:string, tex:string, correct?:number[]}[]} o.questions theo thứ tự trong đề (tex đã trộn phương án)
 * @param {'de'|'full'|'dapan'} o.mode
 * @param {(key:string)=>Promise<{png,svg,w,h}|null>} o.loadFigure
 * @param {(path:string)=>Promise<{bytes}|null>} o.loadImage
 * @returns {Promise<{bytes:Uint8Array, warnings:{unknownMath:string[], unknownText:string[], missing:string[]}}>}
 */
export async function buildExamDocx(o) {
  const ctx = new Ctx();
  const preps = o.questions.map((q) => prepareQuestion(q, ctx));
  // Tải trước hình cần dùng
  const figs = new Map(); const imgs = new Map();
  const walk = (bs) => bs?.forEach((b) => {
    if (b.t === 'fig' && b.key) figs.set(b.key, null);
    if (b.t === 'fig' && b.img) imgs.set(b.img, null);
    if (b.t === 'immini') { walk(b.left); walk(b.right); }
    if (b.t === 'table') b.rows.forEach((r) => r.forEach((c) => walk(c.blocks)));
  });
  const withSol = o.mode !== 'de';
  for (const pq of preps) { walk(pq.stem); pq.choices?.forEach(walk); if (withSol) walk(pq.solution); }
  await Promise.all([...figs.keys()].map(async (k) => figs.set(k, await o.loadFigure(k).catch(() => null))));
  await Promise.all([...imgs.keys()].map(async (k) => imgs.set(k, await o.loadImage(k).catch(() => null))));

  const w = new DocxWriter({ figure: (k) => figs.get(k), image: (p) => imgs.get(p), footer: `${o.ten} – Mã đề ${o.maDe}` });
  headerXml(w, o);
  const counts = {};
  for (const pq of preps) counts[PART_OF[pq.type]] = (counts[PART_OF[pq.type]] ?? 0) + 1;

  if (o.mode === 'dapan') {
    answerTableXml(w, preps, o.maDe);
    w.add(w.para(w.run('LỜI GIẢI CHI TIẾT', { b: true, sz: 26, color: BLUE }), { align: 'center', before: 240 }));
  }
  let part = null; let n = 0;
  for (const pq of preps) {
    const p = PART_OF[pq.type];
    if (p !== part) {
      part = p; n = 0;
      const [a, b] = PART_HEAD[p];
      w.add(w.para(w.run(a, { b: true, color: BLUE }) + (o.mode === 'dapan' ? '' : w.run(b.replace('{n}', counts[p]), { b: true })), { before: 160, after: 60, keepNext: true, align: 'justify' }));
    }
    n++;
    if (o.mode === 'dapan') {
      let ans = '';
      if (p === 'I') ans = pq.correct.length ? LETTERS[pq.correct[0]] : '?';
      if (p === 'II') ans = SMALL.map((l, k) => `${l}) ${pq.correct.includes(k) ? 'Đúng' : 'Sai'}`).join('; ');
      const lead = w.run(`Câu ${n}. `, { b: true, color: BLUE }) + (p === 'III' ? w.run('Đáp số: ', { b: true, color: RED }) + w.inlines(pq.shortansBlocks?.[0]?.inl ?? [{ t: 'text', s: pq.shortans ?? '?' }], { b: true, color: RED })
        : ans ? w.run(`Đáp án: ${ans}`, { b: true, color: RED }) : '');
      w.add(w.para(lead, { keepNext: pq.solution.length > 0 }));
      if (pq.solution.length) w.add(w.blocks(pq.solution));
      continue;
    }
    w.add(questionXml(w, pq, n, { mark: o.mode === 'full', solutions: o.mode === 'full' }));
  }
  if (o.mode === 'de') w.add(w.para(w.run('———— HẾT ————', { b: true }), { align: 'center', before: 240 }));
  if (o.mode === 'full') { w.pageBreak(); answerTableXml(w, preps, o.maDe); }
  return {
    bytes: w.toZip(),
    warnings: { unknownMath: [...ctx.unknownMath], unknownText: [...ctx.unknownText], missing: [...w.missing] },
  };
}
