# HC CRM

CRM quản lý lead telesale, multi-project (job đầu: `hck`). Next.js 16 App Router + TS + Tailwind 4, Postgres (Neon prod / Docker local) + Drizzle, deploy Vercel. Trả lời tiếng Việt.

## Lệnh

- Dev DB local: `docker start hc-crm-pg` (postgres:16, port **5433**, db `hc_crm`, user/pass `postgres`)
- `npm run db:generate` → sinh migration từ `src/db/schema.ts`; `npm run db:migrate` → apply; `npm run db:seed` → seed idempotent (admin/admin123, ts1-3/123456, project hck)
- `npm run build` phải pass trước khi báo xong bất kỳ phase nào.

## Kiến trúc & quy ước

- **Làm theo phase, DỪNG chờ duyệt** ở cuối mỗi phase (1A schema/auth → 1B webhook+round-robin → 1C UI). Không tự deploy production.
- Auth tự quản: bcryptjs + JWT (jose) trong cookie httpOnly `hc_session`. `src/proxy.ts` (Next 16 thay middleware.ts) chỉ verify chữ ký; check `active`/role đối chiếu DB nằm ở `requireUser()/requireAdmin()` (`src/lib/auth.ts`).
- Route công khai duy nhất: `/login`, `/api/webhook/*` (webhook xác thực bằng header `x-webhook-secret` theo project).
- Quyền: admin thấy mọi project/lead; telesale CHỈ thấy lead `assigned_to` mình trong project mình là member — enforce ở tầng query, không tin client.
- `src/lib/auth-hash.ts` tách riêng để seed script (tsx, ngoài Next) không đụng `server-only`.
- Mọi thao tác lên lead phải ghi `lead_activities` (append-only, không sửa/xóa).
- `leads.source_meta` (jsonb) giữ NGUYÊN khối tracking từ landing (ad_id/utm_*/fbc/fbp/event_id...) — không parse/chuẩn hóa.
- Tiền VND = bigint mode number, không có thập phân.

## Gotcha

- Thư mục có dấu cách + tiếng Việt (`Máy tính\HC CRM`) → npm scripts chạy qua PowerShell ổn; tránh `spawn` với `shell:true` (xem bài học B10 thư viện kỹ năng).
- OneDrive sync `node_modules` chậm — cân nhắc `attrib +U` hoặc bỏ qua nếu gặp lock file.

## Ngoài phạm vi hiện tại

Phase 2: nhanh.vn. Phase 3: CAPI per-project. Chưa nối landing thật.
