import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { Ky } from "@/lib/ky-loc";
import { kyTruocCua } from "@/lib/bao-cao-nhan-xet";
import { docGiaVonPhanTram, kyThanhNgay } from "@/lib/chi-phi";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { phanBoChiPhiDonSan, type DongChiPhi, type DonSanChiPhi } from "@/lib/chi-phi-don-san";

// ════════════════════════════════════════════════════════════════════════════
// SỐ LIỆU DOANH THU SÀN (Shopee) — 05/10/2026, xem lib/don-san.ts.
// CÙNG LUẬT doanh thu đơn CRM/Nhanh: tiền hàng các đơn TẠO trong kỳ, trừ huỷ/hoàn.
// "Thành công" = đã giao. Phí sàn / thực nhận chỉ tính đơn không huỷ/hoàn.
// ════════════════════════════════════════════════════════════════════════════

export type TongSan = {
  soDon: number;
  doanhThu: number;
  thanhCong: number;
  tienThanhCong: number;
  dangXuLy: number;
  huyHoan: number;
  tienHuyHoan: number;
  phiSan: number;
  thucNhan: number;
  soLuong: number;
};

const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const HUY = sql`('huy', 'tra_hang')`;

export async function tongDoanhThuSan(projectId: number, from: Date, to: Date): Promise<TongSan> {
  const r = await db.execute<Record<string, string | number | null>>(sql`
    select count(*) filter (where trang_thai not in ${HUY})::int as so_don,
           coalesce(sum(tien_hang) filter (where trang_thai not in ${HUY}), 0) as doanh_thu,
           count(*) filter (where trang_thai = 'da_giao')::int as thanh_cong,
           coalesce(sum(tien_hang) filter (where trang_thai = 'da_giao'), 0) as tien_thanh_cong,
           count(*) filter (where trang_thai in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao'))::int as dang,
           count(*) filter (where trang_thai in ${HUY})::int as huy_hoan,
           coalesce(sum(tien_hang) filter (where trang_thai in ${HUY}), 0) as tien_huy,
           coalesce(sum(phi_san) filter (where trang_thai not in ${HUY}), 0) as phi_san,
           coalesce(sum(thuc_nhan) filter (where trang_thai not in ${HUY}), 0) as thuc_nhan,
           coalesce(sum(so_luong) filter (where trang_thai not in ${HUY}), 0) as so_luong
    from don_san
    where project_id = ${projectId} and tao_luc >= ${from.toISOString()}::timestamptz and tao_luc <= ${to.toISOString()}::timestamptz`);
  const x = r.rows[0] ?? {};
  return {
    soDon: so(x.so_don),
    doanhThu: so(x.doanh_thu),
    thanhCong: so(x.thanh_cong),
    tienThanhCong: so(x.tien_thanh_cong),
    dangXuLy: so(x.dang),
    huyHoan: so(x.huy_hoan),
    tienHuyHoan: so(x.tien_huy),
    phiSan: so(x.phi_san),
    thucNhan: so(x.thuc_nhan),
    soLuong: so(x.so_luong),
  };
}

/** Doanh thu đơn sàn theo NGÀY VN (khoá YYYY-MM-DD) — biểu đồ 30 ngày trên Dashboard. */
export async function doanhThuSanTheoNgay(projectId: number, from: Date, to: Date): Promise<Map<string, number>> {
  const r = await db.execute<{ ngay: string; tien: string | null }>(sql`
    select to_char(tao_luc at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as ngay, sum(tien_hang) as tien
    from don_san
    where project_id = ${projectId} and tao_luc >= ${from.toISOString()}::timestamptz and tao_luc <= ${to.toISOString()}::timestamptz
      and trang_thai not in ${HUY}
    group by 1`);
  return new Map(r.rows.map((x) => [x.ngay, so(x.tien)]));
}

/** Job có đơn sàn nào chưa (ẩn khối Shopee ở job không bán sàn). */
export async function coDonSan(projectId: number): Promise<boolean> {
  const r = await db.execute<{ c: boolean }>(sql`select exists (select 1 from don_san where project_id = ${projectId}) as c`);
  return Boolean(r.rows[0]?.c);
}

export type MocSan = { khoa: string; nhan: string; soDon: number; doanhThu: number };
export type SpSan = { ten: string; ma: string | null; sl: number; tien: number; soDon: number };
export type ShopSan = { shopId: string; soDon: number; doanhThu: number };

export type BaoCaoSan = {
  ky: Ky;
  kyTruoc: Ky;
  tong: TongSan;
  tongTruoc: TongSan;
  theoMoc: MocSan[];
  sanPham: SpSan[];
  shop: ShopSan[];
  capNhatLuc: string | null;
};

export async function baoCaoSan(projectId: number, ky: Ky): Promise<BaoCaoSan> {
  const kyTruoc = kyTruocCua(ky);
  const tu = ky.from.toISOString();
  const den = ky.to.toISOString();
  const dang = ky.kieu === "nam" ? "YYYY-MM" : "YYYY-MM-DD";
  const trongKy = sql`project_id = ${projectId} and tao_luc >= ${tu}::timestamptz and tao_luc <= ${den}::timestamptz and trang_thai not in ${HUY}`;
  const [tong, tongTruoc, mocR, spR, shopR, capR] = await Promise.all([
    tongDoanhThuSan(projectId, ky.from, ky.to),
    tongDoanhThuSan(projectId, kyTruoc.from, kyTruoc.to),
    db.execute<{ moc: string; so_don: number; doanh_thu: string }>(sql`
      select to_char(tao_luc at time zone 'Asia/Ho_Chi_Minh', ${dang}) as moc, count(*)::int as so_don, sum(tien_hang) as doanh_thu
      from don_san where ${trongKy} group by 1`),
    db.execute<{ ten: string; ma: string | null; sl: string; tien: string; so_don: number }>(sql`
      select p->>'ten' as ten, max(p->>'ma') as ma, sum((p->>'sl')::numeric) as sl, sum((p->>'tien')::numeric) as tien,
             count(distinct d.id)::int as so_don
      from don_san d, jsonb_array_elements(d.san_pham) p
      where ${trongKy}
      group by 1 order by 4 desc, 3 desc limit 30`),
    db.execute<{ shop_id: string | null; so_don: number; doanh_thu: string }>(sql`
      select shop_id, count(*)::int as so_don, sum(tien_hang) as doanh_thu
      from don_san where ${trongKy} group by 1 order by 3 desc`),
    db.execute<{ luc: string | null }>(sql`select max(updated_at) as luc from don_san where project_id = ${projectId}`),
  ]);
  const m = new Map(mocR.rows.map((x) => [x.moc, { soDon: so(x.so_don), doanhThu: so(x.doanh_thu) }]));
  const theoMoc: MocSan[] = [];
  if (ky.kieu === "nam") {
    for (let i = 1; i <= 12; i++) {
      const khoa = `${ky.giaTri}-${String(i).padStart(2, "0")}`;
      theoMoc.push({ khoa, nhan: `Tháng ${i}`, ...(m.get(khoa) ?? { soDon: 0, doanhThu: 0 }) });
    }
  } else {
    for (let t = ky.from.getTime(); t <= ky.to.getTime(); t += 86_400_000) {
      const khoa = new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
      theoMoc.push({ khoa, nhan: `${khoa.slice(8)}/${khoa.slice(5, 7)}`, ...(m.get(khoa) ?? { soDon: 0, doanhThu: 0 }) });
    }
  }
  return {
    ky,
    kyTruoc,
    tong,
    tongTruoc,
    theoMoc,
    sanPham: spR.rows.map((x) => ({ ten: x.ten, ma: x.ma, sl: so(x.sl), tien: so(x.tien), soDon: so(x.so_don) })),
    shop: shopR.rows.map((x) => ({ shopId: x.shop_id ?? "—", soDon: so(x.so_don), doanhThu: so(x.doanh_thu) })),
    capNhatLuc: capR.rows[0]?.luc ? new Date(capR.rows[0].luc).toISOString() : null,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// CHI PHÍ TỪNG ĐƠN SHOPEE (22/10/2026 — chủ: "thiếu phần chi phí ads của shopee (hiện tất cả các chi
// phí cho 1 đơn hàng)"). Ads Shopee = sổ chi phí loại `ads_shopee` trong kỳ (nhập tay — Nhanh không
// có), phân bổ theo tiền hàng (lib/chi-phi-don-san.ts). Giá vốn = SL × prices.avgCost của danh mục
// cửa hàng Nhanh của job.
// ────────────────────────────────────────────────────────────────────────────

export type DonSanChiTiet = DongChiPhi<
  DonSanChiPhi & { id: number; maNhanh: string; maSan: string | null; luc: string; trangThai: string; trangThaiNhanh: number | null; soLuong: number }
>;

export type ChiPhiSanKy = {
  adsKy: number;
  /** % giá vốn job đã khai (Marketing · chi phí) — có thì giá vốn = tiền hàng × %, không thì giá vốn Nhanh. */
  giaVonPhanTram: number | null;
  tongGiaVon: number;
  tongLoiNhuan: number;
  soThieuGiaVon: number;
  dong: DonSanChiTiet[];
};

export async function chiPhiDonSanKy(projectId: number, ky: Ky): Promise<ChiPhiSanKy> {
  const { tu, den } = kyThanhNgay(ky.from, ky.to);
  const [khoa, giaVonPhanTram] = await Promise.all([khoaCuaHang(projectId), docGiaVonPhanTram(projectId)]);
  const [adsR, donR, gvR] = await Promise.all([
    db.execute<{ s: string | null }>(sql`
      select sum(so_tien) as s from chi_phi where project_id = ${projectId} and loai = 'ads_shopee' and ngay >= ${tu} and ngay <= ${den}`),
    db.execute<{
      id: number;
      nhanh_order_id: string;
      ma_san: string | null;
      tao_luc: string;
      trang_thai: string;
      trang_thai_nhanh: number | null;
      tien_hang: string;
      phi_san: string;
      thuc_nhan: string;
      so_luong: number;
      san_pham: { id: string | null; sl: number }[];
    }>(sql`
      select id, nhanh_order_id, ma_san, tao_luc, trang_thai, trang_thai_nhanh, tien_hang, phi_san, thuc_nhan, so_luong, san_pham
      from don_san
      where project_id = ${projectId} and tao_luc >= ${ky.from.toISOString()}::timestamptz and tao_luc <= ${ky.to.toISOString()}::timestamptz
        and trang_thai not in ${HUY}
      order by tao_luc desc`),
    khoa == null
      ? Promise.resolve({ rows: [] as { id: number; gv: string | null; sua: string | null; bq: string | null; tu: string | null }[] })
      : db.execute<{ id: number; gv: string | null; sua: string | null; bq: string | null; tu: string | null }>(sql`
          select p.nhanh_id as id, g.gia_von::text as sua, bq.gia::text as bq,
                 (bq.tu::timestamp at time zone 'Asia/Ho_Chi_Minh') as tu,
                 coalesce(g.gia_von::text, nullif(p.raw->'prices'->>'avgCost', '0'), nullif(p.raw->'prices'->>'import', '0')) as gv
          from nhanh_products p
          -- Giá vốn admin sửa tay (30/10/2026, migration 0092) thắng giá Nhanh — cùng số với tab Kho.
          left join gia_von_sua g on g.business_id = p.business_id and g.nhanh_id = p.nhanh_id
          -- Giá vốn bình quân (05/11/2026): sửa tay → bình quân (đơn từ ngày bắt đầu) → giá Nhanh.
          left join kho_gia_von_bq bq on bq.khoa = p.business_id and bq.nhanh_id = p.nhanh_id
          where p.business_id = ${khoa}`),
  ]);
  const giaVon = new Map(gvR.rows.map((x) => [String(x.id), so(x.gv)]));
  const binhQuan = new Map(gvR.rows.filter((x) => x.bq && !x.sua && x.tu).map((x) => [String(x.id), { gia: so(x.bq), tu: new Date(x.tu as string).getTime() }]));
  const adsKy = so(adsR.rows[0]?.s);
  const dong = phanBoChiPhiDonSan(
    donR.rows.map((d) => {
      let gv = 0;
      let thieu = false;
      // Nhanh không lưu giá nhập đáng tin (nhiều mã giá vốn ≈ giá bán) → % đã khai thắng, như Dashboard.
      if (giaVonPhanTram != null) gv = (so(d.tien_hang) * giaVonPhanTram) / 100;
      else for (const p of d.san_pham ?? []) {
        const bq = p.id ? binhQuan.get(String(p.id)) : undefined;
        const g = bq && new Date(d.tao_luc).getTime() >= bq.tu ? bq.gia : p.id ? (giaVon.get(String(p.id)) ?? 0) : 0;
        if (!g) thieu = true;
        gv += g * so(p.sl);
      }
      return {
        id: Number(d.id),
        maNhanh: String(d.nhanh_order_id),
        maSan: d.ma_san,
        luc: new Date(d.tao_luc).toISOString(),
        trangThai: d.trang_thai,
        trangThaiNhanh: d.trang_thai_nhanh == null ? null : Number(d.trang_thai_nhanh),
        soLuong: so(d.so_luong),
        tienHang: so(d.tien_hang),
        phiSan: so(d.phi_san),
        thucNhan: so(d.thuc_nhan),
        giaVon: Math.round(gv),
        thieuGiaVon: thieu,
      };
    }),
    adsKy,
  );
  return {
    adsKy,
    giaVonPhanTram,
    tongGiaVon: dong.reduce((t, d) => t + d.giaVon, 0),
    tongLoiNhuan: dong.reduce((t, d) => t + d.loiNhuan, 0),
    soThieuGiaVon: dong.filter((d) => d.thieuGiaVon).length,
    dong,
  };
}
