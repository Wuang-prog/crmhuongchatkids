# HC CRM

CRM quản lý lead telesale, multi-project (job đầu: `hck`). Next.js 16 App Router + TS + Tailwind 4 + shadcn/ui, Postgres 17 trên VPS (Docker local cho dev) + Drizzle, chạy trên **VPS** (không còn Vercel/Neon). Trả lời tiếng Việt.

## ⚠️ LÀM CHUNG NHIỀU MÁY & DEPLOY — QUY TRÌNH DUY NHẤT (22/09/2026)

Nhiều người/nhiều AI sửa trên nhiều máy. Trước 22/09 mỗi máy tự build rồi đẩy file lên VPS → bản sau XOÁ việc của bản trước. Nay:

- **Mã nguồn chung** = kho git trên VPS, remote `vps` = `ssh://git@162.4.176.40:24700/srv/git/hc-crm.git`. Nhánh **`main` = đúng bản đang chạy trên web**. Tài khoản `git` CHỈ pull/push được — không vào được máy chủ, không đọc được `.env`.
- **Mỗi người/máy MỘT khoá riêng** (thu hồi từng người được, nhật ký ghi ai đẩy): `ssh-keygen -t ed25519 -f ~/.ssh/hc-git -C <ten>` → gửi nội dung file **`.pub`** (KHÔNG gửi file không đuôi) cho admin chạy trên VPS `nguoi-git them <ten> "<nội dung .pub>"` → trong thư mục repo: `git config core.sshCommand "ssh -i ~/.ssh/hc-git"`. Xem/thu hồi: `nguoi-git ds` · `nguoi-git xoa <ten>`.
- **Đầu phiên:** `git pull vps main`. **Cuối việc:** `git add -A && git commit -m "..."` → `git pull vps main` (gộp việc người khác, sửa xung đột nếu có) → `git push vps HEAD:main`.
- Push vào `main` thì **VPS tự: chạy test → build → deploy → kiểm tra sức khoẻ**. Test/build hỏng → push bị TỪ CHỐI, `main` và web giữ nguyên (xem 40 dòng log in ra). Deploy lỗi → tự quay về bản tốt trước.
- `main` **không ép đè được** (`receive.denyNonFastForwards`). Bị từ chối "non-fast-forward" = người khác vừa đẩy trước → `git pull vps main`, gộp, push lại. **KHÔNG dùng `--force`.**
- **CẤM** build trên máy rồi scp file `.tgz` lên, **CẤM** gọi `redeploy-app.sh` tay (đã khoá với crm). Đó chính là thứ đã làm mất việc của nhau.
- Nhánh phụ đẩy thoải mái, không build: `git push vps HEAD:refs/heads/<ten-nhanh>`.
- **Migration TỰ CHẠY** (từ 22/09/2026): thêm file `drizzle/NNNN_ten.sql` (số kế tiếp file lớn nhất) → khi push main, VPS chạy nó SAU khi build đạt, TRƯỚC khi deploy; lỗi → từ chối push, web giữ nguyên. Bảng `schema_migrations` ghi file nào đã chạy. **KHÔNG sửa file đã chạy** — viết file mới. File có `CONCURRENTLY` tự chạy ngoài transaction, còn lại gói trong 1 transaction. **Xoá/đổi tên cột làm 2 lần push** (lần 1: code thôi dùng cột; lần 2: migration xoá) vì migration chạy trước khi code mới lên web. Không dùng `drizzle-kit migrate/push` lên CSDL thật.
- Nhật ký deploy: `/srv/backup/deploy-log.txt` · log build: `/srv/build/logs/` · commit đang chạy: `/srv/apps/crm/DEPLOYED_COMMIT`.

## Lệnh

- Dev DB local: `docker start hc-crm-pg` (postgres:16, port **5433**, db `hc_crm`, user/pass `postgres`)
- `npm run db:generate` → sinh migration từ `src/db/schema.ts`; `npm run db:migrate` → apply; `npm run db:seed` → seed idempotent (admin/admin123, ql1 + ts1-3 + rs1 /123456, project hck). **Deploy public: `SEED_RANDOM_PW=1 npm run db:seed`** (mật khẩu random in console). `npm run db:seed-demo` → 18 lead giả đủ trạng thái (idempotent theo source_meta.demo)
- `npm run build` phải pass trước khi báo xong bất kỳ phase nào.

## Luồng nghiệp vụ (ĐÃ CHỐT với quản lý — không tự ý đổi)

- Webhook tạo lead → status `cho_chia` (hàng chờ), **KHÔNG chia tự động**. QL chia TAY: chọn nhiều lead → gán 1 sale 1 lệnh; hoặc QL bấm **"Nhận về tôi"** (assigned_to = chính QL) để tự gọi.
- Lead `chot`/`len_don` → vào **hàng chờ resale** (`resale_user_id = null`, KHÔNG auto-gán — đã bỏ `setResaleSelf` ở migration 0007). QL/admin chia TAY hàng chờ resale cho tài khoản role `resale` (set `resale_user_id` + `resale_assigned_at`). Chăm sóc: `delivered_at`, `resale_note`, `resale_next_at`. **Đơn tái mua** (`resale_orders`): resale up thêm sau bán → mỗi lần = 1 bản ghi mới (KHÔNG đè `real_value` đơn gốc), có bắn Purchase CAPI riêng (`event_id purchase-{leadId}-r{orderId}`); sửa/xóa được khi CHƯA bắn CAPI, ĐÃ bắn → khóa chỉ admin + `admin_audit`.
- **4 role** (tách lại resale khỏi sale ở migration 0007 — đảo quyết định gộp 0002): `admin` (toàn quyền) · `ql` (leader: toàn quyền điều phối project mình là member + VỪA trực tiếp gọi lead assigned cho mình như sale; tạo/sửa/khóa/xóa user role `sale`+`resale` trong project mình — KHÔNG tạo admin/ql, KHÔNG đụng project khác) · `sale` (gọi lead `assigned_to` mình) · `resale` (chăm + ghi đơn tái mua cho lead `resale_user_id` mình; KHÔNG đổi trạng thái lead). Enforce tầng query + whitelist role ở server action, không tin client. Sale/QL: UI `/my` 3 tab (Cần gọi / Tất cả / Chăm sóc); resale: `/my` chỉ danh sách chăm sóc; `/resale` chỉ admin/ql (giao số chăm sóc; dropdown người nhận gồm CẢ `resale` + `sale` + `ql` — số thật 05/08/2026: 590 khách đang chăm thì chỉ 252 nằm ở role resale, còn lại sale/ql tự chăm khách mình). Báo cáo thưởng resale: `/reports/resale` (admin/ql).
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

## Hồ sơ khách & hạng khách (18/09/2026)

- **Một nguồn cho "khách này mua bao nhiêu"**: `src/lib/ho-so-khach.ts` (`thongKeMuaTheoLead`, `capNhatHangKhach`, `danhTinhKhac`) — trang lead, card `/leads` `/my` `/resale` đều đi qua đây. Chỉ đếm đơn Nhanh `da_giao`; `huy`/`tra_hang` = đơn hỏng; lead chốt chưa có đơn Nhanh = 1 đơn theo `real_value`. `resale_orders` KHÔNG vào hạng (luồng chuẩn ghi xong lên đơn Nhanh → đếm đôi). Hồ sơ **tách theo job** (chủ chốt).
- **Hạng** (`src/lib/hang-khach.ts`, luật + ngưỡng ở `NGUONG_HANG`, có test): Rủi ro (có trả/hủy, trừ VIP) · VIP (≥5 đơn hoặc ≥10tr) · Thân thiết (2–4) · Mới (1) · Tiềm năng (chưa mua); cờ Ngủ đông (>180 ngày). Badge: `components/hang-khach-badge.tsx` (tiềm năng không hiện trên card).
- **Cột cache `leads.hang_khach`** chỉ để LỌC (`/leads?hang=`, `/resale?qhang=`); cron `/api/cron/tinh-hang-khach` 02:50 (cả job, ~4s) + tính lại 1 lead khi đơn kết thúc (`apDungTrangThai`). Màn hình luôn tính live.
- **Link Facebook của khách** = link mở hội thoại trên Pancake / Hộp thư Business (`lib/lien-ket-hoi-thoai.ts`); Meta không cho ra trang cá nhân từ PSID.
- **Gợi ý nối hội thoại theo tên** (`lib/goi-y-ghep-lead.ts`, panel khách ở hộp thư): 92% hội thoại chưa nối lead vì chỉ nối được khi Pancake bắt SĐT; đo mẫu 3.000: 11,6% trùng đúng 1 lead. KHÔNG tự nối — chỉ bày ứng viên (tên ≥6 ký tự; >5 lead trùng thì chỉ giữ người đã mua) cho sale bấm "Nối" (`/api/hop-thu/gan-lead` nhận `leadId`, ghi nhật ký). Đã thử "SĐT trong tin nhắn": chỉ 11 hội thoại có, Pancake đã bắt hết → không làm.
- **Trang "Thông tin khách hàng" `/khach-hang` + `/khach-hang/[id]`** (mục sidebar dưới Chăm sóc, 18/09/2026, theo mẫu chủ đưa): hồ sơ 360 chỉ để NHÌN (không đổi trạng thái — làm việc ở `/lead/[id]`). Dữ liệu gom ở `lib/ho-so-360.ts`; **điểm 0–100** `tinhDiemKhach` (tần suất 35 + giá trị 35 + gần đây 30 − 15/đơn hỏng, trọng số ở `DIEM_TRONG_SO`); **hành trình** `lib/hanh-trinh-khach.ts` từ mốc thật (Lead về → Chia → Gọi đầu → Chốt → Giao → Chăm → Tái mua). KHÔNG hiện email/ngày sinh/Shopee/dự báo của mẫu vì CRM không thu — không bịa ô trống. Nhanh không trả ảnh SP (`images: {others: []}`) → thẻ SP dùng chữ cái đầu.
- **Dashboard — khối "Mục tiêu tháng"** (18/09/2026, chủ yêu cầu 7 mục): bảng `muc_tieu_thang` (job × "YYYY-MM", migration 0040), admin/QL/project_admin đặt qua dialog; `?thang=` tra cứu 12 tháng gần nhất (chỉ khối này đổi tháng, KPI khác vẫn tháng hiện tại). Lib: `muc-tieu.ts` (thuần: ngày VN, % đạt, cần/ngày, còn lại/ngày, dự kiến), `muc-tieu-thang.ts` (server), `doc-so-tien.ts` (gõ "900tr", "0,9 tỷ"). **Mess nhận** = lead chia (`assigned_at`) + khách giao chăm (`resale_assigned_at`) trong tháng — đội bán qua chăm sóc (T9: 812 giao chăm / 2 lead chia; `conversations.assigned_to` không ai dùng). Đơn/doanh số từng sale = `doanhSoNhanSu` (thêm cột `nhanCham`). "Hiệu quả nhất" cần ≥10 mess nhận.
- ⚠️ **Drizzle `sql` bung mảng JS thành tuple `($1,$2,…)`**, không phải tham số mảng → `unnest(${arr}::int[])` lỗi. Truyền literal `'{1,2,3}'` rồi ép `::int[]`.
- Migration từ 0029 trở đi là SQL viết tay trong `drizzle/`, áp bằng psql trên VPS (không qua drizzle-kit).

## Deploy

- ⚠️ **Mục Vercel/Neon dưới đây đã LỖI THỜI** — từ 09/2026 CRM chạy trên VPS 162.4.176.40 (systemd `crm`, port 3003, Postgres cục bộ `hc_crm`). **Deploy CHỈ theo mục "LÀM CHUNG NHIỀU MÁY & DEPLOY" ở đầu file** — gọi `redeploy-app.sh crm` tay đã bị khoá từ 22/09/2026. Xem skill `them-job-moi` để biết cách vào VPS.
- Vercel: team `hccrm` (account tueccbsn-7738), project `hc-crm`. Domain chính **https://crm.huongchatkids.com** (đã gắn + verify TXT `_vercel`, cert Vercel tự cấp; apex `huongchatkids.com` DNS ở nhà cung cấp ngoài, chỉ `crm` CNAME → `cname.vercel-dns.com`). Dự phòng: **https://hc-crm-eta.vercel.app**. Deploy: `npx vercel deploy --prod --yes`. URL webhook/baseUrl tính theo `host` request nên tự đúng theo domain (không hardcode).
- DB prod: Neon qua Vercel Marketplace (resource `neon-cinereous-diamond`, region us-east-1 — cùng region function iad1; cân nhắc Singapore khi lên chính thức). Env tự inject; migrate/seed từ local: lấy `DATABASE_URL_UNPOOLED` trong `.env.local` (`vercel env pull`).
- Mật khẩu prod đã seed random (không có trong repo). Webhook secret prod xem trong app: Project & webhook.

## Nhanh.vn — giao hàng + COD (API v3, app 77954)

- **CHỈ DÙNG API v3** (`pos.open.nhanh.vn/v3.0/...`) — chốt 03/08/2026, đã gỡ SẠCH bản cũ khỏi dự án (không thêm lại). Xác thực: token ở header `Authorization`, `appId`+`businessId` ở query, body JSON. Client `src/lib/nhanh.ts`; **toàn bộ map field payload gom ở `src/lib/nhanh-order.ts`**. Mock tự bật khi thiếu env (`isNhanhMock`).
- **Env prod**: `NHANH_APP_ID`, `NHANH_BUSINESS_ID`, `NHANH_ACCESS_TOKEN_V3` (bắt buộc — thiếu là KHÔNG lên đơn được), `NHANH_WEBHOOK_TOKEN`. ⚠️ `vercel env add` **KHÔNG truyền value trên máy này** (cả pipe lẫn `< file` đều tạo biến RỖNG). Cách DUY NHẤT: REST API với token ở `%USERPROFILE%\AppData\Roaming\xdg.data\com.vercel.cli\auth.json` — biến MỚI `POST /v10/projects/{id}/env`, biến ĐÃ CÓ `PATCH /v9/projects/{id}/env/{envId}` chỉ gửi `{value}`. Set xong PHẢI redeploy. Biến Sensitive KHÔNG đọc lại được (`env pull` trả rỗng) → muốn kiểm phải chẩn đoán từ chính server.
- **Payload order/add — 4 field từng làm đơn hỏng âm thầm** (đối chiếu apidocs 03/08/2026):
  · mã đơn CRM ở **`channel.appOrderId`** (Nhanh chặn trùng theo `appId + appOrderId` — đây là lưới chống đơn đôi khi sale bấm lại). KHÔNG phải `info.externalId`.
  · **`info.type = 1`** (đơn bán hàng) — thiếu → "Bạn chưa chọn loại đơn".
  · **`shippingAddress.locationVersion = "v1"`** (bộ mã địa giới 3 cấp đang dùng).
  · **khối lượng ở `carrier.orderPackage.weight`** (gram), không phải field cấp đơn.
- **Lỗi → BÁO LỖI, không tự thử đường khác.** Mất kết nối giữa chừng thì DỪNG và bảo sale kiểm tra trên Nhanh rồi bấm lại (lần bấm lại dùng đúng `appOrderId` nên Nhanh tự dedupe). Tự động thử lại bằng đường khác = nguy cơ khách nhận 2 kiện, thu COD 2 lần.
- **Giá trị cố định đã tra** (read-only, đừng đoán lại): nguồn đơn **TLsale = id 31**, NV **tlsale = saleId 3666391**, kho **Hương Chất Kids = depotId 216221**, **Tự vận chuyển = carrierId 12**, **J&T Express = carrierId 24**. Cấu hình cấp project sửa ở Project & webhook (`nhanh_settings`).
- **Lên đơn** (`ship-actions.ts` + `ship-order-dialog.tsx`): COD = tiền hàng + phí ship − cọc (Nhanh không có field COD riêng, tự tính từ productList). BẮT BUỘC: mã SP thật (không thì Nhanh **đẻ SP mới mỗi đơn**, không trừ kho — đã dính 4 SP rác 333/334/335/336), đủ Tỉnh/Huyện/Xã + địa chỉ chi tiết. Nhãn khách (`customer-tag.ts`): Hà Nội = "Khách nội" → Tự vận chuyển; tỉnh khác = "Khách tỉnh" → J&T.
- **Địa giới**: `scripts/sync-nhanh-locations.ts` (`/shipping/location`, `locationVersion: "v1"`). Prod hiện **10.554 xã/phường**. ⚠️ Nhanh chặn tốc độ rất gắt — gọi dồn từng bị **khoá 95 phút** (ERR_429); script gọi tuần tự có nghỉ.
- **Nguồn đơn: cố định theo job, GHI ĐÈ được theo NGƯỜI** (21/09/2026). Mặc định mọi đơn CRM đi nguồn `TLsale` (id 31) + NV chung `Telesale` (3666391); màn lên đơn KHÔNG cho sửa (test khoá: `lib/nguon-don.test.ts`). Người có tài khoản Nhanh riêng khai ở **Project & webhook → Giao hàng Nhanh.vn → Nguồn riêng theo người** (bảng `nhanh_nguon_nhan_su`, migration 0041) — hiện có **Thuỷ Tiên → CSKH (id 9) + saleId 3669949**. ID nguồn BẮT BUỘC: v3 định danh nguồn bằng ID, gửi tên lạ mà thiếu ID thì Nhanh im lặng xếp vào nguồn cũ. Sửa đơn (`sua-don-action`) lấy ghi đè theo **người TẠO đơn**, không phải người đang sửa.
- **Cảnh báo đơn bị đổi nguồn TRÊN NHANH**: CRM khoá nguồn nhưng người có tài khoản Nhanh vẫn sửa được đơn sau khi tạo — đo 20/09 thấy 3 đơn bị đổi TLsale→CSKH, doanh số theo nguồn của chị QL hụt im lặng. Cron `sync-order-status` (2h/lần) đọc lại nguồn Nhanh đang ghi vào `shipping_orders.nhanh_traffic_source` (`capNhatNguonNhanh`, trần 200 đơn/lượt, quét cả đơn ĐÃ GIAO vì vòng đồng bộ trạng thái chỉ hỏi đơn chưa kết thúc); khối cảnh báo ở `/reconcile` + 1 dòng ở Dashboard khi lệch. Nhanh trả nguồn ở **ba dạng** (`data.channel.trafficSource` object của webhook · `channel.trafficSource` CHUỖI của order/list v3 · `_v3`) — đọc qua `lib/nguon-don-lech.ts`, đừng tự parse lại.
- **Webhook** (`/api/webhook/nhanh/order`, công khai, xác thực `webhooksVerifyToken` = `NHANH_WEBHOOK_TOKEN`, fail-closed timing-safe): map mã trạng thái → `shipping_orders.status` + `leads.delivered_at` + activity; idempotent. Webhook KHÔNG đụng tiền (chỉ log + lưu `rawResponse`) — nguồn tiền là `_v3.businessPayment/Status` do `nhanh-sync` kéo về.

## Chia khách cũ cho resale HÀNG LOẠT (`/resale`, 05/08/2026)

- **Vì sao**: ROAS đơn đầu < 1 (hcmab chi 2,56tr/đơn thu 2,42tr) → lãi nằm ở khách mua lại. Prod có **3.602 khách đã nhận hàng chưa ai chăm**, trong đó **1.062 khách đã mua ≥2 đơn** (≥3: 455, ≥5: 119).
- Logic thuần gom ở `src/lib/resale-queue.ts` (có test): lọc/sắp xếp/phân trang, trần lô chia, `splitImportCode` (tách "cs05.40.08.cskh KH:Quý Tổng" → mã + tên), `stripPhoneFromAddress`.
- Bộ lọc hàng chờ (tiền tố `q`): `qmon` tháng GIAO · `qfrom`/`qto` khoảng ngày giao · `qmin` số đơn đã mua (đếm `shipping_orders` theo `lead_id` — import Nhanh đã gom THEO SĐT nên 1 lead = 1 khách) · `qval` tổng COD tích luỹ · `qsort` (`recent`/`orders`/`stale`) · `qpage`.
- **Phân trang 28 thẻ/trang** (`RESALE_PAGE_SIZE`) cho cả hàng chờ lẫn danh sách đã gán — trước đây đổ 300+200 thẻ/lần, trang nặng nhất hệ thống.
- Chia hàng loạt dùng LẠI `/api/leads/assign-resale` (không đẻ đường mới): trần **200 lead/lệnh**, 1 transaction, `pg_advisory_xact_lock(732002)`, và cờ **`onlyUnassigned`** để QL bấm sau không cướp khách QL bấm trước — response trả thêm `skipped`. "Chọn tất cả kết quả lọc" lấy id ở SERVER, cắt sẵn đúng 200.
- ⚠️ Khối "Đã gán resale" giờ lọc `resale_user_id is not null` thật. Trước dùng `resaleVisibleCond()` (đã giao HOẶC đã gán) nên gộp cả hàng chờ vào — không lộ vì bị chặn ở `limit 200`, có phân trang là số sai hiện ra ngay (4.192 thay vì 590).
- ⚠️ Regex tách tên: **KHÔNG dùng `\b` sau chữ có dấu** — "cũ" kết thúc bằng `ũ` (JS coi là ký tự không-word) nên `/ads\s+cũ\b/` không bao giờ khớp; dùng lookahead `(?=\s|$)`. Nhãn `KH` bắt buộc có `:`/`.` kèm theo, nếu không tên thật "Khổng Thu" bị ăn mất.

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

## Đo tỉ lệ điền form landing (`/reports/funnel`, 05/08/2026)

- **Vì sao**: `CPL = chi phí mỗi lượt xem ÷ tỉ lệ điền form`. Hệ đo được CPL + tỉ lệ bấm nhưng KHÔNG đo vế "điền form" ⇒ CPL cao mà không biết do ads đắt hay landing kém, mọi tối ưu landing (đổi thứ tự khối, ẩn giá, CTA mới) bay mù.
- **Đường dữ liệu**: landing `/api/pageview` (rate-limit 300/60 phút, cookie **httpOnly `_hc_vid`** = UUID **server sinh**, 30 ngày) → `after()` → webhook CRM `/api/webhook/pageview/[projectSlug]` (xác thực bằng CHÍNH `webhook_secret` của project) → bảng `page_views`. Landing tự SUY RA url webhook từ `CRM_WEBHOOK_URL` (`/api/webhook/lead/` → `/api/webhook/pageview/`), **không cần env mới**; `CRM_PAGEVIEW_URL`/`CRM_PAGEVIEW_SECRET` chỉ để override.
- **KHÔNG thu thập thông tin cá nhân**: chỉ visitor_id ngẫu nhiên + slug + khối tracking ads. Không tên/SĐT/IP (IP chỉ dùng tại chỗ làm khóa rate-limit rồi bỏ). CRM lỗi → landing bỏ qua IM LẶNG, không retry, không log.
- **Chống phình DB**: unique `(project_id, visitor_id, slug, view_date)` + `on conflict do nothing` — 1 dòng/khách/trang/NGÀY VN, `view_date` là cột THẬT do server tính (biểu thức `at time zone` chỉ STABLE nên Postgres cấm đưa vào index). Cron `/api/cron/cleanup-page-views` (CRON_SECRET, GET) xóa bản ghi > 90 ngày.
- **Slug của LEAD lấy lại từ dữ liệu đã có** (tuyệt đối không đụng luồng gửi lead): `source_meta->>'landing_url'` regex `/san-pham/([^/?#]+)`, dự phòng `product` theo khuôn `^([a-z0-9-]+) [|]`. Đừng đổi thành `split_part(product,' | ',1)`: lead nạp từ CSV Sheet cũ có `product` là tên tiếng Việt → đẻ hàng chục "slug" rác.
- **Trang báo cáo**: campaign + ad bám **job đang chọn** (chi tiêu lấy từ `project_ad_configs` của job đó, lọc theo `campaign_ids` vì 2 job dùng CHUNG 1 tài khoản ads); slug + site **gộp mọi job** — đây là chỗ so trực tiếp 2 landing. Công thức dùng LẠI `ads-metrics.ts` (`tinhChiSoAds`, `gopCrmTheoKhoa`, `laMauNho`), phần mới nằm ở `src/lib/funnel-metrics.ts` (có test).
- ⚠️ **Đơn chốt ở đây đo theo COHORT NGÀY LEAD VỀ**, khác `/ads` (mặc định theo NGÀY CHỐT) — cố ý, để cả phễu đi cùng một nhóm khách. Hai trang lệch cột "Đơn chốt" là ĐÚNG.
- **Mẫu nhỏ**: `MAU_NHO_LUOT_XEM = 30` lượt xem → làm mờ dòng + hiện "mẫu nhỏ (n=X)" thay cho %. Tỉ lệ điền form **không kẹp trần 100%**: >100% = đang đếm HỤT lượt xem (chặn JS/cookie, xem hôm trước điền hôm sau), giấu đi là giấu lỗi đo.

## CSKH tự lên đơn + duyệt đơn (21/09/2026)

- **Vai trò `resale` = CSKH** giờ có 4 màn: `/my` (chăm sóc) · `/hop-thu` · `/khach-hang` (hồ sơ 360, tự lọc về khách của mình) · **`/doanh-so-cua-toi`** (doanh số bản thân theo tháng — cùng công thức với báo cáo QL: đơn đầu theo `closed_at` + `resale_orders`, nên hai bên không lệch số).
- **CỔNG DUYỆT ĐƠN CSKH** (`don_cho_duyet`, migration 0044): CSKH bấm lên đơn → **KHÔNG gọi Nhanh**, ghi vào hàng chờ; QL/admin mở `/duyet-don` soát rồi bấm Duyệt thì CRM mới bắn thật. Công tắc `nhanh_settings.duyet_don_cskh` (mặc định **BẬT**), tắt ở Project & webhook.
  - Cổng đặt SAU toàn bộ lớp kiểm tra (quyền, trạng thái lead, đủ địa giới 3 cấp, có mã SP, tiền hợp lệ, job có tài khoản Nhanh) và TRƯỚC khi chạm Nhanh → đơn vào hàng chờ là đơn đã sạch, còn đơn sai thì người lập biết lỗi ngay lúc bấm.
  - **KHÔNG tạo `shipping_orders` ở bước chờ**: mọi báo cáo COD/doanh số đếm bảng đó, thêm trạng thái "chưa gửi" vào là tiền của cả hệ lệch.
  - Duyệt xong chạy LẠI đúng lõi `thucHienLenDon` nhưng **thay mặt người lập** → doanh số, nguồn đơn, tên sale trên đơn vẫn về đúng CSKH.
  - `thucHienLenDon` **không export** (server action nào export là client gọi thẳng được kèm tham số tuỳ ý — sẽ bỏ qua được cổng duyệt). Khoá nguyên tử `where trang_thai='cho'` khi duyệt: hai QL bấm cùng lúc thì chỉ một người thắng, nếu không khách nhận hai kiện. Bắn hỏng → trả đơn về hàng chờ kèm lý do. Test: `lib/duyet-don-cskh.test.ts`.
- **NGUỒN ĐƠN — 4 TẦNG** (`ship-actions.ts`): ① ghi đè theo NGƯỜI → ② **theo VAI TRÒ: CSKH → `source_cskh` (mặc định "CSKH", id 9), telesale → `source_default` ("TLsale")** → ③ theo LUỒNG (bấm ở hộp thư → `source_inbox`) → ④ TLsale.

## Hộp thư — đợt 21/09/2026

- **TIN MỚI TỰ HIỆN, KHÔNG PHẢI F5.** Đo 21/09: tin khách gửi tới lúc CRM lưu chỉ **5–7 giây** (webhook Pancake chạy tốt) — lỗi hoàn toàn ở phía trình duyệt: trang là server component nên không tự vẽ lại. `tu-dong-moi.tsx` hỏi `/api/hop-thu/moi` (2 truy vấn chỉ mục, trả 2 mốc thời gian) mỗi 6 giây và CHỈ `router.refresh()` khi mốc đổi — refresh vô điều kiện sẽ dựng lại cả danh sách 100 hội thoại + danh mục SP mỗi vài giây. Tab ẩn thì ngừng hỏi; quay lại tab thì hỏi ngay.

- **GIỜ PANCAKE LÀ UTC KHÔNG CÓ HẬU TỐ Z.** `new Date("2026-09-21T03:27:00")` trên máy chủ đặt `Asia/Ho_Chi_Minh` bị hiểu thành giờ VN ⇒ lưu SỚM HƠN SỰ THẬT 7 TIẾNG. Tin khách gửi 10:27 hiện "03:27" còn tin CRM tự gửi (dùng `new Date()`) lại đúng — hai loại tin lệch nhau trong cùng khung chat. Mọi mốc Pancake PHẢI đi qua `docThoiGianPancake()` (pancake.ts). Đã sửa dữ liệu cũ: **4.019.355 tin + 123.270 hội thoại** (script chạy theo lô + VACUUM, `/var/log/sua-gio-pancake.log`). Test: `lib/pancake-thoi-gian.test.ts`.
- **ĐÍNH KÈM PANCAKE LÀ MẢNG, KHÔNG PHẢI `{data:[…]}` CỦA FACEBOOK.** Dạng mảng chiếm 4.005.265/4.008.748 bản ghi; bộ đọc đầu chỉ hiểu dạng Facebook nên 99,9% ảnh khách gửi hiện thành "[tệp đính kèm]". `lib/media-tin.ts` (`docDinhKem`) đọc cả hai, **ưu tiên `url` (content.pancake.vn)** vì `image_data.url` trỏ fbcdn có chữ ký hết hạn.
- **MỖI LOẠI ĐÍNH KÈM MỘT HÌNH DẠNG RIÊNG — đừng gộp thành nhãn chữ.** Bản thứ hai trả "[bài viết]" cho mọi thứ không phải ảnh; chủ báo lại 21/09. Số liệu 60 ngày và chỗ lấy dữ liệu:
  · `ad_click` **107.408** — khách bấm QUẢNG CÁO rồi nhắn: `post_attachments[0].url` (ảnh, CDN Pancake) + `.description` (NGUYÊN VĂN bài quảng cáo) + `ad_id`. Thứ giá trị nhất: sale biết khách đến từ bài nào.
  · `link` 31.327 — bài chia sẻ: `url`/`link`, `name`, `post_attachments`
  · `template` 28.454 — **BA hình dạng payload, đọc thiếu là ra khung trống**: `payload.elements[]` 27.783 (thiệp thường) · **`payload.product.elements[]` 93 — THẺ SẢN PHẨM: tên + giá ở `subtitle` + `retailer_id` là mã SP** · `payload.buttons`/`payload.text` 215 (nút, lead form). `url` thường **null**, vẫn phải dựng thẻ.
  · ⚠️ **Thẻ không có ảnh + không tiêu đề + không mô tả thì ĐỪNG DỰNG KHUNG**: 629 `template` chỉ có `{"type":"template"}`, 440 cái không có `payload`, 57 `link` rỗng — dựng ra khung mang mỗi chữ "THIỆP TIN NHẮN" là nhiễu thuần tuý (chủ hỏi lại đúng chỗ này 21/09).
  · `replied_message` 12.417 — `message` + `from.name` → khối trích
  · `reaction`/`address`/`request_customer_address_info` → nhãn chữ
  `docDinhKem` trả 4 kiểu khối: `anh` · `the` (xem trước) · `trich` · `chu`. Test dùng JSON thật: `lib/media-tin.test.ts`.
- **Lên đơn ngay trong chat**: panel phải có 2 tab *Thông tin | Tạo đơn*; tab Tạo đơn **dùng lại `ShipOrderDialog`** của trang khách — cùng một đường ghi đơn nên giữ nguyên chống trùng, cách tính COD/chiết khấu, picker địa giới và mã SP. Viết form thứ hai là sớm muộn hai bên lệch tiền. Danh mục SP + hãng VC chỉ nạp khi hội thoại ĐÃ nối lead.
- **NGUỒN ĐƠN NHANH — BA TẦNG** (`ship-actions.ts`): ① ghi đè theo NGƯỜI (`nhanh_nguon_nhan_su`) → ② theo LUỒNG: bấm ở hộp thư = luồng *sale* dùng `nhanh_settings.source_inbox`, bấm ở trang khách = luồng *telesale* dùng `source_default` → ③ `TLsale`. Client chỉ gửi cờ boolean `tuHopThu`; **tên + ID nguồn luôn lấy từ cấu hình máy chủ**. Khai nguồn hộp thư BẮT BUỘC kèm ID (v3 định danh bằng ID). Test: `lib/nguon-don.test.ts`.
- **Thanh chọn sale** dưới ô trả lời (`thanh-sale.tsx`): một cú bấm là giao/bỏ giao, quyền vẫn do `giao-hoi-thoai-action` quyết (nhân viên chỉ tự nhận/tự bỏ). Ảnh đại diện khách trong danh sách là **ảnh chữ cái** — Pancake không trả ảnh thật qua API.

## Bài học rà soát 21/09/2026 (đừng lặp lại)

- **KÉO LỊCH SỬ HỘP THƯ PHẢI CÓ LƯỚI CHẶN.** Luật cũ kéo đủ tin cho MỌI hội thoại Pancake (kể cả người nhắn một câu năm 2018): `conversation_messages` phình **9 MB → 3,1 GB trong một tuần** (3,97 triệu tin, 65% thuộc hội thoại không gắn lead), ổ 20 GB còn 6,5 GB, tiêu ~1,1 GB/ngày ⇒ **~6 ngày nữa là Postgres ngừng ghi**. Luật mới ở `dongBoTinConThieu`: chỉ kéo đủ cho hội thoại **đã gắn lead** (khách thật, không giới hạn thời gian) hoặc **vô danh còn ≤7 ngày** (cứu phần Pancake sắp xoá); vô danh cũ **nạp khi có người mở ra xem**. Loại được **170.246 hội thoại** khỏi hàng đợi. Test khoá: `lib/giu-tin-hop-thu.test.ts`.
- **CAPI kênh nhắn tin có BỘ EVENT RIÊNG.** `action_source: business_messaging` chỉ nhận: Purchase · **LeadSubmitted** · InitiateCheckout · AddToCart · ViewContent · OrderCreated/Shipped/Delivered/Canceled/Returned · CartAbandoned · QualifiedLead · RatingProvided · ReviewProvided. Gửi `Lead` (và cả `Contact`) → code 100 / **subcode 2804066** «Sự kiện nhắn tin có loại sự kiện không hợp lệ». Bản đầu dùng "Lead" nên **từ 15/09 đến 21/09 không một event nào tới Meta**. Test khoá: `lib/capi-inbox.test.ts`.
- **Gọi API ngoài mà hỏng thì PHẢI ĐẾM.** `banLeadInboxConThieu` lấy 30 hội thoại mới nhất mỗi lượt; hỏng mà không đánh dấu gì ⇒ lượt sau lấy lại đúng 30 cái đó, mãi mãi, và 44 cái xếp sau **không bao giờ tới lượt** (nghẽn đầu hàng). Nay đếm ở `conversations.nhan_capi_hong`, hỏng 3 lần liên tiếp thì bỏ qua (mốc 1970 như `skipped`).
- **Log lỗi API phải kèm NỘI DUNG, không chỉ mã HTTP.** Sáu ngày liền log chỉ ghi "lỗi HTTP 400" nên không ai lần ra nguyên nhân; in thêm `res.body` là ra ngay trong một lượt cron.
- **Truy vấn chết bám lại sau khi đổi giao diện.** Dashboard còn 3 truy vấn (hẹn hôm nay / tới hạn chăm / số cuộc gọi hôm nay) chạy mỗi lần mở trang mà không chỗ nào đọc kết quả — đã gỡ. Khi bỏ một khối UI, nhớ gỡ luôn truy vấn nuôi nó.
- **Backup giữ 14 bản là quá nhiều khi DB phình**: dump tăng 9 MB → 585 MB/ngày, 14 bản ≈ 8 GB trên chính ổ chạy DB. Đã hạ xuống **7 bản** trong `/usr/local/bin/backup-crm-db.sh`.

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

## Bài học 05/08/2026 — báo cáo nói SAI sự thật (đừng lặp lại)

- **Mọi TỈ LỆ CHỐT phải loại ĐƠN NHẬP TỪ NHANH** (khách tự mua, không qua telesale). Chúng vào CRM đã ở trạng thái chốt sẵn và KHÔNG ai gọi → trộn vào là `/reports/speed` hiện nhóm "chưa ai đụng tới" chốt **49%** (cao hơn nhóm gọi nhanh) ⇒ đọc ra kết luận NGƯỢC "gọi chậm chốt tốt hơn". Helper duy nhất: `src/lib/lead-source.ts` (`landingOnlyCond` / `landingOnlyFilter` / `landingOnlyRaw(alias)` / `importedOnlyCond` …), `lead-filters.ts` import thẳng từ đó (đừng chép lại điều kiện). Áp nhất quán ở speed / monthly / dashboard / overview / leaderboard / `/leads?src=`. **TIỀN thì KHÔNG lọc** — đơn nhập từ Nhanh là doanh thu thật.
- ⚠️ **`source_meta.imported = true` KHÔNG đồng nghĩa "khách tự mua" — phải nhìn `import_source`** (lỗi đã dính, sửa 05/08/2026): cờ này gộp 2 loại nhập khác hẳn nhau. `imported + import_source='sheet'` = **135 lead QUẢNG CÁO THẬT** nạp từ CSV Sheet cũ (14–20/07/26, 131/135 còn `fbclid`/`campaign_id`, `created_at` là ngày lead về thật) — PHẢI tính vào lead landing. `imported` không kèm `import_source` (có `nhanh_import`/`nhanh_sync`) = **4.152 đơn khách cũ** kéo từ Nhanh — ĐÂY mới là nhóm phải loại. Định nghĩa đúng: landing = `imported <> 'true' OR import_source = 'sheet'` (272 + 135 = **407**, không phải 272); khách cũ = `imported = 'true' AND import_source <> 'sheet'`. Hai vế là phần bù chính xác nên landing + khách cũ = tổng. Kiểm chứng prod sau khi sửa: 07/26 landing 220 → **355**, tỉ lệ chốt 12 tháng 102/407 = 25%, `/reports/speed` vẫn đúng chiều (chưa ai đụng 9% < đã đụng 30%). Test: `src/lib/lead-source.test.ts`.
- **Tổng ≠ cộng tử rồi chia tổng mẫu.** `/reports/monthly` từng báo 76% vì cộng đơn chốt của 11 tháng CHỈ CÓ đơn import (0 lead nhận) lên tử số. Chỉ cộng những tháng **có lead landing về**; không có tháng nào thì "—".
- **% với mẫu nhỏ là số ảo.** `MIN_SAMPLE = 10` trong `speed-to-lead.ts`: dòng n<10 làm mờ + hiện "mẫu nhỏ (n=X)" thay cho %, và `speedLift()` trả `null` ⇒ UI nói "chưa đủ dữ liệu để so sánh" chứ KHÔNG bịa bội số từ n=1.
- **"Đã có hoạt động" = hoạt động của NGƯỜI.** `coHoatDongSql()` (`lead-filters.ts`) đã thêm `la.user_id is not null` để khớp `/reports/speed`; thiếu nó thì lead chỉ có log hệ thống (import Nhanh ghi `len_don`, CAPI ghi `note`) bị coi là "đã xử lý". Số `bo_quen` không đổi (57 → 57).
- **Thẻ KPI có `overflow-hidden`** (cần cho quầng sáng/sheen) → chuỗi tiền 13 chữ số bị **cắt cụt** "6.956.284.42" trên điện thoại. Nay `StatTile` cho số dài xuống dòng (`[overflow-wrap:anywhere]`) và tile tiền lớn dùng `countFormat="moneyCompact"` (6,96 tỷ) với số đầy đủ ở `sub`. `formatMoneyCompact` đã đổi sang dấu **phẩy** thập phân + 2 chữ số ở mốc tỷ.
- **Lọc nguồn lead trên `/leads`**: `?src=landing|import` — để link từ báo cáo mở ra ĐÚNG tập mà báo cáo đang tính (kiểm chứng prod: 16 = 16).
- **Dọn rác DB**: `agent_config`/`agent_decisions` đã gỡ khỏi `schema.ts` → migration `drizzle/0023_silly_omega_flight.sql` (DROP 2 bảng, **chưa apply**). Trình tối ưu ad đang chạy thật nằm NGOÀI CRM (`/usr/local/bin/ads-optimizer.js` trên VPS, state `/var/lib/ads-optimizer`) và không đụng 2 bảng này. **`DROP SCHEMA neon_auth` CHƯA làm**: audit nói 9 bảng 0 dòng nhưng `neon_auth.project_config` có **1 dòng** (config Neon Auth của resource `neon-cinereous-diamond` — DB đã rời Neon về VPS). Không FK/view/code nào ngoài schema đó trỏ vào. Cần chủ gật đầu trước khi drop.
