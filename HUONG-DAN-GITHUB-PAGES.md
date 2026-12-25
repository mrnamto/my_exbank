# Đưa app lên GitHub Pages (miễn phí, không cần đăng nhập)

Bản tĩnh nằm trong thư mục `static-site/`. Sau khi làm các bước dưới đây, app có địa chỉ dạng
`https://<tên-tài-khoản>.github.io/<tên-kho>/`; ai mở địa chỉ đó là dùng được ngay, không có tài khoản, không có mật khẩu.

> **Lưu ý:** với tài khoản GitHub miễn phí, GitHub Pages chỉ chạy với kho **công khai (Public)**.
> Nghĩa là ai có đường link kho cũng xem được mã nguồn và ngân hàng câu (các file đề trong `data/`).
> Muốn để kho riêng tư (Private) thì cần gói GitHub Pro hoặc tổ chức trả phí.

## Bước 1. Tạo tài khoản và kho

1. Vào https://github.com, bấm **Sign up** để tạo tài khoản (nếu chưa có), đăng nhập.
2. Góc trên phải bấm **+** → **New repository**.
3. **Repository name**: đặt tên ngắn, không dấu, ví dụ `ngan-hang-de`. Tên này sẽ nằm trong địa chỉ web.
4. Chọn **Public**. Không tích ô nào khác. Bấm **Create repository**.

## Bước 2. Tải mã lên kho

1. Giải nén `exam-matrix-builder.zip` trên máy.
2. Trên trang kho vừa tạo, bấm liên kết **uploading an existing file** (hoặc **Add file → Upload files**).
3. Mở thư mục `exam-matrix-builder` vừa giải nén, chọn **tất cả** file và thư mục bên trong
   (không chọn chính thư mục `exam-matrix-builder`), kéo thả vào trang GitHub.
4. Đợi tải xong, kéo xuống bấm **Commit changes**.
5. Kiểm tra: trong danh sách file của kho phải có thư mục **`.github`**.
   - Trên **macOS**, Finder ẩn thư mục bắt đầu bằng dấu chấm. Bấm `Cmd + Shift + .` trong Finder để hiện, rồi kéo thêm thư mục `.github`.
   - Nếu vẫn thiếu: bấm **Add file → Create new file**, gõ tên `.github/workflows/pages.yml`,
     dán toàn bộ nội dung file `.github/workflows/pages.yml` (mở bằng Notepad/TextEdit), bấm **Commit changes**.
     Làm tương tự với `.github/workflows/compile-pdf.yml` nếu muốn dùng chức năng dịch PDF.

## Bước 3. Bật GitHub Pages

1. Trong kho, bấm tab **Settings** (bánh răng) → mục **Pages** ở cột trái.
2. Ở **Build and deployment → Source**, chọn **GitHub Actions**. (Không cần bấm gì thêm.)
3. Sang tab **Actions**. Nếu chưa thấy lượt chạy nào, bấm **Đưa web lên GitHub Pages** ở cột trái → **Run workflow** → **Run workflow**.
4. Đợi 1–2 phút đến khi lượt chạy có dấu ✓ xanh. Mở lượt chạy, địa chỉ web hiện ở ô **deploy**
   (cũng xem được ở Settings → Pages: "Your site is live at …").

Từ đó, mỗi lần bạn sửa hoặc tải file mới lên kho, trang web tự cập nhật sau 1–2 phút.

## Bước 4 (tuỳ chọn). Dịch PDF miễn phí bằng GitHub

Bản web không tự dịch LaTeX. Ở trang bộ đề, bấm **Gói in PDF** để tải file `.zip`, rồi chọn một trong hai:

- **Overleaf** (dễ nhất): overleaf.com → **New Project → Upload Project** → chọn file .zip → Menu → Compiler **pdfLaTeX** → **Recompile** → tải PDF.
- **GitHub Actions**: trong kho, mở thư mục `bien-dich` → **Add file → Upload files** → kéo file .zip vào → **Commit changes**.
  Sang tab **Actions**, đợi lượt **Biên dịch PDF** xong (3–5 phút, dấu ✓), mở lượt chạy, kéo xuống **Artifacts**, tải **pdf**.
  Nếu dịch lỗi, trong gói tải về có file `.LOI.log` để xem dòng lỗi.

## Dữ liệu của bạn nằm ở đâu?

- **Ngân hàng câu, danh mục, ma trận mẫu**: là các file trong kho (`data/…`), ai mở trang cũng thấy giống nhau.
- **Ma trận bạn lưu, bộ đề đã tạo, nhãn đã sửa/duyệt, đề .tex tự tải lên, danh mục đã sửa**: lưu trong **trình duyệt** của máy đang dùng
  (localStorage). Người khác mở trang không thấy, máy khác không thấy.
  Vào mục **Sao lưu dữ liệu** để **xuất file .json** (giữ lâu dài, chuyển sang máy khác) và **nhập lại**.
- Muốn người khác dùng đúng các ma trận, bộ đề, nhãn bạn đã sửa: gửi họ file sao lưu để **nhập** vào trình duyệt của họ
  (nhập sẽ thay dữ liệu đang có trên trình duyệt đó).

## Chạy thử trên máy (không bắt buộc)

Cần Node.js 22 trở lên.

```bash
cd static-site
npm install
npm run build        # tạo thư mục dist/
npm run preview      # mở http://localhost:4173
```

## Web tự luyện cho học sinh (`tu-luyen/`)

Đăng cùng lượt với app, ở địa chỉ `<địa chỉ trang>/tu-luyen/`. Chỉ có đề 08 đến 18 của khối 12; đề trộn cũng chỉ lấy câu từ các đề này.

- Thêm ma trận hiện ở trang chủ: mở web, vào **Tự chỉnh ma trận**, bấm **Sao chép mã ma trận**, rồi thêm một dòng vào `tu-luyen/ma-tran.js`.
- Thư mục này là trang đã dựng sẵn, không tự đổi khi sửa ngân hàng câu trong `data/`.
