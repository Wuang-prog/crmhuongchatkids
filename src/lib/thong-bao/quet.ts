import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { pancakeTinhTrang } from "@/lib/pancake";
import { laLoiKhoaPage, loiKeoPage } from "@/lib/hop-thu-pancake";
import {
  ngayGioVn,
  tbChiaKhach,
  tbDonHoan,
  tbDonSapHoan,
  VIEC_DON_SAP_HOAN,
  tbHenGoi,
  tbTinMoi,
  tbTinMoiGop,
  tbTuVcTon,
  tbKhachCho,
  tbKhachChoGop,
  type NoiDungThongBao,
} from "@/lib/thong-bao/noi-dung";
import { demDonTuVcTon, SO_NGAY_TU_VC } from "@/lib/don-tu-van-chuyen";
import { canBanTinHomNay, danhDauDaBao, taoBanTin } from "@/lib/simi-goi-y";
import { thongBaoSang } from "@/lib/simi-goi-y-thuan";
import { dsKhachDangCho } from "@/lib/khach-dang-cho";
import {
  canBaoCaoTuan,
  danhDauBaoCao,
  jobCanBaoCaoSang,
  nguoiNhanBaoCaoSang,
  taoBaoCaoSang,
  taoBaoCaoTuan,
} from "@/lib/simi-bao-cao";
import { thongBaoSangBaoCao, thongBaoTuan, type DuLieuSang, type DuLieuTuan } from "@/lib/simi-bao-cao-thuan";
import { tuanCua, tuanTruoc } from "@/lib/bang-diem-tuan-thuan";
import { capNhatChoLenDon, danhDauDaBao as danhDauDaBaoCld, luotCanBao, phatHienChoLenDon } from "@/lib/cho-len-don";
import { PHUT_BAO_NGUOI, PHUT_BAO_QL, tbChoLenDon, tbChoLenDonGop } from "@/lib/cho-len-don-thuan";

/**
 * QUÉT & GỬI THÔNG BÁO (28/09/2026) — cron mỗi phút (/api/cron/thong-bao). Mỗi loại một
 * MỐC ở `thong_bao_moc`: quét (mốc, bây giờ] rồi dời mốc — không sót, không lặp. Cron
 * chết lâu thì chỉ bù tối đa 30 phút (đừng dội thông báo cũ hàng giờ trước).
 *
 * Quét thay vì gắn vào từng chỗ ghi dữ liệu: tin Pancake về bằng webhook LẪN cron kéo,
 * chia khách ở nhiều màn (hàng chờ, chăm sóc, hộp thư), đơn Nhanh đổi trạng thái ở webhook
 * lẫn cron — một chỗ quét bắt đủ mọi đường, và GỘP được (chia 133 khách = 1 thông báo).
 */

const BU_TOI_DA_MS = 30 * 60_000;

async function docMoc(khoa: string, bayGio: Date): Promise<Date> {
  const r = await db.execute<{ luc: string }>(
    sql`select luc from thong_bao_moc where khoa = ${khoa}`,
  );
  const luc = r.rows[0] ? new Date(r.rows[0].luc) : new Date(bayGio.getTime() - 60_000);
  return new Date(Math.max(luc.getTime(), bayGio.getTime() - BU_TOI_DA_MS));
}

async function datMoc(khoa: string, luc: Date) {
  await db.execute(sql`
    insert into thong_bao_moc (khoa, luc) values (${khoa}, ${luc})
    on conflict (khoa) do update set luc = excluded.luc`);
}

/** Đánh dấu đã gửi; trả về những khoá CHƯA từng gửi (được phép gửi). */
async function danhDauMoi(khoa: string[]): Promise<Set<string>> {
  if (khoa.length === 0) return new Set();
  const ra = new Set<string>();
  for (let i = 0; i < khoa.length; i += 500) {
    const lo = khoa.slice(i, i + 500);
    const r = await db.execute<{ khoa: string }>(sql`
      insert into thong_bao_da_gui (khoa)
      select unnest(array[${sql.join(
        lo.map((k) => sql`${k}`),
        sql`, `,
      )}]::text[])
      on conflict do nothing returning khoa`);
    for (const x of r.rows) ra.add(x.khoa);
  }
  return ra;
}

/** Người vào được hộp thư page: admin, QL, CSKH page, resale khai nguồn riêng CSKH. */
// 01/10/2026: MỌI resale vào hộp thư → nhận thông báo tin page như đội page.
const SQL_DOI_PAGE = sql`(u.role in ('cskh', 'sale_page', 'resale')
  or (u.role = 'resale' and exists (
        select 1 from nhanh_nguon_nhan_su n
        where n.user_id = u.id
          and (n.traffic_source_id = 9 or lower(btrim(n.traffic_source)) = 'cskh'))))`;

/**
 * SỐ ĐỎ TRÊN BIỂU TƯỢNG APP (như Zalo) — số hội thoại đang chờ người này trả lời: hội
 * thoại mình phụ trách có tin cuối từ khách, cộng (đội Page) hội thoại CHƯA ai phụ trách
 * có tin cuối từ khách trong các job mình tham gia. Chỉ mục `conversations_dang_cho_idx`.
 */
export async function demChoTraLoi(userIds: number[]): Promise<Map<number, number>> {
  const ra = new Map<number, number>();
  if (userIds.length === 0) return ra;
  const r = await db.execute<{ id: number; so: number }>(sql`
    select u.id,
      (select count(*)::int from conversations c
        where c.tin_cuoi_tu_khach and c.spam_luc is null and c.assigned_to = u.id)
      + case when ${SQL_DOI_PAGE} then
          (select count(*)::int from conversations c
            where c.tin_cuoi_tu_khach and c.spam_luc is null and c.assigned_to is null
              and c.tin_cuoi_at > now() - interval '7 days'
              and c.project_id in (select pm.project_id from project_members pm where pm.user_id = u.id))
        else 0 end as so
    from users u
    where u.id in (${sql.join(
      userIds.map((i) => sql`${i}`),
      sql`, `,
    )})`);
  for (const x of r.rows) ra.set(x.id, Number(x.so));
  return ra;
}

// ── 1. TIN NHẮN MỚI ─────────────────────────────────────────────────────────────────
/**
 * Hội thoại có TIN CUỐI TỪ KHÁCH trong khoảng quét. Người nhận: người đang phụ trách hội
 * thoại (nếu vào được hộp thư — đội TLsale thì không); chưa ai phụ trách → cả đội Page của
 * job (CSKH page + người khai nguồn riêng CSKH). Mỗi người tối đa 3 thông báo / lượt,
 * nhiều hơn thì gộp một.
 *
 * Chống trùng theo TỪNG TIN (`tin:<hội thoại>:<giờ tin>`) — có 3 đường cùng gọi (cron mỗi
 * phút, ngay sau lượt kéo Pancake, webhook Pancake) mà khách chỉ nhận 1 thông báo / tin.
 */
async function quetTinMoi(tuMoc: Date, den: Date) {
  // `tin_cuoi_at` là GIỜ KHÁCH GỬI trên Pancake, không phải giờ tin về CRM — lượt kéo 2
  // phút/lần ghi tin 17:40 vào lúc 17:41:30, khi mốc đã qua 17:41. Quét lùi 10 phút; khoá
  // chống trùng từng tin lo phần lặp.
  const tu = new Date(tuMoc.getTime() - 10 * 60_000);
  const r = await db.execute<{
    id: number;
    project_id: number;
    khach_ten: string | null;
    tin_cuoi: string | null;
    tin_cuoi_at: string;
    so_tin: number | null;
    page: string | null;
    nhieu_page: boolean;
    nguoi_nhan: number[] | null;
    la_zalo: boolean;
  }>(sql`
    with doi_zalo as (
      -- Zalo OA (02/12/2026, lib/quyen-zalo-oa.ts): chỉ người admin cho xem (thành viên job) + admin.
      select pm.project_id, u.id as user_id
      from users u join project_members pm on pm.user_id = u.id
      where u.active and u.xem_zalo_oa and u.role not in ('ke_toan', 'kho')
      union
      select p.id, u.id from users u cross join projects p where u.active and u.role = 'admin'
    ),
    duoc_zalo as (
      select u.id from users u
      where u.active and (u.role = 'admin' or (u.xem_zalo_oa and u.role not in ('ke_toan', 'kho')))
    ),
    doi_page as (
      select pm.project_id, u.id as user_id
      from users u
      join project_members pm on pm.user_id = u.id
      where u.active and ${SQL_DOI_PAGE}
    ),
    duoc_vao as (
      select u.id from users u
      where u.active and (u.role in ('admin', 'ql') or ${SQL_DOI_PAGE})
    )
    select c.id, c.project_id, c.khach_ten, c.tin_cuoi, c.tin_cuoi_at,
           c.so_tin_chua_doc as so_tin, ca.ten as page,
           (select count(*) from channel_accounts x
             where x.project_id = c.project_id and x.active) > 1 as nhieu_page,
           coalesce(ca.kenh::text = 'zalo_oa', false) as la_zalo,
           case
             when ca.kenh::text = 'zalo_oa' and c.assigned_to is not null then
               (select array_agg(d.id) from duoc_zalo d where d.id = c.assigned_to)
             when ca.kenh::text = 'zalo_oa' then
               (select array_agg(z.user_id) from doi_zalo z where z.project_id = c.project_id)
             when c.assigned_to is not null then
               (select array_agg(d.id) from duoc_vao d where d.id = c.assigned_to)
             else
               (select array_agg(p.user_id) from doi_page p where p.project_id = c.project_id)
           end as nguoi_nhan
    from conversations c
    left join channel_accounts ca on ca.id = c.channel_account_id
    where c.tin_cuoi_at > ${tu} and c.tin_cuoi_at <= ${den}
      and c.tin_cuoi_tu_khach = true and c.spam_luc is null
    order by c.tin_cuoi_at desc
    limit 1000`);

  const khoa = (h: (typeof r.rows)[number]) => `tin:${h.id}:${new Date(h.tin_cuoi_at).getTime()}`;
  const moi = await danhDauMoi(r.rows.map(khoa));
  const hs = r.rows.filter((h) => moi.has(khoa(h)));

  const theoNguoi = new Map<number, typeof hs>();
  for (const h of hs)
    for (const uid of h.nguoi_nhan ?? []) theoNguoi.set(uid, [...(theoNguoi.get(uid) ?? []), h]);
  const dem = await demChoTraLoi([...theoNguoi.keys()]);
  const ds: { userId: number; noiDung: NoiDungThongBao }[] = [];
  for (const [userId, cua] of theoNguoi) {
    const soChuaDoc = dem.get(userId);
    if (cua.length > 3) ds.push({ userId, noiDung: { ...tbTinMoiGop(cua.length), soChuaDoc } });
    else
      for (const h of cua)
        ds.push({
          userId,
          noiDung: {
            ...tbTinMoi({
              id: h.id,
              khachTen: h.khach_ten,
              tinCuoi: h.tin_cuoi,
              page: h.nhieu_page ? h.page : null,
              soTin: h.so_tin,
              zalo: h.la_zalo,
            }),
            soChuaDoc,
          },
        });
  }
  return guiThongBao(ds, "tin_moi");
}

/**
 * GỬI TIN MỚI NGAY (28/09/2026 — chủ: "nhận thông báo giống Mess và Zalo"): gọi ngay sau
 * lượt kéo Pancake và khi webhook Pancake báo tin, không chờ cron phút sau. Dùng chung mốc
 * `tin_moi` + khoá chống trùng từng tin nên gọi chồng nhau cũng không gửi 2 lần.
 */
export async function guiTinMoiNgay(bayGio = new Date()): Promise<number> {
  const tu = await docMoc("tin_moi", bayGio);
  const so = await quetTinMoi(tu, bayGio);
  await datMoc("tin_moi", bayGio);
  return so;
}

// ── 2. ĐƯỢC CHIA KHÁCH ──────────────────────────────────────────────────────────────
/** Nhật ký `chia` (gọi) / `giao_resale` (chăm) trong khoảng quét, gộp theo người nhận.
 *  Tự nhận về mình thì không báo. */
async function quetChiaKhach(tu: Date, den: Date) {
  const r = await db.execute<{
    loai: "chia" | "giao_resale";
    nguoi: number;
    lead_id: number;
    ten: string | null;
  }>(sql`
    select distinct on (a.type, l.id)
           a.type::text as loai,
           case when a.type = 'chia' then l.assigned_to else l.resale_user_id end as nguoi,
           l.id as lead_id, l.name as ten
    from lead_activities a
    join leads l on l.id = a.lead_id
    where a.type in ('chia', 'giao_resale')
      and a.created_at > ${tu} and a.created_at <= ${den}
      and coalesce(l.wholesale, false) = false
      and (case when a.type = 'chia' then l.assigned_to else l.resale_user_id end) is not null
      and (case when a.type = 'chia' then l.assigned_to else l.resale_user_id end)
          is distinct from a.user_id
    order by a.type, l.id, a.created_at desc`);
  const nhom = new Map<string, { userId: number; loai: "goi" | "cham"; ds: { leadId: number; ten: string | null }[] }>();
  for (const x of r.rows) {
    const loai = x.loai === "chia" ? "goi" : "cham";
    const k = `${x.nguoi}:${loai}`;
    const g = nhom.get(k) ?? { userId: x.nguoi, loai, ds: [] };
    g.ds.push({ leadId: x.lead_id, ten: x.ten });
    nhom.set(k, g);
  }
  return guiThongBao(
    [...nhom.values()].map((g) => ({ userId: g.userId, noiDung: tbChiaKhach(g.loai, g.ds) })),
    "chia_khach",
  );
}

// ── 3. HẸN GỌI LẠI / HẸN CHĂM TỚI GIỜ ───────────────────────────────────────────────
async function quetHenGoi(tu: Date, den: Date) {
  const r = await db.execute<{ loai: "goi" | "cham"; nguoi: number; lead_id: number; ten: string | null; luc: string }>(sql`
    select 'goi' as loai, l.assigned_to as nguoi, l.id as lead_id, l.name as ten, l.hen_lai_at as luc
    from leads l
    where l.hen_lai_at > ${tu} and l.hen_lai_at <= ${den}
      and l.status in ('hen_lai', 'dang_goi') and l.assigned_to is not null
    union all
    select 'cham', l.resale_user_id, l.id, l.name, l.resale_next_at
    from leads l
    where l.resale_next_at > ${tu} and l.resale_next_at <= ${den}
      and l.resale_user_id is not null`);
  const moi = await danhDauMoi(r.rows.map((x) => `hen:${x.loai}:${x.lead_id}:${new Date(x.luc).getTime()}`));
  return guiThongBao(
    r.rows
      .filter((x) => moi.has(`hen:${x.loai}:${x.lead_id}:${new Date(x.luc).getTime()}`))
      .map((x) => ({ userId: x.nguoi, noiDung: tbHenGoi(x.loai, { leadId: x.lead_id, ten: x.ten }) })),
    "hen_goi",
  );
}

// ── 4. ĐƠN BỊ HUỶ / HOÀN ────────────────────────────────────────────────────────────
/**
 * Đơn không có mốc "đổi trạng thái lúc nào" → quét đơn huỷ/hoàn 45 ngày gần nhất, gửi
 * những đơn CHƯA gửi (khoá `don:<id>:<trạng thái>`). Lần chạy ĐẦU chỉ đánh dấu, không gửi
 * (không dội hàng trăm đơn hoàn cũ). Người nhận: người bấm lên đơn từ CRM, không thì người
 * mang tên NV Nhanh trên đơn (bảng nhân sự).
 */
async function quetDonHoan(lanDau: boolean) {
  const r = await db.execute<{
    id: number;
    status: "huy" | "tra_hang";
    lead_id: number | null;
    ten: string | null;
    ma: string | null;
    nguoi: number | null;
  }>(sql`
    select s.id, s.status::text as status, s.lead_id, l.name as ten, s.nhanh_order_id::text as ma,
           coalesce(s.created_by, (
             select ns.user_id from nhan_su_ban_hang ns
             where ns.user_id is not null and ns.project_id = s.project_id
               and exists (
                 select 1 from unnest(ns.ten_nhanh) t
                 where lower(regexp_replace(btrim(t), '[[:space:]]+', ' ', 'g'))
                     = lower(regexp_replace(btrim(coalesce(s.raw_response->'info'->>'saleName', '')), '[[:space:]]+', ' ', 'g')))
             limit 1)) as nguoi
    from shipping_orders s
    left join leads l on l.id = s.lead_id
    where s.status::text in ('huy', 'tra_hang')
      -- Mã Nhanh còn cứu được (61/71/74/58) do quetDonSapHoan báo; ở đây chỉ báo khi đã kết thúc.
      and (s.nhanh_trang_thai is null or s.nhanh_trang_thai not in (${sql.raw(MA_SAP_HOAN.join(","))}))
      and s.is_mock = false
      and s.created_at > now() - interval '45 days'`);
  const moi = await danhDauMoi(r.rows.map((x) => `don:${x.id}:${x.status}`));
  if (lanDau) return 0;
  return guiThongBao(
    r.rows
      .filter((x) => x.nguoi != null && moi.has(`don:${x.id}:${x.status}`))
      .map((x) => ({
        userId: x.nguoi!,
        noiDung: tbDonHoan({ leadId: x.lead_id, ten: x.ten, maDon: x.ma, trangThai: x.status }),
      })),
    "don_hoan",
  );
}

// ── 4b. ĐƠN SẮP HOÀN / HUỶ (01/12/2026) ─────────────────────────────────────────────
/**
 * Đơn Nhanh đứng ở mã còn cứu được (VIEC_DON_SAP_HOAN: 57 chờ khách xác nhận · 58 hãng huỷ · 61 giao thất bại ·
 * 71 đang chuyển hoàn · 74 xác nhận hoàn) → báo NGAY lượt cron sau khi CRM cập nhật trạng thái (webhook Nhanh /
 * cron sync-order-status), mỗi đơn × mã một lần (71 và 74 tính chung một lần). Người nhận: người lên đơn (CRM / tên
 * NV Nhanh) + người đang chăm (resale_user_id) + người giữ số gọi (assigned_to); không ai → QL job. Lần đầu chỉ đánh dấu.
 */
const MA_SAP_HOAN = Object.keys(VIEC_DON_SAP_HOAN).map(Number);
async function quetDonSapHoan(lanDau: boolean) {
  const r = await db.execute<{ id: number; ma: number; lead_id: number | null; ten: string | null; so: string | null; nguoi: number[] | null }>(sql`
    with d as (
      select s.id, s.project_id, s.nhanh_trang_thai as ma, s.lead_id, l.name as ten, s.nhanh_order_id::text as so,
             l.resale_user_id, l.assigned_to,
             coalesce(s.created_by, (
               select ns.user_id from nhan_su_ban_hang ns
               where ns.user_id is not null and ns.project_id = s.project_id
                 and exists (
                   select 1 from unnest(ns.ten_nhanh) t
                   where lower(regexp_replace(btrim(t), '[[:space:]]+', ' ', 'g'))
                       = lower(regexp_replace(btrim(coalesce(s.raw_response->'info'->>'saleName', '')), '[[:space:]]+', ' ', 'g')))
               limit 1)) as nguoi_len
      from shipping_orders s left join leads l on l.id = s.lead_id
      where s.nhanh_trang_thai in (${sql.raw(MA_SAP_HOAN.join(","))})
        and s.is_mock = false and s.created_at > now() - interval '45 days'
    )
    select d.id, d.ma, d.lead_id, d.ten, d.so,
      coalesce(
        (select array_agg(distinct u.id) from users u where u.active and u.id in (d.nguoi_len, d.resale_user_id, d.assigned_to)),
        (select array_agg(u.id) from users u join project_members pm on pm.user_id = u.id and pm.project_id = d.project_id
          where u.active and u.role = 'ql')) as nguoi
    from d`);
  const khoa = (x: { id: number; ma: number }) => `donsap:${x.id}:${Number(x.ma) === 74 ? 71 : Number(x.ma)}`;
  const moi = await danhDauMoi(r.rows.map(khoa));
  if (lanDau) return 0;
  return guiThongBao(
    r.rows
      .filter((x) => moi.has(khoa(x)))
      .flatMap((x) =>
        (x.nguoi ?? []).map((u) => ({
          userId: Number(u),
          noiDung: tbDonSapHoan({ leadId: x.lead_id, ten: x.ten, maDon: x.so, ma: Number(x.ma) }),
        })),
      ),
    "don_hoan",
  );
}

// ── 5. BẢN TIN SÁNG CỦA SIMI (01/12/2026 — thay "việc chăm hôm nay" + "khách hạng cần chăm") ─────────
/**
 * 8h sáng (bù tới 11h): mỗi người (admin, QL, đội bán) × job một bản tin "Tăng doanh thu cùng SIMI"
 * (lib/simi-goi-y.ts) — việc hôm nay + khách nên chăm + lời nhắn SIMI — rồi báo đẩy. Mỗi lượt cron
 * (mỗi phút) làm tối đa SIMI_MOI_LUOT người vì mỗi bản tin có một lần gọi AI. Tôn trọng công tắc
 * "viec_hom_nay" ở trang Thông báo. Không tiền, không SĐT, không tên khách trên màn hình khoá.
 */
const SIMI_MOI_LUOT = 3;
// Đo 01/12: một bản tin 15–30s (truy vấn + AI) mà cron gọi route với `curl -m 55` → route có thể còn
// chạy khi lượt sau tới. Một tiến trình Node duy nhất nên cờ trong bộ nhớ đủ chặn hai lượt chồng nhau
// (chồng = gọi AI 2 lần, báo 2 lần cho cùng người). Dừng nhận người mới sau 40s.
let simiDangChay = false;
/** Lúc một việc AI của SIMI vừa xong trong lượt cron — việc AI sau đợi lượt sau (một lượt ≤ 55s). */
let simiAiLuc = 0;
const simiConBan = () => simiDangChay || Date.now() - simiAiLuc < 45_000;
async function quetSimiSang(bayGio: Date) {
  const { gio } = ngayGioVn(bayGio);
  if (gio < 8 || gio >= 11 || simiConBan()) return 0;
  simiDangChay = true;
  const batDau = Date.now();
  let n = 0;
  try {
    const can = await canBanTinHomNay(SIMI_MOI_LUOT);
    for (const c of can) {
      if (Date.now() - batDau > 40_000) break;
      const { banTin } = await taoBanTin(c.user, c.projectId);
      const nd = thongBaoSang(c.user.displayName, banTin.viec, banTin.goiY.length, c.soJob > 1 ? c.job : undefined);
      await danhDauDaBao(c.user.id, c.projectId);
      n += await guiThongBao([{ userId: c.user.id, noiDung: { ...nd, tag: `simi-sang-${c.projectId}` } }], "viec_hom_nay");
    }
  } finally {
    simiDangChay = false;
    if (n > 0) simiAiLuc = Date.now();
  }
  return n;
}

// ── SIMI TỰ CHẠY THEO LỊCH (agent giai đoạn 3, 01/12/2026, lib/simi-bao-cao.ts) ─────────────
/**
 * Báo cáo sáng: 7:00–10:59 giờ VN, mỗi lượt 1 job (một lần gọi AI ~10s), báo chủ + QL của job.
 * Dùng chung cờ simiDangChay với bản tin sáng để mỗi phút cron chỉ một việc AI chạy (curl -m 55).
 */
async function quetSimiBaoCaoSang(bayGio: Date) {
  const { ngay, gio } = ngayGioVn(bayGio);
  if (gio < 7 || gio >= 11 || simiConBan()) return 0;
  simiDangChay = true;
  let n = 0;
  try {
    const homQua = new Date(Date.parse(`${ngay}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const [job] = await jobCanBaoCaoSang(homQua, 1);
    if (!job) return 0;
    const { bc, moi } = await taoBaoCaoSang(job.projectId, homQua);
    if (moi) simiAiLuc = Date.now();
    await danhDauBaoCao(bc.id);
    const nhan = await nguoiNhanBaoCaoSang(job.projectId);
    const nd = thongBaoSangBaoCao(bc.duLieu as DuLieuSang, bc.batThuong, job.ten);
    n = await guiThongBao(nhan.map((userId) => ({ userId, noiDung: { ...nd, tag: `simi-bc-${job.projectId}` } })), "viec_hom_nay");
  } finally {
    simiDangChay = false;
    if (n > 0) simiAiLuc = Date.now();
  }
  return n;
}

/** Người không có dòng nào trong bảng điểm tuần (vd chưa nối bảng nhân sự) — khỏi hỏi lại mỗi phút. */
const khongCoBangDiem = new Map<string, Set<string>>();

/** Tổng kết tuần: THỨ HAI 9:00–11:59 giờ VN, tối đa 3 người / lượt, cho tuần T2–CN vừa qua. */
async function quetSimiTuan(bayGio: Date) {
  const { ngay, gio } = ngayGioVn(bayGio);
  if (new Date(`${ngay}T00:00:00Z`).getUTCDay() !== 1 || gio < 9 || gio >= 12 || simiConBan()) return 0;
  simiDangChay = true;
  const batDau = Date.now();
  let n = 0;
  try {
    const tu = tuanTruoc(tuanCua(ngay).tu);
    const boQua = khongCoBangDiem.get(tu) ?? new Set<string>();
    khongCoBangDiem.clear();
    khongCoBangDiem.set(tu, boQua);
    for (const c of await canBaoCaoTuan(tu, SIMI_MOI_LUOT, boQua)) {
      if (Date.now() - batDau > 40_000) break;
      const kq = await taoBaoCaoTuan(c.user, c.projectId, tu);
      if (!kq) {
        boQua.add(`${c.user.id}:${c.projectId}`);
        continue;
      }
      await danhDauBaoCao(kq.bc.id);
      n += await guiThongBao(
        [{ userId: c.user.id, noiDung: { ...thongBaoTuan(kq.bc.duLieu as DuLieuTuan), tag: `simi-tuan-${c.projectId}` } }],
        "viec_hom_nay",
      );
    }
  } finally {
    simiDangChay = false;
    if (n > 0) simiAiLuc = Date.now();
  }
  return n;
}

// ── 7. ĐƠN TỰ VẬN CHUYỂN TỒN (25/11/2026 — chủ: "cảnh báo mỗi sáng nếu còn đơn tồn") ─────────
/**
 * 8 giờ sáng (bù tới 11h), 1 lần/ngày: còn đơn hãng Tự Vận Chuyển đứng ở Đã đóng gói / Đang chuyển quá
 * SO_NGAY_TU_VC ngày → báo admin + kho / QL là thành viên job có đơn. Không tôn trọng công tắc từng loại
 * (như báo page hỏng) — đây là việc vận hành bắt buộc.
 */
async function quetTuVcTon(bayGio: Date) {
  const { ngay, gio } = ngayGioVn(bayGio);
  if (gio < 8 || gio >= 11) return 0;
  const moi = await danhDauMoi([`tu-vc:${ngay}`]);
  if (!moi.has(`tu-vc:${ngay}`)) return 0;
  const dem = (await demDonTuVcTon(SO_NGAY_TU_VC)).filter((d) => d.n > 0);
  if (dem.length === 0) return 0;
  const nguoi = await db.execute<{ id: number; role: string; jobs: number[] | null }>(sql`
    select u.id, u.role::text as role, array_remove(array_agg(pm.project_id), null) as jobs
    from users u left join project_members pm on pm.user_id = u.id
    where u.active and u.role in ('admin', 'kho', 'ql')
    group by u.id, u.role
    having u.role = 'admin' or count(pm.project_id) > 0`);
  const ds: { userId: number; noiDung: NoiDungThongBao }[] = [];
  for (const u of nguoi.rows) {
    const cua = u.role === "admin" ? dem : dem.filter((d) => (u.jobs ?? []).map(Number).includes(d.projectId));
    if (cua.length) ds.push({ userId: Number(u.id), noiDung: tbTuVcTon(cua, SO_NGAY_TU_VC) });
  }
  return guiThongBao(ds, null);
}

// ── KHÁCH ĐANG CHỜ TRẢ LỜI (01/12/2026, lib/khach-dang-cho.ts) ─────────────────────
/**
 * Mỗi phút, 7:00–22:59 giờ VN, mọi job. Mỗi LƯỢT CHỜ (khoá theo hội thoại + giờ tin cuối) báo tối đa
 * một lần cho mỗi mức:
 *  · chưa ai nhận ≥ 5 phút → đội page của job + QL job;
 *  · có người phụ trách (tài khoản CRM) ≥ 15 phút → chính người đó;
 *  · ≥ 30 phút (bất kể ai) → QL job + admin.
 * Một người nhận > 3 khách trong một lượt → gộp một tin. Dùng công tắc "Khách nhắn tin mới".
 * Chỉ xét khách chờ ≤ 6 giờ (tin tối hôm trước không réo cả buổi sáng).
 */
async function quetKhachCho(bayGio: Date) {
  const { gio } = ngayGioVn(bayGio);
  if (gio < 7 || gio >= 23) return 0;
  const jobs = await db.execute<{ id: number }>(sql`
    select distinct project_id as id from channel_accounts where active`);
  const nhan = new Map<number, NoiDungThongBao[]>();
  const them = (uid: number, nd: NoiDungThongBao) => nhan.set(uid, [...(nhan.get(uid) ?? []), nd]);
  for (const j of jobs.rows) {
    const pid = Number(j.id);
    const ds = await dsKhachDangCho(pid, { tuPhut: 5, toiDaGio: 6, gioiHan: 200 });
    if (ds.length === 0) continue;
    const moc = (h: (typeof ds)[number]) => new Date(h.tinCuoiAt).getTime();
    const khoa = ds.flatMap((h) => [
      h.chuaAiNhan ? `cho-nhan:${h.id}:${moc(h)}` : null,
      !h.chuaAiNhan && h.chuUid != null && h.phutCho >= 15 ? `cho15:${h.id}:${moc(h)}` : null,
      h.phutCho >= 30 ? `cho30:${h.id}:${moc(h)}` : null,
    ]).filter((k): k is string => k != null);
    const moi = await danhDauMoi(khoa);
    const nguoi = await db.execute<{ id: number; ql: boolean }>(sql`
      select u.id, (u.role in ('admin', 'ql')) as ql from users u
      where u.active and (u.role = 'admin' or exists (
        select 1 from project_members pm where pm.user_id = u.id and pm.project_id = ${pid}
          and (u.role = 'ql' or ${SQL_DOI_PAGE})))`);
    const doiPage = nguoi.rows.filter((u) => !u.ql).map((u) => Number(u.id));
    const quanLy = nguoi.rows.filter((u) => u.ql).map((u) => Number(u.id));
    const qlJob = (
      await db.execute<{ id: number }>(sql`
        select u.id from users u join project_members pm on pm.user_id = u.id and pm.project_id = ${pid}
        where u.active and u.role = 'ql'`)
    ).rows.map((u) => Number(u.id));
    for (const h of ds) {
      if (moi.has(`cho-nhan:${h.id}:${moc(h)}`)) for (const uid of [...doiPage, ...qlJob]) them(uid, tbKhachCho(h, "chua_nhan"));
      if (moi.has(`cho15:${h.id}:${moc(h)}`) && h.chuUid != null) them(h.chuUid, tbKhachCho(h, "cho_lau"));
      if (moi.has(`cho30:${h.id}:${moc(h)}`)) for (const uid of quanLy) them(uid, tbKhachCho(h, "qua_30"));
    }
  }
  const ds: { userId: number; noiDung: NoiDungThongBao }[] = [];
  for (const [userId, cua] of nhan) {
    if (cua.length > 3) ds.push({ userId, noiDung: tbKhachChoGop(cua.length) });
    else for (const noiDung of cua) ds.push({ userId, noiDung });
  }
  return guiThongBao(ds, "tin_moi");
}

// ── KHÁCH ĐÃ CHỐT MÀ CHƯA LÊN ĐƠN (04/12/2026, lib/cho-len-don.ts) ─────────────────
/**
 * Mỗi phút: dò tin chốt mới + cập nhật lượt đã có đơn (mọi giờ). Báo 7:00–22:59:
 *  · chờ ≥ 5 phút → người phụ trách (không có tài khoản / chưa rõ → QL job);
 *  · chờ ≥ 30 phút → QL job + admin.
 * Một người > 3 lượt trong một lần quét → gộp. Loại null = KHÔNG tắt được (việc bắt buộc, như Thưởng).
 */
async function quetChoLenDon(bayGio: Date) {
  const moi = await phatHienChoLenDon();
  const cn = await capNhatChoLenDon();
  const { gio } = ngayGioVn(bayGio);
  if (gio < 7 || gio >= 23) return moi + cn.daLen;
  const [muc5, muc30] = await Promise.all([luotCanBao("nguoi", PHUT_BAO_NGUOI), luotCanBao("ql", PHUT_BAO_QL)]);
  if (muc5.length === 0 && muc30.length === 0) return moi + cn.daLen;
  const nguoiDung = await db.execute<{ id: number; role: string; jobs: number[] | null }>(sql`
    select u.id, u.role::text as role, array_agg(pm.project_id) filter (where pm.project_id is not null) as jobs
    from users u left join project_members pm on pm.user_id = u.id
    where u.active and (u.role in ('admin', 'ql') or u.id in (select nguoi_uid from cho_len_don where trang_thai = 'cho' and nguoi_uid is not null))
    group by u.id, u.role`);
  const conLam = new Map(nguoiDung.rows.map((u) => [Number(u.id), u]));
  const qlJob = (pid: number) =>
    nguoiDung.rows.filter((u) => u.role === "ql" && (u.jobs ?? []).map(Number).includes(pid)).map((u) => Number(u.id));
  const admin = nguoiDung.rows.filter((u) => u.role === "admin").map((u) => Number(u.id));
  const nhan = new Map<number, NoiDungThongBao[]>();
  const them = (uid: number, nd: NoiDungThongBao) => nhan.set(uid, [...(nhan.get(uid) ?? []), nd]);
  for (const h of muc5) {
    const ai = h.nguoiUid != null && conLam.has(h.nguoiUid) ? [h.nguoiUid] : qlJob(h.projectId);
    for (const uid of ai) them(uid, h.nguoiUid != null && ai[0] === h.nguoiUid ? tbChoLenDon("nguoi", h) : tbChoLenDon("ql", h));
  }
  for (const h of muc30) for (const uid of new Set([...qlJob(h.projectId), ...admin])) them(uid, tbChoLenDon("ql", h));
  const ds: { userId: number; noiDung: NoiDungThongBao }[] = [];
  for (const [userId, cua] of nhan) {
    if (cua.length > 3) ds.push({ userId, noiDung: tbChoLenDonGop(cua.length) });
    else for (const noiDung of cua) ds.push({ userId, noiDung });
  }
  await danhDauDaBaoCld(muc5.map((h) => h.id), "nguoi");
  await danhDauDaBaoCld(muc30.map((h) => h.id), "ql");
  return guiThongBao(ds, null);
}

// ── 6. PAGE NGỪNG ĐỒNG BỘ (báo admin + QL của job) ─────────────────────────────────
/**
 * Sự cố 28/09: Pancake làm mới khoá page Kids 15:08, CRM im lặng 2 tiếng — không ai biết
 * tin khách không về. Page Pancake quá 15 phút chưa kéo được → báo admin + QL của job,
 * mỗi page tối đa 1 lần / ngày. Pancake đang lỗi PHÍA HỌ (bị hạn) thì không báo — CRM tự
 * thử lại, nối lại page không giúp gì.
 */
async function quetPageHong(bayGio: Date) {
  if (pancakeTinhTrang().biHan) return 0;
  const r = await db.execute<{ id: number; ten: string; project_id: number; synced_at: string | null }>(sql`
    select id, ten, project_id, synced_at from channel_accounts
    where active and nha_cung_cap = 'pancake'
      and (synced_at is null or synced_at < now() - interval '15 minutes')`);
  if (r.rows.length === 0) return 0;
  const { ngay } = ngayGioVn(bayGio);
  const moi = await danhDauMoi(r.rows.map((p) => `page-hong:${p.id}:${ngay}`));
  const ds: { userId: number; noiDung: NoiDungThongBao }[] = [];
  for (const p of r.rows) {
    if (!moi.has(`page-hong:${p.id}:${ngay}`)) continue;
    const nguoi = await db.execute<{ id: number }>(sql`
      select u.id from users u
      where u.active and (u.role = 'admin'
        or (u.role = 'ql' and exists (select 1 from project_members pm
                                      where pm.user_id = u.id and pm.project_id = ${p.project_id})))`);
    const loi = loiKeoPage.get(p.id);
    const tu = p.synced_at
      ? new Date(p.synced_at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })
      : "?";
    for (const u of nguoi.rows)
      ds.push({
        userId: u.id,
        noiDung: {
          tieuDe: `🚨 Page ${p.ten} ngừng nhận tin nhắn`,
          noiDung: loi && laLoiKhoaPage(loi.loi)
            ? `Từ ${tu}: khoá kết nối Pancake đã hỏng. Vào Kênh chat để nối lại.`
            : `Từ ${tu} chưa kéo được tin. Vào Kênh chat để kiểm tra.`,
          url: "/settings/channels",
          tag: `page-hong-${p.id}`,
        },
      });
  }
  return guiThongBao(ds, null);
}

export async function quetThongBao(bayGio = new Date()) {
  const kq: Record<string, number | string> = {};
  const chay = async (ten: string, f: () => Promise<number>) => {
    try {
      kq[ten] = await f();
    } catch (e) {
      kq[ten] = `loi: ${(e as Error).message?.slice(0, 160)}`;
      console.error(`[thong-bao] ${ten}`, e);
    }
  };
  const moc = async (khoa: string, f: (tu: Date, den: Date) => Promise<number>) => {
    const tu = await docMoc(khoa, bayGio);
    await chay(khoa, () => f(tu, bayGio));
    await datMoc(khoa, bayGio);
  };
  await moc("tin_moi", quetTinMoi);
  await moc("chia_khach", quetChiaKhach);
  await moc("hen_goi", quetHenGoi);
  const daCoMocDon = (
    await db.execute(sql`select 1 from thong_bao_moc where khoa = 'don_hoan'`)
  ).rows.length > 0;
  await chay("don_hoan", () => quetDonHoan(!daCoMocDon));
  await datMoc("don_hoan", bayGio);
  const daCoMocSap = (await db.execute(sql`select 1 from thong_bao_moc where khoa = 'don_sap_hoan'`)).rows.length > 0;
  await chay("don_sap_hoan", () => quetDonSapHoan(!daCoMocSap));
  await datMoc("don_sap_hoan", bayGio);
  await chay("page_hong", () => quetPageHong(bayGio));
  await chay("tu_vc_ton", () => quetTuVcTon(bayGio));
  await chay("khach_cho", () => quetKhachCho(bayGio));
  await chay("cho_len_don", () => quetChoLenDon(bayGio));
  await chay("simi_bao_cao", () => quetSimiBaoCaoSang(bayGio));
  await chay("simi_sang", () => quetSimiSang(bayGio));
  await chay("simi_tuan", () => quetSimiTuan(bayGio));
  // Dọn khoá chống trùng cũ (> 60 ngày).
  await db.execute(sql`delete from thong_bao_da_gui where luc < now() - interval '60 days'`);
  return kq;
}
