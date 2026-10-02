import "server-only";
import { cache } from "react";
import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { nhanSuBanHang, nhanhNguonNhanSu, nhanhSaleMap, type User } from "@/db/schema";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { laKhachNhanPage } from "@/lib/scope";
import { laVanPhong } from "@/lib/vai-tro";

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

/** ID nguồn CSKH trên Nhanh (đã tra, CLAUDE.md). */
export const NGUON_CSKH_ID = 9;

/**
 * Người được xem TOÀN BỘ đơn và doanh thu — admin hệ thống + tài khoản QUẢN LÝ (`ql`).
 * Chủ 28/09/2026: "chỉnh lại quyền TK quản lý có thể xem full giống admin". QL vẫn chỉ
 * trong các job mình là thành viên (lọc job ở từng trang như trước).
 */
export function xemToanBoDon(user: Pick<User, "role">): boolean {
  // + KẾ TOÁN, MARKETING (01/10/2026): chỉ vào được trang tiền/báo cáo trong danh sách của
  // họ (lib/vai-tro.ts) — ở đó cần số của cả job; hồ sơ khách thì không mở được.
  return (
    user.role === "admin" ||
    user.role === "ql" ||
    user.role === "ke_toan" ||
    user.role === "marketing"
  );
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

/**
 * TÁCH HAI ĐỘI THEO NGUỒN ĐƠN (28/09/2026 — chủ chốt, khớp cách chia nguồn 25/09):
 *   · ĐỘI TLsale = Telesale (`sale`) + đội gọi lại/chăm (`resale`: Huyền, Hồng Chúc, Hằng,
 *     Phạm Anh…) — đơn đi nguồn TLsale. Thấy đơn Nhanh mang tên TÀI KHOẢN CHUNG "Telesale"
 *     (cả nhóm dùng chung, không tách được từng người) + đơn của chính mình. KHÔNG vào hộp
 *     thư page; khách từ page chia sang thì chỉ lấy SĐT.
 *   · ĐỘI PAGE = Sale Page / CSKH page (`cskh`) + người khai NGUỒN RIÊNG CSKH ở Project &
 *     webhook (vd Thuỷ Tiên, tài khoản resale) — làm ở hộp thư, đơn đi nguồn CSKH, chỉ đơn +
 *     doanh thu của mình.
 * ⚠️ Vai trò `resale` KHÔNG phải CSKH page (xem CLAUDE.md mục nguồn đơn 25/09).
 */
export const TEN_NHANH_TELESALE = "telesale";

/** Người có NGUỒN RIÊNG = CSKH (bảng `nhanh_nguon_nhan_su`) ở bất kỳ job nào. */
export const coNguonCskh = cache(async (userId: number): Promise<boolean> => {
  const r = await db
    .select({ id: nhanhNguonNhanSu.id })
    .from(nhanhNguonNhanSu)
    .where(
      and(
        eq(nhanhNguonNhanSu.userId, userId),
        or(
          eq(nhanhNguonNhanSu.trafficSourceId, NGUON_CSKH_ID),
          sql`lower(btrim(${nhanhNguonNhanSu.trafficSource})) = 'cskh'`,
        ),
      ),
    )
    .limit(1);
  return r.length > 0;
});

/** Thuộc ĐỘI TLsale (Telesale + resale không khai nguồn CSKH). */
export async function laDoiTelesale(user: NguoiXem): Promise<boolean> {
  if (user.role === "sale") return true;
  if (user.role === "resale") return !(await coNguonCskh(user.id));
  return false;
}

/** Tên NV Nhanh người này được xem đơn: tên của mình, đội TLsale thêm tài khoản chung. */
export async function tenNhanhDuocXem(user: NguoiXem): Promise<string[]> {
  const ten = await tenNhanhCuaToi(user.id);
  return (await laDoiTelesale(user)) ? [...new Set([...ten, TEN_NHANH_TELESALE])] : ten;
}

/**
 * HỘP THƯ PAGE — đội TLsale không vào (chủ 28/09: "khách hàng từ page, telesale chỉ lấy
 * được SĐT để chia data chăm sóc thôi"). Hội thoại page là việc của đội Page.
 */
export async function xemHopThu(user: NguoiXem): Promise<boolean> {
  // 02/10/2026 — Marketing vào hộp thư đầy đủ như CSKH page (chủ chọn).
  if (user.role === "marketing") return true;
  if (laVanPhong(user.role)) return false;
  // 01/10/2026 — chủ: "các tài khoản vai trò resale đều truy cập được hộp thư". Trước chỉ
  // resale khai nguồn riêng CSKH mới vào; nay mọi resale. Telesale (`sale`) vẫn không vào.
  if (user.role === "resale") return true;
  return !(await laDoiTelesale(user));
}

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
  const ten = await tenNhanhDuocXem(user);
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

// ════════════════════════════════════════════════════════════════════════════
// NGƯỜI CHĂM XEM ĐƯỢC LỊCH SỬ MUA (29/09/2026 — QL Thanh Mai: "TK CSKH của nhân sự vẫn
// chưa có đơn hàng và số tiền, để nhân sự gọi điện biết lịch sử mua hàng còn chăm").
//
// Khách được GIAO CHO MÌNH CHĂM (`leads.resale_user_id` = mình) → thấy TOÀN BỘ đơn, số
// tiền, sản phẩm, tái mua, tóm tắt mua của khách đó — kể cả đơn người khác bán. Hai khái
// niệm tách bạch:
//   · ĐƠN XEM ĐƯỢC  (`dieuKienDonXemDuoc`)  = đơn của mình + mọi đơn của khách mình chăm;
//   · ĐƠN TÍNH DOANH SỐ (`dieuKienDonCuaToi`) = CHỈ đơn ghi nhận cho mình — "Doanh số của
//     tôi", báo cáo KHÔNG đổi (nhìn thấy lịch sử không có nghĩa được cộng doanh số).
// Khách KHÔNG giao cho mình: vẫn che như cũ.
// ════════════════════════════════════════════════════════════════════════════

/** Mình là người được giao chăm khách này. */
export function laNguoiCham(user: NguoiXem, lead: { resaleUserId?: number | null }): boolean {
  return lead.resaleUserId != null && lead.resaleUserId === user.id;
}

/** SQL: đơn giao (alias `a`) người xem được NHÌN (không phải được tính doanh số). */
export async function dieuKienDonXemDuoc(user: NguoiXem, a: string): Promise<SQL> {
  if (xemToanBoDon(user)) return sql`true`;
  const cuaToi = await dieuKienDonCuaToi(user, a);
  return sql`(${cuaToi} or exists (select 1 from leads lx where lx.id = ${sql.raw(`${a}.lead_id`)} and lx.resale_user_id = ${user.id}))`;
}

/** SQL: đơn tái mua (alias `a`) người xem được NHÌN. */
export function dieuKienTaiMuaXemDuoc(user: NguoiXem, a: string): SQL {
  if (xemToanBoDon(user)) return sql`true`;
  return sql`(${sql.raw(`${a}.resale_user_id`)} = ${user.id} or exists (select 1 from leads lx where lx.id = ${sql.raw(`${a}.lead_id`)} and lx.resale_user_id = ${user.id}))`;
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
  return (await tenNhanhDuocXem(user)).includes(chuanHoaTen(ten));
}

/**
 * Giá trị tiền GẮN TRÊN LEAD (`value` dự kiến, `real_value` = đơn đầu đã chốt) — là
 * doanh số của người GỌI & CHỐT (`assigned_to`). Admin/QL, chính người đó, và (29/09/2026)
 * NGƯỜI ĐƯỢC GIAO CHĂM khách đó thấy — cần biết khách đã mua gì, bao nhiêu để gọi chăm.
 * Chỉ là NHÌN; doanh số vẫn tính cho người chốt.
 */
export function xemTienLead(
  user: NguoiXem,
  lead: { assignedTo: number | null; resaleUserId?: number | null },
): boolean {
  if (xemToanBoDon(user)) return true;
  return lead.assignedTo === user.id || laNguoiCham(user, lead);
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
>(
  user: NguoiXem,
  ds: T[],
  maDonCuaToi: Iterable<string | null> = [],
  /** Telesale xem khách từ page: chỉ còn dòng của chính mình (xem `chiSdtVoiKhach`). */
  chiCuaToi = false,
  /** Người được giao chăm khách (29/09/2026): thấy nguyên lịch sử mua trong nhật ký. */
  xemMua = false,
): Promise<T[]> {
  if (xemToanBoDon(user)) return ds;
  if (chiCuaToi) ds = ds.filter((a) => a.userId === user.id);
  if (xemMua) return ds;
  const ten = await tenNhanhDuocXem(user);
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
 * KHÁCH TỪ PAGE mà đội TLsale được chia (chủ 28/09): Telesale chỉ lấy SĐT để gọi chăm —
 * không thấy hội thoại page, ghi chú / nhật ký của Sale Page, CSKH, ghi chú chăm.
 * "Từ page" = số lấy từ hộp thư (`tu_hop_thu`) hoặc khách đã có hội thoại page.
 */
export function laKhachTuPageMeta(sourceMeta: unknown): boolean {
  const m = (sourceMeta as Record<string, unknown> | null) ?? {};
  return m.tu_hop_thu === true || m.tu_hop_thu === "true";
}

/** Đội TLsale xem một khách từ page → chỉ lấy SĐT (chỉ tra hội thoại khi cần). */
export async function chiSdtVoiKhach(
  user: NguoiXem,
  lead: { id: number; projectId: number; sourceMeta: unknown },
): Promise<boolean> {
  // 01/10/2026 — BỎ luật 28/09. Chủ: "tất cả người dùng vai trò sale và resale đều tra cứu
  // được thông tin chi tiết tất cả khách hàng" + resale vào hộp thư → không còn ai bị giới
  // hạn "chỉ SĐT". Giữ hàm (3 chỗ gọi) để lỡ chủ đổi lại thì chỉ sửa một nơi.
  void user;
  void lead;
  void laKhachTuPageMeta;
  void laKhachNhanPage;
  return false;
}

/**
 * GHI CHÚ CHĂM (`leads.resale_note`) — lúc nhập đơn từ Nhanh, hệ thống tự viết tóm tắt
 * lịch sử mua vào đây ("Đã mua 2 đơn thành công (Nhanh) · lần đầu … · tổng 3.613.200₫ ·
 * SP: Canxi Hàn"). Kiểm thử 28/09 bắt được nó lộ ở màn chia data của QL và thẻ khách của
 * CSKH. Không phải admin: bỏ các đoạn tóm tắt mua, che tiền phần còn lại.
 */
export function ghiChuChamHien(
  user: Pick<User, "role">,
  note: string | null,
  /** Người xem là người được giao chăm khách này (29/09/2026) → thấy nguyên tóm tắt mua. */
  nguoiCham = false,
): string | null {
  if (!note || xemToanBoDon(user) || nguoiCham) return note;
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
