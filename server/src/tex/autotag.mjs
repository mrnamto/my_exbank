// Gắn nhãn tự động: bài (theo từ khóa trong danh mục) và mức độ (theo vị trí câu trong đề).
// Kết quả luôn ở trạng thái "chờ duyệt"; giáo viên sửa/duyệt trên web.

export const LEVELS = ['B', 'H', 'V']; // Biết, Hiểu, Vận dụng
export const LEVEL_NAMES = { B: 'Biết', H: 'Hiểu', V: 'Vận dụng' };

function compileKeyword(k) {
  if (k.startsWith('re:')) {
    try { return new RegExp(k.slice(3), 'i'); } catch { return null; }
  }
  const low = k.toLowerCase();
  return { test: (s) => s.includes(low) };
}

/** Chuẩn bị danh mục: phẳng hoá thành danh sách bài kèm bộ so khớp. */
export function prepareCatalog(catalog) {
  const lessons = [];
  for (const ch of catalog?.chuong ?? []) {
    for (const b of ch.bai ?? []) {
      lessons.push({
        ma: b.ma, ten: b.ten, chuong: ch.ma,
        strong: (b.tukhoa ?? []).map(compileKeyword).filter(Boolean),
        weak: (b.tukhoaPhu ?? []).map(compileKeyword).filter(Boolean),
      });
    }
  }
  return lessons;
}

/** Bài khớp nhất với đoạn văn bản, hoặc null. */
export function bestLesson(lessons, text) {
  const s = text.toLowerCase();
  let best = null; let bestScore = 0;
  for (const l of lessons) {
    let score = 0;
    for (const k of l.strong) if (k.test(s)) score += 3;
    for (const k of l.weak) if (k.test(s)) score += 1;
    if (score > bestScore) { best = l; bestScore = score; }
  }
  return bestScore > 0 ? { ma: best.ma, score: bestScore } : null;
}

/** Mức độ mặc định theo vị trí (cấu trúc đề 2025): có thể sửa trên web. */
export function defaultLevel(part, no, total) {
  if (part === 'I') return no <= Math.ceil(total * 2 / 3) ? 'B' : 'H';
  if (part === 'III') return 'V';
  if (part === 'IV') return no === 1 ? 'H' : 'V';
  return 'H';
}
const DS_ITEM_LEVELS = ['B', 'H', 'H', 'V'];

/** Mức chính của câu đúng/sai = mức xuất hiện nhiều nhất trong 4 ý (hoà thì lấy mức cao hơn). */
export function mainLevelOfItems(items) {
  const cnt = { B: 0, H: 0, V: 0 };
  for (const it of items) if (it.muc) cnt[it.muc]++;
  let best = 'H';
  for (const l of LEVELS) if (cnt[l] >= cnt[best]) best = l;
  return cnt[best] ? best : 'H';
}

/** Gắn nhãn tự động cho câu q (đối tượng từ parse.mjs). partTotal = số câu của phần đó trong đề. */
export function autoTag(q, lessons, partTotal) {
  const text = `${q.plain} ${q.qTex ?? ''}`;
  const main = bestLesson(lessons, text);
  const tag = { bai: main?.ma ?? null, muc: defaultLevel(q.part, q.no, partTotal), items: null };
  if (q.type === 'DS' && q.choices) {
    tag.items = q.choices.map((c, i) => {
      const own = bestLesson(lessons, c);
      return { bai: own?.ma ?? tag.bai, muc: DS_ITEM_LEVELS[i] };
    });
    if (!tag.bai) tag.bai = tag.items.find((it) => it.bai)?.bai ?? null;
    tag.muc = mainLevelOfItems(tag.items);
  }
  return tag;
}
