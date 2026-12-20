# Báo cáo phân tích 18 đề khối 12 và ma trận đề xuất

Ngày 20/12/2026. Nguồn: 18 đề `k12_de01`–`k12_de18` (396 câu: 216 TN, 72 ĐS, 108 TLN) trong `data/de-nguon`, danh mục `data/danh-muc/lop12.json` (SGK Kết nối tri thức). Mọi số liệu dưới đây do script đếm từ `data/bank/cau-hoi.json`.

## 1. Cách gắn nhãn

- Đọc từng câu, gắn **bài** theo danh mục và **mức** theo yêu cầu cần đạt CT GDPT 2018: *Biết* = đọc trực tiếp từ bảng biến thiên, đồ thị, định nghĩa, công thức một bước; *Hiểu* = tính theo quy trình chuẩn (tìm cực trị, GTLN trên đoạn, tứ phân vị, phương sai từ bảng, toạ độ trung điểm, góc); *Vận dụng* = bài toán thực tiễn hoặc nhiều bước, tối ưu, kết hợp kiến thức.
- Câu đúng/sai: gắn bài và mức cho **từng ý a–d**; bài chính là bài có nhiều ý nhất (hoà thì lấy bài của ý mức cao hơn); mức chính là mức xuất hiện nhiều nhất trong 4 ý (hoà lấy mức cao hơn), đúng như cách app đếm ma trận.
- Mỗi câu có độ tin cậy: cao / trung bình / thấp. Câu tin cậy thấp được đánh dấu **⚑ Cần xem lại** trong app (lọc "Nhãn cần xem lại" ở trang Ngân hàng).
- Kết quả: 348 câu tin cậy cao, 40 trung bình, 8 thấp (cần duyệt). So với nhãn tự động theo từ khoá trước đó: đổi bài 93 câu, đổi mức 130 câu.
- Nhãn lưu ở `data/bank/nhan-phan-tich-k12.json` (bản dễ đọc: `nhan-phan-tich-k12.txt`); `npm run extract` áp nhãn này, `npm run import` nạp vào CSDL mà không ghi đè câu giáo viên đã sửa hoặc đã duyệt. Bản ngân hàng cũ: `data/bank/backup/cau-hoi.2026-12-20-truoc-gan-nhan.json`.

### Câu cần giáo viên duyệt

| Câu | Nhãn đang gắn | Lý do |
|---|---|---|
| `k12_de03-p2-c01` | Bài 10, Hiểu | 2 ý thuộc Bài 9, 2 ý thuộc Bài 10; chọn Bài 10 vì đề cho sẵn số trung bình |
| `k12_de03-p3-c06` | Bài 5, Vận dụng | Bài góc nhìn: có thể giải bằng lượng giác, không cần đạo hàm; khó xếp bài |
| `k12_de07-p2-c04` | Bài 10, Hiểu | 2 ý thuộc Bài 9, 2 ý thuộc Bài 10, mức các ý ngang nhau |
| `k12_de11-p3-c03` | Bài 4, Vận dụng | Hàm phân thức trong mặt phẳng Oxy, dựng hình vuông: vận dụng cao, khó xếp bài |
| `k12_de14-p1-c10` | Bài 9, Biết | Mốt của mẫu ghép nhóm là nội dung lớp 11, không thuộc chương III lớp 12 |
| `k12_de14-p2-c04` | Bài 9, Hiểu | Ý b, c (trung vị) là nội dung lớp 11 |
| `k12_de16-p1-c11` | Bài 10, Biết | Số trung bình của mẫu ghép nhóm là nội dung lớp 11 |
| `k12_de16-p2-c04` | Bài 3, Biết | Chủ yếu là tiệm cận, tâm đối xứng của hàm phân thức; ý d là bài toán thực tiễn (Bài 5) |

Ngoài ra 40 câu tin cậy trung bình (chủ yếu câu ĐS trộn 2 bài, câu "nhóm chứa Q1/Q3" xếp Hiểu) nên xem lướt; ghi chú hiện trong app khi rê chuột vào nhãn.

## 2. Phân bố thực tế qua 18 đề

Số câu theo bài × mức × loại (tổng 18 đề; cột cuối là trung bình mỗi đề).

| Chương | Bài | TN B | TN H | TN V | ĐS B | ĐS H | ĐS V | TLN B | TLN H | TLN V | Tổng | /đề |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| C1 | Tính đơn điệu và cực trị của hàm số | 22 | 15 | · | 4 | 8 | · | · | 1 | 3 | 53 | 2.94 |
| C1 | Giá trị lớn nhất và giá trị nhỏ nhất của hàm số | 17 | 6 | · | 2 | 3 | · | · | 2 | 3 | 33 | 1.83 |
| C1 | Đường tiệm cận của đồ thị hàm số | 19 | 1 | · | 1 | · | · | 1 | · | · | 22 | 1.22 |
| C1 | Khảo sát sự biến thiên và vẽ đồ thị của hàm số | 18 | 1 | · | 1 | 2 | · | 1 | · | 1 | 24 | 1.33 |
| C1 | Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn | · | · | · | · | 12 | 1 | · | 3 | 27 | 43 | 2.39 |
| C2 | Vectơ trong không gian | 17 | 3 | · | 1 | 1 | · | · | 3 | 9 | 34 | 1.89 |
| C2 | Hệ trục tọa độ trong không gian | 17 | · | · | · | · | · | · | 1 | 2 | 20 | 1.11 |
| C2 | Biểu thức tọa độ của các phép toán vectơ | 20 | 2 | · | 9 | 10 | · | · | 14 | 20 | 75 | 4.17 |
| C3 | Khoảng biến thiên và khoảng tứ phân vị | 18 | 12 | · | · | 3 | · | · | 15 | · | 48 | 2.67 |
| C3 | Phương sai và độ lệch chuẩn | 14 | 14 | · | · | 14 | · | · | 2 | · | 44 | 2.44 |
| | **Tổng** | **162** | **54** | **0** | **18** | **53** | **1** | **2** | **41** | **65** | **396** | **22** |

Nhận xét:
- Phần I (TN) gần như chỉ Biết (75%) và Hiểu (25%); không câu Vận dụng. Bài 5 (thực tiễn) không có câu TN nào.
- Phần II (ĐS): mỗi đề thường có 1 câu hàm số (Bài 1/2), 1 câu thực tiễn (Bài 5), 1 câu Oxyz (Bài 7/8), 1 câu thống kê (Bài 9/10). Theo ý: Biết 36%, Hiểu 52%, Vận dụng 12% (ý d thường là Vận dụng).
- Phần III (TLN): Vận dụng 60%, Hiểu 38%; tập trung ở Bài 5 (tối ưu thực tiễn), Bài 8 (Oxyz, máy bay, flycam), Bài 6 (lực, đèn chùm) và Bài 9 (khoảng tứ phân vị).
- Chương I chiếm khoảng 45% số câu, chương II 33%, chương III 23%.

## 3. Ma trận đề xuất (cuối HK1, cấu trúc 2025: 12 TN + 4 ĐS + 6 TLN)

Đã lưu trong app thành ma trận mẫu chia sẻ **"Mẫu: Cuối HK1 Toán 12 (cấu trúc 2025, từ 18 đề)"** (tệp `data/ma-tran-mau/lop12-cuoi-hk1-2025.json`, tự nạp khi khởi động server). Ô ghi `n (k)`: n câu cần, k câu ngân hàng đang có đủ đáp án.

| Chương | Bài | TN B | TN H | TN V | ĐS B | ĐS H | ĐS V | TLN B | TLN H | TLN V | Tổng |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| C1 | Tính đơn điệu và cực trị của hàm số | **1** (22) | **1** (15) |  |  | **1** (8) |  |  |  |  | 3 |
| C1 | Giá trị lớn nhất và giá trị nhỏ nhất của hàm số | **1** (17) |  |  |  |  |  |  |  |  | 1 |
| C1 | Đường tiệm cận của đồ thị hàm số | **1** (19) |  |  |  |  |  |  |  |  | 1 |
| C1 | Khảo sát sự biến thiên và vẽ đồ thị của hàm số | **1** (18) |  |  |  |  |  |  |  |  | 1 |
| C1 | Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn |  |  |  |  | **1** (12) |  |  |  | **2** (25) | 3 |
| C2 | Vectơ trong không gian | **1** (17) |  |  |  |  |  |  |  | **1** (8) | 2 |
| C2 | Hệ trục tọa độ trong không gian | **1** (17) |  |  |  |  |  |  |  |  | 1 |
| C2 | Biểu thức tọa độ của các phép toán vectơ | **1** (20) |  |  | **1** (9) |  |  |  | **1** (14) | **1** (19) | 4 |
| C3 | Khoảng biến thiên và khoảng tứ phân vị | **1** (18) | **1** (12) |  |  |  |  |  | **1** (15) |  | 3 |
| C3 | Phương sai và độ lệch chuẩn | **1** (14) | **1** (14) |  |  | **1** (14) |  |  |  |  | 3 |
| | **Tổng** | **9** | **3** | **0** | **1** | **3** | **0** | **0** | **2** | **4** | **22** |

Căn cứ: số câu mỗi bài lấy gần với trung bình 18 đề (bảng mục 2), mức theo tỉ lệ thực tế từng phần (TN 9 Biết + 3 Hiểu; TLN 2 Hiểu + 4 Vận dụng). Theo chương: I có 9 câu, II có 7, III có 6. Ước tính điểm theo mức (TN 0,25 đ; ĐS 1 đ chia đều theo tỉ lệ ý của 18 đề; TLN 0,5 đ): Biết ≈ 3,7 đ, Hiểu ≈ 3,8 đ, Vận dụng ≈ 2,5 đ.

Ngân hàng hiện đủ câu cho mọi ô; ô ít nhất (ĐS Bài 1 mức Hiểu, TLN Bài 6 Vận dụng: 8 câu) cho phép tạo khoảng 8 mã đề **khác câu hoàn toàn**. Đã thử tạo 4 mã đề từ ma trận mẫu: không thiếu ô nào.

## 4. Chỗ ngân hàng còn thiếu câu

- **TN mức Vận dụng: 0 câu ở mọi bài**, và **TN Bài 5: 0 câu**. Nếu tổ muốn đưa 1–2 câu TN vận dụng (như đề minh hoạ của Bộ) thì phải soạn thêm.
- **ĐS Bài 7: 0 câu** làm bài chính (ý Bài 7 chỉ xuất hiện lẫn trong câu Oxyz). ĐS Bài 3, Bài 4, Bài 6, Bài 9: chỉ 1–3 câu; ĐS mức Vận dụng chỉ 1 câu.
- **TLN Bài 3, 4, 7, 10: 1–3 câu mỗi bài**; TLN Bài 1, 2 chỉ 4–5 câu; TLN mức Biết gần như không có (2 câu).
- 4 câu `k12_de03` Phần III (c03–c06) còn thiếu hình nên đang bị loại khi tạo đề.
- Ghi chú nội dung: `k12_de14-p1-c10` (mốt), `k12_de14-p2-c04` ý b, c (trung vị), `k12_de16-p1-c11` (số trung bình) là kiến thức thống kê lớp 11, nên cân nhắc loại khỏi đề cuối kì 12.
