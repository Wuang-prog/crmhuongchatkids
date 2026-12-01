import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { s9KhachCuaToi } from "@/lib/khach-cua-toi";
import { tongToiThieuXet, xepNhac, type KetQuaNhac, type NguongNhac } from "@/lib/nhac-cham-hang-thuan";

/**
 * NHẮC CHĂM KHÁCH THEO HẠNG (29/11/2026) — phần đọc CSDL. Luật xếp nhóm ở
 * `nhac-cham-hang-thuan.ts`.
 *
 * Một khách = một SĐT (9 số cuối) trong job — như `tong_mua`. Hồ sơ đại diện = hồ sơ có
 * người chăm (`resale_user_id`), rồi người gọi (`assigned_to`), rồi mới nhất. Người phụ
 * trách = người chăm, không có thì người gọi.
 *  · mua cuối = đơn Nhanh chưa huỷ/hoàn mới nhất hoặc đơn tái mua ghi tay, mọi hồ sơ cùng SĐT
 *  · chăm cuối = nhật ký do NGƯỜI ghi (gọi/ghi chú/chăm/lên đơn/tái mua/đổi trạng thái),
 *    việc chăm D… bấm xong, tin nhân viên nhắn khách trong hộp thư
 * Bỏ khách sỉ + khách đã ẩn.
 */
export type KhachNhac = KetQuaNhac & {
  leadId: number;
  ten: string;
  sdt: string;
  tongMua: number;
  ghiDe: string | null;
  nguoiPhuTrach: number | null;
  tenPhuTrach: string | null;
};

type Dong = {
  lead_id: number;
  ten: string;
  sdt: string;
  tong: string | number;
  ghi_de: string | null;
  phu_trach: number | null;
  ten_phu_trach: string | null;
  mua_cuoi: string | Date | null;
  cham_cuoi: string | Date | null;
};

const ngay = (v: string | Date | null) => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Danh sách khách cần nhắc của MỘT job.
 * `chiCua`: chỉ khách người này phụ trách; `kemChuaAi`: thêm khách chưa ai phụ trách (job chăm chung).
 */
export async function dsKhachNhac(
  projectId: number,
  nguong: NguongNhac,
  opt: { chiCua?: number; kemChuaAi?: boolean } = {},
): Promise<KhachNhac[]> {
  const ds = await layDsHangTv();
  const toiThieu = tongToiThieuXet(ds, nguong.tyLeGan);
  const ghiDeTu = ds.map((h) => sql`when ${h.khoa} then ${h.tu}::bigint`);
  // 01/12/2026: "của tôi" gồm cả khách từng mua đơn của mình / chat page mang thẻ tên mình
  // (lib/khach-cua-toi.ts) — Sale page hầu như không có khách được giao nên trước đây thấy 0.
  const cuaToi = opt.chiCua == null ? null : await s9KhachCuaToi(projectId, opt.chiCua);
  const locNguoi =
    opt.chiCua == null
      ? sql``
      : opt.kemChuaAi
        ? sql`where (d.phu_trach = ${opt.chiCua} or d.phu_trach is null or d.s9 in (${cuaToi}))`
        : sql`where (d.phu_trach = ${opt.chiCua} or d.s9 in (${cuaToi}))`;
  const r = await db.execute<Dong>(sql`
    with hs as (
      select l.id, l.name, l.phone, l.tong_mua, l.hang_tv_ghi_de, l.resale_user_id, l.assigned_to,
             right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) as s9
      from leads l
      where l.project_id = ${projectId} and l.an_luc is null and coalesce(l.wholesale, false) = false
        and l.phone is not null
    ),
    nhom as (
      select s9, max(greatest(coalesce(tong_mua, 0), case hang_tv_ghi_de ${sql.join(ghiDeTu, sql` `)} else 0 end)) as tong_hl
      from hs where length(s9) = 9 group by s9
    ),
    chon as (select s9 from nhom where tong_hl >= ${toiThieu}),
    dai_dien as (
      select distinct on (h.s9) h.s9, h.id as lead_id, h.name as ten, h.phone as sdt,
             coalesce(h.resale_user_id, h.assigned_to) as phu_trach
      from hs h join chon c on c.s9 = h.s9
      order by h.s9, (h.resale_user_id is not null) desc, (h.assigned_to is not null) desc, h.id desc
    ),
    tong as (
      select h.s9, max(coalesce(h.tong_mua, 0)) as tong, max(h.hang_tv_ghi_de) as ghi_de
      from hs h join chon c on c.s9 = h.s9 group by h.s9
    ),
    d as (
      select dd.s9, dd.lead_id, dd.ten, dd.sdt, dd.phu_trach, t.tong, t.ghi_de
      from dai_dien dd join tong t on t.s9 = dd.s9
    ),
    -- (s9, id hồ sơ) phẳng → mỗi nguồn gộp MỘT lần bằng phép nối (đo 29/11: "lead_id = any(mảng)"
    -- trên care_tasks không dùng được chỉ mục, 3,4s; nối gộp còn vài chục ms).
    thanh as (select h.s9, h.id from hs h join chon c on c.s9 = h.s9),
    mua as (
      select s9, max(luc) as luc from (
        select t.s9, o.created_at as luc from thanh t join shipping_orders o on o.lead_id = t.id
          where o.is_mock = false and o.status not in ('huy', 'tra_hang')
        union all
        select t.s9, ro.closed_at from thanh t join resale_orders ro on ro.lead_id = t.id
        union all
        select t.s9, dc.ngay from thanh t join don_mua_cu dc on dc.lead_id = t.id
      ) x group by s9
    ),
    cham as (
      select s9, max(luc) as luc from (
        select t.s9, a.created_at as luc from thanh t join lead_activities a on a.lead_id = t.id
          where a.user_id is not null
            and a.type in ('goi', 'note', 'cham_soc', 'len_don', 'tai_mua', 'doi_trang_thai')
        union all
        select t.s9, ct.done_at from thanh t join care_tasks ct on ct.lead_id = t.id where ct.done_by is not null
        union all
        select t.s9, m.gui_luc from thanh t join conversations c on c.lead_id = t.id
          join conversation_messages m on m.conversation_id = c.id where m.tu_khach = false
      ) x group by s9
    )
    select d.lead_id, d.ten, d.sdt, d.tong, d.ghi_de, d.phu_trach, u.display_name as ten_phu_trach,
      mua.luc as mua_cuoi, cham.luc as cham_cuoi
    from d left join users u on u.id = d.phu_trach
      left join mua on mua.s9 = d.s9
      left join cham on cham.s9 = d.s9
    ${locNguoi}`);
  const bayGio = new Date();
  return r.rows
    .map((x) => {
      const tongMua = Number(x.tong ?? 0);
      const kq = xepNhac({ tongMua, ghiDe: x.ghi_de, muaCuoi: ngay(x.mua_cuoi), chamCuoi: ngay(x.cham_cuoi) }, ds, bayGio, nguong);
      return {
        ...kq,
        leadId: Number(x.lead_id),
        ten: x.ten,
        sdt: x.sdt,
        tongMua,
        ghiDe: x.ghi_de,
        nguoiPhuTrach: x.phu_trach == null ? null : Number(x.phu_trach),
        tenPhuTrach: x.ten_phu_trach,
      };
    })
    .filter((k) => k.lauChuaMua || k.lauChuaCham || k.sapLenHang);
}

/** Đếm theo người phụ trách — cho thông báo buổi sáng (không tiền, không SĐT). */
export function demTheoNguoi(ds: KhachNhac[]): Map<number | null, { mua: number; cham: number; hang: number }> {
  const m = new Map<number | null, { mua: number; cham: number; hang: number }>();
  for (const k of ds) {
    const c = m.get(k.nguoiPhuTrach) ?? { mua: 0, cham: 0, hang: 0 };
    if (k.lauChuaMua) c.mua += 1;
    if (k.lauChuaCham) c.cham += 1;
    if (k.sapLenHang) c.hang += 1;
    m.set(k.nguoiPhuTrach, c);
  }
  return m;
}
