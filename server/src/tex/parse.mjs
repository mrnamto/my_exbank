// Bộ tách đề exlite: mỗi \begin{ex}...\end{ex} thành một câu hỏi.
// Dùng chung cho công cụ dòng lệnh (tools/extract-bank.mjs) và API (tải đề mới lên).

export const PARTS = { PhanI: 'I', PhanII: 'II', PhanIII: 'III', PhanIV: 'IV' };
export const TYPE_BY_PART = { I: 'TN', II: 'DS', III: 'TLN', IV: 'TL' };

/** Vị trí ký tự % bắt đầu chú thích (bỏ qua \%), hoặc -1. */
function commentStart(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') { i++; continue; }
    if (line[i] === '%') return i;
  }
  return -1;
}

/** Thay phần chú thích bằng khoảng trắng (giữ nguyên độ dài để vị trí không lệch). */
export function maskComments(tex) {
  return tex.split('\n').map((l) => {
    const c = commentStart(l);
    return c < 0 ? l : l.slice(0, c) + ' '.repeat(l.length - c);
  }).join('\n');
}

/** Từ vị trí ngay sau tên lệnh, bỏ khoảng trắng, đọc [tùy chọn] nếu có. */
function skipSpaces(s, i) { while (i < s.length && /\s/.test(s[i])) i++; return i; }

/** Đọc nhóm {...} bắt đầu tại s[i] === '{'. Trả về {start, end, inner} (end là vị trí sau '}'). */
export function readGroup(s, i, open = '{', close = '}') {
  if (s[i] !== open) return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (ch === '\\') { j++; continue; }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return { start: i, end: j + 1, inner: s.slice(i + 1, j) };
    }
  }
  return null;
}

/**
 * Tìm lệnh \name trong s (đã che chú thích), đọc [opt] và n nhóm {}.
 * Trả về {start, end, opt, args:[{start,end,inner}]} với vị trí tuyệt đối.
 */
export function findCommand(masked, name, nArgs, from = 0) {
  const re = new RegExp('\\\\' + name + '(?![A-Za-z])', 'g');
  re.lastIndex = from;
  const m = re.exec(masked);
  if (!m) return null;
  let i = m.index + m[0].length;
  let opt = null;
  let j = skipSpaces(masked, i);
  if (masked[j] === '[') {
    const g = readGroup(masked, j, '[', ']');
    if (g) { opt = g; i = g.end; }
  }
  const args = [];
  for (let k = 0; k < nArgs; k++) {
    j = skipSpaces(masked, i);
    const g = readGroup(masked, j);
    if (!g) return { start: m.index, end: i, opt, args, incomplete: true };
    args.push(g);
    i = g.end;
  }
  return { start: m.index, end: i, opt, args };
}

const FIG_RE = /\\begin\{tikzpicture\}|\\includegraphics|\\tkzTab/;

/** Chuyển tex sang chữ thô (để tìm kiếm, gắn nhãn tự động). */
export function plainText(tex) {
  return maskComments(tex)
    .replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g, ' [hình] ')
    .replace(/\\(True|choice|choiceTF|immini)\b(\[[^\]]*\])?/g, ' ')
    .replace(/\\[a-zA-Z]+\*?/g, ' ')
    .replace(/[{}$\\&^_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Phân tích nội dung một câu (phần giữa \begin{ex} và \end{ex}). */
export function analyzeQuestion(body, part) {
  const masked = maskComments(body);
  const type = TYPE_BY_PART[part];
  const q = { type, choices: null, correct: null, shortans: null, problems: [], warnings: [] };

  const sol = findCommand(masked, 'loigiai', 1);
  q.solution = sol && sol.args[0] ? body.slice(sol.args[0].start + 1, sol.args[0].end - 1).trim() : '';
  if (!sol) q.problems.push('Thiếu \\loigiai');
  else if (!q.solution) q.warnings.push('Lời giải trống');
  const stemZone = sol ? masked.slice(0, sol.start) : masked;

  if (type === 'TN' || type === 'DS') {
    const cmd = type === 'TN' ? 'choice' : 'choiceTF';
    const c = findCommand(stemZone, cmd, 4);
    if (!c || c.incomplete) {
      q.problems.push(`Thiếu \\${cmd} với 4 phương án`);
    } else {
      q.choices = c.args.map((a) => body.slice(a.start + 1, a.end - 1).trim());
      q.correct = q.choices.map((t, i) => (/^\s*\\True(?![A-Za-z])/.test(maskComments(t)) ? i : -1)).filter((i) => i >= 0);
      if (type === 'TN' && q.correct.length > 1) q.problems.push(`Có ${q.correct.length} \\True (cần đúng 1)`);
      if (type === 'TN' && q.correct.length === 0) q.warnings.push('Chưa đánh dấu đáp án (\\True)');
    }
    // Lời dẫn: phần trước \choice (bỏ \immini và hình)
    q.stemTex = c ? body.slice(0, c.start) : body.slice(0, sol ? sol.start : body.length);
  } else if (type === 'TLN') {
    const s = findCommand(stemZone, 'shortans', 1);
    if (!s || !s.args[0]) q.problems.push('Thiếu \\shortans');
    else q.shortans = s.args[0].inner.trim();
    if (s && s.args[0] && !q.shortans) q.warnings.push('Đáp số trống');
    q.stemTex = s ? body.slice(0, s.start) : stemZone;
  } else {
    q.stemTex = body.slice(0, sol ? sol.start : body.length);
  }

  const qPart = sol ? masked.slice(0, sol.start) : masked;
  q.hasFigure = FIG_RE.test(qPart);
  q.figureInSolution = sol ? FIG_RE.test(masked.slice(sol.start)) : false;
  q.images = [...masked.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)].map((m) => m[1]);
  q.hasImmini = /\\immini/.test(qPart);
  // Không trộn phương án khi phương án nhắc tới phương án khác ("Cả A và B", "Tất cả đều đúng")
  // hoặc lời giải gọi tên phương án ("A sai", "Chọn B")
  q.noShuffle = type === 'TN' && !!q.choices && (
    q.choices.some((t) => /(cả|tất cả)\b.*\b(đúng|sai|trên)|phương án/i.test(plainText(t))) ||
    /(^|[^A-Za-z])[ABCD]\s+(sai|đúng)\b|[Cc]họn\s+[ABCD]\b|[Pp]hương án\s+[ABCD]\b|[Đđ]áp án\s+[ABCD]\b/.test(plainText(q.solution)));
  if (/%\s*\[HINH\]/.test(body)) q.warnings.push('Hình chưa vẽ (chỉ có dòng mô tả % [HINH])');
  // "Thiếu" = chưa đủ để đưa vào đề: thiếu đáp án hoặc hình chưa vẽ
  q.thieuDapAn = q.warnings.some((w) => /đáp án|Đáp số|Hình chưa vẽ/.test(w)) ||
    (q.type === 'DS' && !q.solution && !q.correct?.length);
  q.qTex = body.slice(0, sol ? sol.start : body.length);
  q.plain = plainText(q.qTex);
  return q;
}

/**
 * Tách một file đề thành danh sách câu.
 * @returns {{source: string, questions: object[], counts: object, rawCount: {begin:number,end:number}}}
 */
export function parseExamFile(tex, fileId) {
  const masked = maskComments(tex);
  const firstLine = tex.split('\n')[0];
  const source = /^%\s*Nguon:\s*(.*)$/.exec(firstLine)?.[1]?.trim() ?? '';
  const rawCount = {
    begin: (masked.match(/\\begin\{ex\}/g) || []).length,
    end: (masked.match(/\\end\{ex\}/g) || []).length,
  };
  // Mốc các phần
  const marks = [...masked.matchAll(/\\(PhanI|PhanII|PhanIII|PhanIV)(?![A-Za-z])/g)]
    .map((m) => ({ pos: m.index, part: PARTS[m[1]] }));
  const questions = [];
  const counts = { I: 0, II: 0, III: 0, IV: 0 };
  const re = /\\begin\{ex\}([\s\S]*?)\\end\{ex\}/g;
  let m;
  while ((m = re.exec(masked))) {
    const mark = marks.filter((k) => k.pos < m.index).pop();
    const part = mark ? mark.part : 'I';
    counts[part]++;
    const no = counts[part];
    const innerStart = m.index + '\\begin{ex}'.length;
    const innerEnd = m.index + m[0].length - '\\end{ex}'.length;
    const body = tex.slice(innerStart, innerEnd).replace(/^\s*\n/, '').replace(/\s+$/, '');
    // Chú thích đứng ngay trước \begin{ex} (vd % [LECH DAP AN ...]) được giữ lại
    const a = analyzeQuestion(body, part);
    questions.push({
      id: `${fileId}-p${part === 'I' ? 1 : part === 'II' ? 2 : part === 'III' ? 3 : 4}-c${String(no).padStart(2, '0')}`,
      file: fileId,
      part,
      no,
      tex: `\\begin{ex}\n${body}\n\\end{ex}`,
      ...a,
      lech: /LECH DAP AN/.test(body),
    });
  }
  return { source, questions, counts, rawCount };
}

const LETTERS = ['A', 'B', 'C', 'D'];

/** Đáp án dạng ngắn để in bảng đáp án. */
export function answerOf(q) {
  if (q.type === 'TN') return q.correct?.length ? LETTERS[q.correct[0]] : '?';
  if (q.type === 'DS') return [0, 1, 2, 3].map((i) => (q.correct?.includes(i) ? 'Đ' : 'S')).join('');
  if (q.type === 'TLN') return q.shortans ?? '?';
  return '';
}

/**
 * Trộn phương án câu TN: trả về {tex, correct} mới. perm[i] = chỉ số phương án cũ ở vị trí mới i.
 * Thay nội dung 4 nhóm của \choice ngay trong tex gốc (kể cả khi nằm trong \immini).
 */
export function permuteChoices(tex, perm) {
  const masked = maskComments(tex);
  const sol = findCommand(masked, 'loigiai', 1);
  const zone = sol ? masked.slice(0, sol.start) : masked;
  const c = findCommand(zone, 'choice', 4);
  if (!c || c.incomplete) return null;
  const old = c.args.map((a) => tex.slice(a.start, a.end));
  let out = tex.slice(0, c.args[0].start);
  for (let k = 0; k < 4; k++) {
    out += old[perm[k]];
    out += k < 3 ? tex.slice(c.args[k].end, c.args[k + 1].start) : '';
  }
  out += tex.slice(c.args[3].end);
  return out;
}
