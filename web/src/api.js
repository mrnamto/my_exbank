export class ApiError extends Error {}

async function req(method, url, body, opts = {}) {
  const r = await fetch('/api' + url, {
    method,
    headers: body != null && !opts.raw ? { 'content-type': 'application/json' } : opts.headers,
    body: body == null ? undefined : opts.raw ? body : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const isJson = r.headers.get('content-type')?.includes('json');
  const data = isJson ? await r.json() : await r.text();
  if (!r.ok) {
    if (r.status === 401 && !url.startsWith('/auth')) window.dispatchEvent(new Event('emb:logout'));
    throw new ApiError((isJson && data.error) || `Lỗi ${r.status}`);
  }
  return data;
}

export const api = {
  get: (u) => req('GET', u),
  post: (u, b = {}) => req('POST', u, b),
  put: (u, b) => req('PUT', u, b),
  patch: (u, b) => req('PATCH', u, b),
  del: (u) => req('DELETE', u),
  uploadFile: (u, buf) => req('POST', u, buf, { raw: true, headers: { 'content-type': 'application/octet-stream' } }),
  upload: (u, text) => req('POST', u, text, { raw: true, headers: { 'content-type': 'text/plain; charset=utf-8' } }),
};

/** Gửi biên dịch rồi chờ đến khi xong. onStatus nhận trạng thái hàng đợi. */
export async function compileAndWait(startFn, onStatus) {
  let j = await startFn();
  const t0 = Date.now();
  while (j.status === 'queued' || j.status === 'running') {
    onStatus?.(j);
    await new Promise((r) => setTimeout(r, 1500));
    j = await api.get(`/compile/${j.id}`);
    if (Date.now() - t0 > 5 * 60e3) throw new ApiError('Quá thời gian chờ biên dịch');
  }
  if (j.status === 'error') throw new ApiError(`Biên dịch lỗi:\n${j.log || j.error}`);
  return j;
}

export function download(url) {
  const a = document.createElement('a');
  a.href = '/api' + url; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

/** POST JSON rồi tải kết quả về thành file (dùng cho xuất ma trận). */
export async function downloadPost(url, body, fallbackName) {
  const r = await fetch('/api' + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
  if (!r.ok) { let m = `Lỗi ${r.status}`; try { m = (await r.json()).error || m; } catch { /* không phải JSON */ } throw new ApiError(m); }
  const cd = r.headers.get('content-disposition') || '';
  const name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || cd.match(/filename="?([^";]+)"?/i)?.[1] || fallbackName);
  const href = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10e3);
}
