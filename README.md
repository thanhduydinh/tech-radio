# Tech Radio — Repo thực hành Backend (NestJS + TypeORM)

Repo này dùng để học viên tự xây dựng Backend cho ứng dụng **Tech Radio** theo hướng dẫn ở trang **🛠 Dự án thực hành** trong app học.

## Cấu trúc thư mục

- `web/`: Frontend (Vite + TypeScript) đã dựng sẵn hoàn chỉnh — **chỉ cần chạy**, không cần sửa. Tự động proxy mọi request `/api/*` sang `http://127.0.0.1:3000`.
- `api/`: Backend (NestJS + TypeORM + PostgreSQL) — học viên tự khởi tạo và code từng bước theo lộ trình.

## Chạy Frontend (`web/`)

```bash
cd web
npm install
npm run dev
```

Mở trình duyệt tại `http://127.0.0.1:5173` (trang public) và `http://127.0.0.1:5173/admin.html` (trang admin).

## Hợp đồng API (Backend cổng `3000`)

| Nhóm | Endpoint | Mô tả |
| --- | --- | --- |
| Health | `GET /api/health` | Kiểm tra API & kết nối DB (`{ status, db: 'up' \| 'down' }`) |
| Voices | `GET /api/voices` | Danh sách giọng đọc TTS |
| State | `GET /api/state` | Trạng thái player, bài đang phát, hàng chờ, đã phát |
| YouTube | `GET /api/youtube/preview?url=...` | Lấy metadata video YouTube (`title`, `durationSec`, `thumbnailUrl`) |
| Songs | `POST /api/songs` | Thêm bài hát + lời nhắn podcast vào hàng chờ |
| TTS | `POST /api/tts/preview` | Nghe thử giọng đọc TTS (trả audio) |
| Podcast | `GET /api/songs/:id/podcast` | Phát file audio podcast của bài hát |
| Admin Auth | `POST /api/admin/login` | Đăng nhập admin lấy token |
| Admin Songs | `PATCH /api/admin/songs/:id`, `DELETE /api/admin/songs/:id`, `POST /api/admin/songs/reorder` | Sửa, xoá, đổi thứ tự bài trong hàng chờ |
| Admin Player | `POST /api/admin/player/start`, `pause`, `next` | Điều khiển luồng phát loa |
