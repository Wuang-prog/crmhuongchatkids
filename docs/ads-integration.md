# Phase 3A — Ads Meta trong CRM (đối chiếu với lead/đơn thật)

> 3A.1 (schema + cấu hình per-project + mã hóa token) **đã xong, test end-to-end
> local PASS.** CHỜ DUYỆT schema + cách mã hóa trước khi làm 3A.2 (trang Quảng cáo).
> Dashboard cũ (quanly.huongchatkids.com) VẪN chạy song song — chưa tắt gì.

## 3A.1 — Đã làm & test

- **Schema** (`project_ad_configs`, migration `drizzle/0004_project_ad_configs.sql`):
  1:1 với project. Cột: `fb_ad_account_id`, `fb_token_cipher` (token **mã hóa**),
  `campaign_ids` (bộ lọc mặc định), `enabled`, `last_test_at/ok/note`, `updated_by`.
- **Mã hóa token** (`src/lib/crypto.ts`): **AES-256-GCM**. Key = SHA-256 của env
  `ADS_TOKEN_SECRET` (32 byte). Lưu dạng `ivB64.tagB64.ciphertextB64`. GCM authTag
  đảm bảo toàn vẹn (ciphertext bị sửa → giải mã ném lỗi). Token **không bao giờ**
  nằm plaintext trong DB.
- **Client Meta** (`src/lib/meta-ads.ts`): CHỈ GET (kế thừa bất biến repo cũ —
  không POST/DELETE/tắt-bật campaign). `testAdAccount()` đọc name/currency.
- **Server actions** (`projects/ad-actions.ts`, **admin-only**): `saveAdConfig`
  (mã hóa token; token rỗng = giữ cũ), `testAdConnection` (giải mã → gọi Meta
  read-only → ghi kết quả; cảnh báo nếu currency ≠ VND), `revealAdToken` (giải mã
  cho admin bấm "hiện").
- **UI** (`projects/ad-config-form.tsx`): mục "Ads Meta" trong mỗi card project
  (chỉ admin): Ad Account ID, token (ẩn/hiện), campaign IDs, toggle bật, Lưu +
  Test kết nối + trạng thái test gần nhất. Theo design Cobalt.

**Test local (PASS):** crypto round-trip + phát hiện sửa đổi (authTag) ✓; lưu →
DB chứa cipher 78 ký tự (không phải plaintext) ✓; hiện → giải mã ra đúng token gốc
✓; Test kết nối token giả → Meta trả "Malformed access token", ghi `last_test_ok=false`
✓; build production pass ✓.

## Env cần thêm (BẮT BUỘC cho prod trước khi bật ads)

```
ADS_TOKEN_SECRET=<chuỗi bí mật ≥ 16 ký tự, đặt 1 lần>   # local đã sinh sẵn 32 byte
```
- Thêm vào Vercel → Settings → Environment Variables (Production).
- **Đổi `ADS_TOKEN_SECRET` = làm hỏng mọi token đã mã hóa** (phải nhập lại). Đặt cố định.

## Phân quyền

- **Cấu hình ads (nhập/xem/hiện token, test):** chỉ **admin**.
- **Xem trang Quảng cáo (3A.2):** admin + **ql** của project đó (sẽ enforce ở 3A.2).

## Quyết định thiết kế (chờ duyệt)

1. **Bảng riêng `project_ad_configs`** thay vì cột trên `projects`: `projects` được
   load ở layout/scope MỖI request — không muốn kéo token mã hóa + cột ads qua luồng
   nóng đó; config ads là tùy chọn (không phải project nào cũng chạy ads).
2. **AES-256-GCM + key SHA-256(env)**: chuẩn, có toàn vẹn (authTag), IV ngẫu nhiên
   mỗi lần. Không tự chế. Admin vẫn xem được token (yêu cầu "bấm hiện") → giải mã
   server-side theo action, không lộ ra client trừ khi admin chủ động bấm.
3. **Token chỉ-đọc (ads_read)**: khuyến nghị dùng System User token quyền ads_read,
   không dùng token toàn quyền — giảm rủi ro nếu rò rỉ.

## 3A.2 (làm sau khi duyệt) — tóm tắt kế thừa từ dashboard cũ

- Route insights: level=ad, preset today/7/14/30d, **gộp "today" vào last_Nd**
  (mergeActions), filter theo campaign, cache ~60s, cảnh báo currency ≠ VND.
- **Đối chiếu nội bộ** (mạnh hơn dashboard cũ): mỗi `campaign_id` ↔ lead CRM
  (`source_meta.campaign_id`) → [Meta: spend, lead pixel] vs [CRM: lead thật, đơn
  chốt, doanh thu `real_value`] → **CPL/CPA/ROAS thật từ DB**, không cần Sheet.
- UI Cobalt: bảng campaign + card tổng + chip lọc campaign + "Đang theo dõi".

## Ngoài phạm vi (mảnh b, c — làm sau, KHÔNG tự lấn)

Chuyển Purchase CAPI sang CRM + thay trang `/chot`. Dashboard cũ giữ chạy tới khi
cả 3 mảnh xong.
