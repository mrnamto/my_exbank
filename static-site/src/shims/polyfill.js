// Buffer cho các module dùng chung với bản server (matrixio.mjs). Phải nạp trước mọi module khác.
import { Buffer } from 'buffer';

globalThis.Buffer ||= Buffer;
