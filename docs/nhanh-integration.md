# Phase 2 — Tích hợp Nhanh.vn (lên đơn giao hàng)

> Trạng thái: **KHUNG + MOCK đã xong, test toàn luồng PASS trên local.** CHƯA deploy,
> CHƯA gọi API Nhanh thật. Chờ credentials → cắm env → test 1 đơn thật → duyệt deploy.

## 1. Đã làm gì (đã test end-to-end bằng mock)

- **Schema** (`src/db/schema.ts`, migration `drizzle/0003_shipping_orders.sql`):
  - Bảng `shipping_orders` (1 lead : N đơn). Cột: `nhanh_order_id`, `carrier`,
    `status` (enum `shipping_status`), `ship_fee`, `cod_amount`, snapshot
    `customer_name/mobile/address`, `note`, `is_mock`, `raw_request`, `raw_response`,
    `created_by`, `shipped_at`, timestamps.
  - Enum `shipping_status`: `cho_xac_nhan · da_xac_nhan · dang_giao · da_giao · tra_hang · huy`.
  - Thêm activity type `len_don`.
- **Client API** `src/lib/nhanh.ts`: `createShipOrder()` — **MOCK khi env trống**
  (trả đơn giả `MOCK-...`, KHÔNG gọi mạng); gọi thật khi đủ env. `mapNhanhStatus()`
  map mã trạng thái Nhanh → nhóm nội bộ. `isNhanhMock()`.
- **Server action** `src/app/(app)/lead/[id]/ship-actions.ts` `createShippingOrder()`:
  phân quyền (sale: lead của mình đã chốt; QL/admin: mọi lead chốt trong project),
  lưu `shipping_orders`, chuyển lead `chot → len_don`, ghi activity `len_don`.
- **UI**: nút **"Lên đơn Nhanh.vn"** ở lead đã chốt → dialog (sửa tên/SĐT/địa chỉ,
  COD mặc định = giá trị thật, ghi chú) → badge trạng thái giao + danh sách đơn +
  nút "Lên đơn lại" (`ship-order-dialog.tsx`, `src/lib/shipping-meta.tsx`).
- **Webhook** `src/app/api/webhook/nhanh/order/route.ts`: nhận cập nhật trạng thái,
  xác thực `webhooksVerifyToken`, cập nhật đơn + `shipped_at`, set `delivered_at`
  của lead khi giao xong, ghi activity.

**Kết quả test mock (local):** lên đơn → `shipping_orders` lưu `MOCK-11-1011`,
lead → `len_don`, activity ghi đúng, badge "Chờ xác nhận"; POST webhook
`{orderId, statusCode:"success"}` → đơn `da_giao` + `shipped_at` + lead `delivered_at`. ✅

## 2. Quyết định thiết kế (đã tự quyết — chờ duyệt)

1. **Bảng riêng `shipping_orders`, KHÔNG nhồi cột vào `leads`.** Lý do: 1 lead có
   thể có nhiều đơn (giao lại / đổi trả / tách kiện); giữ `leads` sạch (không thêm
   cột null cho 130+ lead cũ); lưu được `raw_request/raw_response` để tra cứu +
   lịch sử trạng thái theo webhook. Badge ở list sẽ join đơn mới nhất.
2. **`status` là enum nội bộ 6 nhóm** thay vì lưu thẳng mã Nhanh — UI ổn định, không
   phụ thuộc bảng mã Nhanh. `mapNhanhStatus()` là chỗ duy nhất phải chỉnh khi go-live.
3. **Mock-by-default**: chưa đủ env → mock; không cần cờ bật/tắt. An toàn: không thể
   vô tình gọi API thật khi chưa cấu hình.
4. **`is_mock` trên mỗi đơn** để lọc/dọn các đơn thử khi go-live.
5. **Tái dùng token màu status/accent** cho badge giao (không thêm hệ màu mới) — đã
   đạt AA + CVD ở đợt trước.
6. **Không truy cập được repo HCKIDS cũ** trong môi trường này → suy luồng đơn từ
   chính schema `leads` (name/phone/address/product/qty/real_value) vốn đã đủ dữ liệu
   để tạo đơn. Nếu cần đối chiếu nghiệp vụ cũ, gửi repo sau.

## 3. Lấy credentials ở đâu (Nhanh.vn)

Cần **tài khoản có quyền admin** trên gian hàng Nhanh.vn để cấp quyền.

1. **Tạo app**: vào **https://open.nhanh.vn** → đăng ký tài khoản developer → tạo
   ứng dụng mới. Ghi lại **App ID** và **Secret Key**. Khai báo:
   - **returnLink** (URL HTTPS nhận `accessCode` sau khi cấp quyền) — dùng tạm
     `https://hc-crm-eta.vercel.app/` hoặc 1 trang callback.
   - **Webhook URL**: `https://hc-crm-eta.vercel.app/api/webhook/nhanh/order`
   - **webhooksVerifyToken**: tự đặt 1 chuỗi 16–128 ký tự chữ-số → chính là
     `NHANH_WEBHOOK_TOKEN`.
2. **Cấp quyền lấy accessToken** (OAuth 3 bước, v3.0):
   - Mở: `https://nhanh.vn/oauth?version=3.0&appId=<APP_ID>&returnLink=<RETURN_LINK>`
     → đăng nhập gian hàng → chọn quyền (đơn hàng) → Nhanh redirect về returnLink
     kèm `?accessCode=...` (sống 10 phút).
   - Đổi lấy token: `POST https://pos.open.nhanh.vn/v3.0/app/getaccesstoken?appId=<APP_ID>`
     body JSON `{ "accessCode": "...", "secretKey": "<SECRET>" }` → nhận
     **accessToken** (sống ~1 năm) + **businessId** (+ depotIds, permissions).
3. Trong gian hàng, bật **"Cho phép kết nối Open API"** ở phần cài đặt.

## 4. Cắm vào env nào

Thêm vào `.env.local` (local) và **Vercel → Project → Settings → Environment Variables**
(prod). Khi CÓ ĐỦ 3 biến `APP_ID + ACCESS_TOKEN + BUSINESS_ID`, hệ tự rời mock.

```
NHANH_APP_ID=...
NHANH_SECRET=...            # secretKey (dùng cho OAuth/refresh)
NHANH_ACCESS_TOKEN=...      # token đổi được ở bước 2
NHANH_BUSINESS_ID=...       # businessId trả về cùng token
NHANH_WEBHOOK_TOKEN=...     # = webhooksVerifyToken khai ở app (BẮT BUỘC trước go-live)
```

## 5. Checklist go-live (sau khi có credentials)

- [ ] Cắm 5 env ở trên vào Vercel (Production) + `.env.local`.
- [ ] **Đối chiếu `mapNhanhStatus()`** với bảng mã trạng thái đơn thật của Nhanh
      (mục Đơn hàng/webhook trong docs) — hiện đang đoán theo tên + vài mã.
- [ ] **Địa chỉ**: Nhanh cần tỉnh/huyện/xã (`customerCityName/DistrictName/WardLocationName`)
      để tự chọn hãng vận. CRM hiện chỉ có địa chỉ tự do → hoặc tách địa chỉ, hoặc
      để trống và nhân viên chọn hãng trong Nhanh. Quyết định khi test đơn thật.
- [ ] Khai `NHANH_WEBHOOK_TOKEN` (BẮT BUỘC) — nếu để trống, webhook công khai
      `/api/webhook/nhanh/order` KHÔNG xác thực, có thể bị giả trạng thái giao.
- [ ] Test **1 đơn thật** trên 1 lead chốt → kiểm đơn hiện trong Nhanh + webhook về.
- [ ] Xóa các đơn `is_mock = true` khỏi prod trước khi chạy thật.

## 6. Còn thiếu (làm nốt cùng lúc test đơn thật)

- **Badge trạng thái giao ở cột Kanban `len_don` và tab Chăm sóc/Resale**: hiện mới
  hiện ở lead detail. Cần join đơn mới nhất vào query của `board/page.tsx`,
  `my/page.tsx`, `resale/page.tsx` rồi render `ShippingBadge` (đã có sẵn component).
  Chưa làm để tránh đổi nhiều query khi chưa chốt nghiệp vụ trạng thái thật.
- **Carrier/dịch vụ vận chuyển**: hiện để Nhanh tự chọn (không truyền `carrierId`).
  Nếu muốn chọn hãng từ CRM, cần API lấy danh sách hãng của Nhanh.
