# Tech Radio

Trang phát nhạc YouTube theo yêu cầu cho Team Tech, có giọng đọc AI (podcast) giới thiệu lời nhắn trước mỗi bài.

## Mục đích

- **Trang chung (`/`)**: mọi người vào xem bài đang phát, hàng chờ, danh sách đã phát hôm nay, và bấm **＋ Thêm bài** (dán link YouTube, nhập lời nhắn podcast, chọn 1 trong 6 giọng tiếng Việt và nghe thử trực tiếp). Không cần đăng nhập.
- **Trang máy loa (`/admin`)**: bảo vệ bằng mật khẩu (`ADMIN_PASSWORD`). Chỉ máy cắm loa mở trang này để phát âm thanh thật: đọc podcast xong tự chuyển sang phát YouTube, hết bài tự sang bài kế tiếp; hỗ trợ Bắt đầu / Tạm dừng / Bỏ qua, kéo thả đổi thứ tự, sửa lời nhắn/giọng, xoá bài.

## Chạy local

1. Tạo file `.env` từ `.env.example` và điền thông tin Postgres local:
   ```bash
   cp .env.example .env
   ```
   - `DATABASE_URL` / `DIRECT_URL`: chuỗi kết nối Postgres local (vd `postgresql://postgres:dev@127.0.0.1:5432/tech_radio`).
   - `ADMIN_PASSWORD`: mật khẩu đăng nhập `/admin` (tối thiểu 6 ký tự).
   - `IP_SALT`: chuỗi ngẫu nhiên dùng để hash IP (chống spam thêm bài / nghe thử mà không lưu IP thô).
   - `TTS_PROVIDER`: `edge` (mặc định — giọng Microsoft Edge TTS miễn phí, không cần key, cần mạng; Edge lỗi thì tự dùng giọng Google Dịch) hoặc `mock` (tiếng bíp giả lập, chạy offline).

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
   - Nếu bài hiện tại có podcast (`podcastUrl`), thẻ `<audio>` phát lời nhắn trước.
   - Khi `<audio>` kết thúc (`ended`), trình phát gọi `yt.loadVideoById(youtubeId)` trên YouTube IFrame API.
   - Khi video kết thúc (`ENDED`) hoặc lỗi không nhúng được (`onError`), client gọi `POST /api/admin/player/next` để chuyển sang bài kế tiếp trong hàng chờ.

## Kiến trúc & giới hạn Vercel

- **Polling 3 giây (15 giây khi ẩn tab)** thay cho WebSocket: Vercel chạy serverless function ngắn hạn, không giữ kết nối WebSocket lâu dài. Server gắn trường `PlayerState.version` tăng dần mỗi lần có thay đổi để client chỉ vẽ lại DOM khi cần.
- **Lưu audio podcast trong Postgres (`Bytes`)** thay cho ổ đĩa local: môi trường serverless không có ổ đĩa bền vững; mỗi đoạn podcast ~300 ký tự chỉ nặng khoảng 50–100 KB nên lưu thẳng vào DB là gọn nhất.

## Deploy lên Vercel + Neon

1. Tạo database Postgres trên **Neon** (hoặc qua Vercel Marketplace).
2. Lấy 2 chuỗi kết nối của Neon:
   - `DATABASE_URL`: chuỗi **pooled** (có `-pooler`).
   - `DIRECT_URL`: chuỗi **direct** (không `-pooler`, dùng cho Prisma migrate).
3. Chạy migration lên Neon **một lần** từ máy local:
   ```bash
   DATABASE_URL="<pooled-url>" DIRECT_URL="<direct-url>" pnpm db:deploy
   ```
4. Import repo `tech-radio` vào Vercel (build command & rewrites đã cấu hình sẵn trong `vercel.json`) và khai báo các biến môi trường:
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `ADMIN_PASSWORD`
   - `IP_SALT`
   - `TTS_PROVIDER` (tuỳ chọn, mặc định `edge`)

## Vận hành máy loa

1. Mở trình duyệt trên máy cắm loa, đăng nhập sẵn **YouTube Premium** (để không dính quảng cáo).
2. Truy cập `/admin`, nhập `ADMIN_PASSWORD`.
3. Bấm **Bắt đầu** 1 lần để trình duyệt cho phép tự phát âm thanh.

## Hướng phát triển tiếp

- Nâng cấp realtime qua Pusher / Ably thay cho polling 3 s nếu lượng người xem lớn.
- Bổ sung nhà cung cấp giọng đọc tiếng Việt khác (FPT.AI, Zalo AI) trong `server/tts/`.
- Viết script nhập lịch sử bài hát từ Google Sheet cũ.
