import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { listNhanhOrders, mapNhanhStatus, type NhanhCred, type NhanhOrderRow } from "@/lib/nhanh";
import { addDaysStr, vnDateStr } from "@/lib/nhanh-sync-utils";
import { tachDonSan, type DonSanDong } from "@/lib/don-san-tach";

// ════════════════════════════════════════════════════════════════════════════
// DOANH THU SÀN TMĐT — SHOPEE (05/10/2026, migration 0074; chủ: "thêm phần doanh thu bên
// shopee vào CRM … để rõ shopee, để tách nguồn doanh thu").
//
// Đơn Shopee nằm trên Nhanh (saleChannel 42) nhưng KHÔNG có SĐT khách → luồng đơn thường
// (shipping_orders, gắn lead theo SĐT) bỏ qua. Lưu bảng `don_san` riêng:
//   · không tạo lead / không đụng hàng chờ, không cộng vào doanh thu đơn CRM/Nhanh cũ;
//   · báo cáo hiện thành NGUỒN riêng "Shopee" + tổng hai nguồn (lib/doanh-thu-san.ts).
// Đồng bộ: cron nhap-don-nhanh-moi (10 phút, 3 ngày — dùng lại danh sách đơn vừa tải) +
// import-nhanh-success 2h sáng (30 ngày, cập nhật trạng thái giao/huỷ) + quét bù
// `?san=1&soNgay=N&job=` (≤1500 ngày, chỉ ghi don_san — không đụng đơn/khách).
// Cửa hàng chung (biến môi trường) chỉ ghi cho job chủ cửa hàng (laChuCuaHang) — HC3DO
// dùng chung cửa hàng HCMAB thì không đếm trùng.
// ════════════════════════════════════════════════════════════════════════════

const KHUNG_NGAY = 10;
const TRAN_TRANG = 30;

/** Ghi / cập nhật đơn sàn từ danh sách đơn Nhanh (bỏ qua đơn không phải sàn). */
export async function luuDonSan(projectId: number, ds: NhanhOrderRow[]): Promise<number> {
  const dong: DonSanDong[] = [];
  for (const o of ds) {
    const d = tachDonSan(o.raw, mapNhanhStatus(o.statusCode || o.statusName));
    if (d) dong.push(d);
  }
  if (dong.length === 0) return 0;
  // Ghi theo lô 200 — một câu upsert mỗi lô.
  for (let i = 0; i < dong.length; i += 200) {
    const lo = dong.slice(i, i + 200);
    await db.execute(sql`
      insert into don_san (project_id, nhanh_order_id, san, kenh, shop_id, ma_san, trang_thai, trang_thai_nhanh,
                           tien_hang, phi_san, thuc_nhan, so_luong, san_pham, tao_luc, raw, updated_at)
      values ${sql.join(
        lo.map(
          (d) => sql`(${projectId}, ${d.id}, ${d.san}, ${d.kenh}, ${d.shopId}, ${d.maSan}, ${d.trangThai}, ${d.trangThaiNhanh},
                      ${d.tienHang}, ${d.phiSan}, ${d.thucNhan}, ${d.soLuong}, ${JSON.stringify(d.sanPham)}::jsonb,
                      ${d.taoLuc.toISOString()}::timestamptz, ${JSON.stringify(d.raw)}::jsonb, now())`,
        ),
        sql`, `,
      )}
      on conflict (nhanh_order_id) do update set
        trang_thai = excluded.trang_thai, trang_thai_nhanh = excluded.trang_thai_nhanh,
        tien_hang = excluded.tien_hang, phi_san = excluded.phi_san, thuc_nhan = excluded.thuc_nhan,
        so_luong = excluded.so_luong, san_pham = excluded.san_pham, raw = excluded.raw, updated_at = now()`);
  }
  return dong.length;
}

/** Quét N ngày đơn Nhanh (khung 10 ngày) và ghi đơn sàn. Trả số đơn sàn đã ghi. */
export async function dongBoDonSan(projectId: number, cred: NhanhCred, soNgay: number): Promise<{ quet: number; san: number }> {
  const homNay = vnDateStr(new Date());
  let quet = 0;
  let san = 0;
  for (let lui = 0; lui < Math.max(1, soNgay); lui += KHUNG_NGAY) {
    const den = addDaysStr(homNay, -lui);
    const tu = addDaysStr(homNay, -Math.min(soNgay, lui + KHUNG_NGAY) + 1);
    const lo: NhanhOrderRow[] = [];
    for (let trang = 1, tong = 1; trang <= tong && trang <= TRAN_TRANG; trang++) {
      const r = await listNhanhOrders(tu, den, trang, 100, undefined, cred);
      tong = r.totalPages;
      lo.push(...r.orders);
    }
    quet += lo.length;
    san += await luuDonSan(projectId, lo);
  }
  return { quet, san };
}
