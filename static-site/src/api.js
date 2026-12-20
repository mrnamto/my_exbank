// Bản tĩnh: không có máy chủ. Mọi lệnh "API" được xử lý ngay trên trình duyệt (src/local/server.js),
// dữ liệu người dùng lưu trong localStorage. Giao diện vẫn gọi api.get('/...') như bản server.
import { handle, FileResult } from './local/server.js';

export class ApiError extends Error {}

async function req(method, url, body) {
  try {
    return await handle(method, url, body);
  } catch (e) {
    console.error(e);
    throw new ApiError(e?.message || 'Lỗi không rõ');
  }
}

export const api = {
  get: (u) => req('GET', u),
  post: (u, b = {}) => req('POST', u, b),
  put: (u, b) => req('PUT', u, b),
  patch: (u, b) => req('PATCH', u, b),
  del: (u) => req('DELETE', u),
  uploadFile: (u, buf) => req('POST', u, buf),
  upload: (u, text) => req('POST', u, text),
};

/** Lưu dữ liệu thành file tải về. */
export function saveFile(name, data, type = 'application/octet-stream') {
  const href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10e3);
}

const report = (e) => window.dispatchEvent(new CustomEvent('emb:toast', { detail: { text: e.message, kind: 'err' } }));

/** Tạo file từ một lệnh GET rồi tải về. */
export async function download(url) {
  try {
    const r = await req('GET', url);
    if (!(r instanceof FileResult)) throw new ApiError('Lệnh này không tạo file');
    saveFile(r.name, r.data, r.type);
    if (r.note) window.dispatchEvent(new CustomEvent('emb:toast', { detail: { text: r.note, kind: 'warn' } }));
  } catch (e) { report(e); }
}

/** POST rồi tải kết quả về thành file (dùng cho xuất ma trận). */
export async function downloadPost(url, body) {
  const r = await req('POST', url, body);
  if (!(r instanceof FileResult)) throw new ApiError('Lệnh này không tạo file');
  saveFile(r.name, r.data, r.type);
}
