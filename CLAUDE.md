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
- **Bán hàng** (`/sales`): gộp đơn đầu (lead chốt) + đơn tái mua theo ngày chốt, lọc kỳ + CSV. **Đội ngũ** (widget dashboard, auto-refresh 60s): mỗi nhân viên đang giữ Gọi/Hẹn/Chăm/Tổng data. **Đối soát COD** (`/reconcile`, admin/ql): 4 mốc tiền theo đời thật của 1 đồng COD — *đang trên đường · đã giao (hãng còn giữ tiền) · Nhanh đã hoàn · hỏng không thu được*. "Đã giao" ≠ tiền về két. **Tiền đã về = `rawResponse->_v3->businessPayment` CHỈ khi `businessPaymentStatus > 0`** — đối chiếu payload thật 23/07/2026: `businessPayment` ≈ COD trừ phí và có NGAY lúc tạo đơn kể cả đơn hủy (cộng nó lên = số ảo lớn hơn doanh thu), `businessPaymentStatus` hiện = 0 ở 43/43 đơn nên hiển thị "—" là ĐÚNG. ⚠️ Cột `cod_paid/at/by` **CHẾT** (46 đơn, 0 bản ghi, không code nào đọc) — route `/api/shipping-orders/[id]/cod` đã XÓA 23/07/2026; giữ cột để khỏi migration phá. Chi tiết luồng Nhanh xem mục "Nhanh.vn".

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

## Nhanh.vn — giao hàng + COD (ĐÃ NỐI THẬT, app 77954)

- **API v2 classic** (`pos.open.nhanh.vn/api/{endpoint}`, form POST `version=2.0&appId&businessId&accessToken&data=JSON`). Data endpoint (carrier/depot/user/source) cần `data={page,icpp}` — thiếu param trả "Invalid data". Client `src/lib/nhanh.ts`; **toàn bộ map field payload gom ở `src/lib/nhanh-order.ts`** (đổi v3 chỉ sửa file đó — ghi chú migration sẵn trong file). Mock tự bật khi thiếu env (`isNhanhMock`).
- **Env prod** (app 77954, business 209643): `NHANH_APP_ID`, `NHANH_ACCESS_TOKEN`, `NHANH_BUSINESS_ID`, `NHANH_SECRET_KEY`, `NHANH_WEBHOOK_TOKEN`. ⚠️ `vercel env add` **KHÔNG truyền value trên máy này** — cả qua pipe (`printf | ...`) LẪN `< file` đều tạo biến RỖNG (đã dính lần 2 với `CRON_SECRET` 24/07/2026, khiến cron fail-closed 401 im lặng). Cách DUY NHẤT chạy được: REST API với token ở `%USERPROFILE%\AppData\Roaming\xdg.data\com.vercel.cli\auth.json` — biến MỚI thì `POST /v10/projects/{id}/env`, biến ĐÃ CÓ thì `PATCH /v9/projects/{id}/env/{envId}` chỉ gửi `{value}` (gửi kèm `type` sẽ bị chặn: "cannot change the type of a Sensitive Environment Variable"). Set xong PHẢI redeploy. Kiểm chứng bằng `vercel env pull` rồi đo ĐỘ DÀI giá trị, đừng tin dòng "Added".
- **Giá trị cố định đã tra** (read-only, đừng đoán lại): nguồn đơn **TLsale = id 31** (dùng theo TÊN qua `trafficSource`), NV **tlsale = saleId 3666391**, kho **Hương Chất Kids = depotId 216221**, hãng **Tự Vận Chuyển = carrierId 12** (+12 hãng thật). Config cấp project sửa được ở Project & webhook (`nhanh_settings`, admin) — mặc định TLsale. KHÔNG đẩy tên sale từng người (mọi đơn 1 mã TLsale).
- **Lên đơn** (`ship-actions.ts` + `ship-order-dialog.tsx`): COD **KHÔNG có field riêng** ở Nhanh → tự tính = tổng productList − cọc − CK + phí ship. Model CRM: **COD = tiền hàng + phí ship − cọc** (read-only, tính sẵn); 1 dòng SP `quantity:1, price=goods` để tổng khớp tuyệt đối → `shipping_orders.cod_amount` = COD Nhanh thu. Validate tiền nguyên ≥ 0, clamp cọc ≤ hàng+ship, dùng CÙNG số cho payload. `appOrderId=leadId` lần đầu, `-r{n}` khi lên lại (chống trùng nhanhOrderId double-count).
- **Webhook** (`/api/webhook/nhanh/order`, công khai, xác thực `webhooksVerifyToken` trong body = `NHANH_WEBHOOK_TOKEN`, fail-closed 503/401 timing-safe): map **mã trạng thái THẬT** (60 giao·61 thất bại·63/64 hủy·59 đang chuyển·56 xác nhận·40 đóng gói·54 mới) → `shipping_orders.status` + `leads.delivered_at` (khi giao) + activity; idempotent. webhook KHÔNG đụng tiền (chỉ log breadcrumb + lưu `rawResponse`) — nguồn tiền là `_v3.businessPayment/Status` do `nhanh-sync` kéo về, xem mục Đối soát COD.
- **Bật webhook trên app 77954**: URL `https://crm.huongchatkids.com/api/webhook/nhanh/order`, events trạng thái + thanh toán, `webhooksVerifyToken` = giá trị `NHANH_WEBHOOK_TOKEN`. Review đối kháng route công khai này BẮT BUỘC mỗi lần đụng.
- **Còn kiểm ở đơn THẬT đầu tiên**: (a) Nhanh có tạo SP mới mỗi đơn không (id=leadId) — nếu có + không muốn thì đổi 1 mã SP cố định; (b) `trafficSource:"TLsale"` có gắn đúng nguồn 31 không; (c) `sendCarrierType:1`+carrier 12 (tự giao) có tạo vận đơn ngoài ý muốn không; (d) phí ship có cộng vào COD phía Nhanh không (khớp công thức); (e) mã đơn + trạng thái webhook + COD lưu đúng.

## Import đơn Thành công từ Nhanh → hàng chờ resale (chạy thật 24/07/2026)

- `src/lib/nhanh-import-success.ts` + nút ở `/resale` + cron `/api/cron/import-nhanh-success` (Vercel Cron, `vercel.json`, 19:00 UTC = **2h sáng VN**, quét 30 ngày gần nhất). Gọi tay theo mẻ: `GET ?from=YYYY-MM-DD&windows=1..6` kèm `Authorization: Bearer $CRON_SECRET`.
- **Vercel Cron gọi GET** — export POST là 405 và cron không bao giờ chạy. Lịch cron LUÔN theo UTC.
- Gom đơn **THEO SĐT**: 1 khách = 1 lead + n `shipping_orders`; lead cùng số ở MỌI trạng thái đều được gộp (không đẻ lead trùng), lead chưa chốt được nâng lên `len_don` + ghi activity. Ghi chú lịch sử mua tính **từ DB** (mỗi lượt chỉ quét 30 ngày, khách mua rải nhiều tháng nằm ở nhiều lượt).
- ⚠️ Driver Neon trả `min()/max()` của timestamptz dưới dạng **CHUỖI** → nhét vào `Intl.format` ném `RangeError: Invalid time value` và **rollback cả mẻ**. Dùng `toDateOrNull()` cho mọi giá trị ngày lấy từ aggregate.
- Khoá 1 job nhận đơn: `NHANH_IMPORT_PROJECT_SLUG` (mặc định `hcmab`) — `nhanh_order_id` UNIQUE toàn hệ thống nên nhiều job cùng kéo thì job chạy trước ăn hết.
- **Số thật lần chạy đầu**: 8.874 đơn Success (từ 05/2025, trước đó API trả "No records") → **6.398 đơn / 4.055 lead** vào CRM; **2.476 đơn bị bỏ vì Nhanh KHÔNG lưu SĐT khách** (~44% ở một số cửa sổ) — con số này phải hiện ra UI, đừng báo "xong" trơn. Tổng COD 6.398 đơn = 12,8 tỷ, nhưng `real_value` lead chỉ cộng **đơn ĐẦU** = 8,02 tỷ; ~4,8 tỷ của đơn mua lại KHÔNG vào báo cáo (cố ý: đổ vào `resale_orders` sẽ tính thưởng cho resale không làm).
- `statuses:["Success"]` của `order/index` CÓ lọc thật (270→206 khi đối chiếu), nhưng vẫn lọc lại bằng `mapNhanhStatus` phía CRM — đừng bỏ lưới này.

## Ngoài phạm vi hiện tại

Phase 2: cron nhắc quá hạn (CHƯA có kênh gửi — Zalo notify vẫn Phase 3). Phase 3: Zalo notify, báo cáo nguồn ads. Chưa nối landing thật. Nhanh: đổi v3 nếu cần Nhãn khách/địa chỉ chuẩn ID.

**Đã xong (gỡ khỏi mục chờ):** doanh thu đơn tái mua ĐÃ cộng vào Dashboard (`dashboard/page.tsx` — `totalRevenue = monthRevenue + resaleRevenue`, có dòng phụ tách "đơn đầu / tái mua"), group theo `resale_orders.closed_at`. **/ads GIỮ nguyên chỉ đơn đầu** để ROAS/CPA sạch.

## Bài học từ audit 23/07/2026 (đừng lặp lại)

- **Giao diện: MỘT chế độ TỐI duy nhất.** Đã gỡ `next-themes` + `theme-provider` + `theme-toggle`. Token tối nằm thẳng ở `:root` trong `tokens.css` (không còn khối `.dark`) + `color-scheme: dark`. `globals.css` để `@custom-variant dark (&)` nên 45 chỗ dùng `dark:` của shadcn/ui vẫn đúng — **đừng đi xóa chúng**.
- **Số tiền phải có TRẦN.** `parseOptionalInt` mặc định `MAX_MONEY_VND = 2 tỷ` (trước là `MAX_SAFE_INTEGER` → gõ thừa 0 lọt thẳng vào báo cáo). `isValidMoney` cũng kẹp trần.
- **Prop → `useState` là bẫy.** `ShipOrderDialog` phải có `key` theo giá trị chốt; không có key thì sửa "Giá trị thật khi chốt" rồi bấm Lên đơn ngay (không F5) sẽ đẩy COD bằng **số cũ**. Sửa "Tiền hàng" trong dialog thì `ship-actions` ghi ngược `real_value` — chốt và lên đơn LÀ MỘT SỐ.
- **`len_don` chỉ hệ thống set** khi đơn Nhanh tạo thành công. Route status chặn chuyển tay vào `len_don`.
- **Lead test không bao giờ lên Meta**: `looksLikeTestLead` trong `purchase-capi.ts` (SĐT không phải di động VN, hoặc tên chứa "test"/"thử nghiệm").
- **Không cắt dữ liệu im lặng**: `syncNhanhOrders` trả `partial` + `partialNote` khi chạm trần quét; nút Đồng bộ báo cảnh báo thay vì "xong".
- **`next/image` TẮT** (`images.unoptimized`) — app không dùng, mà bật thì dính 4 CVE libvips của `sharp` mà Next 16.2.11 chưa vá.
- Dashboard bám **job đang chọn**, không gộp mọi job (trước gây sidebar 70 / dashboard 71 cạnh nhau).

## Bài học review 27/07/2026 (đừng lặp lại)

- **Đếm `-r{n}` khi lên đơn Nhanh CHỈ tính đơn thật** (`nhanhOrderId IS NOT NULL`) ở `ship-actions.ts`. Nếu đếm cả bản ghi lỗi (nhanhOrderId=null), false-negative (Nhanh tạo đơn xong mới trả timeout) khiến retry đổi id gốc→`-r2`→Nhanh tạo đơn THỨ 2 (khách nhận 2 kiện, thu COD 2 lần). Đếm đúng thì retry dùng lại id gốc → Nhanh dedupe.
- **Query đọc lead để check quyền PHẢI select `wholesale`** — `canViewLead`/`blockedWholesale` dựa vào cờ này; thiếu nó (từng sót ở GET `/api/leads/[id]/notes`) → khách sỉ lọt cho telesale/QL qua API dù đã ẩn UI.
- **Mọi query lead của sale/ql/resale phải kèm `hideWholesaleCond`** — kể cả hàng gọi `call-queue` (nav Trước/Tiếp) và số đếm dashboard/sidebar. Sót → lệch số hoặc "Tiếp" nhảy vào lead bị chặn rồi redirect.
- **Con số "cần gọi" ở MỌI nơi dùng cùng mốc**: hẹn ĐÃ TỚI GIỜ (`now`), không phải cuối ngày (`endToday`) — badge sidebar/dashboard phải khớp tab "Cần gọi" ở `/my` (`orderNeedCall`), nếu không số lệch cạnh nhau.
- **Chỉ kéo v3 money cho ĐÚNG dải đã quét** trong `importNhanhSuccessOrders` (start→winEnd cuối), không phải cả `[start,end]` — quét 30 ngày mà kéo tiền cả năm = hàng nghìn API call thừa + risk timeout giết cả mẻ.
- **Giờ VN ở client**: mốc "9h sáng mai" tính bằng offset +7h → 02:00 UTC, KHÔNG dùng `setHours` giờ máy (máy lệch tz hẹn sai).
- **Còn treo, cần chủ quyết:** `SESSION_SECRET` chưa rõ độ dài (Vercel lưu Sensitive) — nếu <32 ký tự thì brute-force được chữ ký JWT; xoay = cả công ty đăng nhập lại. `crypto.ts` dùng SHA-256 của passphrase thay KDF — đổi sang scrypt sẽ **hỏng mọi token CAPI đã mã hóa**, phải có bước giải-mã-lại. Rate-limit login vẫn in-memory (mỗi lambda một bộ đếm).
