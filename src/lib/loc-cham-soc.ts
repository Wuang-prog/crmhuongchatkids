import "server-only";
import { and, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { leads } from "@/db/schema";
import { vnEndOfToday } from "@/lib/format";
import { vnDayEndOf, vnDayStartOf } from "@/lib/resale-queue";
import { lamSachNhan } from "@/lib/nhan-khach";
import { dauThangVn, cuoiThangVn } from "@/lib/thang-vn";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * BỘ LỌC MÀN "KHÁCH CHĂM SÓC" — MỘT CHỖ DUY NHẤT
 *
 * 24/09/2026 — chị QL: "fix giúp chị phần lọc: lịch sử chia số · lịch sử chăm sóc ·
 * ghi chú gần nhất · lịch chăm sóc", kèm: "lọc tháng 9 có 97 khách, nhưng bấm vào một
 * khách thì thanh Tiếp vẫn chạy 1/644 (toàn bộ)".
 *
 * Lý do lệch: danh sách ở /my dựng điều kiện lọc TẠI CHỖ, còn thanh "← Trước · Tiếp →"
 * (lib/call-queue.ts) lại tự query riêng KHÔNG có bộ lọc. Hai nơi hiểu khác nhau thì
 * không cách nào khớp. Nay cả hai dùng chung `dieuKienLocCham` ở file này.
 * ════════════════════════════════════════════════════════════════════════════
 */
export type LocCham = {
  /** Tìm SĐT / tên. */
  q: string;
  /** Ngày ĐƯỢC CHIA SỐ (resale_assigned_at) — "lịch sử chia số". */
  chiaTu: Date | null;
  chiaDen: Date | null;
  /** Tháng khách NHẬN HÀNG ("YYYY-MM"). */
  thang: string;
  /** Ngày giao hàng (delivered_at). */
  giaoTu: Date | null;
  giaoDen: Date | null;
  /** Lần GHI CHÚ gần nhất (note + chăm sóc). */
  ghiChuTu: Date | null;
  ghiChuDen: Date | null;
  /** Lần CHĂM SÓC gần nhất (chỉ hoạt động chăm sóc) — "lịch sử chăm sóc". */
  chamTu: Date | null;
  chamDen: Date | null;
  /** HẸN chăm sóc tiếp (resale_next_at) — "lịch chăm sóc". */
  henTu: Date | null;
  henDen: Date | null;
  /** Chỉ khách đã tới/quá hẹn chăm (tính tới hết hôm nay). */
  henQuaHan: boolean;
  /** Thẻ khách. */
  nhan: string;
};

/** Tên tham số trên URL — giữ nguyên tên cũ để link cũ của nhân viên không chết. */
export const THAM_SO_LOC_CHAM = [
  "cq",
  "cdf",
  "cdt",
  "cmon",
  "cgf",
  "cgt",
  "cnf",
  "cnt",
  "ccf",
  "cct",
  "chf",
  "cht",
  "chqh",
  "cnhan",
] as const;

/** Các tham số lọc chăm sóc trên URL — trang khách cũng nhận để giữ đúng tập đang xem. */
export type ThamSoLocCham = Partial<
  Record<(typeof THAM_SO_LOC_CHAM)[number], string>
>;
type ThamSo = ThamSoLocCham;

export function docLocCham(sp: ThamSo): LocCham {
  return {
    q: (sp.cq ?? "").trim().slice(0, 60),
    chiaTu: vnDayStartOf(sp.cdf),
    chiaDen: vnDayEndOf(sp.cdt),
    thang: /^\d{4}-\d{2}$/.test(sp.cmon ?? "") ? sp.cmon! : "",
    giaoTu: vnDayStartOf(sp.cgf),
    giaoDen: vnDayEndOf(sp.cgt),
    ghiChuTu: vnDayStartOf(sp.cnf),
    ghiChuDen: vnDayEndOf(sp.cnt),
    chamTu: vnDayStartOf(sp.ccf),
    chamDen: vnDayEndOf(sp.cct),
    henTu: vnDayStartOf(sp.chf),
    henDen: vnDayEndOf(sp.cht),
    henQuaHan: sp.chqh === "1",
    nhan: lamSachNhan(sp.cnhan ? [sp.cnhan] : [])[0] ?? "",
  };
}

/** Có đang lọc gì không — để màn hình đổi tiêu đề và ẩn khối "hôm nay cần chăm". */
export function dangLocCham(l: LocCham): boolean {
  return Boolean(
    l.q ||
    l.chiaTu ||
    l.chiaDen ||
    l.thang ||
    l.giaoTu ||
    l.giaoDen ||
    l.ghiChuTu ||
    l.ghiChuDen ||
    l.chamTu ||
    l.chamDen ||
    l.henTu ||
    l.henDen ||
    l.henQuaHan ||
    l.nhan,
  );
}

/** Lần ghi chú TAY gần nhất (ghi chú + chăm sóc) — khách chưa có thì null → tự rơi ra. */
const GHI_CHU_CUOI = sql`(select max(la.created_at) from lead_activities la where la.lead_id = ${leads.id} and la.user_id is not null and la.type in ('note','cham_soc'))`;
/** Lần CHĂM SÓC gần nhất — hẹp hơn ghi chú: chỉ hoạt động chăm sóc sau bán. */
const CHAM_CUOI = sql`(select max(la.created_at) from lead_activities la where la.lead_id = ${leads.id} and la.user_id is not null and la.type = 'cham_soc')`;

/** Điều kiện WHERE của bộ lọc (KHÔNG gồm phạm vi người chăm/job — bên gọi tự thêm). */
export function dieuKienLocCham(l: LocCham): (SQL | undefined)[] {
  const like = l.q ? `%${l.q}%` : "";
  const thangTu = l.thang ? dauThangVn(l.thang) : null;
  const thangDen = l.thang ? cuoiThangVn(l.thang) : null;
  return [
    l.q ? or(ilike(leads.phone, like), ilike(leads.name, like)) : undefined,
    l.chiaTu ? gte(leads.resaleAssignedAt, l.chiaTu) : undefined,
    l.chiaDen ? lte(leads.resaleAssignedAt, l.chiaDen) : undefined,
    thangTu ? gte(leads.deliveredAt, thangTu) : undefined,
    thangDen ? lte(leads.deliveredAt, thangDen) : undefined,
    l.giaoTu ? gte(leads.deliveredAt, l.giaoTu) : undefined,
    l.giaoDen ? lte(leads.deliveredAt, l.giaoDen) : undefined,
    l.ghiChuTu ? sql`${GHI_CHU_CUOI} >= ${l.ghiChuTu}` : undefined,
    l.ghiChuDen ? sql`${GHI_CHU_CUOI} <= ${l.ghiChuDen}` : undefined,
    l.chamTu ? sql`${CHAM_CUOI} >= ${l.chamTu}` : undefined,
    l.chamDen ? sql`${CHAM_CUOI} <= ${l.chamDen}` : undefined,
    l.henTu ? gte(leads.resaleNextAt, l.henTu) : undefined,
    l.henDen ? lte(leads.resaleNextAt, l.henDen) : undefined,
    l.henQuaHan ? lte(leads.resaleNextAt, vnEndOfToday()) : undefined,
    l.nhan ? sql`${leads.nhan} @> array[${l.nhan}]::text[]` : undefined,
  ];
}

/** Gộp thành một điều kiện (tiện cho `where:` của drizzle). */
export function whereLocCham(l: LocCham, ...them: (SQL | undefined)[]) {
  return and(...them, ...dieuKienLocCham(l));
}

/**
 * Chuỗi tham số để LINK sang trang khách vẫn giữ nguyên bộ lọc — nhờ đó thanh
 * "← Trước · Tiếp →" chạy đúng trong tập đã lọc (97 khách chứ không phải 644).
 */
export function qsLocCham(sp: ThamSo): string {
  const p = new URLSearchParams();
  for (const k of THAM_SO_LOC_CHAM) {
    const v = (sp[k] ?? "").trim();
    if (v) p.set(k, v);
  }
  return p.toString();
}
