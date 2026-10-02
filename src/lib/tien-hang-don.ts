import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { canSeeWholesale } from "@/lib/wholesale";
import type { User } from "@/db/schema";

/**
 * TIỀN HÀNG CỦA ĐƠN NHANH — một chỗ duy nhất cho tab Sale & CSKH lẫn Top 5 sản phẩm
 * (25/09/2026), để hai nơi không bao giờ lệch nhau.
 *
 * Tiền hàng = Σ dòng sản phẩm SAU chiết khấu, KHÔNG gồm phí ship (khớp nghĩa `real_value`
 * ở các báo cáo khác). Hai loại đơn lưu dòng SP ở hai chỗ, hai dạng khác nhau — đã đối
 * chiếu dữ liệu thật 09/2026 (352/352 đơn có dòng SP):
 *   · đơn lên THẲNG trên Nhanh, kéo về (created_by null): `raw_response.products[]`, Nhanh
 *     tính sẵn `totalAmount` từng dòng (= giá × SL − CK). Quà tặng giá 0.
 *   · đơn CRM tạo (created_by = người bấm): `raw_request.products[]` là payload CRM gửi đi —
 *     `price` NGUYÊN GIÁ, `discount` = tiền CK CẢ DÒNG (xem nhanh-order.ts), không có totalAmount.
 * Không có dòng SP nào (đơn rất cũ) → lùi về `cod_amount`.
 *
 * Ép số AN TOÀN: `(p->>'price')::numeric` trên một giá trị lạ ("", "abc") sẽ làm SẬP CẢ
 * truy vấn — một đơn hỏng là cả trang trắng. Không khớp dạng số thì coi là 0.
 */
const so = (expr: string) =>
  `(case when (${expr}) ~ '^-?[0-9]+(\\.[0-9]+)?$' then (${expr})::numeric else 0 end)`;

/**
 * Mảng dòng SP của đơn (alias bảng shipping_orders = `a`).
 *
 * 02/10/2026 — ƯU TIÊN BẢN NHANH cho MỌI đơn (kể cả đơn CRM tạo): kho/sale sửa giá, thêm SP
 * trên Nhanh thì `raw_response` (cron đồng bộ ghi lại, lib/don-nhanh-sua.ts) là số thật;
 * `raw_request` chỉ là bản CRM gửi lúc tạo. Đơn CRM chưa từng đọc lại từ Nhanh (response
 * không có dòng SP) → lùi về bản đã gửi. Khớp `dongHieuLuc` bên TS.
 */
export function dongSpSql(a: string): SQL {
  return sql.raw(`(case
      when jsonb_typeof(${a}.raw_response->'products') = 'array' and jsonb_array_length(${a}.raw_response->'products') > 0
        then ${a}.raw_response->'products'
      when jsonb_typeof(${a}.raw_request->'products') = 'array' then ${a}.raw_request->'products'
      else '[]'::jsonb
    end)`);
}

/**
 * Tiền một DÒNG SP (alias đơn = `a`, alias dòng = `p`).
 *
 * 01/10/2026 — ĐƠN NHANH ĐỊNH DẠNG CŨ (v2: mọi đơn 2025, 2.265 đơn 01–07/2026): dòng SP dùng
 * khoá `productName` / `productId` / `productMoney` (= giá × SL − CK dòng), KHÔNG có
 * `totalAmount`. Trước đây đọc mỗi `totalAmount` → dòng cũ = 0 → doanh thu đơn Nhanh
 * 01–06/2026 hiện 0 ở mọi báo cáo, khách mua 11,15tr hiện "đã mua 4,8tr". Thứ tự:
 * totalAmount (v3) → productMoney (v2) → giá × SL − CK (đơn CRM tạo).
 */
// Payload CRM gửi đi không bao giờ có totalAmount/productMoney → không cần xét created_by.
export function tienDongSql(_a: string, p: string): SQL {
  return sql.raw(`(case
      when ${p} ? 'totalAmount' then ${so(`${p}->>'totalAmount'`)}
      when ${p} ? 'productMoney' then ${so(`${p}->>'productMoney'`)}
      else ${so(`${p}->>'price'`)} * ${so(`${p}->>'quantity'`)} - ${so(`${p}->>'discount'`)}
    end)`);
}

/** Tên SP của một dòng (alias `p`) — v3 `name`, v2 `productName`. null = không tên. */
export function tenDongSql(p: string): SQL {
  return sql.raw(`coalesce(nullif(btrim(${p}->>'name'), ''), nullif(btrim(${p}->>'productName'), ''))`);
}

/** Mã SP Nhanh của một dòng (alias `p`) — v3 `id`, v2 `productId`. Chuỗi. */
export function maDongSql(p: string): SQL {
  return sql.raw(`coalesce(nullif(${p}->>'id', ''), nullif(${p}->>'productId', ''))`);
}

/** Số lượng một dòng SP. */
export function slDongSql(p: string): SQL {
  return sql.raw(so(`${p}->>'quantity'`));
}

/**
 * Tiền hàng CẢ ĐƠN (alias `a`), lùi về cod_amount khi đơn không có dòng SP. Đơn Nhanh v2 có
 * CK CẢ ĐƠN riêng (`moneyDiscount`, ngoài CK từng dòng) → trừ thêm. v3 không có khoá này
 * (payment.discount của v3 = tổng CK các dòng, đã nằm trong totalAmount — không trừ lại).
 */
export function tienHangDonSql(a: string): SQL {
  return sql`coalesce(
    (select case when count(*) > 0 then sum(${tienDongSql(a, "p")}) end
       from jsonb_array_elements(${dongSpSql(a)}) p)
      - ${sql.raw(`(case when ${a}.created_by is null and ${a}.raw_response ? 'moneyDiscount' then ${so(`${a}.raw_response->>'moneyDiscount'`)} else 0 end)`)},
    ${sql.raw(`${a}.cod_amount`)}, 0)`;
}

/**
 * Điều kiện "đơn TÍNH DOANH THU trong kỳ" (alias `a`): đơn Nhanh thật, trừ huỷ/hoàn, theo
 * NGÀY LÊN ĐƠN. Khách sỉ ẩn với người không phải admin (giống mọi báo cáo khác).
 */
export function donTinhDoanhThuSql(
  a: string,
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
): SQL {
  const col = (c: string) => sql.raw(`${a}.${c}`);
  return sql`${col("project_id")} = ${projectId}
    and ${col("nhanh_order_id")} is not null
    and ${col("is_mock")} = false
    and ${col("status")}::text not in ('huy', 'tra_hang')
    and ${col("created_at")} >= ${from}
    and ${col("created_at")} <= ${to}
    ${
      canSeeWholesale(user)
        ? sql``
        : sql`and not exists (select 1 from leads wl where wl.id = ${col("lead_id")} and wl.wholesale = true)`
    }`;
}
