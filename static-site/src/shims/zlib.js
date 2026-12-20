// Thay node:zlib cho server/src/matrixio.mjs khi chạy trên trình duyệt (nén DEFLATE thô bằng fflate).
import { inflateSync, deflateSync } from 'fflate';
import { Buffer } from 'buffer';

export const inflateRawSync = (buf) => Buffer.from(inflateSync(new Uint8Array(buf)));
export const deflateRawSync = (buf) => Buffer.from(deflateSync(new Uint8Array(buf), { level: 6 }));
export default { inflateRawSync, deflateRawSync };
