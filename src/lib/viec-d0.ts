import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import type { VaiTroHieuDung } from "@/lib/scope";
import { dauNgayVn, soNgayTre } from "@/lib/viec-hom-nay";
import { laChamChung } from "@/lib/cham-chung";

// ════════════════════════════════════════════════════════════════════════════
// 05/10/2026 — CLONE từ CRM Phạm Mộc Trang (chủ: "clone mục D0 qua HCKIDS"). Khác bản gốc:
// tên page ở source_meta.page_ten (HC), page_name (Trang Mộc) — đọc cả hai.
//
// MỐC D0 — DATA PAGE ĐẨY VỀ HÔM NAY (03/10/2026 — chủ: "Việc cần làm hôm nay thêm mục D0";
// sửa cùng ngày: "D0 chỉ thể hiện data bắt đầu từ hôm nay" và "ý tôi là các data được page
// đẩy về, không phải lead chia").
//
// D0 = khách MỚI do page đẩy về CRM trong hôm nay: lead tạo từ hộp thư page
// (`source_meta.tu_hop_thu`) với `created_at` từ 00:00 hôm nay (giờ VN). KHÔNG theo ngày
// chia — đo 03/10: 409 khách được chia hôm nay thì 384 là data cũ của các ngày trước, chỉ
// 25 khách là page mới đẩy về.
//
// Chỉ khách ĐÃ CÓ LỊCH SỬ MUA (đơn chưa huỷ/hoàn) — khách chưa mua không hiện (05/10/2026).
// Nhân viên thấy khách D0 đang ở trong tay mình (chia gọi hoặc giao chăm); QL/admin thấy cả
// job, kể cả khách còn ở hàng chờ chưa chia.
// "Đã chăm" = từ lúc về, người phụ trách (khách chưa chia: bất kỳ ai) đã gọi / ghi chú /
// chăm sóc / đổi trạng thái / lên đơn / tái mua, hoặc đã nhắn khách trong hộp thư.
// ════════════════════════════════════════════════════════════════════════════

export type ViecD0 = {
  leadId: number;
  ten: string;
  sdt: string;
  /** Lúc page đẩy khách về CRM (leads.created_at). */
  nhanLuc: string;
  treNgay: number;
  nguoiPhuTrach: string | null;
  daCham: boolean;
  /** Tên page khách nhắn (nếu có). */
  nguon: string | null;
  sanPham: string | null;
};

export type D0 = {
  homNay: ViecD0[];
  /** Tổng khách D0 / trong đó chưa chăm (danh sách chỉ tải sẵn GIOI_HAN dòng). */
  homNayTong: number;
  homNayChuaCham: number;
};

const GIOI_HAN = 300;

export async function docD0(opts: {
  user: Pick<User, "id" | "role">;
  vaiTro: VaiTroHieuDung;
  projectId: number;
  bayGio?: Date;
}): Promise<D0> {
  const bayGio = opts.bayGio ?? new Date();
  const dau = dauNgayVn(bayGio);
  const laQuanLy = opts.vaiTro === "admin" || opts.vaiTro === "project_admin" || opts.vaiTro === "ql";
  const anSi = opts.user.role === "admin" ? sql`` : sql`and l.wholesale = false`;
  // Job chăm chung (HC COS, 05/10/2026): khách chưa ai giữ cũng hiện cho cả đội.
  const chamChung = !laQuanLy && (await laChamChung(opts.projectId));
  const phamVi = laQuanLy
    ? sql`true`
    : chamChung
      ? sql`(l.assigned_to = ${opts.user.id} or l.resale_user_id = ${opts.user.id} or (l.assigned_to is null and l.resale_user_id is null))`
      : sql`(l.assigned_to = ${opts.user.id} or l.resale_user_id = ${opts.user.id})`;
  const nguoi = laQuanLy
    ? sql`coalesce(l.assigned_to, l.resale_user_id)`
    : sql`${opts.user.id}::int`;
  const goc = sql`
    with x as (
      select l.id, l.name, l.phone, l.product, l.source_meta, l.created_at as ve_luc,
             ${nguoi} as nguoi
      from leads l
      where l.project_id = ${opts.projectId} and ${phamVi}
        and l.created_at >= ${dau}
        and coalesce(l.source_meta->>'tu_hop_thu', '') = 'true'
        -- CHỈ khách CÓ LỊCH SỬ MUA (05/10/2026 — chủ: "chỉ hiện data đã có lịch sử mua hàng,
        -- data không lấy được lịch sử mua thì không hiện"): có đơn (Nhanh) chưa huỷ/hoàn, của
        -- chính lead hoặc lead khác cùng SĐT trong job.
        and exists (select 1 from shipping_orders s join leads o on o.id = s.lead_id
                    where o.project_id = l.project_id and (o.id = l.id or o.phone = l.phone)
                      and s.is_mock = false and s.status::text not in ('huy', 'tra_hang'))
        and l.status <> 'bo' and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null ${anSi}
    ),
    y as (
      select x.*, (
        exists (select 1 from lead_activities a where a.lead_id = x.id
                  and a.user_id is not null and (x.nguoi is null or a.user_id = x.nguoi)
                  and a.type in ('goi', 'note', 'cham_soc', 'doi_trang_thai', 'len_don', 'tai_mua')
                  and a.created_at >= x.ve_luc)
        or exists (select 1 from conversations c join conversation_messages m on m.conversation_id = c.id
                  where c.lead_id = x.id and m.tu_khach = false and m.gui_luc >= x.ve_luc)
      ) as da_cham
      from x
    )`;

  type Dong = {
    id: number;
    name: string;
    phone: string;
    product: string | null;
    ve_luc: string;
    da_cham: boolean;
    page: string | null;
    phu_trach: string | null;
  };
  const [ds, dem] = await Promise.all([
    db.execute<Dong>(sql`${goc}
      select y.id, y.name, y.phone, y.product, y.ve_luc, y.da_cham,
             coalesce(y.source_meta->>'page_ten', y.source_meta->>'page_name') as page, u.display_name as phu_trach
      from y left join users u on u.id = y.nguoi
      order by y.da_cham, y.ve_luc desc limit ${GIOI_HAN}`),
    db.execute<{ n: number; chua: number }>(sql`${goc}
      select count(*)::int as n, count(*) filter (where not y.da_cham)::int as chua from y`),
  ]);
  return {
    homNay: ds.rows.map((r) => {
      const ve = new Date(r.ve_luc);
      return {
        leadId: Number(r.id),
        ten: r.name,
        sdt: r.phone,
        nhanLuc: ve.toISOString(),
        treNgay: soNgayTre(ve, bayGio),
        nguoiPhuTrach: r.phu_trach,
        daCham: Boolean(r.da_cham),
        nguon: r.page,
        sanPham: r.product,
      };
    }),
    homNayTong: Number(dem.rows[0]?.n ?? 0),
    homNayChuaCham: Number(dem.rows[0]?.chua ?? 0),
  };
}
