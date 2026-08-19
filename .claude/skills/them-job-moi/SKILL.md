---
name: them-job-moi
description: Checklist thực thi để thêm MỘT JOB (dự án bán hàng) mới vào hệ Hương Chất — tạo project trong HC CRM, nhân bản landing Next.js, dựng app trên VPS 162.4.176.40 (systemd + Caddy + watchdog), trỏ DNS/SSL, lên campaign Meta đúng quy ước tên + url_tags, và nghiệm thu lead thật đi hết CRM/Zalo/CAPI. Dùng khi chủ nói "mở job mới", "thêm landing mới", "chạy thêm sản phẩm/page mới", hoặc khi cần kiểm tra một job vừa dựng đã đủ điều kiện chạy ads chưa.
---

# Thêm job mới (~30 phút)

Hệ hiện có 2 job: **hcmab** (landing `huongchatkids.com`, port 3001) và **hc3do** (landing `hc3do.huongchatkids.com`, port 3002). CRM dùng chung ở port 3003.

Ví dụ xuyên suốt: job mới **`hcmilk`**, domain `hcmilk.huongchatkids.com`, port **3004**, viết tắt page **HCMILK**.

**Truy cập VPS:** `ssh -i ~/.ssh/hc-vps_ed25519 -p 24700 root@162.4.176.40` (hoặc `node <scratchpad>\vps.js run "..."` / `runfile x.sh`). SFTP bị chặn — nạp file bằng `base64 -d` trong heredoc. Lệnh nhiều dòng PHẢI dùng `runfile`.

**Nguyên tắc:** đừng sửa code của 2 job cũ. Mọi thứ "biết về job" đọc từ DB (`projects`, `project_ad_configs`) — optimizer ads tự nhận job mới, không cần đụng script.

---

## A. Tạo project trong CRM (5 phút)

1. Vào `https://crm.huongchatkids.com/projects` bằng tài khoản **admin** → *Tạo project*.
   - `slug`: chữ thường/số/gạch ngang, 2–30 ký tự (`^[a-z0-9-]{2,30}$`) — ví dụ `hcmilk`. **Slug là 1 phần URL webhook, đặt xong đừng đổi.**
   - `name`: tên hiển thị, ví dụ `HCMILK`.
   - `webhook_secret` hệ **tự sinh** (24 byte). Copy ngay ở mục *Project & webhook*.
2. Cùng trang → form **Cấu hình Ads** cho project mới:

| Trường | Giá trị | Ghi chú |
|---|---|---|
| `fb_ad_account_id` | `act_2211829052664291` | dùng chung; job dùng tài khoản khác thì điền tài khoản đó |
| Token Meta (đọc) | token hệ thống | lưu mã hoá bằng `ADS_TOKEN_SECRET` |
| **Từ khoá camp** (`campaign_ids`) | `HCMILK` | **VIẾT TẮT PAGE**, khớp tên camp kiểu *chứa*, bỏ dấu. Nhiều từ khoá cách nhau dấu phẩy |
| `fb_pixel_id` | `1545453597248153` | 2 job hiện dùng chung 1 pixel |
| Token CAPI + `capi_enabled` | bật | để bắn Purchase từ CRM |
| `enabled` | bật | mở trang `/ads` cho job |

3. `/users` → gán **QL + sale** vào project mới (bảng `project_members`). Không gán thì không ai thấy job.
4. **Kiểm tra ngay:** từ khoá camp phải **duy nhất**, không được là chuỗi con của job khác (`HC` sẽ nuốt cả `HCMAB`). Chạy trên VPS:
   ```bash
   node /usr/local/bin/ads-optimizer.js jobs
   ```
   Job mới phải xuất hiện, cột `CAMP_KHOP` đúng số camp của nó, và **không có dòng CANH BAO trung tu khoa**.

> Fallback SQL (chỉ khi UI hỏng): `INSERT INTO projects (name, slug, webhook_secret) VALUES ('HCMILK','hcmilk', md5(random()::text)||md5(clock_timestamp()::text));`

---

## B. Nhân bản landing (10 phút)

Copy nguyên thư mục `C:\Users\Admin\OneDrive\Máy tính\Công Ty\HCKIDS` (hoặc `HC3DO`) → `...\Công Ty\HCMILK`. Xoá `node_modules`, `.next`, `.vercel`.

### B1. Đổi domain — ĐÚNG 5 file / 10 dòng (không còn chỗ nào khác)

| File | Dòng | Sửa |
|---|---|---|
| `app/layout.tsx` | 15 | `const SITE_URL = "https://hcmilk.huongchatkids.com";` |
| `app/sitemap.ts` | 5 | `const SITE = "https://hcmilk.huongchatkids.com";` |
| `app/robots.ts` | 12 | `sitemap: "https://hcmilk.huongchatkids.com/sitemap.xml"` |
| `app/san-pham/[slug]/page.tsx` | 122, 153, 154, 155 | ảnh JSON-LD + 3 mục BreadcrumbList |
| `app/cam-nang/[slug]/page.tsx` | 58, 59, 60 | 3 mục BreadcrumbList |

`metadataBase`, `openGraph.url`, JSON-LD Organization, mọi `canonical` đều derive từ `SITE_URL` — **không đụng**.
⚠️ **`BASE_URL` trong `.env` là biến CHẾT**, không code nào đọc. Đổi nó không đổi được domain.
`app/api/lead/route.ts:26` (`https://crm.huongchatkids.com/l`) là domain CRM — **giữ nguyên**.

### B2. Nội dung sản phẩm — `lib/landingConfig.ts`

- `BRAND_INFO` (d.28–67): `hotline`, `hotline2` (rỗng nếu 1 số), `fanpage`, `email`, `address`, `featuredSlug`.
- `BRAND_STATS`, `const BRAND` (d.198) nếu đổi thương hiệu.
- Mỗi `LandingConfig`: `slug`, `productName`, `variants[]` (**giá = `value` gửi Meta**), `images[]`, `subtitle`, `gift`, `benefits`, `ingredients`, `specs`, `reviews`, `faqs`, `guarantees`, `ctaText`. Tuỳ chọn: `hidden`, `hidePrice`, `flavorGroups`, `certificates`.
- Ảnh mới → `public/`, rồi `npm run optimize-images` và `npm run og-images`.

### B3. `.env.local` của job mới

| Biến | Job mới cần gì |
|---|---|
| `NEXT_PUBLIC_FB_PIXEL_ID` | dùng chung `1545453597248153` (hoặc pixel riêng) |
| `FB_CONVERSIONS_API_TOKEN` | token CAPI (dùng chung được) |
| `ZALO_BOT_TOKEN` + `ZALO_GROUP_ID` | **BOT + NHÓM RIÊNG** — mỗi job 1 nhóm telesale |
| `NEXT_PUBLIC_CLARITY_ID` | project Clarity mới (để trống cũng chạy) |
| `CRM_WEBHOOK_URL` / `CRM_WEBHOOK_SECRET` | **không đặt ở đây** — script đóng gói tự chèn (mục C2) |

`DASHBOARD_PASSWORD`, `FB_ADS_ACCESS_TOKEN`, `FB_AD_ACCOUNT_ID`, `CRON_SECRET`, `BASE_URL`: tàn dư, không code nào đọc.

### B4. Build

```powershell
cd "C:\Users\Admin\OneDrive\Máy tính\Công Ty\HCMILK"; npm ci; npm run build
```
Phải có `.next\standalone\server.js` thì mới đóng gói được.

---

## C. Hạ tầng VPS (10 phút)

### C1. systemd unit — port kế tiếp (3001/3002/3003 đã dùng → **3004**)

```bash
cat > /etc/systemd/system/hcmilk.service <<'EOF'
[Unit]
Description=Landing hcmilk (Next.js standalone)
After=network.target

[Service]
WorkingDirectory=/srv/apps/hcmilk
EnvironmentFile=/srv/apps/hcmilk/.env
Environment=PORT=3004
Environment=HOSTNAME=127.0.0.1
Environment=NODE_OPTIONS=--dns-result-order=ipv4first
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
MemoryMax=450M
OOMPolicy=continue

[Install]
WantedBy=multi-user.target
EOF
mkdir -p /srv/apps/hcmilk && systemctl daemon-reload
```

### C2. Script đóng gói trên máy Windows

Copy `...\Công Ty\deploy\package-hc3do.ps1` → `package-hcmilk.ps1`, sửa: `$proj` (thư mục repo), `$stage` (`$sp\deploy-hcmilk`), tên `hcmilk.tgz`, và 2 dòng CRM:
```powershell
$lines += "CRM_WEBHOOK_URL=http://127.0.0.1:3003/api/webhook/lead/hcmilk"
$lines += "CRM_WEBHOOK_SECRET=$($secrets.hcmilk)"
```
Thêm khoá `"hcmilk"` (webhook_secret ở bước A) vào `<scratchpad>\crm-webhook-secrets.json`.
⚠️ Dùng **loopback `http://127.0.0.1:3003`**, không đi vòng qua HTTPS công khai (2 job hiện tại đều vậy).

Deploy: thêm `hcmilk` vào mảng `$apps` trong `deploy-all.ps1` rồi `powershell -File deploy-all.ps1 hcmilk`
(nó gọi `package-hcmilk.ps1` → scp `/srv/apps/hcmilk.tgz` → `redeploy-app.sh hcmilk`).
`redeploy-app.sh` **giữ nguyên `.env` đang chạy trên server** — lần đầu phải tự tạo `/srv/apps/hcmilk/.env` (hoặc giải nén tay 1 lần).

### C3. Caddy — THÊM BLOCK, đừng chạy lại script cũ

⚠️ `deploy/deploy-hckids-caddy.sh` ghi đè toàn bộ Caddyfile bằng heredoc 2 app → chạy lại là **mất vhost job mới**. Sửa tay:
```bash
cat >> /etc/caddy/Caddyfile <<'EOF'

hcmilk.huongchatkids.com {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		X-Content-Type-Options "nosniff"
		X-Frame-Options "SAMEORIGIN"
		Referrer-Policy "strict-origin-when-cross-origin"
		-Server
	}
	reverse_proxy 127.0.0.1:3004
}
EOF
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

### C4. Watchdog

`/usr/local/bin/watchdog-apps.sh` (cron `*/2` ở `/etc/cron.d/watchdog-apps`) đang hardcode danh sách — thêm app vào dòng `for pair in`:
```
for pair in "hckids:3001" "hc3do:3002" "crm:3003" "hcmilk:3004"; do
```

---

## D. DNS + SSL (2 phút, chờ lan truyền)

1. DNS của `huongchatkids.com` đang ở **vclouddns.com** (NS `hoian`/`danang.vclouddns.com`). Thêm bản ghi **A**: `hcmilk` → `162.4.176.40`, TTL thấp.
2. Chờ phân giải: `dig +short hcmilk.huongchatkids.com` phải ra `162.4.176.40`.
3. SSL **tự động**: Caddy xin Let's Encrypt ngay khi domain phân giải đúng + đã reload. Kiểm: `curl -sI https://hcmilk.huongchatkids.com | head -3` (mong đợi `HTTP/2 200`). Lỗi cert xem `journalctl -u caddy -n 50`.

---

## E. Meta — đặt tên camp & tracking

**Tên campaign (BẮT BUỘC đúng mẫu, optimizer đọc theo tên):**
```
<VIẾT TẮT PAGE> - <AI|CD|MESS|PO|LIVE> - <sản phẩm> - NOLIMIT - <ngày>
vd: HCMILK - AI - CANXI - NOLIMIT - 12/8
```
- **VIẾT TẮT PAGE** = đúng chuỗi đã điền vào `campaign_ids` ở bước A (hiện: `HCMAB`, `KBHC`, `KJM`).
- `NOLIMIT` = cho phép optimizer đọc/báo cáo. Không có → optimizer bỏ qua hoàn toàn.
- ` - AI - ` = camp do máy quản (được phép tự PAUSE theo luật). Camp tay của chủ **không** đặt ` - AI - `.

**url_tags của mọi creative (copy nguyên văn):**
```
ad_id={{ad.id}}&adset_id={{adset.id}}&campaign_id={{campaign.id}}&ad_name={{ad.name}}&campaign_name={{campaign.name}}&utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}
```
Link đích: `https://hcmilk.huongchatkids.com/san-pham/<slug>`. Thiếu `campaign_id` → CRM và optimizer không join được lead ↔ camp, mọi CPL thành `n/a`.

---

## F. Nghiệm thu (không có bước này thì chưa được bật ads)

| # | Việc | Đạt khi |
|---|---|---|
| 1 | Route 404: `/`, `/san-pham`, `/san-pham/<slug>`, `/cam-nang`, `/cam-nang/<slug>`, `/gioi-thieu`, `/chinh-sach`, `/faq`, `/robots.txt`, `/sitemap.xml` | tất cả 200. Kiểm nhanh: `for u in / /san-pham /cam-nang /gioi-thieu /chinh-sach /faq /robots.txt /sitemap.xml; do printf "$u -> "; curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3004$u; done` |
| 2 | Pixel đã inline | `curl -s http://127.0.0.1:3004/san-pham/<slug> \| grep -o "fbq('init', '[0-9]*')"` ra đúng pixel id |
| 3 | **Lead thật**: điền form bằng SĐT di động thật (KHÔNG dùng tên/số "test" — `looksLikeTestLead` sẽ chặn CAPI) | lead hiện ở `/leads` **đúng job mới**, status `cho_chia`, `source_meta` có `campaign_id` |
| 4 | Zalo | tin lead mới vào **đúng nhóm telesale của job mới** |
| 5 | CAPI Lead | Meta Events Manager → Test Events thấy sự kiện `Lead` khớp `event_id` (dedupe pixel + server) |
| 6 | Webhook bảo mật | gọi `POST /api/webhook/lead/hcmilk` sai `x-webhook-secret` → **401** |
| 7 | Optimizer nhận job | `node /usr/local/bin/ads-optimizer.js jobs` có dòng job mới; `DRY=1 node /usr/local/bin/ads-optimizer.js optimize` in camp mới với cột `JOB` = slug mới, không cảnh báo lệch job |
| 8 | Báo cáo | `/ads` của job mới ra số; `DRY=1 ... report` có mục `── JOB HCMILK` |
| 9 | Dọn | xoá lead test khỏi CRM sau khi nghiệm thu |

---

## Cạm bẫy đã dính (đừng lặp lại)

- **`NHANH_IMPORT_PROJECT_SLUG` mặc định `hcmab`** — đơn Nhanh.vn CHỈ đổ vào 1 job. Job mới sẽ **không** nhận đơn Nhanh, và khách của job mới mua hàng thì đơn rơi vào `hcmab`. Nguyên nhân gốc: `shipping_orders.nhanh_order_id` UNIQUE toàn hệ thống + credential Nhanh là env global. **Phải hỏi chủ** trước khi mở job có bán qua Nhanh.
- Chạy lại `deploy-hckids-caddy.sh` = mất vhost + mất watchdog của job mới.
- `redeploy-app.sh` giữ `.env` cũ trên server → sửa `.env.local` ở máy mà không tạo `.env` trên VPS thì deploy xong vẫn chạy cấu hình cũ.
- Từ khoá camp là chuỗi con của job khác → camp bị gán nhầm job; optimizer in `CANH BAO tu khoa job trung nhau`.
- Máy VPS 4GB RAM: mỗi app `MemoryMax=450M`. Quá ~6 app thì phải nâng cấu hình.
