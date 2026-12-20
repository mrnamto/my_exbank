// Dựng file .docx (WordprocessingML) từ các khối trung gian, không cần thư viện ngoài
// (nén bằng fflate có sẵn). Công thức là OMML; hình là PNG kèm SVG (Word 2016+ hiện SVG nét,
// bản Word cũ và LibreOffice dùng PNG).
import { zipSync, strToU8 } from 'fflate';

export const PAGE = { w: 11906, h: 16838, top: 850, bottom: 850, left: 1134, right: 850 }; // A4, lề 1,5 / 2 / 1,5 cm
export const TEXT_W = PAGE.w - PAGE.left - PAGE.right; // twip
const EMU_PER_PT = 12700; const TW_PER_PT = 20;
const RED = 'C00000';

const x = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Kích thước ảnh PNG/JPEG (pixel) từ phần đầu tệp. */
export function imageSize(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { w: (bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19]) >>> 0, h: (bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]) >>> 0, ext: 'png' };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const mk = bytes[i + 1]; const len = bytes[i + 2] << 8 | bytes[i + 3];
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { h: bytes[i + 5] << 8 | bytes[i + 6], w: bytes[i + 7] << 8 | bytes[i + 8], ext: 'jpeg' };
      i += 2 + len;
    }
  }
  return { w: 400, h: 300, ext: 'png' };
}

export class DocxWriter {
  /**
   * @param {object} o
   * @param {(key:string)=>{png:Uint8Array, svg?:Uint8Array, w:number, h:number}|null} o.figure  hình TikZ đã dịch sẵn (w,h theo pt)
   * @param {(path:string)=>{bytes:Uint8Array}|null} o.image  ảnh \includegraphics
   */
  constructor({ figure, image, footer = '' }) {
    this.figure = figure; this.image = image; this.footer = footer;
    this.body = []; this.media = []; this.rels = []; this.mediaByKey = new Map();
    this.missing = new Set(); this.docPr = 1;
  }

  // ------------------------------------------------------------ run, đoạn
  run(text, st = {}) {
    if (text === '') return '';
    const pr = [st.font ? `<w:rFonts w:ascii="${st.font}" w:hAnsi="${st.font}"/>` : '', st.b ? '<w:b/><w:bCs/>' : '', st.i ? '<w:i/><w:iCs/>' : '', st.caps ? '<w:caps/>' : '',
      st.color ? `<w:color w:val="${st.color}"/>` : '', st.sz ? `<w:sz w:val="${st.sz}"/><w:szCs w:val="${st.sz}"/>` : '', st.u ? '<w:u w:val="single"/>' : '',
      st.hl ? `<w:shd w:val="clear" w:color="auto" w:fill="${st.hl}"/>` : ''].join('');
    const parts = String(text).split('\t');
    return parts.map((p, k) => `${k ? `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:tab/></w:r>` : ''}${p ? `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${x(st.upper ? p.toUpperCase() : p)}</w:t></w:r>` : ''}`).join('');
  }
  /** inline trung gian -> XML */
  inlines(inl, base = {}) {
    return inl.map((n) => {
      if (n.t === 'text') return this.run(n.s, { ...base, b: base.b || n.b, i: base.i || n.i, u: base.u || n.u, upper: n.upper });
      if (n.t === 'math') return n.xml;
      if (n.t === 'br') return '<w:r><w:br/></w:r>';
      if (n.t === 'raw') return n.xml;
      return '';
    }).join('');
  }
  pPr({ align, tabs, indent, hanging, keepNext, before, after, shade, border } = {}) {
    const t = tabs?.length ? `<w:tabs>${tabs.map((p) => `<w:tab w:val="left" w:pos="${Math.round(p)}"/>`).join('')}</w:tabs>` : '';
    const ind = indent || hanging ? `<w:ind w:left="${(indent || 0) + (hanging || 0)}"${hanging ? ` w:hanging="${hanging}"` : ''}/>` : '';
    const sp = before != null || after != null ? `<w:spacing${before != null ? ` w:before="${before}"` : ''}${after != null ? ` w:after="${after}"` : ''}/>` : '';
    const sh = shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : '';
    const bd = border ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="1565C0"/></w:pBdr>' : '';
    const inner = `${keepNext ? '<w:keepNext/>' : ''}${bd}${sh}${t}${sp}${ind}${align ? `<w:jc w:val="${align === 'justify' ? 'both' : align}"/>` : ''}`;
    return inner ? `<w:pPr>${inner}</w:pPr>` : '';
  }
  para(content, opt = {}) { return `<w:p>${this.pPr(opt)}${content}</w:p>`; }
  add(xml) { this.body.push(xml); }

  // ------------------------------------------------------------ hình
  media_(key, bytes, ext) {
    if (this.mediaByKey.has(key)) return this.mediaByKey.get(key);
    const n = this.media.length + 1;
    const name = `image${n}.${ext}`;
    const rid = `rIdImg${n}`;
    this.media.push({ name, bytes, ext });
    this.rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
    this.mediaByKey.set(key, rid);
    return rid;
  }
  /** Ảnh nằm trong dòng (w,h theo pt), co lại nếu rộng hơn maxW (twip). */
  drawing(pngRid, svgRid, wPt, hPt, maxW = TEXT_W) {
    let w = wPt; let h = hPt;
    const maxPt = maxW / TW_PER_PT;
    if (w > maxPt) { h = (h * maxPt) / w; w = maxPt; }
    const cx = Math.round(w * EMU_PER_PT); const cy = Math.round(h * EMU_PER_PT);
    const id = this.docPr++;
    const ext = svgRid ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${svgRid}"/></a:ext></a:extLst>` : '';
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Hinh ${id}"/>`
      + '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
      + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
      + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Hinh ${id}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${pngRid}">${ext}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
      + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }
  figXml(b, maxW) {
    if (b.key) {
      const f = this.figure(b.key);
      if (!f) { this.missing.add(b.key); return this.run('[Hình chưa dịch: ' + b.key + ']', { i: true, color: RED }); }
      const png = this.media_(b.key + '.png', f.png, 'png');
      const svg = f.svg ? this.media_(b.key + '.svg', f.svg, 'svg') : null;
      return this.drawing(png, svg, f.w, f.h, maxW);
    }
    const im = this.image(b.img);
    if (!im) { this.missing.add(b.img); return this.run('[Ảnh: ' + b.img + ']', { i: true, color: RED }); }
    const sz = imageSize(im.bytes);
    const rid = this.media_('img:' + b.img, im.bytes, sz.ext);
    // width=0.45\linewidth / width=5cm
    let wPt = 0.45 * TEXT_W / TW_PER_PT;
    const mw = /width\s*=\s*([\d.]+)\s*\\(?:line|text)width/.exec(b.opt || ''); const mc = /width\s*=\s*([\d.]+)\s*(cm|mm|pt)/.exec(b.opt || '');
    if (mw) wPt = parseFloat(mw[1]) * maxW / TW_PER_PT;
    else if (mc) wPt = parseFloat(mc[1]) * (mc[2] === 'cm' ? 28.35 : mc[2] === 'mm' ? 2.835 : 1);
    return this.drawing(rid, null, wPt, (wPt * sz.h) / sz.w, maxW);
  }

  // ------------------------------------------------------------ khối
  /** Danh sách khối -> XML (đoạn, bảng). first: inline chèn vào đầu đoạn đầu (vd "Câu 1."). */
  blocks(bs, { maxW = TEXT_W, first = '', choices = null, base = {}, align = 'justify' } = {}) {
    const out = [];
    let lead = first;
    const takeLead = () => { const l = lead; lead = ''; return l; };
    for (const b of bs) {
      if (b.t === 'p') {
        // xuống dòng \\ -> đoạn mới (tránh dòng căn đều bị giãn chữ)
        const lines = [[]];
        for (const n of b.inl) { if (n.t === 'br') lines.push([]); else lines[lines.length - 1].push(n); }
        lines.forEach((ln, k) => {
          if (k > 0 && ln[0]?.t === 'text') ln[0] = { ...ln[0], s: ln[0].s.replace(/^\s+/, '') };
          if (!ln.length && k > 0) return;
          out.push(this.para(takeLead() + this.inlines(ln, base), { align: b.align ?? align, indent: b.indent ? 284 : 0, after: k < lines.length - 1 ? 0 : undefined }));
        });
        continue;
      }
      if (lead) out.push(this.para(takeLead(), { align }));
      if (b.t === 'fig') out.push(this.para(this.figXml(b, maxW), { align: b.align ?? 'center' }));
      else if (b.t === 'table') out.push(this.table(b, maxW, base));
      else if (b.t === 'immini') out.push(this.immini(b, maxW, choices, base));
      else if (b.t === 'choices' && choices) out.push(choices(maxW));
    }
    if (lead) out.push(this.para(takeLead(), { align }));
    return out.join('');
  }

  tblPr(widthTw, border, { fixed = true, center = true } = {}) {
    const b = border ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')
      : ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="nil"/>`).join('');
    return `<w:tblPr><w:tblW w:w="${Math.round(widthTw)}" w:type="dxa"/>${center ? '<w:jc w:val="center"/>' : ''}<w:tblBorders>${b}</w:tblBorders>${fixed ? '<w:tblLayout w:type="fixed"/>' : ''}<w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
  }
  cell(content, w, { span = 1, vAlign = 'top', shade } = {}) {
    // ô bảng phải kết thúc bằng một đoạn (Word báo lỗi nếu ô kết thúc bằng bảng)
    const body = content && content.endsWith('</w:p>') ? content : (content || '') + '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';
    return `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}<w:vAlign w:val="${vAlign}"/></w:tcPr>${body}</w:tc>`;
  }

  /** Bảng số liệu trong đề: độ rộng cột theo độ dài nội dung, tối đa bằng khổ chữ. */
  table(b, maxW, base) {
    const ncol = Math.max(1, ...b.rows.map((r) => r.reduce((a, c) => a + c.span, 0)));
    const textLen = (bs) => bs.reduce((a, x) => a + (x.t === 'p' ? x.inl.reduce((m, n) => m + (n.t === 'text' ? n.s.length : n.t === 'math' ? Math.min(14, n.xml.replace(/<[^>]+>/g, '').length) : 0), 0) : 8), 0);
    const len = Array(ncol).fill(2);
    for (const r of b.rows) { let k = 0; for (const c of r) { if (c.span === 1) len[k] = Math.max(len[k], Math.min(40, textLen(c.blocks))); k += c.span; } }
    const natural = len.map((l) => l * 130 + 260);
    const tot = natural.reduce((a, v) => a + v, 0);
    const widths = tot > maxW ? natural.map((v) => (v * maxW) / tot) : natural;
    const W = widths.reduce((a, v) => a + v, 0);
    const grid = `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join('')}</w:tblGrid>`;
    const rows = b.rows.map((r) => {
      let k = 0;
      const cells = r.map((c) => {
        const w = widths.slice(k, k + c.span).reduce((a, v) => a + v, 0);
        const al = c.align ?? b.aligns[k] ?? 'center';
        k += c.span;
        return this.cell(this.blocks(c.blocks, { maxW: w - 140, base, align: al }).replace(/<w:p>(?!<w:pPr>)/g, `<w:p><w:pPr><w:jc w:val="${al}"/></w:pPr>`), w, { span: c.span, vAlign: 'center' });
      });
      while (k < ncol) { cells.push(this.cell('', widths[k])); k++; }
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join('')}</w:tr>`;
    }).join('');
    return `<w:tbl>${this.tblPr(W, b.border)}${grid}${rows}</w:tbl>${this.para('', { after: 0 })}`;
  }

  /** \immini: bảng 2 cột không viền, chữ bên trái, hình bên phải. */
  immini(b, maxW, choices, base) {
    const gap = 120;
    let wl = Math.round(maxW * b.ratio); let wr = maxW - wl;
    // cột hình vừa đủ rộng cho hình (nếu hình nhỏ hơn)
    const figW = Math.max(0, ...b.right.filter((x) => x.t === 'fig' && x.key).map((x) => (this.figure(x.key)?.w ?? 0) * TW_PER_PT + 200));
    if (figW && figW < wr) { wr = Math.max(figW, maxW * 0.25); wl = maxW - wr; }
    const left = this.blocks(b.left, { maxW: wl - gap, choices, base });
    const right = this.blocks(b.right, { maxW: wr - 140, base, align: 'center' });
    const cells = b.figLeft ? [this.cell(right, wr, { vAlign: 'center' }), this.cell(left, wl)] : [this.cell(left, wl), this.cell(right, wr, { vAlign: 'center' })];
    const grid = b.figLeft ? [wr, wl] : [wl, wr];
    return `<w:tbl>${this.tblPr(maxW, false, { center: false })}<w:tblGrid>${grid.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join('')}</w:tblGrid><w:tr>${cells.join('')}</w:tr></w:tbl>`;
  }

  /** Bảng đơn giản từ ô chữ (bảng đáp án, tiêu đề). cells: [[{xml, w?, shade?, span?}]] */
  simpleTable(rows, widths, { border = true, center = true } = {}) {
    const W = widths.reduce((a, v) => a + v, 0);
    return `<w:tbl>${this.tblPr(W, border, { center })}<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join('')}</w:tblGrid>`
      + rows.map((r) => { let k = 0; return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c) => { const span = c.span ?? 1; const w = widths.slice(k, k + span).reduce((a, v) => a + v, 0); k += span; return this.cell(c.xml, w, { span, vAlign: 'center', shade: c.shade }); }).join('')}</w:tr>`; }).join('')
      + '</w:tbl>';
  }

  pageBreak() { this.add('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); }

  // ------------------------------------------------------------ đóng gói
  toZip() {
    const NS = 'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const sect = `<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="${PAGE.top}" w:right="${PAGE.right}" w:bottom="${PAGE.bottom}" w:left="${PAGE.left}" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr>`;
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${this.body.join('')}${sect}</w:body></w:document>`;
    const fld = (code) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="999999"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${TEXT_W}"/></w:tabs><w:rPr><w:sz w:val="20"/></w:rPr></w:pPr>`
      + `${this.run(this.footer, { i: true, sz: 20 })}<w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:tab/><w:t xml:space="preserve">Trang </w:t></w:r>${fld('PAGE')}<w:r><w:t>/</w:t></w:r>${fld('NUMPAGES')}</w:p></w:ftr>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
    const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:updateFields w:val="false"/><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
<m:mathPr><m:mathFont m:val="Cambria Math"/><m:brkBin m:val="before"/><m:brkBinSub m:val="--"/><m:smallFrac m:val="0"/><m:dispDef/><m:lMargin m:val="0"/><m:rMargin m:val="0"/><m:defJc m:val="centerGroup"/><m:wrapIndent m:val="1440"/><m:intLim m:val="subSup"/><m:naryLim m:val="undOvr"/></m:mathPr></w:settings>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${this.rels.join('')}</Relationships>`;
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="svg" ContentType="image/svg+xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(this.footer)}</dc:title><dc:creator>Ngân hàng đề Toán</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
    const files = {
      '[Content_Types].xml': strToU8(types), '_rels/.rels': strToU8(rootRels), 'docProps/core.xml': strToU8(core),
      'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/settings.xml': strToU8(settings),
      'word/footer1.xml': strToU8(footer), 'word/_rels/document.xml.rels': strToU8(rels),
    };
    for (const m of this.media) files['word/media/' + m.name] = [m.bytes, { level: 0 }];
    return zipSync(files, { level: 6 });
  }
}
