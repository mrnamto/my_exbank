// Chuyển công thức LaTeX (phần trong $...$) sang OMML, dạng công thức gốc của Word:
// mở file trong Word là sửa được, MathType "Convert Equations" chuyển được.
// Viết riêng (không qua MathML) để kiểm soát đầu ra: phân số, căn, mũ/chỉ số, ngoặc co giãn,
// vectơ, góc, giới hạn, hệ (cases), ma trận, tổng/tích phân, \text, \mathbb, lệnh gõ tắt gotat.
//
// latexToOmml(src) -> { xml, unknown: string[] }   (unknown = lệnh chưa đổi được, in nguyên dạng chữ)

import { expandGotat } from './gotat.js';

// ---------------------------------------------------------------- Ký hiệu
const SYM = {
  // Hy Lạp
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς',
  tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  // Quan hệ, phép toán
  le: '≤', leq: '≤', leqslant: '⩽', ge: '≥', geq: '≥', geqslant: '⩾', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅',
  propto: '∝', ll: '≪', gg: '≫', pm: '±', mp: '∓', times: '×', div: '÷', cdot: '⋅', cdots: '⋯', ldots: '…', dots: '…', vdots: '⋮', ddots: '⋱',
  ast: '∗', star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', otimes: '⊗',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', nsubseteq: '⊈', cap: '∩', cup: '∪', setminus: '∖', smallsetminus: '∖',
  emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨',
  infty: '∞', partial: '∂', nabla: '∇', prime: '′', angle: '∠', measuredangle: '∡', triangle: '△', square: '□', perp: '⊥', parallel: '∥',
  nparallel: '∦', mid: '∣', nmid: '∤', backslash: '∖', degree: '°', ell: 'ℓ', hbar: 'ℏ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ',
  to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
  implies: '⟹', iff: '⟺', longrightarrow: '⟶', Longrightarrow: '⟹', longleftrightarrow: '⟷', Longleftrightarrow: '⟺', mapsto: '↦',
  uparrow: '↑', downarrow: '↓', nearrow: '↗', searrow: '↘', therefore: '∴', because: '∵',
  colon: ':', vert: '|', Vert: '‖', lvert: '|', rvert: '|', lVert: '‖', rVert: '‖', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  lbrace: '{', rbrace: '}', '{': '{', '}': '}', '|': '‖', '%': '%', '#': '#', '&': '&', _: '_', $: '$',
  frown: '⌢', smile: '⌣', dagger: '†', S: '§', checkmark: '✓', textdegree: '°', clubsuit: '♣', heartsuit: '♡',
};
// Lệnh tên hàm (chữ đứng)
const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth', 'log', 'ln', 'lg', 'exp',
  'det', 'dim', 'ker', 'deg', 'gcd', 'arg', 'hom', 'Pr']);
const LIMLIKE = new Set(['lim', 'max', 'min', 'sup', 'inf', 'limsup', 'liminf']);
const LIMNAME = { limsup: 'lim sup', liminf: 'lim inf' };
const NARY = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂' };
// Dấu trên/dưới
const ACCENT = { vec: '⃗', overrightarrow: '⃗', widehat: '̂', hat: '̂', tilde: '̃', widetilde: '̃', dot: '̇', ddot: '̈', check: '̌', breve: '̆', acute: '́', grave: '̀',
  overleftarrow: '⃖', overleftrightarrow: '⃡', mathring: '̊' };
const SPACE = { ',': '\u2009', ':': '\u205F', '>': '\u205F', ';': '\u2004', ' ': '\u00A0', quad: '\u2003', qquad: '\u2003\u2003', enspace: '\u2002', thinspace: '\u2009', '!': '' };
const IGNORE = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'limits', 'nolimits', 'nonumber', 'notag', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr',
  'biggl', 'biggr', 'left', 'right', 'middle', 'relax', 'allowbreak', 'nobreak', 'mathstrut', 'strut', 'protect', 'ensuremath', 'small', 'normalsize', 'large', 'Large', 'footnotesize', 'scriptsize']);
const NEG = { '=': '≠', '∈': '∉', '⊂': '⊄', '⊆': '⊈', '∥': '∦', '≡': '≢', '<': '≮', '>': '≯', '≤': '≰', '≥': '≱', '∼': '≁', '∃': '∄', '|': '∤', '∣': '∤' };
const DOUBLE = { A: '𝔸', B: '𝔹', C: 'ℂ', D: '𝔻', E: '𝔼', F: '𝔽', G: '𝔾', H: 'ℍ', I: '𝕀', J: '𝕁', K: '𝕂', L: '𝕃', M: '𝕄', N: 'ℕ', O: '𝕆', P: 'ℙ', Q: 'ℚ', R: 'ℝ', S: '𝕊', T: '𝕋', U: '𝕌', V: '𝕍', W: '𝕎', X: '𝕏', Y: '𝕐', Z: 'ℤ' };

const REL = new Set([...'=<>≤≥≠≈≡∼≃≅∝≪≫±∓×÷⋅∈∉∋⊂⊆⊃⊇∩∪∖∀∃∧∨→←↔⇒⇐⇔⟹⟺⟶⟷↦∥⊥∣∴∵,;:⩽⩾']);
const xmlEsc = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- Tách token
function tokenize(s) {
  const out = [];
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)\*?|^\\(.)/s.exec(s.slice(i));
      if (!m) { i++; continue; }
      if (m[1]) out.push({ t: 'cmd', v: m[1], star: m[0].endsWith('*') });
      else out.push({ t: 'cmd', v: m[2] === '\n' ? ' ' : m[2], sym: true });
      i += m[0].length;
      // khoảng trắng sau tên lệnh chữ bị bỏ
      if (m[1]) while (i < s.length && /\s/.test(s[i])) i++;
      continue;
    }
    if (c === '%') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (/\s/.test(c)) { out.push({ t: 'sp' }); while (i < s.length && /\s/.test(s[i])) i++; continue; }
    out.push({ t: 'ch', v: c });
    i++;
  }
  return out;
}

// ---------------------------------------------------------------- Cây
// Nút: {k:'r', text, sty?, nor?}  {k:'f', num, den, lin?}  {k:'rad', e, deg}  {k:'sup'|'sub'|'subsup', e, sub, sup}
//      {k:'acc', chr, e}  {k:'bar', pos, e}  {k:'d', beg, end, parts:[row]}  {k:'eqArr', rows}  {k:'m', rows}
//      {k:'limLow'|'limUpp', e, lim}  {k:'nary', chr, sub, sup, e}  {k:'grp', e}  {k:'func', name, e}  {k:'gch', chr, pos, e}
class Parser {
  constructor(src, unknown) { this.tk = tokenize(src); this.i = 0; this.unknown = unknown; this.style = null; }
  peek() { return this.tk[this.i]; }
  next() { return this.tk[this.i++]; }
  skipSp() { while (this.peek()?.t === 'sp') this.i++; }

  /** Đọc một dãy tới khi gặp ký tự dừng (}, &, \\, \end, \right, \middle). */
  parseRow(stop = {}) {
    const row = [];
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (t.t === 'ch' && t.v === '}' && stop.brace) break;
      if (t.t === 'ch' && t.v === ']' && stop.bracket) break;
      if (t.t === 'ch' && t.v === '&' && stop.amp) break;
      if (t.t === 'cmd' && t.v === '\\' && stop.nl) break;
      if (t.t === 'cmd' && (t.v === 'end' || t.v === 'right' || t.v === 'middle') && stop.env) break;
      if (t.t === 'cmd' && (t.v === 'right' || t.v === 'middle') && stop.right) break;
      if (t.t === 'ch' && t.v === '}' && !stop.brace) { this.i++; continue; } // ngoặc thừa
      const node = this.parseAtom(row);
      if (node === null) continue;
      if (node === undefined) break;
      this.attachScripts(row, node);
    }
    return row;
  }

  /** Mũ, chỉ số, dấu phẩy trên sau một nút. */
  attachScripts(row, node) {
    let sub = null; let sup = null; let limits = node.limits;
    for (;;) {
      const save = this.i;
      this.skipSp();
      const t = this.peek();
      if (t?.t === 'cmd' && (t.v === 'limits' || t.v === 'nolimits')) { limits = t.v === 'limits'; this.i++; continue; }
      if (t?.t === 'ch' && t.v === '^' && !sup) { this.i++; sup = this.arg(); continue; }
      if (t?.t === 'ch' && t.v === '_' && !sub) { this.i++; sub = this.arg(); continue; }
      if (t?.t === 'ch' && t.v === "'") {
        let p = ''; while (this.peek()?.t === 'ch' && this.peek().v === "'") { p += '′'; this.i++; }
        const pr = [{ k: 'r', text: p }];
        if (!sup) { if (node.k === 'r' && !node.sty) { node = { ...node, text: node.text + p }; } else sup = pr; continue; }
      }
      this.i = save;
      break;
    }
    if (node.k === 'nary') { node.sub = sub; node.sup = sup; row.push(node); return; }
    if (node.lim || node.fn) {
      // lim, max, min: chỉ số luôn đặt dưới (cách viết SGK); sin, log...: m:func như Word
      let f = node;
      if (node.lim) { if (sub) f = { k: 'limLow', e: [node], lim: plusMinusSup(sub) }; if (sup) f = { k: 'sup', e: [f], sup }; }
      else if (sub && sup) f = { k: 'subsup', e: [node], sub, sup };
      else if (sub) f = { k: 'sub', e: [node], sub };
      else if (sup) f = { k: 'sup', e: [node], sup };
      row.push({ k: 'func', f, e: this.funcArg() });
      return;
    }
    if (limits && (sub || sup)) {
      if (sub) node = { k: 'limLow', e: [node], lim: sub };
      if (sup) node = { k: 'limUpp', e: [node], lim: sup };
      row.push(node); return;
    }
    if (sub && sup) row.push({ k: 'subsup', e: [node], sub, sup });
    else if (sub) row.push({ k: 'sub', e: [node], sub });
    else if (sup) row.push({ k: 'sup', e: [node], sup });
    else row.push(node);
  }

  /** Đối số của hàm (sin x, lim f(x)...): một nguyên tố tiếp theo, hoặc cả cặp ngoặc (...). */
  funcArg() {
    const save = this.i;
    this.skipSp();
    const t = this.peek();
    const stopCh = /^[=<>+\-,;:.)\]}&|!?*\/^_']$/;
    if (!t || (t.t === 'ch' && stopCh.test(t.v))) { this.i = save; return []; }
    if (t.t === 'cmd' && (t.sym || ['end', 'right', 'middle', 'limits', 'nolimits'].includes(t.v) || (SYM[t.v] && REL.has(SYM[t.v])))) { this.i = save; return []; }
    const row = [];
    if (!this.paren(row)) { const n = this.parseAtom(row); if (n) this.attachScripts(row, n); }
    this.paren(row); // f(x), \overline{C}(x): lấy luôn cặp ngoặc ngay sau
    return row;
  }
  /** Vị trí ngoặc đóng ) hoặc ] khớp với ngoặc mở vừa đọc (token i-1), -1 nếu không có. */
  matchBracket(from) {
    let depth = 1; let brace = 0;
    for (let k = from; k < this.tk.length; k++) {
      const x = this.tk[k];
      if (x.t === 'cmd' && (x.v === '\\' || x.v === 'end' || x.v === 'right' || x.v === 'middle') && !brace) return -1;
      if (x.t === 'cmd' && x.v === 'left') { // bỏ qua cả cụm \left ... \right
        let d = 0;
        for (; k < this.tk.length; k++) { const y = this.tk[k]; if (y.t === 'cmd' && y.v === 'left') d++; if (y.t === 'cmd' && y.v === 'right' && --d === 0) { k++; break; } }
        continue;
      }
      if (x.t !== 'ch') continue;
      if (x.v === '{') brace++;
      else if (x.v === '}') { if (--brace < 0) return -1; }
      else if (brace) continue;
      else if (x.v === '&') return -1;
      else if (x.v === '(' || x.v === '[') depth++;
      else if ((x.v === ')' || x.v === ']') && --depth === 0) return k;
    }
    return -1;
  }

  /** Nếu token kế tiếp là ( hoặc [ thì đọc tới ngoặc đóng tương ứng vào row. */
  paren(row) {
    const t = this.peek();
    if (!(t?.t === 'ch' && (t.v === '(' || t.v === '['))) return false;
    if (this.matchBracket(this.i + 1) < 0) return false;
    const n = this.parseAtom(row);
    if (n) this.attachScripts(row, n);
    return true;
  }

  /** Một đối số: {nhóm} hoặc một token. */
  arg() {
    this.skipSp();
    const t = this.peek();
    if (!t) return [];
    if (t.t === 'ch' && t.v === '{') { this.i++; const r = this.parseRow({ brace: true }); this.i++; return r; }
    const row = [];
    const n = this.parseAtom(row);
    if (n) row.push(n);
    return row;
  }
  /** Đối số tuỳ chọn [..] */
  optArg() {
    this.skipSp();
    const t = this.peek();
    if (t?.t === 'ch' && t.v === '[') { this.i++; const r = this.parseRow({ bracket: true }); this.i++; return r; }
    return null;
  }
  /** Chữ thô trong {..} (tên môi trường, đặc tả cột) */
  rawGroup() {
    this.skipSp();
    if (!(this.peek()?.t === 'ch' && this.peek().v === '{')) return '';
    this.i++;
    let depth = 1; let s = '';
    for (let t; (t = this.next());) {
      if (t.t === 'ch' && t.v === '{') depth++;
      if (t.t === 'ch' && t.v === '}' && --depth === 0) break;
      s += t.t === 'cmd' ? '\\' + t.v : t.t === 'sp' ? ' ' : t.v;
    }
    return s;
  }
  /** Ký tự ngoặc sau \left, \right, \big... */
  delimChar() {
    this.skipSp();
    const t = this.next();
    if (!t) return '';
    if (t.t === 'ch') return t.v === '.' ? '' : t.v;
    if (t.t === 'cmd') return t.v === '{' ? '{' : t.v === '}' ? '}' : t.v === '|' ? '‖' : SYM[t.v] ?? '';
    return '';
  }

  styled(text) {
    const st = this.style;
    if (st === 'bb') return { k: 'r', text: [...text].map((c) => DOUBLE[c] ?? c).join('') };
    if (st) return { k: 'r', text, sty: st };
    return { k: 'r', text };
  }

  /** Trả về nút, null (không sinh gì), hoặc undefined (hết). */
  parseAtom(row) {
    const t = this.next();
    if (!t) return undefined;
    if (t.t === 'sp') return this.style === 'text' ? { k: 'r', text: ' ', nor: true } : null;
    if (t.t === 'ch') {
      const c = t.v;
      if (c === '{') { const r = this.parseRow({ brace: true }); this.i++; return r.length === 1 ? r[0] : { k: 'grp', e: r }; }
      if (c === '(' || c === '[') {
        // Ghép cặp ngoặc thành m:d (như Word tự dựng), kể cả khoảng nửa mở (0;1]
        const k = this.matchBracket(this.i);
        if (k > 0) {
          const inner = [];
          while (this.i < k) { const n = this.parseAtom(inner); if (n === undefined) break; if (n) this.attachScripts(inner, n); }
          const close = this.next().v;
          return { k: 'd', beg: c, end: close, parts: [inner] };
        }
      }
      if (c === '~') return { k: 'r', text: '\u00A0' };
      if (c === '^' || c === '_') { const a = this.arg(); return c === '^' ? { k: 'sup', e: [], sup: a } : { k: 'sub', e: [], sub: a }; }
      if (c === '-') return { k: 'r', text: '−' };
      if (c === '*') return { k: 'r', text: '∗' };
      if (c === '&') return null;
      if (/[A-Za-z]/.test(c)) return this.styled(c);
      return { k: 'r', text: c, ...(this.style && /[0-9]/.test(c) ? { sty: this.style === 'bb' ? null : this.style } : {}) };
    }
    // Lệnh
    const v = t.v;
    if (t.sym) {
      if (SPACE[v] !== undefined) return SPACE[v] ? { k: 'r', text: SPACE[v] } : null;
      if (v === '\\') return null;
      if (SYM[v]) return { k: 'r', text: SYM[v] };
      return { k: 'r', text: v };
    }
    if (SPACE[v] !== undefined) return { k: 'r', text: SPACE[v] };
    if (v === 'hspace' || v === 'hskip' || v === 'mkern' || v === 'kern') { this.rawGroup(); return { k: 'r', text: '\u2009' }; }
    if (v === 'left') {
      const beg = this.delimChar();
      const parts = [this.parseRow({ right: true })];
      let end = '';
      for (;;) {
        const n = this.next();
        if (!n) break;
        if (n.v === 'middle') { const ch = this.delimChar(); parts.push([{ k: 'r', text: ch }]); parts.push(this.parseRow({ right: true })); continue; }
        if (n.v === 'right') { end = this.delimChar(); break; }
      }
      // \middle: gộp vào một ngoặc, ký tự giữa để dạng chữ
      return { k: 'd', beg, end, parts: [parts.flat()] };
    }
    if (/^[Bb]igg?[lrm]?$/.test(v)) { const ch = this.delimChar(); return ch ? { k: 'r', text: ch } : null; }
    if (v === 'right' || v === 'middle') { this.delimChar(); return null; }
    if (IGNORE.has(v)) return null;
    if (v === 'frac' || v === 'dfrac' || v === 'tfrac' || v === 'cfrac') { const num = this.arg(); const den = this.arg(); return { k: 'f', num, den }; }
    if (v === 'binom' || v === 'dbinom' || v === 'tbinom') { const a = this.arg(); const b = this.arg(); return { k: 'd', beg: '(', end: ')', parts: [[{ k: 'f', num: a, den: b, noBar: true }]] }; }
    if (v === 'sqrt') { const deg = this.optArg(); const e = this.arg(); return { k: 'rad', e, deg }; }
    if (ACCENT[v]) { const e = this.arg(); return { k: 'acc', chr: ACCENT[v], e }; }
    if (v === 'overline' || v === 'bar') { const e = this.arg(); return { k: 'bar', pos: 'top', e }; }
    if (v === 'underline') { const e = this.arg(); return { k: 'bar', pos: 'bot', e }; }
    if (v === 'overbrace' || v === 'underbrace') { const e = this.arg(); return { k: 'gch', chr: v === 'overbrace' ? '⏞' : '⏟', pos: v === 'overbrace' ? 'top' : 'bot', e }; }
    if (v === 'overset' || v === 'stackrel' || v === 'underset') {
      const top = this.arg(); const base = this.arg();
      if (v === 'overset' && top.length === 1 && top[0].k === 'r' && top[0].text === '⌢') return { k: 'acc', chr: '⌢', e: base };
      return { k: v === 'underset' ? 'limLow' : 'limUpp', e: base, lim: top };
    }
    if (v === 'not') {
      const save = this.i; const n = this.parseAtom([]);
      if (n?.k === 'r' && NEG[n.text]) return { k: 'r', text: NEG[n.text] };
      this.i = save; return { k: 'r', text: '/' };
    }
    if (v === 'neq') return { k: 'r', text: '≠' };
    if (LIMLIKE.has(v)) return { k: 'r', text: LIMNAME[v] ?? v, sty: 'p', lim: true };
    if (FUNCS.has(v)) return { k: 'r', text: v, sty: 'p', fn: true };
    if (v === 'operatorname') { const e = this.arg(); return { k: 'r', text: flatText(e), sty: 'p', fn: true }; }
    if (NARY[v]) return { k: 'nary', chr: NARY[v] };
    if (v === 'mathbb' || v === 'Bbb') return this.withStyle('bb');
    if (v === 'mathrm' || v === 'rm' || v === 'textrm' || v === 'textup' || v === 'mathup') return this.withStyle('p');
    if (v === 'mathbf' || v === 'bf' || v === 'boldsymbol' || v === 'bm' || v === 'pmb') return this.withStyle(v === 'boldsymbol' || v === 'bm' ? 'bi' : 'b');
    if (v === 'mathit' || v === 'it') return this.withStyle('i');
    if (v === 'mathscr' || v === 'mathcal') { const e = this.arg(); return { k: 'scr', scr: v === 'mathscr' ? 'script' : 'script', e }; }
    if (v === 'mathsf' || v === 'mathtt') return this.withStyle('p');
    if (v === 'text' || v === 'mbox' || v === 'textnormal' || v === 'textbf' || v === 'textit' || v === 'hbox' || v === 'texttt' || v === 'textsf') {
      return this.textArg(v === 'textbf' ? 'b' : v === 'textit' ? 'i' : null);
    }
    if (v === 'color') { this.rawGroup(); return null; }
    if (v === 'textcolor') { this.rawGroup(); return { k: 'grp', e: this.arg() }; }
    if (v === 'boxed' || v === 'fbox' || v === 'phantom' || v === 'hphantom' || v === 'vphantom') {
      const e = this.arg(); return v.includes('phantom') ? null : { k: 'grp', e };
    }
    if (v === 'pmod') { const e = this.arg(); return { k: 'grp', e: [{ k: 'r', text: '\u2003(mod\u00A0', sty: 'p' }, ...e, { k: 'r', text: ')' }] }; }
    if (v === 'bmod' || v === 'mod') return { k: 'r', text: ' mod ', sty: 'p' };
    if (v === 'begin') return this.env();
    if (v === 'end') { this.rawGroup(); return null; }
    if (v === 'sodo' || v === 'dv') { /* đã khai triển ở gotat.js */ }
    if (SYM[v]) return { k: 'r', text: SYM[v] };
    this.unknown.add('\\' + v);
    return { k: 'r', text: '\\' + v, sty: 'p' };
  }

  withStyle(st) {
    const old = this.style; this.style = st;
    const e = this.arg();
    this.style = old;
    return e.length === 1 ? e[0] : { k: 'grp', e };
  }

  /** \text{...}: chữ thường trong công thức (có thể chứa $..$ lồng). */
  textArg(bold) {
    this.skipSp();
    if (!(this.peek()?.t === 'ch' && this.peek().v === '{')) { const n = this.parseAtom([]); return n; }
    this.i++;
    const nodes = []; let buf = ''; let depth = 1;
    const flush = () => { if (buf) nodes.push({ k: 'r', text: buf, nor: true, b: bold === 'b', it: bold === 'i' }); buf = ''; };
    for (let t; (t = this.next());) {
      if (t.t === 'ch' && t.v === '{') { depth++; continue; }
      if (t.t === 'ch' && t.v === '}') { if (--depth === 0) break; continue; }
      if (t.t === 'ch' && t.v === '$') {
        flush();
        const inner = []; const old = this.style; this.style = null;
        while (this.peek() && !(this.peek().t === 'ch' && this.peek().v === '$')) { const n = this.parseAtom(inner); if (n) this.attachScripts(inner, n); }
        this.i++; this.style = old;
        nodes.push(...inner); continue;
      }
      if (t.t === 'sp') { buf += ' '; continue; }
      if (t.t === 'cmd') {
        if (SPACE[t.v] !== undefined) { buf += SPACE[t.v] || ''; continue; }
        if (t.sym) { buf += SYM[t.v] ?? t.v; continue; }
        if (SYM[t.v]) { buf += SYM[t.v]; continue; }
        if (/^(textbf|textit|emph|text)$/.test(t.v)) continue; // giữ chữ bên trong
        this.unknown.add('\\' + t.v); buf += '\\' + t.v; continue;
      }
      buf += t.v === '~' ? '\u00A0' : t.v;
    }
    flush();
    return nodes.length === 1 ? nodes[0] : { k: 'grp', e: nodes };
  }

  /** Môi trường trong công thức: cases, array, matrix, aligned... */
  env() {
    const name = this.rawGroup().replace(/\*$/, '');
    if (name === 'array' || name === 'tabular') this.rawGroup();
    if (name === 'alignedat') this.rawGroup();
    const rows = [];
    for (;;) {
      const cells = [];
      for (;;) {
        cells.push(this.parseRow({ amp: true, nl: true, env: true }));
        const t = this.peek();
        if (t?.t === 'ch' && t.v === '&') { this.i++; continue; }
        break;
      }
      rows.push(cells);
      const t = this.next();
      if (!t) break;
      if (t.t === 'cmd' && t.v === '\\') { this.optArg(); this.skipSp(); if (this.peek()?.t === 'cmd' && this.peek().v === 'hline') this.i++; continue; }
      if (t.t === 'cmd' && t.v === 'end') { this.rawGroup(); break; }
      if (t.t === 'cmd' && (t.v === 'right' || t.v === 'middle')) { this.i--; break; }
    }
    while (rows.length && rows[rows.length - 1].every((c) => c.length === 0)) rows.pop();
    for (const r of rows) for (const c of r) { const k = c.findIndex((n) => n.k === 'r' && n.text === 'hline'); if (k >= 0) c.splice(k, 1); }
    const sep = { k: 'r', text: '\u2003' };
    const joined = () => rows.map((cells) => cells.flatMap((c, i) => (i ? [sep, ...c] : c)));
    switch (name) {
      case 'cases': case 'dcases': return { k: 'd', beg: '{', end: '', parts: [[{ k: 'eqArr', rows: joined() }]] };
      case 'rcases': return { k: 'd', beg: '', end: '}', parts: [[{ k: 'eqArr', rows: joined() }]] };
      case 'aligned': case 'align': case 'gathered': case 'split': case 'alignedat': case 'eqnarray':
        return { k: 'eqArr', rows: rows.map((cells) => cells.flat()) };
      case 'pmatrix': return { k: 'd', beg: '(', end: ')', parts: [[{ k: 'm', rows }]] };
      case 'bmatrix': return { k: 'd', beg: '[', end: ']', parts: [[{ k: 'm', rows }]] };
      case 'vmatrix': return { k: 'd', beg: '|', end: '|', parts: [[{ k: 'm', rows }]] };
      case 'Vmatrix': return { k: 'd', beg: '‖', end: '‖', parts: [[{ k: 'm', rows }]] };
      case 'matrix': case 'smallmatrix': case 'array': case 'tabular': return { k: 'm', rows };
      default:
        this.unknown.add(`\\begin{${name}}`);
        return { k: 'm', rows };
    }
  }
}

/** x→0^+ trong chỉ số giới hạn: viết 0⁺ (ký tự mũ) để mọi trình đọc OMML hiện đúng. */
function plusMinusSup(row) {
  return row.map((n) => {
    if (n.k === 'sup' && n.e.length === 1 && n.e[0].k === 'r' && n.sup.length === 1 && n.sup[0].k === 'r' && /^[+−]$/.test(n.sup[0].text)) {
      return { ...n.e[0], text: n.e[0].text + (n.sup[0].text === '+' ? '⁺' : '⁻') };
    }
    return n;
  });
}

function flatText(row) { return row.map((n) => (n.k === 'r' ? n.text : n.e ? flatText(n.e) : '')).join(''); }

// ---------------------------------------------------------------- Xuất XML
const W_FONT = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';
const W_TEXT = (b, i) => `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}</w:rPr>`;

function runXml(n) {
  let pr = '';
  if (n.nor) pr = `<m:rPr><m:nor/></m:rPr>${W_TEXT(n.b, n.it)}`;
  else if (n.scr || n.sty) pr = `<m:rPr>${n.scr ? `<m:scr m:val="${n.scr}"/>` : ''}${n.sty ? `<m:sty m:val="${n.sty}"/>` : ''}</m:rPr>${W_FONT}`;
  else pr = W_FONT;
  return `<m:r>${pr}<m:t xml:space="preserve">${xmlEsc(n.text)}</m:t></m:r>`;
}

/** Gộp các run liền nhau cùng kiểu (vd 2 , 5 -> "2,5"). */
function mergeRuns(row) {
  const out = [];
  for (const n of row) {
    const last = out[out.length - 1];
    if (n.k === 'r' && last?.k === 'r' && !n.lim && !last.lim && (last.sty ?? '') === (n.sty ?? '') && !!last.nor === !!n.nor && !!last.b === !!n.b && !!last.it === !!n.it && (last.scr ?? '') === (n.scr ?? '')) {
      out[out.length - 1] = { ...last, text: last.text + n.text };
    } else out.push(n);
  }
  return out;
}

const e = (row) => `<m:e>${rowXml(row)}</m:e>`;
const CTRL = `<m:ctrlPr>${W_FONT}</m:ctrlPr>`;

function rowXml(row) {
  if (!row || !row.length) return '';
  return mergeRuns(row).map(nodeXml).join('');
}

function nodeXml(n) {
  switch (n.k) {
    case 'r': return runXml(n);
    case 'grp': return rowXml(n.e);
    case 'scr': return rowXml(n.e.map((x) => (x.k === 'r' && !x.nor ? { ...x, scr: n.scr, sty: 'p' } : x)));
    case 'f': return `<m:f><m:fPr>${n.noBar ? '<m:type m:val="noBar"/>' : ''}${CTRL}</m:fPr><m:num>${rowXml(n.num)}</m:num><m:den>${rowXml(n.den)}</m:den></m:f>`;
    case 'rad': return n.deg
      ? `<m:rad><m:radPr>${CTRL}</m:radPr><m:deg>${rowXml(n.deg)}</m:deg>${e(n.e)}</m:rad>`
      : `<m:rad><m:radPr><m:degHide m:val="1"/>${CTRL}</m:radPr><m:deg/>${e(n.e)}</m:rad>`;
    case 'sup': return `<m:sSup><m:sSupPr>${CTRL}</m:sSupPr>${e(n.e)}<m:sup>${rowXml(n.sup)}</m:sup></m:sSup>`;
    case 'sub': return `<m:sSub><m:sSubPr>${CTRL}</m:sSubPr>${e(n.e)}<m:sub>${rowXml(n.sub)}</m:sub></m:sSub>`;
    case 'subsup': return `<m:sSubSup><m:sSubSupPr>${CTRL}</m:sSubSupPr>${e(n.e)}<m:sub>${rowXml(n.sub)}</m:sub><m:sup>${rowXml(n.sup)}</m:sup></m:sSubSup>`;
    case 'acc': return `<m:acc><m:accPr><m:chr m:val="${n.chr}"/>${CTRL}</m:accPr>${e(n.e)}</m:acc>`;
    case 'bar': return `<m:bar><m:barPr><m:pos m:val="${n.pos}"/>${CTRL}</m:barPr>${e(n.e)}</m:bar>`;
    case 'gch': return `<m:groupChr><m:groupChrPr><m:chr m:val="${n.chr}"/><m:pos m:val="${n.pos}"/>${CTRL}</m:groupChrPr>${e(n.e)}</m:groupChr>`;
    case 'd': return `<m:d><m:dPr><m:begChr m:val="${xmlEsc(n.beg)}"/><m:endChr m:val="${xmlEsc(n.end)}"/>${CTRL}</m:dPr>${n.parts.map(e).join('')}</m:d>`;
    case 'eqArr': return `<m:eqArr><m:eqArrPr>${CTRL}</m:eqArrPr>${n.rows.map(e).join('')}</m:eqArr>`;
    case 'm': {
      const cols = Math.max(1, ...n.rows.map((r) => r.length));
      return `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${cols}"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs>${CTRL}</m:mPr>`
        + n.rows.map((r) => `<m:mr>${Array.from({ length: cols }, (_, i) => e(r[i] ?? [])).join('')}</m:mr>`).join('') + '</m:m>';
    }
    case 'func': return `<m:func><m:funcPr>${CTRL}</m:funcPr><m:fName>${nodeXml(n.f)}</m:fName><m:e>${rowXml(n.e)}</m:e></m:func>`;
    case 'limLow': return `<m:limLow><m:limLowPr>${CTRL}</m:limLowPr>${e(n.e)}<m:lim>${rowXml(n.lim)}</m:lim></m:limLow>`;
    case 'limUpp': return `<m:limUpp><m:limUppPr>${CTRL}</m:limUppPr>${e(n.e)}<m:lim>${rowXml(n.lim)}</m:lim></m:limUpp>`;
    case 'nary': {
      const isInt = /[∫∬∭∮]/.test(n.chr);
      return `<m:nary><m:naryPr><m:chr m:val="${n.chr}"/><m:limLoc m:val="${isInt ? 'subSup' : 'undOvr'}"/>${n.sub ? '' : '<m:subHide m:val="1"/>'}${n.sup ? '' : '<m:supHide m:val="1"/>'}${CTRL}</m:naryPr>`
        + `<m:sub>${rowXml(n.sub)}</m:sub><m:sup>${rowXml(n.sup)}</m:sup><m:e>${rowXml(n.body ?? [])}</m:e></m:nary>`;
    }
    default: return '';
  }
}

/** Phần thân sau \sum/\int được đưa vào m:e của nary (tới hết dãy hoặc gặp quan hệ =, <...). */
function nestNary(row) {
  const out = [];
  for (let i = 0; i < row.length; i++) {
    const n = row[i];
    if (n.k === 'nary') {
      const body = [];
      while (i + 1 < row.length && !(row[i + 1].k === 'r' && /^[=<>≤≥≠≈,;]/.test(row[i + 1].text))) body.push(row[++i]);
      out.push({ ...n, body: nestNary(body) });
    } else out.push(deep(n));
  }
  return out;
}
function deep(n) {
  const m = { ...n };
  for (const key of ['e', 'num', 'den', 'sub', 'sup', 'lim', 'deg']) if (Array.isArray(m[key])) m[key] = nestNary(m[key]);
  if (m.parts) m.parts = m.parts.map(nestNary);
  if (m.f) m.f = deep(m.f);
  if (m.rows) m.rows = m.rows.map((r) => (Array.isArray(r[0]) || r.length === 0 ? r.map((c) => (Array.isArray(c) ? nestNary(c) : c)) : nestNary(r)));
  return m;
}

/**
 * Chuyển một công thức. Không bao giờ ném lỗi: lệnh lạ in nguyên dạng và báo trong unknown.
 * @param {string} src nội dung giữa hai dấu $
 */
export function latexToOmml(src) {
  const unknown = new Set();
  let row;
  try {
    const p = new Parser(expandGotat(src), unknown);
    row = nestNary(p.parseRow());
  } catch (err) {
    unknown.add('[lỗi phân tích] ' + err.message);
    row = [{ k: 'r', text: src, sty: 'p' }];
  }
  return { xml: `<m:oMath>${rowXml(row)}</m:oMath>`, unknown: [...unknown] };
}
