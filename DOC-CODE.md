# Đọc code API bằng cách nhìn nó chạy

## Chạy
Terminal 1:
```bash
cd ~/Desktop/Vntrip/tech-radio-hoc/api && npm run start:dev
```
Terminal 2, mỗi lần nhấn Enter là gửi một request:
```bash
cd ~/Desktop/Vntrip/tech-radio-hoc/api && npm run xem
```
Muốn xem cả trang web, terminal 3:
```bash
cd ~/Desktop/Vntrip/tech-radio-hoc/web && npm run dev
```
Rồi mở http://127.0.0.1:5173 (gửi bài) và http://127.0.0.1:5173/admin.html (máy nối loa, mật khẩu là `ADMIN_PASSWORD` trong `api/.env`).

## Một request đi qua đâu
```
Request → Guard → DTO → Controller → Service → Database → Response
          (admin)  (sai: 400)                    ↑
                                       khoá player_state trước khi ghi
```

## Thư mục `api/src`

| Chỗ | Việc |
|---|---|
| `main.ts`, `setup-app.ts` | Mở cổng 3000, bật kiểm DTO, nơi bắt lỗi chung |
| `app.module.ts` | Kê ra mọi module |
| `radio/` | **Phần chính**: gửi bài, hàng chờ, máy phát |
| `auth/` | Đăng nhập admin, token, guard, khoá khi sai nhiều lần |
| `tts/` | Tạo giọng đọc: Edge, lỗi thì Google Dịch; để trống thì tiếng bíp |
| `database/` | Kết nối và migration (tạo bảng) |
| `config/` | Đọc và kiểm `.env` |
| `common/` | Bắt lỗi chung, băm IP, log từng bước |

## Đọc theo thứ tự này
1. `main.ts` → `app.module.ts` → `radio/radio.module.ts`
2. `radio/song.entity.ts`, `radio/player-state.entity.ts`: hai bảng chính
3. `radio/radio.controller.ts`: các đường dẫn công khai
4. `radio/dto/add-song.dto.ts`: luật kiểm dữ liệu
5. `radio/songs.service.ts`, hàm `addSong`: **quan trọng nhất**, có đánh số 1 tới 10
6. `radio/player-lock.ts`: khoá để hai người không ghi cùng lúc
7. `radio/player.service.ts`: phát, dừng, chuyển bài
8. `radio/state.service.ts`: trang web hỏi "đang phát gì"
9. `auth/admin.guard.ts`, `auth/auth.service.ts`
10. `tts/tts.module.ts`: đổi giọng đọc bằng một dòng trong `.env`

## Tự thử
- Trong `player-lock.ts` tạm bỏ dòng `lock: ...`, chạy `npm run xem` tới bước hai người gửi cùng lúc. Có khi nào cả hai cùng được không?
- Trong `api/.env` đặt `TTS_ENGINE=edge` để nghe giọng thật, chạy lại server.
- Đặt `DB_LOGGING=true` để xem câu SQL thật.
- Không muốn in từng bước nữa: đặt `LOG_BUOC=false`.
