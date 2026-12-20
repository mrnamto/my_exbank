// Dịch vụ biên dịch LaTeX: hàng đợi + lưu đệm. Không phụ thuộc gói npm nào.
//
//   POST /compile           { main, files: {"main.tex": {text}|{base64}}, runs, output: "pdf"|"svg" }
//                           ?wait=<giây> để chờ kết quả ngay trong yêu cầu (tối đa 120)
//   GET  /jobs/:id          trạng thái: queued | running | done | error (+ log khi lỗi)
//   GET  /jobs/:id/result   tệp kết quả (application/pdf hoặc image/svg+xml)
//   GET  /health
//
// Biến môi trường: PORT (8090), CONCURRENCY (2), CACHE_DIR (/cache), CACHE_MAX_MB (2000),
// TIMEOUT_SEC (90), TEX_SUPPORT_DIR (thư mục chứa exlite.sty, gotat.sty), COMPILE_TOKEN (tùy chọn).

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.PORT || 8090);
const CONCURRENCY = Number(process.env.CONCURRENCY || 2);
const CACHE_DIR = process.env.CACHE_DIR || '/cache';
const CACHE_MAX = Number(process.env.CACHE_MAX_MB || 2000) * 1024 * 1024;
const TIMEOUT = Number(process.env.TIMEOUT_SEC || 90) * 1000;
const SUPPORT = process.env.TEX_SUPPORT_DIR || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../tex');
const TOKEN = process.env.COMPILE_TOKEN || '';
const MAX_BODY = 40 * 1024 * 1024;

fs.mkdirSync(CACHE_DIR, { recursive: true });

/** @type {Map<string, {id:string,status:string,error?:string,log?:string,output:string,createdAt:number,waiters:Function[],spec?:object}>} */
const jobs = new Map();
const queue = [];
let running = 0;

function hashSpec(spec) {
  const h = crypto.createHash('sha256');
  h.update(JSON.stringify({ main: spec.main, runs: spec.runs, output: spec.output }));
  for (const name of Object.keys(spec.files).sort()) {
    const f = spec.files[name];
    h.update('\0' + name + '\0');
    h.update(f.base64 != null ? Buffer.from(f.base64, 'base64') : Buffer.from(f.text ?? '', 'utf8'));
  }
  // Đổi gói hỗ trợ (exlite.sty...) thì lưu đệm cũ không còn đúng
  h.update(supportStamp);
  return h.digest('hex').slice(0, 32);
}
const supportStamp = (() => {
  try {
    return fs.readdirSync(SUPPORT).map((f) => f + fs.statSync(path.join(SUPPORT, f)).mtimeMs).join('|');
  } catch { return ''; }
})();

function resultPath(id, output) { return path.join(CACHE_DIR, id, output === 'svg' ? 'out.svg' : 'out.pdf'); }

function safeName(name) {
  const n = path.posix.normalize(name);
  if (n.startsWith('..') || path.posix.isAbsolute(n) || n.includes('\0')) throw new Error('Tên tệp không hợp lệ: ' + name);
  return n;
}

function run(cmd, args, cwd, env) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
    let out = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); out += '\n[Hết thời gian biên dịch]'; }, TIMEOUT);
    p.stdout.on('data', (d) => { out += d; if (out.length > 2e6) out = out.slice(-1e6); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: String(e) }); });
  });
}

/** Trích các dòng lỗi "! ..." từ log pdflatex. */
function errorSummary(log) {
  const lines = log.split('\n');
  const out = [];
  lines.forEach((l, i) => { if (l.startsWith('!')) out.push(lines.slice(i, i + 4).join('\n')); });
  return out.slice(0, 5).join('\n---\n') || log.slice(-3000);
}

async function execute(job) {
  const spec = job.spec;
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'texjob-'));
  try {
    for (const [name, f] of Object.entries(spec.files)) {
      const p = path.join(dir, safeName(name));
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, f.base64 != null ? Buffer.from(f.base64, 'base64') : f.text ?? '');
    }
    const env = { TEXINPUTS: `.:${SUPPORT}//:`, openout_any: 'p', shell_escape: 'f' };
    let log = '';
    for (let i = 0; i < spec.runs; i++) {
      const r = await run('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', '-file-line-error', spec.main], dir, env);
      log = r.out;
      if (r.code !== 0) throw Object.assign(new Error('Biên dịch lỗi'), { log });
    }
    const pdf = path.join(dir, spec.main.replace(/\.tex$/, '.pdf'));
    const outDir = path.join(CACHE_DIR, job.id);
    await fsp.mkdir(outDir, { recursive: true });
    if (spec.output === 'svg') {
      const cropped = path.join(dir, 'crop.pdf');
      const c = await run('pdfcrop', ['--margins', '6', pdf, cropped], dir, env);
      const src = c.code === 0 ? cropped : pdf;
      const s = await run('pdftocairo', ['-svg', '-f', '1', '-l', '1', src, path.join(outDir, 'out.svg')], dir, env);
      if (s.code !== 0) throw Object.assign(new Error('Không chuyển được sang SVG'), { log: s.out });
    } else {
      await fsp.copyFile(pdf, path.join(outDir, 'out.pdf'));
    }
    await fsp.writeFile(path.join(outDir, 'log.txt'), log.slice(-20000));
    job.status = 'done';
  } catch (e) {
    job.status = 'error';
    job.error = e.message;
    job.log = errorSummary(e.log || String(e));
  } finally {
    fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    delete job.spec;
    job.finishedAt = Date.now();
    job.waiters.splice(0).forEach((w) => w());
    pruneCache().catch(() => {});
  }
}

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const job = queue.shift();
    job.status = 'running';
    running++;
    execute(job).finally(() => { running--; pump(); });
  }
}

let pruning = false;
async function pruneCache() {
  if (pruning) return; pruning = true;
  try {
    const entries = [];
    let total = 0;
    for (const d of await fsp.readdir(CACHE_DIR)) {
      const p = path.join(CACHE_DIR, d);
      let size = 0; let mtime = 0;
      for (const f of await fsp.readdir(p).catch(() => [])) {
        const st = await fsp.stat(path.join(p, f)); size += st.size; mtime = Math.max(mtime, st.atimeMs, st.mtimeMs);
      }
      entries.push({ p, size, mtime }); total += size;
    }
    entries.sort((a, b) => a.mtime - b.mtime);
    while (total > CACHE_MAX && entries.length) {
      const e = entries.shift(); total -= e.size;
      await fsp.rm(e.p, { recursive: true, force: true });
    }
  } finally { pruning = false; }
  // Quên các job cũ hơn 1 giờ trong bộ nhớ (kết quả vẫn nằm trong lưu đệm)
  const cutoff = Date.now() - 3600e3;
  for (const [id, j] of jobs) if (j.finishedAt && j.finishedAt < cutoff) jobs.delete(id);
}

function submit(spec) {
  const id = hashSpec(spec);
  const existing = jobs.get(id);
  if (existing && existing.status !== 'error') return { job: existing, cached: existing.status === 'done' };
  if (fs.existsSync(resultPath(id, spec.output))) {
    const job = { id, status: 'done', output: spec.output, createdAt: Date.now(), waiters: [], finishedAt: Date.now() };
    jobs.set(id, job);
    return { job, cached: true };
  }
  const job = { id, status: 'queued', output: spec.output, createdAt: Date.now(), waiters: [], spec };
  jobs.set(id, job);
  queue.push(job);
  pump();
  return { job, cached: false };
}

function jobView(job) {
  const v = { id: job.id, status: job.status, output: job.output };
  if (job.status === 'queued') v.position = queue.indexOf(job) + 1;
  if (job.status === 'error') { v.error = job.error; v.log = job.log; }
  return v;
}

function send(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('Dữ liệu quá lớn')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/health') return send(res, 200, { ok: true, queue: queue.length, running });
    if (TOKEN && req.headers['x-compile-token'] !== TOKEN) return send(res, 401, { error: 'Sai mã truy cập' });

    if (req.method === 'POST' && url.pathname === '/compile') {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      const spec = {
        main: safeName(body.main || 'main.tex'),
        runs: Math.min(Math.max(Number(body.runs) || 1, 1), 3),
        output: body.output === 'svg' ? 'svg' : 'pdf',
        files: body.files || {},
      };
      if (!spec.files[spec.main]) return send(res, 400, { error: 'Thiếu tệp chính ' + spec.main });
      const { job, cached } = submit(spec);
      const wait = Math.min(Number(url.searchParams.get('wait')) || 0, 120);
      if (wait && (job.status === 'queued' || job.status === 'running')) {
        await new Promise((r) => { const t = setTimeout(r, wait * 1000); job.waiters.push(() => { clearTimeout(t); r(); }); });
      }
      return send(res, 200, { ...jobView(job), cached });
    }

    const m = /^\/jobs\/([a-f0-9]{32})(\/result)?$/.exec(url.pathname);
    if (req.method === 'GET' && m) {
      const id = m[1];
      let job = jobs.get(id);
      if (!job) {
        for (const out of ['pdf', 'svg']) if (fs.existsSync(resultPath(id, out))) job = { id, status: 'done', output: out };
      }
      if (!job) return send(res, 404, { error: 'Không thấy yêu cầu' });
      if (!m[2]) return send(res, 200, jobView(job));
      if (job.status !== 'done') return send(res, 409, jobView(job));
      const file = resultPath(id, job.output);
      const now = new Date(); fsp.utimes(file, now, now).catch(() => {});
      res.writeHead(200, {
        'content-type': job.output === 'svg' ? 'image/svg+xml' : 'application/pdf',
        'cache-control': 'public, max-age=31536000, immutable',
      });
      return fs.createReadStream(file).pipe(res);
    }
    send(res, 404, { error: 'Không có đường dẫn này' });
  } catch (e) {
    send(res, 400, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`compiler: cổng ${PORT}, ${CONCURRENCY} luồng, lưu đệm ${CACHE_DIR}, gói hỗ trợ ${SUPPORT}`));
