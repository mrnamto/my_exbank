// Lệnh quản trị:
//   npm run import                                  nạp lại data/bank/cau-hoi.json vào CSDL
//   npm run user -- <tên> <mật khẩu> [vai trò] [họ tên]   tạo tài khoản (vai trò: admin | totruong | giaovien)
import { importRepoBank } from './bank.mjs';
import { createUser } from './auth.mjs';

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'import') {
  console.log(importRepoBank());
} else if (cmd === 'user') {
  const [username, password, role = 'giaovien', ...name] = args;
  const id = createUser({ username, password, role, name: name.join(' ') || username });
  console.log(`Đã tạo tài khoản #${id}: ${username} (${role})`);
} else {
  console.log('Dùng: node src/cli.mjs import | user <tên> <mật khẩu> [vai trò] [họ tên]');
  process.exit(1);
}
