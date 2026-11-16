import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dsDonWeb } from "@/lib/don-web";
import { ghepDonNhanh } from "@/lib/don-web-thuan";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { TRANG_THAI_DON } from "@/lib/bao-cao-tong-the";
import { dongDonUpsale, type DongDonUpsale } from "@/lib/upsale-thuan";
import type { DonWeb } from "@/lib/web-ket-noi";

// ════════════════════════════════════════════════════════════════════════════
// TAB UPSALE WEBSITE (16/11/2026 — chủ: "hiển thị đầy đủ thông tin đơn web upsale, sản phẩm sau khi upsale, số tiền chênh lệch để
// kế toán đối chiếu được đơn web gốc và đơn sau khi upsale đi trên Nhanh, tách bạch doanh thu giữa 2 nguồn. Admin tự gán doanh thu
// upsale đó cho nhân viên CSKH, Resale"). Một nguồn cho trang /upsale-web và file Excel.
//   · Kỳ = ngày khách ĐẶT trên web. Ghép bằng ghepDonNhanh: đơn gộp đã khai (web_lead_ids) trước, rồi theo SĐT.
//   · MỘT DÒNG = MỘT ĐƠN NHANH; đơn gộp nhiều đơn web (khách đặt 2 lần, sale gộp — ca chị Lê Thị Thuỷ 15/11/2026) hiện đủ các đơn web.
//   · Chênh lệch = tiền hàng đơn Nhanh − Σ tiền hàng các đơn web (sau giảm, không gồm ship).
//   · Upsale = shipping_orders.tien_upsale (sale đánh dấu dòng, hoặc admin gán tay); phần web = tiền hàng Nhanh − upsale.
//   · Đơn thừa = đơn Nhanh khác của cùng khách, lên trong 3 ngày sau đơn web, còn hiệu lực mà không ghép đơn web nào → nghi trùng.
// ════════════════════════════════════════════════════════════════════════════

export type WebTrongDong = {
  leadId: number;
  hoSoId: number;
  ma: string;
  luc: string;
  ten: string;
  sdt: string;
  maDoiTac: string | null;
  sanPham: { ten: string; sl: number; gia: number }[];
  /** Tiền hàng khách đặt (tạm tính − giảm); null = đơn cũ không có chi tiết. */
  tienHang: number | null;
  tong: number;
};

export type DongUpsaleWeb = {
  webs: WebTrongDong[];
  /** Σ tiền hàng các đơn web (đơn thiếu chi tiết tính 0 — xem `thieuChiTiet`). */
  tienHangWeb: number;
  thieuChiTiet: boolean;
  don: {
    id: number;
    ma: string;
    trangThai: string;
    tenTrangThai: string;
    luc: string;
    nguoiLen: string | null;
    tienHang: number;
    dong: DongDonUpsale[];
    /** Đơn đã khai gộp (web_lead_ids) — không phải ghép đoán theo SĐT. */
    daKhaiGop: boolean;
  };
  chenh: number | null;
  upsale: number;
  nguoiUpsaleId: number | null;
  nguoiUpsale: string | null;
  ganTay: { boi: string | null; luc: string } | null;
  huyHoan: boolean;
  /** Đơn Nhanh khác của khách còn chạy mà không ghép đơn web nào — nghi giao trùng. */
  donThua: { id: number; ma: string; tenTrangThai: string; tien: number }[];
  /** Đơn web của khách (cùng SĐT, trong kỳ) để admin chọn ghép. */
  ungVien: { leadId: number; ma: string; luc: string; tienHang: number | null; daGhepVaoDonKhac: string | null }[];
};

const so9 = (s: string) => s.replace(/\D/g, "").slice(-9);
const tienHangCua = (ct: DonWeb | null) =>
  ct && (ct.sanPham.length || ct.tamTinh) ? Math.max(0, (ct.tamTinh || ct.sanPham.reduce((t, p) => t + p.gia * p.sl, 0)) - (ct.giam || 0)) : null;
const tenTt = (st: string, ma: number | null) => tenTrangThaiNhanh(ma) ?? TRANG_THAI_DON[st] ?? st;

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
    gop: number[] | null;
    rq: unknown;
    rs: unknown;
  }>(sql`
    select s.id, s.nhanh_order_id as ma, s.status::text as status, s.nhanh_trang_thai as ma_tt, s.created_at as luc,
           ul.display_name as nguoi_len, (${tienHangDonSql("s")})::bigint::text as tien,
           s.tien_upsale::text as up, s.upsale_by as up_by, uu.display_name as up_ten,
           s.upsale_gan_boi as gan_boi, ug.display_name as gan_ten, s.upsale_gan_luc as gan_luc, s.web_lead_ids as gop,
           s.raw_request as rq, s.raw_response as rs
    from shipping_orders s
    left join users ul on ul.id = s.created_by
    left join users uu on uu.id = s.upsale_by
    left join users ug on ug.id = s.upsale_gan_boi
    where s.id = any(${sql.raw(`'{${ids.join(",")}}'::int[]`)})`);
  const theoId = new Map(r.rows.map((x) => [Number(x.id), x]));

  // Gom các đơn web theo đơn Nhanh được ghép.
  const nhom = new Map<number, number[]>();
  for (const [i, n] of ghep) nhom.set(n.id, [...(nhom.get(n.id) ?? []), i]);
  const daGhep = new Set(ids);
  const maDonCua = new Map<number, string>();
  for (const [i, n] of ghep) maDonCua.set(ds[i].leadId, `#${n.ma}`);
  const hopLe = ds.map((d, i) => ({ d, i })).filter(({ d }) => d.loai !== "callback" && !d.huy);

  const ra: DongUpsaleWeb[] = [];
  for (const [donId, cacI] of nhom) {
    const x = theoId.get(donId);
    if (!x) continue;
    const webs = cacI
      .map((i) => ds[i])
      .sort((a, b) => a.luc.localeCompare(b.luc))
      .map((d) => ({ leadId: d.leadId, hoSoId: d.hoSoId, ma: d.ma, luc: d.luc, ten: d.ten, sdt: d.sdt, maDoiTac: d.maDoiTac, sanPham: d.chiTiet?.sanPham ?? [], tienHang: tienHangCua(d.chiTiet), tong: d.tong }));
    const tienHangWeb = webs.reduce((t, w) => t + (w.tienHang ?? 0), 0);
    const thieuChiTiet = webs.some((w) => w.tienHang == null);
    const tienHang = Number(x.tien) || 0;
    const upsale = Math.min(Number(x.up) || 0, Math.max(0, tienHang));
    const sdts = new Set(webs.map((w) => so9(w.sdt)));
    const lucDau = Date.parse(webs[0].luc);
    const donThua = new Map<number, DongUpsaleWeb["donThua"][number]>();
    for (const i of cacI)
      for (const n of ds[i].donNhanh)
        if (!daGhep.has(n.id) && n.trangThai !== "huy" && n.trangThai !== "tra_hang" && Date.parse(n.luc) - lucDau < 3 * 86_400_000)
          donThua.set(n.id, { id: n.id, ma: n.ma, tenTrangThai: tenTt(n.trangThai, n.maTt), tien: n.tien });
    ra.push({
      webs,
      tienHangWeb,
      thieuChiTiet,
      don: {
        id: donId,
        ma: x.ma,
        trangThai: x.status,
        tenTrangThai: tenTt(x.status, x.ma_tt == null ? null : Number(x.ma_tt)),
        luc: new Date(x.luc).toISOString(),
        nguoiLen: x.nguoi_len,
        tienHang,
        dong: dongDonUpsale(x.rq, x.rs),
        daKhaiGop: (x.gop?.length ?? 0) > 0,
      },
      chenh: thieuChiTiet && tienHangWeb === 0 ? null : tienHang - tienHangWeb,
      upsale,
      nguoiUpsaleId: upsale > 0 && x.up_by != null ? Number(x.up_by) : null,
      nguoiUpsale: upsale > 0 ? x.up_ten : null,
      ganTay: x.gan_boi != null && x.gan_luc ? { boi: x.gan_ten, luc: new Date(x.gan_luc).toISOString() } : null,
      huyHoan: x.status === "huy" || x.status === "tra_hang",
      donThua: [...donThua.values()],
      ungVien: hopLe
        .filter(({ d }) => sdts.has(so9(d.sdt)))
        .sort((a, b) => a.d.luc.localeCompare(b.d.luc))
        .map(({ d }) => {
          const khac = maDonCua.get(d.leadId);
          return { leadId: d.leadId, ma: d.ma, luc: d.luc, tienHang: tienHangCua(d.chiTiet), daGhepVaoDonKhac: khac && khac !== `#${x.ma}` ? khac : null };
        }),
    });
  }
  return ra.sort((a, b) => b.webs[0].luc.localeCompare(a.webs[0].luc));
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
