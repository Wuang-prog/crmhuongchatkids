import "server-only";
import { cache } from "react";
import { eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { nhanSuBanHang, nhanhSaleMap, type User } from "@/db/schema";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";

// ════════════════════════════════════════════════════════════════════════════
// PHẠM VI XEM ĐƠN & DOANH THU  (28/09/2026 — chủ yêu cầu siết phân quyền)
//
//   1. CHỈ admin hệ thống (users.role = "admin") xem TOÀN BỘ đơn và doanh thu.
//   2. Mọi người khác (QL/chia data, Telesale `sale`, CSKH `resale`, Sale Page `cskh`)
//      chỉ xem đơn + doanh thu HỆ THỐNG GHI NHẬN CHO CHÍNH MÌNH — không phải "đơn của khách
//      mình đang giữ": khách chuyển sang người mới thì đơn cũ của người trước KHÔNG mở ra.
//   3. Người chia data xem tên + SĐT để chia, không thấy lịch sử mua / giá trị đơn.
//
// "Ghi nhận cho mình" (cùng luật với báo cáo Sale & CSKH, `chuDon`):
//   · đơn giao (shipping_orders) do mình BẤM lên từ CRM (`created_by` = mình), hoặc
//   · đơn kéo từ Nhanh (`created_by` trống) mà TÊN NV trên Nhanh (`raw_response.info.
//     saleName`) là tên Nhanh của mình trong bảng nhân sự (`nhan_su_ban_hang.ten_nhanh`
//     dòng nối tài khoản mình, + bảng cũ `nhanh_sale_map`);
//   · đơn tái mua (resale_orders) có `resale_user_id` = mình.
//
// MỌI chỗ đọc đơn/doanh thu PHẢI đi qua các hàm dưới đây. Kiểm ở máy chủ: mở link thẳng,
// đổi ID, gọi API, xuất file đều ra cùng một kết quả.
// ════════════════════════════════════════════════════════════════════════════

type NguoiXem = Pick<User, "id" | "role">;

/** Người được xem TOÀN BỘ đơn và doanh thu — chỉ admin hệ thống. */
export function xemToanBoDon(user: Pick<User, "role">): boolean {
  return user.role === "admin";
}

/**
 * Tên NV Nhanh (đã chuẩn hoá) được tính là CỦA người này, ở mọi job. Một truy vấn mỗi
 * request (React cache) — dùng lại cho mọi bộ lọc trong cùng trang.
 */
export const tenNhanhCuaToi = cache(async (userId: number): Promise<string[]> => {
  const [ns, map] = await Promise.all([
    db
      .select({ ten: nhanSuBanHang.tenNhanh })
      .from(nhanSuBanHang)
      .where(eq(nhanSuBanHang.userId, userId)),
    db
      .select({ ten: nhanhSaleMap.tenNhanh })
      .from(nhanhSaleMap)
      .where(eq(nhanhSaleMap.userId, userId)),
  ]);
  const ra = new Set<string>();
  for (const r of ns) for (const t of r.ten ?? []) if (chuanHoaTen(t)) ra.add(chuanHoaTen(t));
  for (const r of map) if (chuanHoaTen(r.ten)) ra.add(chuanHoaTen(r.ten));
  return [...ra];
});

/** Chuẩn hoá tên NV Nhanh phía SQL — khớp `chuanHoaTen` (NFC, gộp khoảng trắng, thường). */
function tenNvSql(a: string): SQL {
  return sql`lower(regexp_replace(btrim(normalize(coalesce(${sql.raw(`${a}.raw_response`)}->'info'->>'saleName', ''), NFC)), '\\s+', ' ', 'g'))`;
}

/**
 * Điều kiện SQL "đơn giao (shipping_orders, alias `a`) ghi nhận cho người xem".
 * Admin → luôn đúng. Ghép vào WHERE của MỌI truy vấn đơn/doanh thu.
 */
export async function dieuKienDonCuaToi(user: NguoiXem, a: string): Promise<SQL> {
  if (xemToanBoDon(user)) return sql`true`;
  const ten = await tenNhanhCuaToi(user.id);
  const col = (c: string) => sql.raw(`${a}.${c}`);
  if (ten.length === 0) return sql`${col("created_by")} = ${user.id}`;
  return sql`(${col("created_by")} = ${user.id} or (${col("created_by")} is null and ${tenNvSql(a)} in (${sql.join(
    ten.map((t) => sql`${t}`),
    sql`, `,
  )})))`;
}

/** Điều kiện SQL "đơn tái mua (resale_orders, alias `a`) ghi nhận cho người xem". */
export function dieuKienTaiMuaCuaToi(user: NguoiXem, a: string): SQL {
  if (xemToanBoDon(user)) return sql`true`;
  return sql`${sql.raw(`${a}.resale_user_id`)} = ${user.id}`;
}

/** Kiểm MỘT đơn giao (đã đọc ra) — dùng ở trang chi tiết / action sửa đơn. */
export async function donLaCuaToi(
  user: NguoiXem,
  don: { createdBy: number | null; rawResponse?: unknown },
): Promise<boolean> {
  if (xemToanBoDon(user)) return true;
  if (don.createdBy != null) return don.createdBy === user.id;
  const ten = (don.rawResponse as { info?: { saleName?: unknown } } | null)?.info?.saleName;
  if (typeof ten !== "string" || !chuanHoaTen(ten)) return false;
  return (await tenNhanhCuaToi(user.id)).includes(chuanHoaTen(ten));
}

/**
 * Giá trị tiền GẮN TRÊN LEAD (`value` dự kiến, `real_value` = đơn đầu đã chốt) — là
 * doanh số của người GỌI & CHỐT (`assigned_to`; lead đã chốt không chia lại được). Admin và
 * chính người đó thấy. CSKH được giao chăm sau bán KHÔNG thấy (đó là đơn người khác bán —
 * đơn tái mua của CSKH nằm ở resale_orders), QL chia data cũng không.
 */
export function xemTienLead(
  user: NguoiXem,
  lead: { assignedTo: number | null; resaleUserId?: number | null },
): boolean {
  if (xemToanBoDon(user)) return true;
  return lead.assignedTo === user.id;
}

/** Mã đơn Nhanh nhắc tới trong một dòng nhật ký ("[Nhanh #854626891]", "cập nhật đơn
 *  817332273", "Sửa đơn Nhanh 855522133"). Không bắt SĐT (không đứng sau #/"đơn"). */
export function maDonTrongChu(s: string | null): string[] {
  if (!s) return [];
  return [...s.matchAll(/(?:#|đơn(?:\s+nhanh)?\s+)(\d{6,})/giu)].map((m) => m[1]);
}

/**
 * NHẬT KÝ KHÁCH — lọc theo người xem (admin thấy nguyên):
 *   · dòng "lên đơn" / "tái mua" = LỊCH SỬ MUA: chỉ dòng mình tạo, hoặc dòng tự động từ
 *     Nhanh mà tên NV trên đơn là mình;
 *   · dòng NHẮC MÃ ĐƠN (trạng thái đơn Nhanh, sửa đơn…) mà mã đó KHÔNG thuộc `maDonCuaToi`
 *     → ẩn (kiểm thử 28/09 bắt được "Nhanh cập nhật đơn 817332273: Đã giao" của đơn người
 *     khác vẫn lộ ở trang khách);
 *   · ghi chú người khác: đọc được (cần để chăm tiếp) nhưng che số tiền.
 */
export async function locNhatKy<
  T extends { type: string; userId: number | null; content: string | null },
>(user: NguoiXem, ds: T[], maDonCuaToi: Iterable<string | null> = []): Promise<T[]> {
  if (xemToanBoDon(user)) return ds;
  const ten = await tenNhanhCuaToi(user.id);
  const donCuaToi = new Set([...maDonCuaToi].filter((x): x is string => !!x));
  const ra: T[] = [];
  for (const a of ds) {
    const laDon = a.type === "len_don" || a.type === "tai_mua";
    if (laDon) {
      if (a.userId === user.id) ra.push(a);
      else if (a.userId == null) {
        const m = /·\s*NV\s+([^·]+?)\s*(?:·|$)/.exec(a.content ?? "");
        if (m && ten.includes(chuanHoaTen(m[1]))) ra.push(a);
      }
      continue;
    }
    if (maDonTrongChu(a.content).some((ma) => !donCuaToi.has(ma))) continue;
    ra.push(a.userId === user.id ? a : { ...a, content: cheLichSuMua(a.content) });
  }
  return ra;
}

/**
 * GHI CHÚ CHĂM (`leads.resale_note`) — lúc nhập đơn từ Nhanh, hệ thống tự viết tóm tắt
 * lịch sử mua vào đây ("Đã mua 2 đơn thành công (Nhanh) · lần đầu … · tổng 3.613.200₫ ·
 * SP: Canxi Hàn"). Kiểm thử 28/09 bắt được nó lộ ở màn chia data của QL và thẻ khách của
 * CSKH. Không phải admin: bỏ các đoạn tóm tắt mua, che tiền phần còn lại.
 */
export function ghiChuChamHien(user: Pick<User, "role">, note: string | null): string | null {
  if (!note || xemToanBoDon(user)) return note;
  return cheLichSuMua(note);
}

/**
 * Che LỊCH SỬ MUA trong một đoạn chữ: bỏ các đoạn tóm tắt mua ("Đã mua n đơn…", "lần đầu …",
 * "gần nhất …", "tổng …", "SP: …" — phân cách bằng " · ") rồi che số tiền phần còn lại. Dùng
 * cho mọi ghi chú do NGƯỜI KHÁC viết (có người chép cả tóm tắt mua vào ghi chú — kiểm thử
 * 28/09 bắt được ở màn chia data).
 */
export function cheLichSuMua(s: string | null): string | null {
  if (!s) return s;
  const giu = s
    .split(/\s+·\s+/)
    .filter(
      (p) =>
        !/^(đã mua \d+ đơn|lần đầu |gần nhất |ngày \d|tổng |sp:)/iu.test(
          // Bản ghi cũ có tiền tố "note: " / "ghi chú: " trước tóm tắt mua.
          p.trim().replace(/^(?:note|ghi chú|resale note)\s*:\s*/iu, ""),
        ),
    );
  const ra = cheTien(giu.join(" · "))?.trim();
  return ra ? ra : null;
}

/**
 * Che số tiền trong chữ: "2.480.000", "780k", "1,2tr", "COD 986.000₫" → "•••". Giữ số
 * điện thoại (10–11 chữ số liền, không dấu chấm) để người chăm vẫn gọi được.
 */
export function cheTien(s: string | null): string | null {
  if (!s) return s;
  return s
    // (?<![:\d]) — không che phần giây của mốc giờ "05:00:00.000Z".
    .replace(/(?<![:\d])\b\d{1,3}(?:[.,]\d{3})+(?:\s*(?:đ|₫|vnđ|vnd|đồng))?/gi, "•••")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:k|tr|triệu|nghìn|ngàn|đ|₫|vnđ|vnd|đồng)(?![\p{L}])/giu, "•••");
}
