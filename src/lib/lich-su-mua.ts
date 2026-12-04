import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dongSanPhamCuaDon, type DongSanPhamDon } from "@/lib/dong-san-pham-don";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import type { ShippingStatusValue } from "@/lib/shipping-meta";

// ════════════════════════════════════════════════════════════════════════════
// LỊCH SỬ MUA HÀNG CHI TIẾT CỦA MỘT KHÁCH (01/10/2026 — chủ: "việc làm hàng ngày, click
// vào khách chăm bất kì hiện thêm lịch sử mua hàng, trình bày thật tỉ mỉ và dễ nhìn").
//
// "Một khách" = MỌI hồ sơ cùng SĐT (9 số cuối) trong job — cùng phạm vi với `tong_mua` /
// hạng thành viên, nên khách có 2 hồ sơ cũ vẫn thấy đủ lịch sử. Quyền: chỗ gọi đã kiểm
// (người được giao chăm khách, hoặc quản lý job) — đúng luật 29/09 "người chăm thấy toàn
// bộ lịch sử mua để gọi chăm".
// ════════════════════════════════════════════════════════════════════════════

export type DonLichSu = {
  id: number;
  leadId: number;
  ma: string | null;
  /** Lúc lên đơn. */
  luc: string;
  /** Lúc gửi đi / giao (nếu có). */
  guiLuc: string | null;
  trangThai: ShippingStatusValue;
  hang: DongSanPhamDon[];
  /** Tiền hàng sau chiết khấu (cùng cách tính doanh thu). */
  tienHang: number;
  chietKhau: number;
  phiShip: number;
  cod: number;
  nguoiBan: string | null;
  hangVc: string | null;
  vanDon: string | null;
  theoDoi: string | null;
};

export type SanPhamDaMua = { ten: string; soLan: number; soLuong: number; tien: number; lanCuoi: string };

export type LichSuMua = {
  tong: {
    /** Tiền hàng các đơn ĐÃ GIAO. */
    daMua: number;
    soDonGiao: number;
    soDon: number;
    dangXuLy: number;
    huyHoan: number;
    tbDon: number | null;
    donDau: string | null;
    donCuoi: string | null;
    soHoSo: number;
  };
  sanPham: SanPhamDaMua[];
  don: DonLichSu[];
  taiMua: { id: number; luc: string; sanPham: string; tien: number; boi: string | null }[];
};

const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const chuoi = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function docLichSuMua(leadId: number): Promise<LichSuMua | null> {
  const goc = await db.execute<{ project_id: number; duoi: string }>(sql`
    select project_id, right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) as duoi
    from leads where id = ${leadId}`);
  const g = goc.rows[0];
  if (!g) return null;
  // Cùng khách = cùng job + cùng 9 số cuối SĐT (SĐT hỏng → chỉ hồ sơ này).
  const cungKhach =
    g.duoi.length === 9
      ? sql`l.project_id = ${g.project_id} and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${g.duoi}`
      : sql`l.id = ${leadId}`;

  const [donR, tmR, hsR, cuR] = await Promise.all([
    db.execute<{
      id: number;
      lead_id: number;
      ma: string | null;
      luc: string;
      gui_luc: string | null;
      status: ShippingStatusValue;
      raw_request: unknown;
      raw_response: unknown;
      tien_hang: string;
      cod: string | null;
      ship_fee: string | null;
      nguoi_tao: string | null;
    }>(sql`
      select s.id, s.lead_id, s.nhanh_order_id as ma, s.created_at as luc, s.shipped_at as gui_luc,
             s.status, s.raw_request, s.raw_response, ${tienHangDonSql("s")} as tien_hang,
             s.cod_amount as cod, s.ship_fee, u.display_name as nguoi_tao
      from shipping_orders s
      join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where ${cungKhach} and s.is_mock = false and s.nhanh_order_id is not null
      order by s.created_at desc
      limit 100`),
    db.execute<{ id: number; luc: string; san_pham: string | null; tien: string | null; boi: string | null }>(sql`
      select r.id, r.closed_at as luc, r.product as san_pham, r.value as tien, u.display_name as boi
      from resale_orders r
      join leads l on l.id = r.lead_id
      left join users u on u.id = r.resale_user_id
      where ${cungKhach}
      order by r.closed_at desc
      limit 50`),
    db.execute<{ n: number }>(sql`select count(*)::int as n from leads l where ${cungKhach}`),
    // Đơn mua TRƯỚC Nhanh nhập tay (29/11/2026, don_mua_cu) — hiện như đơn đã giao, mã "Đơn cũ".
    db.execute<{ id: number; lead_id: number; ngay: string; san_pham: unknown; giam: string; tong: string; ghi_chu: string | null }>(sql`
      select d.id, d.lead_id, d.ngay, d.san_pham, d.giam, d.tong, d.ghi_chu
      from don_mua_cu d join leads l on l.id = d.lead_id
      where ${cungKhach}
      order by d.ngay desc
      limit 100`),
  ]);
  const donCu: DonLichSu[] = cuR.rows.map((d) => {
    const hang = (Array.isArray(d.san_pham) ? d.san_pham : []).map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const sl = so(o.sl) || 1;
      const tien = so(o.tien);
      return { ma: null, ten: chuoi(o.ten) ?? "Sản phẩm", soLuong: sl, donGia: Math.round(tien / sl), thanhTien: tien };
    });
    return {
      // Âm để không trùng id đơn Nhanh trong cùng danh sách (key React).
      id: -d.id,
      leadId: d.lead_id,
      ma: "Đơn cũ (trước Nhanh)",
      luc: new Date(d.ngay).toISOString(),
      guiLuc: null,
      trangThai: "da_giao" as ShippingStatusValue,
      hang,
      tienHang: so(d.tong),
      chietKhau: so(d.giam),
      phiShip: 0,
      cod: so(d.tong),
      nguoiBan: d.ghi_chu,
      hangVc: null,
      vanDon: null,
      theoDoi: null,
    };
  });

  const donNhanh: DonLichSu[] = donR.rows.map(chiTietDonNhanh);

  const don = [...donNhanh, ...donCu].sort((a, b) => (a.luc < b.luc ? 1 : a.luc > b.luc ? -1 : 0));
  const giao = don.filter((x) => x.trangThai === "da_giao");
  const daMua = giao.reduce((t, x) => t + x.tienHang, 0);
  const spMap = new Map<string, SanPhamDaMua>();
  for (const d of don) {
    if (d.trangThai === "huy" || d.trangThai === "tra_hang") continue;
    for (const h of d.hang) {
      const k = h.ten.trim().toLowerCase();
      const c = spMap.get(k) ?? { ten: h.ten, soLan: 0, soLuong: 0, tien: 0, lanCuoi: d.luc };
      c.soLan += 1;
      c.soLuong += h.soLuong;
      c.tien += h.thanhTien;
      if (d.luc > c.lanCuoi) c.lanCuoi = d.luc;
      spMap.set(k, c);
    }
  }
  const coDon = don.filter((x) => x.trangThai !== "huy" && x.trangThai !== "tra_hang");

  return {
    tong: {
      daMua,
      soDonGiao: giao.length,
      soDon: don.length,
      dangXuLy: don.filter((x) => ["cho_xac_nhan", "da_xac_nhan", "dang_giao"].includes(x.trangThai)).length,
      huyHoan: don.filter((x) => x.trangThai === "huy" || x.trangThai === "tra_hang").length,
      tbDon: giao.length ? Math.round(daMua / giao.length) : null,
      donDau: coDon.length ? coDon[coDon.length - 1].luc : null,
      donCuoi: coDon.length ? coDon[0].luc : null,
      soHoSo: Number(hsR.rows[0]?.n ?? 1),
    },
    sanPham: [...spMap.values()].sort((a, b) => b.soLan - a.soLan || b.soLuong - a.soLuong).slice(0, 8),
    don,
    taiMua: tmR.rows.map((t) => ({
      id: t.id,
      luc: new Date(t.luc).toISOString(),
      sanPham: t.san_pham ?? "Đơn tái mua",
      tien: so(t.tien),
      boi: t.boi,
    })),
  };
}

/** Dòng shipping_orders đọc kèm tiền hàng — đầu vào của `chiTietDonNhanh`. */
export type DongDonNhanh = {
  id: number;
  lead_id: number;
  ma: string | null;
  luc: string;
  gui_luc: string | null;
  status: ShippingStatusValue;
  raw_request: unknown;
  raw_response: unknown;
  tien_hang: string;
  cod: string | null;
  ship_fee: string | null;
  nguoi_tao: string | null;
};

/** Một đơn Nhanh → chi tiết (SP, CK, ship, COD, NV bán, vận đơn). Dùng chung với lib/don-doanh-thu.ts. */
export function chiTietDonNhanh(d: DongDonNhanh): DonLichSu {
  const rr = (d.raw_response ?? {}) as Record<string, unknown>;
  const rq = (d.raw_request ?? {}) as Record<string, unknown>;
  const info = (rr.info ?? {}) as Record<string, unknown>;
  const pay = (rr.payment ?? {}) as Record<string, { amount?: unknown }>;
  const carrier = ((rr.data as Record<string, unknown> | undefined)?.carrier ?? rr.carrier ?? {}) as Record<string, unknown>;
  const hang = dongSanPhamCuaDon({ rawRequest: d.raw_request, rawResponse: d.raw_response });
  const tienHang = so(d.tien_hang);
  // Chiết khấu: Nhanh ghi ở payment.discount; đơn CRM tự lên = tổng nguyên giá − tiền hàng.
  const nguyenGia = hang.reduce((t, x) => t + x.thanhTien, 0);
  const chietKhau = so(pay.discount?.amount) || Math.max(0, nguyenGia - tienHang);
  return {
    id: d.id,
    leadId: d.lead_id,
    ma: d.ma,
    luc: new Date(d.luc).toISOString(),
    guiLuc: d.gui_luc ? new Date(d.gui_luc).toISOString() : null,
    trangThai: d.status,
    hang,
    tienHang,
    chietKhau,
    phiShip: so(d.ship_fee) || so(carrier.customerShipFee) || so((rq.carrier as Record<string, unknown> | undefined)?.customerShipFee),
    cod: so(d.cod),
    nguoiBan: chuoi(info.saleName) ?? d.nguoi_tao,
    hangVc: chuoi(carrier.name),
    vanDon: chuoi(carrier.carrierCode),
    theoDoi: chuoi(info.trackingUrl),
  };
}

/** Tóm tắt lịch sử mua của một khách — dòng ngắn trên thẻ hàng chờ. */
export type TomTatMua = {
  soDon: number;
  soDonGiao: number;
  dangXuLy: number;
  huyHoan: number;
  /** Tiền hàng các đơn ĐÃ GIAO. */
  daMua: number;
  /** Đơn gần nhất chưa huỷ/hoàn. */
  donCuoi: string | null;
};

/**
 * TÓM TẮT LỊCH SỬ MUA THEO SĐT cho cả trang (05/10/2026 — chủ: "hàng chờ, số lấy từ page
 * chat chưa hiện lịch sử mua hàng"). Cùng phạm vi docLichSuMua: mọi hồ sơ cùng 9 số cuối
 * trong job. Một truy vấn cho cả trang. Khoá Map = 9 số cuối SĐT.
 */
export async function tomTatMuaTheoSdt(projectId: number, phones: string[]): Promise<Map<string, TomTatMua>> {
  const duoi = [...new Set(phones.map((p) => (p ?? "").replace(/\D/g, "").slice(-9)).filter((d) => d.length === 9))];
  const ra = new Map<string, TomTatMua>();
  if (duoi.length === 0) return ra;
  const r = await db.execute<{
    duoi: string;
    so_don: number;
    giao: number;
    dang: number;
    huy_hoan: number;
    da_mua: string | null;
    don_cuoi: string | null;
  }>(sql`
    select right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) as duoi,
           count(*)::int as so_don,
           count(*) filter (where s.status = 'da_giao')::int as giao,
           count(*) filter (where s.status in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao'))::int as dang,
           count(*) filter (where s.status in ('huy', 'tra_hang'))::int as huy_hoan,
           sum(${tienHangDonSql("s")}) filter (where s.status = 'da_giao') as da_mua,
           max(s.created_at) filter (where s.status not in ('huy', 'tra_hang')) as don_cuoi
    from shipping_orders s
    join leads l on l.id = s.lead_id
    where l.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
      and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) in (${sql.join(duoi.map((d) => sql`${d}`), sql`, `)})
    group by 1`);
  for (const x of r.rows) {
    ra.set(x.duoi, {
      soDon: Number(x.so_don),
      soDonGiao: Number(x.giao),
      dangXuLy: Number(x.dang),
      huyHoan: Number(x.huy_hoan),
      daMua: so(x.da_mua),
      donCuoi: x.don_cuoi ? new Date(x.don_cuoi).toISOString() : null,
    });
  }
  return ra;
}
