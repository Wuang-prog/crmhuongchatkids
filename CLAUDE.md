# HC CRM

CRM quản lý lead telesale, multi-project (job đầu: `hck`). Next.js 16 App Router + TS + Tailwind 4 + shadcn/ui, Postgres (Neon prod / Docker local) + Drizzle, deploy Vercel. Trả lời tiếng Việt.

## Lệnh

- Dev DB local: `docker start hc-crm-pg` (postgres:16, port **5433**, db `hc_crm`, user/pass `postgres`)
- `npm run db:generate` → sinh migration từ `src/db/schema.ts`; `npm run db:migrate` → apply; `npm run db:seed` → seed idempotent (admin/admin123, ql1 + ts1-3 + rs1 /123456, project hck). **Deploy public: `SEED_RANDOM_PW=1 npm run db:seed`** (mật khẩu random in console). `npm run db:seed-demo` → 18 lead giả đủ trạng thái (idempotent theo source_meta.demo)
- `npm run build` phải pass trước khi báo xong bất kỳ phase nào.

## Luồng nghiệp vụ (ĐÃ CHỐT với quản lý — không tự ý đổi)

- Webhook tạo lead → status `cho_chia` (hàng chờ), **KHÔNG chia tự động**. QL chia TAY: chọn nhiều lead → gán 1 telesale 1 lệnh.
- Lead `chot`/`len_don` → tự đổ hàng chờ resale của project; QL/admin gán `resale_user_id` tay; resale ghi `delivered_at`, `resale_note`, `resale_next_at`.
- Role: `admin` (toàn quyền) · `ql` (thấy toàn bộ lead project mình là member) · `telesale` (chỉ lead `assigned_to` mình) · `resale` (chỉ lead đã chốt có `resale_user_id` mình). Enforce ở tầng query, không tin client.
- 7 status: `cho_chia → moi → dang_goi → hen_lai → chot → len_don | bo`. Mọi thao tác ghi `lead_activities` (append-only).
- Báo cáo là tính năng chính (1C): hồi quy theo tháng (lead nhận/chốt/tỉ lệ/real_value) + tổng quan mọi job 1 màn hình.

## Kiến trúc & quy ước

- **Làm theo phase, DỪNG chờ duyệt** cuối mỗi phase (1A schema/auth → 1B webhook+chia tay+resale → 1C UI). Không tự deploy production.
- Auth tự quản: bcryptjs + JWT (jose) cookie httpOnly `hc_session`. `src/proxy.ts` (Next 16 thay middleware.ts) chỉ verify chữ ký; check `active`/role đối chiếu DB ở `requireUser()/requireAdmin()` (`src/lib/auth.ts`).
- Route công khai duy nhất: `/login`, `/api/webhook/*` (xác thực header `x-webhook-secret` theo project).
- `src/lib/auth-hash.ts` tách riêng để seed script (tsx, ngoài Next) không đụng `server-only`.
- `leads.source_meta` (jsonb) giữ NGUYÊN khối tracking từ landing — không parse/chuẩn hóa. Tiền VND = bigint mode number.

## UI — Hallmark (skill tại `.agents/skills/hallmark`)

- Theme **Cobalt** (genre modern-minimal), token tại `src/app/tokens.css` map vào biến shadcn. Font: Be Vietnam Pro (heading) + Inter (body) + IBM Plex Mono (mono) — **KHÔNG đổi sang font thiếu subset vietnamese** (Space Grotesk/JetBrains Mono/Geist đều thiếu).
- Dark+light qua next-themes (class `.dark`). Màu 7 status: token `--status-*` (badge luôn kèm icon lucide + label, không chỉ màu). Icon lucide-react, không emoji, không gradient chữ.
- App shell 1C: macrostructure Workbench, sidebar N3 side-rail. Mobile: thao tác 1 tay, card dọc. Chạy slop-test Hallmark trước khi chốt UI. Log chọn theme: `.hallmark/log.json`.

## Bàn giao công ty (20/07/2026)

- Prod đã dọn sạch data demo (0 lead/activity) + dựng **2 job thật**: `hcmab` (HCMAB) + `hc3do` (HC3DO), webhook_secret mới. Users: 1 admin + `ql_hcmab`/`ql_hc3do` + `sale_hcmab_1..3`/`sale_hc3do_1..3` (mật khẩu random, không lưu repo). Chưa tạo user resale (QL kiêm xem hàng chờ resale).
- **Import CSV** (`/import`, chỉ admin, `src/app/api/import/leads` + `src/lib/import-map.ts`): upload CSV Sheet cũ → auto-map cột → dry-run → import; dedupe phone+project; cột ngoài CRM gộp vào `source_meta`; status cũ→mới (new→cho_chia, tu_choi→bo). Đổi cấu trúc prod bằng script one-off (không commit), KHÔNG dùng `db:seed` (seed đó là demo cho local).
- Security headers ở `next.config.ts` (HSTS/X-Frame/X-Content-Type/Referrer/Permissions + ẩn X-Powered-By).

## Deploy

- Vercel: team `hccrm` (account tueccbsn-7738), project `hc-crm`, URL **https://hc-crm-eta.vercel.app**. Deploy: `npx vercel deploy --prod --yes`. Chưa gắn domain riêng (quyết sau).
- DB prod: Neon qua Vercel Marketplace (resource `neon-cinereous-diamond`, region us-east-1 — cùng region function iad1; cân nhắc Singapore khi lên chính thức). Env tự inject; migrate/seed từ local: lấy `DATABASE_URL_UNPOOLED` trong `.env.local` (`vercel env pull`).
- Mật khẩu prod đã seed random (không có trong repo). Webhook secret prod xem trong app: Project & webhook.

## Ngoài phạm vi hiện tại

Phase 2: nhanh.vn, cron nhắc quá hạn. Phase 3: CAPI per-project, Zalo notify, báo cáo nguồn ads. Chưa nối landing thật.
