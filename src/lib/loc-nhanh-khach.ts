import { sql, type SQL } from "drizzle-orm";
import { S9_LEADS } from "@/lib/khach-cua-toi";
import { NHAN_KHONG_PHAN_HOI } from "@/lib/khong-phan-hoi";

/**
 * LỌC NHANH KHÁCH HÀNG (02/12/2026 — chủ: "1 bộ lọc khách hàng vip, khách hàng tiềm năng, khách hàng lâu không được
 * chăm sóc, khách hàng không phản hồi"). Ở /khach-hang: VIP + Tiềm năng dùng lại hạng khách (`?hang=`); hai nhóm sau
 * là `?loc=`:
 *  · lau_cham — khách ĐÃ MUA (tong_mua > 0 hoặc có ngày giao) mà MỌI hồ sơ cùng SĐT (9 số) trong job không có hoạt
 *    động chăm do người làm (gọi / ghi chú / chăm sóc / lên đơn / tái mua) trong NGAY_LAU_CHAM ngày, và không có việc
 *    D hoàn thành trong khoảng đó. Bỏ khách đã gắn thẻ "Không phản hồi" (nhóm riêng). Đo 02/12: HCMAB 3.578, HC COS
 *    10.527 khách, ~0,13 s.
 *  · kph — khách mang thẻ "Không phản hồi" (lib/khong-phan-hoi.ts).
 * Truy vấn dùng tên bảng "leads" (S9_LEADS) — chỉ dùng trong truy vấn trên bảng leads không đặt bí danh.
 */
export const NGAY_LAU_CHAM = 30;
export const LOC_NHANH = ["lau_cham", "kph"] as const;
export type LocNhanh = (typeof LOC_NHANH)[number];
export const docLocNhanh = (v: unknown): LocNhanh | "" => ((LOC_NHANH as readonly unknown[]).includes(v) ? (v as LocNhanh) : "");

const coThe = sql`coalesce("leads"."nhan", '{}') @> array[${NHAN_KHONG_PHAN_HOI}]::text[]`;

export function dkLocNhanh(loc: LocNhanh): SQL {
  if (loc === "kph") return coThe;
  return sql`(coalesce("leads"."tong_mua", 0) > 0 or "leads"."delivered_at" is not null)
    and not (${coThe})
    and not exists (
      select 1 from leads l2 join lead_activities a on a.lead_id = l2.id
      where l2.project_id = "leads"."project_id"
        and right(regexp_replace(coalesce(l2.phone, ''), '[^0-9]', '', 'g'), 9) = ${S9_LEADS}
        and a.user_id is not null and a.type in ('goi', 'note', 'cham_soc', 'tai_mua', 'len_don')
        and a.created_at > now() - make_interval(days => ${NGAY_LAU_CHAM}))
    and not exists (
      select 1 from care_tasks t where t.lead_id = "leads"."id" and t.done_at > now() - make_interval(days => ${NGAY_LAU_CHAM}))`;
}
