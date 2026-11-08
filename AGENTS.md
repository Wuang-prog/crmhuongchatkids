# HC CRM — hướng dẫn cho AI

TOÀN BỘ quy định của dự án nằm trong **CLAUDE.md** — đọc file đó TRƯỚC khi làm bất cứ việc gì.
File này cố ý để ngắn, không chép nội dung, để khỏi bị lệch như trước (bản cũ đứng yên từ 22/09/2026 trong khi CLAUDE.md đã đổi nhiều).

Tóm tắt điều bắt buộc (chi tiết ở CLAUDE.md, mục "LÀM CHUNG NHIỀU MÁY & DEPLOY"):
- Đầu phiên: `git pull vps main`. Cuối việc: commit → `git pull vps main` → `git push vps HEAD:main`.
- CHƯA ĐƯỢC CHỦ ĐỒNG Ý THÌ KHÔNG PUSH `main`.
- Push main = lên web thật. KHÔNG `--force`, KHÔNG build rồi scp, KHÔNG gọi `redeploy-app.sh`.
- Migration: chỉ thêm file `drizzle/NNNN_ten.sql` mới, không sửa file đã chạy.
- Nhanh.vn: CHỈ dùng API v3.
- Trả lời tiếng Việt.
