import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { DonWeb } from "@/lib/web-ket-noi";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { docGhiChuDonWeb, docLienHe, type LienHeDonWeb } from "@/lib/don-web-thuan";

// ════════════════════════════════════════════════════════════════════════════
// ĐƠN WEBSITE (15/10/2026 — chủ: "kéo cho tôi phần đơn website ra 1 tab riêng và hiển thị hết các
// đơn website đổ về"). Đơn từ huongchatkids.vn về CRM qua webhook web-don (lib/web-ket-noi-db.ts):
// mỗi đơn = một hồ sơ khách `source_meta.tu_web`, mã HCK… ở `web_ma`. Chi tiết đơn: `web_don`
// (đơn từ 15/10/2026) hoặc dòng nhật ký "🌐 …" (đơn cũ hơn). Đơn Nhanh của khách lên SAU lúc đặt
// web = kết quả xử lý (trạng thái Nhanh).
// ════════════════════════════════════════════════════════════════════════════

export type DonNhanhCuaWeb = { id: number; ma: string; trangThai: string; maTt: number | null; tien: number; luc: string; webLeadId: number | null; /** Phần upsale trong `tien` (16/11/2026). */ upsale: number; /** Đơn web đơn này gộp (0115). */ webLeadIds: number[] | null };

export type DongDonWeb = {
  leadId: number;
  /** Hồ sơ khách để mở (một SĐT một hồ sơ: đơn web của khách cũ là dòng phụ trỏ về hồ sơ chính). */
  hoSoId: number;
  ma: string;
  maDoiTac: string | null;
  /** Đơn đã hủy trong CRM (tab Đơn website), null nếu chưa. */
  huy: { luc: string; ten: string | null; lyDo: string } | null;
  /** Kết quả gọi gần nhất (KNM / Thuê bao / Xác nhận — 12/11/2026), null = chưa ghi. */
  lienHe: LienHeDonWeb | null;
  loai: string;
  luc: string;
  ten: string;
  sdt: string;
  diaChi: string | null;
  tong: number;
  chiTiet: DonWeb | null;
  ghiChu: string | null;
  trangThaiKhach: string;
  phuTrach: string | null;
  donNhanh: DonNhanhCuaWeb[];
};

function docHuy(v: unknown): DongDonWeb["huy"] {
  if (!v || typeof v !== "object") return null;
  const h = v as Record<string, unknown>;
  return { luc: String(h.luc ?? ""), ten: typeof h.ten === "string" ? h.ten : null, lyDo: String(h.lyDo ?? "") };
}

export async function dsDonWeb(projectId: number, opts: { q?: string; doiTac?: string; tu?: Date; den?: Date } = {}): Promise<DongDonWeb[]> {
  const q = (opts.q ?? "").trim();
  const tim = q.length >= 2
    ? sql`and (l.phone ilike ${`%${q}%`} or l.name ilike ${`%${q}%`} or l.source_meta->>'web_ma' ilike ${`%${q}%`})`
    : sql``;
  const locDoiTac = opts.doiTac ? sql`and l.ma_doi_tac = ${opts.doiTac}` : sql``;
  const locKy =
    opts.tu && opts.den ? sql`and l.created_at >= ${opts.tu.toISOString()}::timestamptz and l.created_at <= ${opts.den.toISOString()}::timestamptz` : sql``;
  // Có kỳ thì lấy đủ để số thống kê không bị cắt; danh sách thường chỉ cần 500 đơn mới nhất.
  const gioiHan = opts.tu ? 5000 : 500;
  const r = await db.execute<{
    id: number;
    ma_doi_tac: string | null;
    ho_so: number;
    name: string;
    phone: string;
    address: string | null;
    status: string;
    meta: Record<string, unknown>;
    created_at: string;
    phu_trach: string | null;
    ghi_chu: string | null;
    don: DonNhanhCuaWeb[] | null;
  }>(sql`
    select l.id, l.ma_doi_tac, p.id as ho_so, l.name, l.phone, l.address, p.status::text as status, l.source_meta as meta, l.created_at,
           coalesce(ur.display_name, ua.display_name) as phu_trach,
           (select a.content from lead_activities a where a.lead_id = l.id and a.type = 'note' and a.content like '🌐%'
             order by a.created_at limit 1) as ghi_chu,
           (select jsonb_agg(jsonb_build_object('id', s.id, 'ma', s.nhanh_order_id, 'trangThai', s.status::text,
                     'maTt', s.nhanh_trang_thai, 'tien', ${tienHangDonSql("s")}, 'luc', s.created_at, 'webLeadId', s.web_lead_id, 'upsale', coalesce(s.tien_upsale, 0), 'webLeadIds', s.web_lead_ids) order by s.created_at)
              from shipping_orders s
              -- Hai nhánh (đo 10/11/2026: gộp bằng OR thì Postgres bỏ chỉ mục SĐT, 25ms → 3,4s): đơn cùng SĐT lên sau lúc đặt web
              -- + đơn CRM đã ghi đúng đơn web này (web_lead_id, migration 0112 — kể cả khi sale sửa SĐT lúc lên đơn).
              where s.id in (
                select s2.id from shipping_orders s2 join leads o on o.id = s2.lead_id
                where o.project_id = l.project_id and s2.is_mock = false and s2.nhanh_order_id is not null
                  and right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)
                  and s2.created_at >= l.created_at - interval '1 hour'
                union
                select s3.id from shipping_orders s3 where s3.web_lead_id = l.id and s3.is_mock = false and s3.nhanh_order_id is not null
                union
                -- Đơn gộp đã khai đơn web này (0115, chỉ mục GIN).
                select s4.id from shipping_orders s4 where s4.web_lead_ids @> array[l.id] and s4.is_mock = false and s4.nhanh_order_id is not null)) as don
    from leads l
    join leads p on p.id = coalesce(l.gop_vao, l.id)
    left join users ua on ua.id = p.assigned_to
    left join users ur on ur.id = p.resale_user_id
    where l.project_id = ${projectId} and l.source_meta->>'tu_web' = 'true' and l.source_meta->'web_xoa' is null ${tim} ${locDoiTac} ${locKy}
    order by l.created_at desc
    limit ${gioiHan}`);
  return r.rows.map((x) => {
    const m = x.meta ?? {};
    const ma = String(m.web_ma ?? "");
    const loai = String(m.web_loai ?? "quick");
    const luc = new Date(String(m.web_luc || x.created_at)).toISOString();
    // Đơn cũ (trước 15/10/2026) chưa có web_don → đọc ngược dòng nhật ký "🌐 …".
    const chiTiet =
      (m.web_don as DonWeb | undefined) ??
      (x.ghi_chu ? docGhiChuDonWeb(x.ghi_chu, { ma, loai, luc, ten: x.name, sdt: x.phone, diaChi: x.address ?? "" }) : null);
    return {
      leadId: Number(x.id),
      hoSoId: Number(x.ho_so),
      ma,
      maDoiTac: x.ma_doi_tac,
      huy: docHuy(m.web_huy),
      lienHe: docLienHe(m.web_lien_he),
      loai,
      luc,
      ten: x.name,
      sdt: x.phone,
      diaChi: x.address,
      tong: Number(m.web_tong ?? 0) || 0,
      chiTiet,
      ghiChu: x.ghi_chu,
      trangThaiKhach: x.status,
      phuTrach: x.phu_trach,
      donNhanh: (x.don ?? []).map((d) => ({ ...d, id: Number(d.id), tien: Number(d.tien) || 0, maTt: d.maTt == null ? null : Number(d.maTt), webLeadId: d.webLeadId == null ? null : Number(d.webLeadId), upsale: Math.min(Number(d.upsale) || 0, Number(d.tien) || 0), webLeadIds: Array.isArray(d.webLeadIds) ? d.webLeadIds.map(Number) : null })),
    };
  });
}

/** Mọi mã đối tác từng có đơn trong job, kể cả ngoài kỳ đang xem, để chọn lọc. */
export async function dsMaDoiTac(projectId: number): Promise<string[]> {
  const r = await db.execute<{ ma: string }>(sql`
    select distinct ma_doi_tac as ma from leads
    where project_id = ${projectId} and ma_doi_tac is not null and source_meta->'web_xoa' is null
    order by 1`);
  return r.rows.map((x) => x.ma);
}
