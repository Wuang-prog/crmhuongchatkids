# HC CRM

CRM quản lý lead telesale, multi-project (job đầu: `hck`). Next.js 16 App Router + TS + Tailwind 4 + shadcn/ui, Postgres (Neon prod / Docker local) + Drizzle, deploy Vercel. Trả lời tiếng Việt.

## Lệnh

- Dev DB local: `docker start hc-crm-pg` (postgres:16, port **5433**, db `hc_crm`, user/pass `postgres`)
- `npm run db:generate` → sinh migration từ `src/db/schema.ts`; `npm run db:migrate` → apply; `npm run db:seed` → seed idempotent (admin/admin123, ql1 + ts1-3 + rs1 /123456, project hck). **Deploy public: `SEED_RANDOM_PW=1 npm run db:seed`** (mật khẩu random in console). `npm run db:seed-demo` → 18 lead giả đủ trạng thái (idempotent theo source_meta.demo)
- `npm run build` phải pass trước khi báo xong bất kỳ phase nào.

## Luồng nghiệp vụ (ĐÃ CHỐT với quản lý — không tự ý đổi)

- Webhook tạo lead → status `cho_chia` (hàng chờ), **KHÔNG chia tự động**. QL chia TAY: chọn nhiều lead → gán 1 sale 1 lệnh; hoặc QL bấm **"Nhận về tôi"** (assigned_to = chính QL) để tự gọi.
- Lead `chot`/`len_don` → vào **hàng chờ resale** (`resale_user_id = null`, KHÔNG auto-gán — đã bỏ `setResaleSelf` ở migration 0007). QL/admin chia TAY hàng chờ resale cho tài khoản role `resale` (set `resale_user_id` + `resale_assigned_at`). Chăm sóc: `delivered_at`, `resale_note`, `resale_next_at`. **Đơn tái mua** (`resale_orders`): resale up thêm sau bán → mỗi lần = 1 bản ghi mới (KHÔNG đè `real_value` đơn gốc), có bắn Purchase CAPI riêng (`event_id purchase-{leadId}-r{orderId}`); sửa/xóa được khi CHƯA bắn CAPI, ĐÃ bắn → khóa chỉ admin + `admin_audit`.
- **4 role** (tách lại resale khỏi sale ở migration 0007 — đảo quyết định gộp 0002): `admin` (toàn quyền) · `ql` (leader: toàn quyền điều phối project mình là member + VỪA trực tiếp gọi lead assigned cho mình như sale; tạo/sửa/khóa/xóa user role `sale`+`resale` trong project mình — KHÔNG tạo admin/ql, KHÔNG đụng project khác) · `sale` (gọi lead `assigned_to` mình) · `resale` (chăm + ghi đơn tái mua cho lead `resale_user_id` mình; KHÔNG đổi trạng thái lead). Enforce tầng query + whitelist role ở server action, không tin client. Sale/QL: UI `/my` 3 tab (Cần gọi / Tất cả / Chăm sóc); resale: `/my` chỉ danh sách chăm sóc; `/resale` chỉ admin/ql (giao số chăm sóc, dropdown role=resale). Báo cáo thưởng resale: `/reports/resale` (admin/ql).
- **Card lead** (danh sách/kanban/my) hiện dấu hiệu tương tác gần nhất (badge "Đã gọi/Ghi chú… · Xh trước" hoặc chip "Chưa xử lý") + note mới nhất, từ `getLeadInteractions` (`src/lib/lead-interactions.ts`); danh sách có lọc "Chưa có hoạt động" (chống gọi trùng/bỏ sót). Sidebar admin/ql có 2 badge: lead của tôi cần gọi + hàng chờ chưa chia.
- 7 status: `cho_chia → moi → dang_goi → hen_lai → chot → len_don | bo`. Mọi thao tác ghi `lead_activities` (append-only).
- **Thu hồi lead**: gom toàn bộ theo sale (`/recall`, route `/api/leads/recall`) HOẶC **thu hồi LẺ** lead đã chọn (route `/api/leads/recall-selected`) — nút "Thu hồi" trên danh sách (multi-select → về hàng chờ / chia thẳng sale khác) + nút trên card kanban (về hàng chờ). Chặn lead `chot/len_don`; guard status trong WHERE (atomic).
- Báo cáo là tính năng chính: hồi quy tháng (`/reports/monthly`, cột Đơn đầu/Tái mua/Tổng) + tổng quan mọi job (`/reports/overview`) + **thưởng resale + hồi quy resale 12 tháng** (`/reports/resale`) + **xếp hạng Sale/Resale** (`/reports/leaderboard`) + **báo cáo sản phẩm** (`/reports/product`, group `product` chuẩn hóa nhẹ, gồm đơn đầu + tái mua). Bộ lọc kỳ dùng chung `resolvePeriod` (`src/lib/format.ts`: hôm nay/tuần từ T2/tháng/quý/năm/tùy chọn) + component `PeriodFilter`.
- **Bán hàng** (`/sales`): gộp đơn đầu (lead chốt) + đơn tái mua theo ngày chốt, lọc kỳ + CSV. **Đội ngũ** (widget dashboard, auto-refresh 60s): mỗi nhân viên đang giữ Gọi/Hẹn/Chăm/Tổng data. **Đối soát COD** (`/reconcile`, bản tạm chờ Nhanh): cột `shipping_orders.cod_paid/at/by` nhập tay (`cod_paid_by` null = Nhanh tự set sau — cùng cột, không đập lại), route `/api/shipping-orders/[id]/cod` (admin/ql).

## Kiến trúc & quy ước

- **Làm theo phase, DỪNG chờ duyệt** cuối mỗi phase (1A schema/auth → 1B webhook+chia tay+resale → 1C UI). Không tự deploy production.
- Auth tự quản: bcryptjs + JWT (jose) cookie httpOnly `hc_session`. `src/proxy.ts` (Next 16 thay middleware.ts) chỉ verify chữ ký; check `active`/role đối chiếu DB ở `requireUser()/requireAdmin()` (`src/lib/auth.ts`).
- Route công khai duy nhất: `/login`, `/api/webhook/*` (xác thực header `x-webhook-secret` theo project).
- `src/lib/auth-hash.ts` tách riêng để seed script (tsx, ngoài Next) không đụng `server-only`.
- `leads.source_meta` (jsonb) giữ NGUYÊN khối tracking từ landing — không parse/chuẩn hóa. Tiền VND = bigint mode number.
- **Múi giờ — 1 nguyên tắc**: DB toàn bộ `timestamptz` (lưu UTC). Ghi vào: chuỗi có nhãn Z/offset theo nhãn; chuỗi TRẦN từ Sheet = `Asia/Ho_Chi_Minh` (`parseSheetDate` trong `import-map.ts`). Đọc ra: MỌI chỗ hiển thị/CSV/báo cáo render VN qua helper tập trung ở `src/lib/format.ts` (`formatDateTime`/`formatCsvDateTime`/`vnDayStart`/`vnEndOfToday`/`vnMonthStartAgo`); báo cáo group bằng `... at time zone 'Asia/Ho_Chi_Minh'` (lead 23h VN rơi đúng ngày/tháng VN). KHÔNG dùng `new Date()`+`setHours` (giờ server) hay `toISOString()` để hiển thị.

## UI — Hallmark (skill tại `.agents/skills/hallmark`)

- Theme **Cobalt** (genre modern-minimal), token tại `src/app/tokens.css` map vào biến shadcn. Font: Be Vietnam Pro (heading) + Inter (body) + IBM Plex Mono (mono) — **KHÔNG đổi sang font thiếu subset vietnamese** (Space Grotesk/JetBrains Mono/Geist đều thiếu).
- Dark+light qua next-themes (class `.dark`). Màu 7 status: token `--status-*` (badge luôn kèm icon lucide + label, không chỉ màu). Icon lucide-react, không emoji, không gradient chữ.
- App shell 1C: macrostructure Workbench, sidebar N3 side-rail. Mobile: thao tác 1 tay, card dọc. Chạy slop-test Hallmark trước khi chốt UI. Log chọn theme: `.hallmark/log.json`.

## Bàn giao công ty (20/07/2026)

- Prod đã dọn sạch data demo (0 lead/activity) + dựng **2 job thật**: `hcmab` (HCMAB) + `hc3do` (HC3DO), webhook_secret mới. Users: 1 admin + `ql_hcmab`/`ql_hc3do` + `sale_hcmab_1..3`/`sale_hc3do_1..3` (mật khẩu random, không lưu repo). Chưa tạo user resale (QL kiêm xem hàng chờ resale).
- **Import CSV** (`/import`, chỉ admin, `src/app/api/import/leads` + `src/lib/import-map.ts`): upload CSV Sheet cũ → auto-map cột → dry-run → import; dedupe phone+project; cột ngoài CRM gộp vào `source_meta`; status cũ→mới (new→cho_chia, tu_choi→bo). Đổi cấu trúc prod bằng script one-off (không commit), KHÔNG dùng `db:seed` (seed đó là demo cho local).
- Security headers ở `next.config.ts` (HSTS/X-Frame/X-Content-Type/Referrer/Permissions + ẩn X-Powered-By).

## Deploy

- Vercel: team `hccrm` (account tueccbsn-7738), project `hc-crm`. Domain chính **https://crm.huongchatkids.com** (đã gắn + verify TXT `_vercel`, cert Vercel tự cấp; apex `huongchatkids.com` DNS ở nhà cung cấp ngoài, chỉ `crm` CNAME → `cname.vercel-dns.com`). Dự phòng: **https://hc-crm-eta.vercel.app**. Deploy: `npx vercel deploy --prod --yes`. URL webhook/baseUrl tính theo `host` request nên tự đúng theo domain (không hardcode).
- DB prod: Neon qua Vercel Marketplace (resource `neon-cinereous-diamond`, region us-east-1 — cùng region function iad1; cân nhắc Singapore khi lên chính thức). Env tự inject; migrate/seed từ local: lấy `DATABASE_URL_UNPOOLED` trong `.env.local` (`vercel env pull`).
- Mật khẩu prod đã seed random (không có trong repo). Webhook secret prod xem trong app: Project & webhook.

## Ngoài phạm vi hiện tại

Phase 2: nhanh.vn, cron nhắc quá hạn. Phase 3: CAPI per-project, Zalo notify, báo cáo nguồn ads. Chưa nối landing thật.

**Còn treo (chờ duyệt hiển thị):** doanh thu **đơn tái mua CHƯA cộng** vào Báo cáo tháng/Dashboard/Tổng quan job — mới chỉ hiện ở `/reports/resale`. Kế hoạch đã chốt (hướng C1): thêm cột tách "Đơn đầu / Tái mua / Tổng", group tái mua theo `resale_orders.closed_at`; **/ads GIỮ nguyên chỉ đơn đầu** để ROAS/CPA sạch. Dừng chờ duyệt cách hiển thị trước khi code phần này.
