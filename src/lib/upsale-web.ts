import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dsDonWeb } from "@/lib/don-web";
import { ghepDonNhanh } from "@/lib/don-web-thuan";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { TRANG_THAI_DON } from "@/lib/bao-cao-tong-the";
import { dongDonUpsale, type DongDonUpsale } from "@/lib/upsale-thuan";

// ════════════════════════════════════════════════════════════════════════════
// TAB UPSALE WEBSITE (16/11/2026 — chủ: "hiển thị đầy đủ thông tin đơn web upsale, sản phẩm sau khi upsale, số tiền chênh lệch để
// kế toán đối chiếu được đơn web gốc và đơn sau khi upsale đi trên Nhanh, tách bạch doanh thu giữa 2 nguồn. Admin tự gán doanh thu
// upsale đó cho nhân viên CSKH, Resale"). Một nguồn cho trang /upsale-web và file Excel.
//   · Kỳ = ngày khách ĐẶT trên web (như Doanh thu CTV). Mỗi đơn web ghép MỘT đơn Nhanh (ghepDonNhanh — đơn sớm nhất cùng SĐT sau lúc đặt).
//   · Chênh lệch = tiền hàng đơn Nhanh − tiền hàng khách đặt web (đều sau giảm, không gồm ship).
//   · Upsale = shipping_orders.tien_upsale (sale đánh dấu dòng, hoặc admin gán tay); phần web = tiền hàng Nhanh − upsale.
// ════════════════════════════════════════════════════════════════════════════

export type DongUpsaleWeb = {
  web: { leadId: number; hoSoId: number; ma: string; luc: string; ten: string; sdt: string; maDoiTac: string | null; sanPham: { ten: string; sl: number; gia: number }[]; tienHang: number | null; tong: number };
  don: {
    id: number;
    ma: string;
    trangThai: string;
    tenTrangThai: string;
    luc: string;
    nguoiLen: string | null;
    tienHang: number;
    dong: DongDonUpsale[];
  };
  /** Tiền hàng Nhanh − tiền hàng web; null khi đơn web cũ không có chi tiết. */
  chenh: number | null;
  upsale: number;
  nguoiUpsaleId: number | null;
  nguoiUpsale: string | null;
  ganTay: { boi: string | null; luc: string } | null;
  /** Đơn huỷ / hoàn — không tính doanh thu nguồn nào. */
  huyHoan: boolean;
};

export async function baoCaoUpsaleWeb(projectId: number, tu: Date, den: Date): Promise<DongUpsaleWeb[]> {
  const ds = await dsDonWeb(projectId, { tu, den });
  const ghep = ghepDonNhanh(ds);
  const ids = [...new Set([...ghep.values()].map((d) => d.id))];
  if (ids.length === 0) return [];
  const r = await db.execute<{
    id: number;
    ma: string;
    status: string;
    ma_tt: number | null;
    luc: string;
    nguoi_len: string | null;
    tien: string;
    up: string | null;
    up_by: number | null;
    up_ten: string | null;
    gan_ten: string | null;
    gan_boi: number | null;
    gan_luc: string | null;
    rq: unknown;
    rs: unknown;
  }>(sql`
    select s.id, s.nhanh_order_id as ma, s.status::text as status, s.nhanh_trang_thai as ma_tt, s.created_at as luc,
           ul.display_name as nguoi_len, (${tienHangDonSql("s")})::bigint::text as tien,
           s.tien_upsale::text as up, s.upsale_by as up_by, uu.display_name as up_ten,
           s.upsale_gan_boi as gan_boi, ug.display_name as gan_ten, s.upsale_gan_luc as gan_luc,
           s.raw_request as rq, s.raw_response as rs
    from shipping_orders s
    left join users ul on ul.id = s.created_by
    left join users uu on uu.id = s.upsale_by
    left join users ug on ug.id = s.upsale_gan_boi
    where s.id = any(${sql.raw(`'{${ids.join(",")}}'::int[]`)})`);
  const theoId = new Map(r.rows.map((x) => [Number(x.id), x]));
  const ra: DongUpsaleWeb[] = [];
  ds.forEach((d, i) => {
    const n = ghep.get(i);
    const x = n ? theoId.get(n.id) : undefined;
    if (!x) return;
    const ct = d.chiTiet;
    const tienHangWeb = ct && (ct.sanPham.length || ct.tamTinh) ? Math.max(0, (ct.tamTinh || ct.sanPham.reduce((t, p) => t + p.gia * p.sl, 0)) - (ct.giam || 0)) : null;
    const tienHang = Number(x.tien) || 0;
    const upsale = Math.min(Number(x.up) || 0, Math.max(0, tienHang));
    ra.push({
      web: { leadId: d.leadId, hoSoId: d.hoSoId, ma: d.ma, luc: d.luc, ten: d.ten, sdt: d.sdt, maDoiTac: d.maDoiTac, sanPham: ct?.sanPham ?? [], tienHang: tienHangWeb, tong: d.tong },
      don: {
        id: Number(x.id),
        ma: x.ma,
        trangThai: x.status,
        tenTrangThai: tenTrangThaiNhanh(x.ma_tt == null ? null : Number(x.ma_tt)) ?? TRANG_THAI_DON[x.status] ?? x.status,
        luc: new Date(x.luc).toISOString(),
        nguoiLen: x.nguoi_len,
        tienHang,
        dong: dongDonUpsale(x.rq, x.rs),
      },
      chenh: tienHangWeb == null ? null : tienHang - tienHangWeb,
      upsale,
      nguoiUpsaleId: upsale > 0 && x.up_by != null ? Number(x.up_by) : null,
      nguoiUpsale: upsale > 0 ? x.up_ten : null,
      ganTay: x.gan_boi != null && x.gan_luc ? { boi: x.gan_ten, luc: new Date(x.gan_luc).toISOString() } : null,
      huyHoan: x.status === "huy" || x.status === "tra_hang",
    });
  });
  return ra.sort((a, b) => b.web.luc.localeCompare(a.web.luc));
}

/** Nhân viên được gán upsale (chủ: "CSKH, Resale") — tài khoản resale + CSKH page đang hoạt động thuộc job. */
export async function nhanVienUpsale(projectId: number): Promise<{ id: number; ten: string; vaiTro: string }[]> {
  const r = await db.execute<{ id: number; ten: string; role: string }>(sql`
    select distinct u.id, u.display_name as ten, u.role::text as role
    from users u join project_members pm on pm.user_id = u.id
    where pm.project_id = ${projectId} and u.active and u.role in ('resale', 'cskh')
    order by u.display_name`);
  return r.rows.map((x) => ({ id: Number(x.id), ten: x.ten, vaiTro: x.role === "cskh" ? "CSKH" : "Resale" }));
}
