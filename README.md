# Tech Radio

Trang phát nhạc YouTube theo yêu cầu cho Team Tech, có giọng đọc AI (podcast) đọc lời nhắn trên nền nhạc dạo của mỗi bài.

## Mục đích

- **Trang chung (`/`)**: mọi người vào xem bài đang phát, hàng chờ, lịch sử phát trong ngày, và bấm **Thêm bài** (dán link YouTube, nhập lời nhắn, chọn giọng đọc và nghe thử trực tiếp). Không cần đăng nhập.
- **Trang máy loa (`/admin`)**: bảo vệ bằng mật khẩu (`ADMIN_PASSWORD`). Chỉ máy cắm loa mở trang này để phát âm thanh thật: AI đọc lời nhắn trên nhạc dạo, đọc xong nhạc to dần, hết bài tự sang bài kế tiếp; hỗ trợ Bắt đầu / Tạm dừng / Bỏ qua, kéo thả đổi thứ tự, sửa lời nhắn/giọng/kiểu đọc/giây bắt đầu hát, xoá bài.

## Chạy local

1. Tạo file `.env` từ `.env.example` và điền thông tin Postgres local:
   ```bash
   cp .env.example .env
   ```
   - `DATABASE_URL` / `DIRECT_URL`: chuỗi kết nối Postgres local (vd `postgresql://postgres:dev@127.0.0.1:5432/tech_radio`).
   - `ADMIN_PASSWORD`: mật khẩu đăng nhập `/admin` (tối thiểu 6 ký tự).
   - `IP_SALT`: chuỗi ngẫu nhiên dùng để hash IP (chống spam thêm bài / nghe thử mà không lưu IP thô).
   - `TTS_PROVIDER`: `edge` (mặc định — giọng Microsoft Edge TTS miễn phí, không cần key, cần mạng; Edge lỗi thì tự dùng giọng Google Dịch) hoặc `mock` (tiếng bíp giả lập, chạy offline).
   - `GEMINI_API_KEY`: khoá miễn phí ở [Google AI Studio](https://aistudio.google.com/apikey), thêm 6 giọng Gemini (gói miễn phí: 10 lượt/ngày cho mỗi mô hình, app dùng lần lượt 3 mô hình; nghe thử dùng mẫu thu sẵn trong `public/voices/` nên không tốn lượt). Bỏ trống thì chỉ còn 2 giọng Edge. Hết lượt miễn phí thì tự dùng Edge, rồi Google Dịch. Gói miễn phí cho Google dùng nội dung lời nhắn để cải thiện sản phẩm.

2. Cài package & chạy migration lần đầu:
   ```bash
   pnpm install
   pnpm db:migrate
   ```

3. Chạy đồng thời API (`127.0.0.1:3001`) và Vite web (`localhost:5173`):
   ```bash
   pnpm dev
   ```
   - Trang chung: `http://localhost:5173/`
   - Trang admin (máy loa): `http://localhost:5173/admin.html`

## Luồng phát nhạc

1. Người dùng thêm bài kèm lời nhắn → server gọi YouTube oEmbed lấy tiêu đề/ảnh, gọi TTS tạo file âm thanh (MP3 hoặc WAV giả lập) và lưu vào Postgres.
2. Khi máy loa bấm **Bắt đầu** trên `/admin`, trình duyệt được mở khoá autoplay:
   - Bài có lời nhắn: nhạc mở nhỏ (18% âm lượng) và AI đọc trên nền nhạc dạo, căn để đọc xong trước lúc ca sĩ hát. Lời nhắn dài hơn nhạc dạo thì AI đọc trước một đoạn rồi nhạc mới vào (`shared/talkover.ts`).
   - Đọc xong thì nhạc to dần về mức thường; 3 giây cuối bài nhỏ dần.
   - Giây bắt đầu hát lấy từ lời bài hát có mốc thời gian ở [LRCLIB](https://lrclib.net) (`server/lib/lyrics.ts`). Không tra được thì coi nhạc dạo dài 8 giây. Tra sai thì sửa ở nút **Sửa** trên `/admin`.
   - Máy loa báo vị trí bài qua `POST /api/admin/player/progress` để trang chung hiện đúng đồng hồ và thời gian còn lại.
   - Khi video kết thúc (`ENDED`) hoặc lỗi không nhúng được (`onError`), client gọi `POST /api/admin/player/next` để chuyển sang bài kế tiếp trong hàng chờ.

## Kiến trúc & giới hạn Vercel

- **Polling** thay cho WebSocket: Vercel chạy serverless function ngắn hạn, không giữ kết nối WebSocket lâu dài. Server gắn trường `PlayerState.version` tăng dần mỗi lần có thay đổi để client chỉ vẽ lại DOM khi cần.
- **Nhịp polling** (`shared/poll.ts`) chọn theo hạn mức miễn phí: đang phát 10 giây (đang đọc lời nhắn thì 3 giây, và hỏi ngay khi hết bài) · không phát 30 giây · ngoài giờ làm (20h–7h, cuối tuần) mà không phát thì 1 giờ. Trang chung ngừng hỏi khi tab ẩn, mở lại là làm mới ngay. Hệ quả: gửi bài lúc máy loa đang nghỉ ngoài giờ thì phải bấm **Bắt đầu phát** trên máy loa (hoặc tải lại trang) để phát ngay.
- **Giới hạn gửi bài**: 3 bài / 10 phút cho mỗi tên người gửi trên cùng một IP (bài ẩn danh không tính), và 30 bài / 10 phút cho cả IP (văn phòng thường dùng chung 1 IP).
- **Lưu audio podcast trong Postgres (`Bytes`)** thay cho ổ đĩa local: môi trường serverless không có ổ đĩa bền vững; mỗi đoạn podcast ~300 ký tự chỉ nặng khoảng 50–100 KB nên lưu thẳng vào DB là gọn nhất.

## Deploy miễn phí lên Vercel + Neon

Cả hai đều có gói miễn phí. Gói Hobby của Vercel chỉ cho mục đích cá nhân, phi thương mại.

1. **Neon** ([neon.com](https://neon.com)): tạo project, vùng **Singapore**. Lấy 2 chuỗi kết nối:
   - `DATABASE_URL`: chuỗi **pooled** (có `-pooler`).
   - `DIRECT_URL`: chuỗi **direct** (không `-pooler`, dùng cho Prisma migrate).
2. **Tạo bảng** trên Neon, chạy từ máy local (chạy lại mỗi khi có migration mới):
   ```bash
   DATABASE_URL="<pooled-url>" DIRECT_URL="<direct-url>" pnpm db:deploy
   ```
3. **Vercel** ([vercel.com/new](https://vercel.com/new)): đăng nhập bằng GitHub, import repo `tech-radio`, giữ nguyên cấu hình build (đã có trong `vercel.json`, function chạy ở Singapore).
4. **Khai báo biến môi trường** trước khi bấm Deploy:
   - `DATABASE_URL`, `DIRECT_URL`: 2 chuỗi ở bước 1.
   - `ADMIN_PASSWORD`: mật khẩu mới, khó đoán (trang admin mở ra Internet; nhập sai 5 lần thì IP đó bị khoá 15 phút).
   - `IP_SALT`: chuỗi ngẫu nhiên, tạo bằng `openssl rand -hex 24`.
   - `TTS_PROVIDER`: `edge`.
   - `GEMINI_API_KEY`: khoá Google AI Studio (không bật thanh toán để không bị trừ tiền).
5. **Kiểm tra**: `https://<tên>.vercel.app/api/voices` trả danh sách giọng, `/api/state` trả JSON (đã nối được DB), rồi gửi thử một bài có lời nhắn và phát từ `/admin`.

Từ đó, mỗi lần merge vào `main` là Vercel tự deploy.

## Vận hành máy loa

1. Mở trình duyệt trên máy cắm loa, đăng nhập sẵn **YouTube Premium** (để không dính quảng cáo).
2. Truy cập `/admin`, nhập `ADMIN_PASSWORD`.
3. Bấm **Bắt đầu phát** 1 lần để trình duyệt cho phép tự phát âm thanh.

## Hướng phát triển tiếp

- Nâng cấp realtime qua Pusher / Ably thay cho polling nếu lượng người xem lớn.
- Bổ sung nhà cung cấp giọng đọc tiếng Việt khác (FPT.AI, Zalo AI) trong `server/tts/`.
- Viết script nhập lịch sử bài hát từ Google Sheet cũ.
