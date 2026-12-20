# Exam Matrix Builder · Ngân hàng đề Toán và tạo đề theo ma trận

> **Bản tĩnh miễn phí trên GitHub Pages (khuyên dùng):** thư mục `static-site/`. Chạy hoàn toàn trên trình duyệt,
> **không đăng nhập**, không cần máy chủ: ai mở trang là dùng được. Hướng dẫn từng bước: [HUONG-DAN-GITHUB-PAGES.md](HUONG-DAN-GITHUB-PAGES.md).
> Phần còn lại của README này mô tả **bản server** (Node + SQLite + dịch vụ PDF), vẫn giữ nguyên nếu cần.

Web nhiều người dùng để:

- tách các file đề exlite (`\begin{ex}…\end{ex}`) thành **ngân hàng câu hỏi**, giữ nguyên lời giải, `\True`, hình TikZ, `\immini`;
- **gắn nhãn** lớp, chương, bài, loại (TN, ĐS, TLN, TL), mức (Biết, Hiểu, Vận dụng), đề nguồn, có hình; nhãn tự động rồi giáo viên sửa và tổ trưởng duyệt; câu đúng/sai gắn nhãn theo từng ý a–d nhưng ma trận đếm theo **bài chính** của câu;
- lập **ma trận kiểu Azota** (Chương | Bài | Biết · Hiểu · Vận dụng, mỗi mức chia TN, ĐS, TLN, thêm TL cho khối 10, 11) trên web hoặc **nhập từ file Excel/CSV** (có file mẫu), có hàng tổng, cảnh báo thiếu câu, lưu ma trận mẫu, chia sẻ cho tổ;
- **tạo đề** ngẫu nhiên đúng ma trận, nhiều mã đề (khác câu hoặc cùng câu trộn thứ tự), khoá câu, đổi câu, chọn câu thay, trộn phương án, tránh câu đã dùng;
- **xuất** thân đề `.tex` đúng quy ước exlite, PDF theo mẫu `main_k11_14de.tex`/`main_18de.tex` (có hoặc không lời giải), bảng đáp án, bảng đối chiếu ma trận.

## Bản tĩnh (GitHub Pages) khác bản server thế nào

| | Bản tĩnh `static-site/` | Bản server |
|---|---|---|
| Đăng nhập, vai trò | Không có. Ai mở trang cũng dùng được mọi chức năng (sửa nhãn, duyệt, sửa danh mục, tải đề lên) | Tài khoản giáo viên / tổ trưởng / quản trị |
| Ngân hàng câu | `data/bank/cau-hoi.json` + danh mục, chép vào trang khi build | SQLite |
| Ma trận, bộ đề, nhãn sửa, đề tải lên, danh mục sửa | Lưu trong trình duyệt (localStorage), **xuất/nhập file .json** ở mục *Sao lưu dữ liệu* | Lưu trong CSDL, chia sẻ cho tổ |
| Ma trận nhập/xuất .xlsx/.csv, tạo đề, nhiều mã đề, khoá/đổi câu, trộn phương án, đối chiếu ma trận, bảng đáp án | Có, chạy bằng JavaScript trên trình duyệt (dùng chung mã `server/src/tex/*`, `matrixio.mjs`) | Có |
| PDF | Tải **gói .zip** (main.tex theo mẫu + thân đề + exlite/gotat + ảnh) rồi dịch bằng Overleaf, máy có TeX, hoặc workflow **Biên dịch PDF** (`.github/workflows/compile-pdf.yml`, thả .zip vào `bien-dich/`) | Bấm nút là có PDF (dịch vụ compiler) |
| Xem "bản in" từng câu | Không (chỉ xem nhanh bằng MathJax) | Có |
| Triển khai | `.github/workflows/pages.yml` tự build và đưa lên Pages | Docker / Node |

Lệnh: `npm run static:setup` rồi `npm run static:build` (kết quả ở `static-site/dist/`), `npm run static:dev` khi sửa giao diện.
Mã riêng của bản tĩnh: `static-site/src/local/` (store.js: dữ liệu + localStorage; server.js: các "API" chạy trên trình duyệt),
giao diện copy từ `web/src` rồi bỏ đăng nhập, người dùng, in PDF trực tiếp; thêm trang `Backup.jsx`.
Sửa ngân hàng câu (`data/…`) rồi đẩy lên kho là trang tự cập nhật.

## Cấu trúc thư mục

```
exam-matrix-builder/
├─ data/
│  ├─ de-nguon/        32 file đề (.tex) + manifest.json   (k12_de01..18, k11_de01..14)
│  ├─ hinh/            ảnh dùng trong \includegraphics{hinh/...}
│  ├─ danh-muc/        lop10.json, lop11.json, lop12.json  (chương, bài, từ khoá gắn nhãn)
│  ├─ bank/cau-hoi.json  ngân hàng đã tách (sinh bởi tools/extract-bank.mjs)
│  ├─ bank/nhan-*.json   nhãn phân tích ghi đè nhãn từ khoá
│  └─ ma-tran-mau/       ma trận mẫu nạp sẵn vào app
├─ mau/               file mẫu nhập ma trận (.xlsx, .csv), sinh bởi tools/make-matrix-templates.mjs
├─ tools/extract-bank.mjs   tách đề → ngân hàng, kiểm tra số câu từng phần
├─ tex/
│  ├─ exlite.sty, gotat.sty
│  └─ templates/main.tex    mẫu file chính (lấy từ main_k11_14de.tex, bỏ gói bbt)
├─ server/            API Node.js (Express + SQLite có sẵn trong Node), phục vụ luôn giao diện
│  ├─ src/tex/parse.mjs     bộ tách câu exlite (dùng chung cho công cụ, API và giao diện)
│  ├─ src/tex/autotag.mjs   gắn nhãn tự động
│  ├─ src/generate.mjs      tạo đề theo ma trận, đổi/khoá câu, đối chiếu
│  ├─ src/texout.mjs        xuất .tex, PDF, đáp án, zip
│  ├─ src/matrixio.mjs      đọc/ghi ma trận dạng .xlsx, .csv (không thư viện ngoài)
│  └─ test/                 kiểm thử (npm test)
├─ web/               giao diện React + Vite (MathJax hiển thị công thức)
├─ compiler/          dịch vụ biên dịch LaTeX: Dockerfile TeX Live, hàng đợi, lưu đệm
├─ Dockerfile         ảnh cho web (API + giao diện)
└─ docker-compose.yml chạy web + compiler
```

Đề khối 12 được đổi tên thống nhất: `De01.tex → k12_de01.tex`, …, `de_hk1_t12_02.tex → k12_de02.tex` (tên gốc ghi trong `manifest.json`, trường `fileGoc`).

## Chạy nhanh bằng Docker (khuyên dùng khi triển khai)

```bash
cp .env.example .env          # đặt ADMIN_PASSWORD, COMPILE_TOKEN
docker compose up -d --build  # lần đầu tải TeX Live, mất vài phút
```

Mở http://localhost:8080, đăng nhập bằng `ADMIN_USER`/`ADMIN_PASSWORD` (nếu để trống mật khẩu, xem mật khẩu ngẫu nhiên trong `docker compose logs web`). Dữ liệu (CSDL, đề tải lên, danh mục sửa trên web) nằm trong volume `emb-var`; PDF đã dịch nằm trong volume `compile-cache`.

## Chạy trên máy (phát triển)

Cần Node.js 22.13 trở lên. Muốn in PDF thì cần TeX Live (`pdflatex`, `pdfcrop`, `pdftocairo`), hoặc chạy riêng container compiler.

```bash
npm run setup          # cài thư viện cho server và web
npm run extract        # tách đề → data/bank/cau-hoi.json (đã có sẵn, chạy lại khi sửa đề)
npm run build          # build giao diện
ADMIN_PASSWORD=matkhau npm start        # http://localhost:8080
npm run compiler       # cửa sổ khác: dịch vụ PDF ở cổng 8090 (cần TeX Live trên máy)
```

Hoặc chỉ chạy dịch vụ PDF bằng Docker: `docker build -f compiler/Dockerfile -t emb-compiler . && docker run -p 8090:8090 emb-compiler`.

Khi sửa giao diện: `npm run dev:api` và `npm run dev:web` (http://localhost:5173, tự chuyển tiếp /api).

Lệnh khác:

| Lệnh | Việc |
|---|---|
| `npm run extract:check` | chỉ kiểm tra số câu, không ghi file |
| `npm run import` | nạp lại `data/bank/cau-hoi.json` vào CSDL (giữ nhãn đã sửa tay/đã duyệt) |
| `npm --prefix server run user -- gv01 matkhau giaovien "Nguyễn Văn A"` | tạo tài khoản từ dòng lệnh |
| `npm run mau` | sinh lại file mẫu trong `mau/` (sau khi đổi danh mục hoặc ma trận mẫu) |
| `npm test` | kiểm thử tách câu, trộn phương án, tạo đề, nhập/xuất ma trận |

## Thêm đề vào ngân hàng

- **Qua web** (tổ trưởng/quản trị): Danh mục & độ phủ → *Tải đề .tex lên*. File phải đúng quy ước exlite; câu được gắn nhãn tự động, chờ duyệt.
- **Qua repo**: chép file vào `data/de-nguon/`, thêm một dòng vào `manifest.json` (ghi rõ `soCau` từng phần), chạy `npm run extract` rồi `npm run import` (hoặc khởi động lại với `AUTO_IMPORT=1`).

`extract` dừng với lỗi khi số `\begin{ex}` ≠ `\end{ex}`, số câu từng phần khác manifest, câu TN có hơn một `\True`, thiếu `\choice`/`\choiceTF`/`\shortans`/`\loigiai`. Câu thiếu đáp án hoặc còn hình chưa vẽ (dòng `% [HINH]`) vẫn được nạp nhưng **không được dùng khi tạo đề** cho tới khi bổ sung.

## Nhập ma trận từ file Excel/CSV

Trang **Ma trận đề** có hai nút:

- **⬇ Tải file…**: tải file mẫu trống (.xlsx hoặc .csv) theo danh mục của khối đang chọn, hoặc xuất ma trận đang mở ra file.
- **⬆ Nhập từ file**: chọn (hoặc kéo thả) file .xlsx / .csv. App đọc, hiện bản xem trước (bảng số câu, tổng theo loại so với cấu trúc chuẩn, theo mức, ô ngân hàng thiếu câu) và **chỉ áp dụng khi bấm "Áp dụng vào ma trận"**, thay toàn bộ số câu trên trang. Sau đó bấm Lưu nếu muốn giữ.

Bố cục file (giống file mẫu):

| Chương | Bài | Biết |  |  | Hiểu |  |  | Vận dụng |  |  | Tổng | Mã bài |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|  |  | TN | ĐS | TLN | TN | ĐS | TLN | TN | ĐS | TLN |  |  |
| Chương I. … | Bài 1. … | 1 |  |  | 1 | 1 |  |  |  |  | 3 | 12.C1.B1 |

- Khối 10, 11 có thêm cột **TL** (tự luận) trong mỗi mức. Ô chỉ ghi **số câu**; ô trống = 0.
- Dòng tiêu đề được tìm theo ô "Bài" (có thể có dòng tên ma trận phía trên). Mức nhận: Biết/Nhận biết/NB, Hiểu/Thông hiểu/TH, Vận dụng/VD; loại nhận: TN, ĐS/Đúng sai, TLN/Trả lời ngắn, TL/Tự luận. Cũng nhận tiêu đề một dòng kiểu "Biết - TN".
- Tên chương/bài so khớp danh mục sau khi bỏ dấu, chữ hoa, dấu câu, khoảng trắng thừa; ghi gọn "Bài 3" hoặc chỉ phần tên sau "Bài 3." cũng được. Cột "Mã bài" (nếu có) được ưu tiên. Cột/dòng "Tổng" bị bỏ qua; bài lặp lại được cộng dồn (có cảnh báo).
- Lỗi báo theo **dòng và ô như trong Excel**: bài/chương không có trong danh mục, bài không thuộc chương ghi bên cạnh, số âm, không phải số, số lẻ, quá 50 câu một ô, loại câu khối không dùng (vd TL ở khối 12). Còn lỗi thì không áp dụng được.
- CSV: UTF-8 (có hoặc không BOM của Excel), dấu `;` hoặc `,` hoặc tab (tự nhận), cả UTF-16 "Unicode text". CSV kiểu ANSI cũ bị từ chối kèm hướng dẫn lưu lại "CSV UTF-8". File .xls đời cũ: lưu lại thành .xlsx.

File mẫu sẵn trong `mau/` (sinh bằng `npm run mau`):

| File | Nội dung |
|---|---|
| `mau/ma-tran-lop12-cuoi-hk1-2025.xlsx`, `.csv` | Mẫu: Cuối HK1 Toán 12 (12 TN + 4 ĐS + 6 TLN) đã điền |
| `mau/mau-trong-lop10.xlsx`, `…lop11…`, `…lop12…` (+ `.csv`) | mẫu trống theo danh mục từng khối |

API: `POST /api/matrices/import/:lop` (thân là nội dung file, trả `{cells, errors, warnings, totals, short}`, không lưu gì), `POST /api/matrices/export/:lop?format=xlsx|csv` (thân `{cells, ten}`; `cells` rỗng = file mẫu trống).

## Danh mục chương/bài

`data/danh-muc/lopNN.json`:

```json
{
  "lop": 11, "ten": "Toán 11 - HK1",
  "loaiCau": ["TN", "DS", "TLN", "TL"],
  "cauTruc": { "TN": 12, "DS": 3, "TLN": 2, "TL": 3 },
  "chuong": [
    { "ma": "11.C1", "ten": "Chương I. …", "bai": [
      { "ma": "11.C1.B1", "ten": "Bài 1. …", "tukhoa": ["radian"], "tukhoaPhu": ["số đo"] }
    ]}
  ]
}
```

`tukhoa` (3 điểm) và `tukhoaPhu` (1 điểm) dùng để gắn bài tự động, so khớp chữ thường trên lời đề và mã TeX; viết `re:` ở đầu để dùng biểu thức chính quy. Có thể sửa trực tiếp trên web (mục Danh mục & độ phủ → Sửa danh mục), bản sửa lưu trong `var/danh-muc/` và được ưu tiên hơn bản trong repo. Sau khi đổi danh mục, bấm *Gắn nhãn tự động lại*: chỉ các câu chưa sửa tay và chưa duyệt bị gắn lại.

## Nhãn phân tích và ma trận mẫu

- `data/bank/nhan-phan-tich-k12.json`: nhãn đọc từng câu của 18 đề khối 12 (bài, mức, nhãn từng ý ĐS, độ tin cậy, cờ cần duyệt, ghi chú); bản dễ đọc `nhan-phan-tich-k12.txt`. `npm run extract` dùng mọi tệp `data/bank/nhan-*.json` thay cho nhãn từ khoá; trong CSDL các câu này có nguồn nhãn `phantich`, không bị "Gắn nhãn tự động lại" ghi đè, và câu giáo viên đã sửa/duyệt không bị nạp lại ghi đè. Lọc "⚑ Nhãn cần xem lại" ở trang Ngân hàng.
- `data/ma-tran-mau/*.json`: ma trận mẫu, server tự thêm thành ma trận chia sẻ của quản trị khi khởi động (bỏ qua nếu đã có ma trận cùng tên). Căn cứ của mẫu khối 12: `bao-cao-ma-tran-k12.md`.

**Danh mục hiện tại là bản nháp** theo SGK Kết nối tri thức (HK1). Khi có danh mục chính thức, thay 3 file JSON này.

Mức mặc định khi gắn tự động (sửa được): Phần I 2/3 đầu là Biết, còn lại Hiểu; câu ĐS: ý a Biết, b–c Hiểu, d Vận dụng, mức chính là mức nhiều nhất; Phần III Vận dụng; Phần IV câu 1 Hiểu, còn lại Vận dụng.

## Vai trò

- **Giáo viên**: xem ngân hàng, sửa nhãn (về trạng thái chờ duyệt), lập ma trận, tạo và xuất đề.
- **Tổ trưởng**: thêm quyền duyệt nhãn, sửa danh mục, tải đề lên.
- **Quản trị**: thêm quản lý người dùng, nạp lại ngân hàng.

## Dịch vụ biên dịch PDF

`compiler/server.mjs` (không phụ thuộc gói npm): `POST /compile` nhận các tệp (tex, ảnh) và trả mã công việc; hàng đợi chạy `CONCURRENCY` luồng `pdflatex` song song (mặc định 2), mỗi việc giới hạn `TIMEOUT_SEC`. Kết quả lưu đệm theo mã băm nội dung trong `CACHE_DIR` (giới hạn `CACHE_MAX_MB`, xoá cũ trước), nên in lại cùng một đề là có ngay. Chạy với `-no-shell-escape`. Đặt `COMPILE_TOKEN` giống nhau ở web và compiler để chặn truy cập lạ.

## Đưa lên git

```bash
cd exam-matrix-builder
git init && git add . && git commit -m "Exam Matrix Builder"
git remote add origin git@github.com:<tài-khoản>/exam-matrix-builder.git
git push -u origin main
```

`.gitignore` đã loại `node_modules/`, `web/dist/`, `var/` (CSDL, đề tải lên).
