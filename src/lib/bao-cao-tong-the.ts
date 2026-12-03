import "server-only";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { canSeeWholesale } from "@/lib/wholesale";
import { doanhThuDonNhanh } from "@/lib/doanh-thu-don";
import { docGiaVonPhanTram, docSoChiPhi, kyThanhNgay, tongChiPhiKy, type DongChiPhi } from "@/lib/chi-phi";
import { LOAI_CHI_PHI, tinhTaiChinh, type KetQuaTaiChinh } from "@/lib/tai-chinh";
import { phanTichSanPham } from "@/lib/phan-tich-san-pham-db";
import type { PhanTichSp } from "@/lib/phan-tich-san-pham";
import { soLieuMoiNguoi, type SoNguoi } from "@/lib/doanh-thu-team";
import { dongSpSql, donTinhDoanhThuSql, maDongSql, slDongSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { kyTruocCua, nhanXetBaoCao, tiLe, type NhanXet } from "@/lib/bao-cao-nhan-xet";
import { coDonSan, tongDoanhThuSan, type TongSan } from "@/lib/doanh-thu-san";
import { khachMoiCuKy } from "@/lib/khach-moi-cu";
import type { KhachMoiCuKy } from "@/lib/khach-moi-cu-thuan";

// ════════════════════════════════════════════════════════════════════════════
// BÁO CÁO TỔNG THỂ CHO CHỦ (02/10/2026). Trang /bao-cao-tong-the + file Excel
// /api/export/bao-cao-tong-the + dải "Báo cáo theo kỳ" trên Dashboard dùng CHUNG file này
// để ba nơi không bao giờ lệch số.
//
// Mọi số tiền cùng định nghĩa với Dashboard / Sale & CSKH (lib/tien-hang-don.ts): tiền
// hàng đơn Nhanh LÊN trong kỳ, trừ huỷ/hoàn, khách sỉ ẩn với người không phải admin.
// ════════════════════════════════════════════════════════════════════════════

export const TRANG_THAI_DON: Record<string, string> = {
  cho_xac_nhan: "Chờ xác nhận",
  da_xac_nhan: "Đã xác nhận",
  dang_giao: "Đang giao",
  da_giao: "Đã giao",
  tra_hang: "Hoàn / trả hàng",
  huy: "Huỷ",
};

/** Lọc khách sỉ cho truy vấn đơn alias `s`. */
const locSi = (user: Pick<User, "role">) =>
  canSeeWholesale(user)
    ? sql``
    : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;

/** SĐT chỉ còn chữ số của lead alias `l` — khoá "một khách". */
const sdtSql = sql.raw(`nullif(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), '')`);

export type TrangThaiDon = { status: string; nhan: string; soDon: number; tien: number };

/** Mọi đơn Nhanh LÊN trong kỳ theo trạng thái (gồm cả huỷ/hoàn — để tính tỷ lệ huỷ). */
export async function donTheoTrangThai(projectId: number, ky: Pick<Ky, "from" | "to">, user: Pick<User, "role">): Promise<TrangThaiDon[]> {
  const r = await db.execute<{ status: string; so_don: number; tien: string | null }>(sql`
    select s.status::text as status, count(*)::int as so_don, sum(${tienHangDonSql("s")})::bigint as tien
    from shipping_orders s
    where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
      and s.created_at >= ${ky.from} and s.created_at <= ${ky.to}
      ${locSi(user)}
    group by 1`);
  const thuTu = Object.keys(TRANG_THAI_DON);
  return r.rows
    .map((x) => ({ status: x.status, nhan: TRANG_THAI_DON[x.status] ?? x.status, soDon: Number(x.so_don), tien: Number(x.tien ?? 0) }))
    .sort((a, b) => thuTu.indexOf(a.status) - thuTu.indexOf(b.status));
}

/**
 * Lead LANDING tạo trong kỳ + bao nhiêu đã mua (cùng tệp với ô "Tỷ lệ chuyển đổi" của
 * Dashboard: không tính đơn nhập từ Nhanh, không tính số từ hộp thư page).
 */
const LANDING = sql.raw(
  `((coalesce(l.source_meta->>'imported','') <> 'true' or l.source_meta->>'import_source' = 'sheet') and coalesce(l.source_meta->>'tu_hop_thu','') <> 'true')`,
);
export async function phieuLead(projectId: number, ky: Pick<Ky, "from" | "to">, user: Pick<User, "role">) {
  const r = await db.execute<{ landing: number; da_mua: number; tu_choi: number; hop_thu: number; tat_ca: number; tat_ca_mua: number }>(sql`
    select count(*)::int as tat_ca,
           count(*) filter (where l.status in ('chot', 'len_don'))::int as tat_ca_mua,
           count(*) filter (where ${LANDING})::int as landing,
           count(*) filter (where ${LANDING} and l.status in ('chot', 'len_don'))::int as da_mua,
           count(*) filter (where ${LANDING} and l.status = 'bo')::int as tu_choi,
           count(*) filter (where coalesce(l.source_meta->>'tu_hop_thu','') = 'true')::int as hop_thu
    from leads l
    where l.project_id = ${projectId} and l.created_at >= ${ky.from} and l.created_at <= ${ky.to}
      ${canSeeWholesale(user) ? sql`` : sql`and l.wholesale = false`}`);
  const x = r.rows[0];
  const landing = Number(x?.landing ?? 0);
  const daMua = Number(x?.da_mua ?? 0);
  // tatCa / tatCaMua (04/11/2026 — chủ: thẻ lead trên Dashboard tính tất cả): mọi hồ sơ khách tạo trong kỳ, không riêng landing.
  const tatCa = Number(x?.tat_ca ?? 0);
  const tatCaMua = Number(x?.tat_ca_mua ?? 0);
  return { landing, daMua, tuChoi: Number(x?.tu_choi ?? 0), hopThu: Number(x?.hop_thu ?? 0), tiLeChot: tiLe(daMua, landing), tatCa, tatCaMua, tiLeChotTatCa: tiLe(tatCaMua, tatCa) };
}

/** Khách mua trong kỳ: mới (chưa từng có đơn thành công trước kỳ) / quay lại — theo SĐT. */
export async function khachMoiCu(projectId: number, ky: Pick<Ky, "from" | "to">, user: Pick<User, "role">) {
  const r = await db.execute<{ moi: number; cu: number }>(sql`
    with ky as (
      select distinct ${sdtSql} as sdt
      from shipping_orders s join leads l on l.id = s.lead_id
      where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)}
    ),
    truoc as (
      select distinct ${sdtSql} as sdt
      from shipping_orders s join leads l on l.id = s.lead_id
      where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
        and s.status::text not in ('huy', 'tra_hang') and s.created_at < ${ky.from}
    )
    select count(*) filter (where t.sdt is null)::int as moi, count(*) filter (where t.sdt is not null)::int as cu
    from ky k left join truoc t on t.sdt = k.sdt
    where k.sdt is not null`);
  return { moi: Number(r.rows[0]?.moi ?? 0), cu: Number(r.rows[0]?.cu ?? 0) };
}

export type DongThoiGian = { khoa: string; nhan: string; soDon: number; doanhThu: number };

/** Doanh thu theo NGÀY (kỳ ngày/tháng) hoặc theo THÁNG (kỳ năm). Đủ mọi mốc, kể cả mốc 0. */
async function doanhThuTheoMoc(projectId: number, ky: Ky, user: Pick<User, "role">): Promise<DongThoiGian[]> {
  const dang = ky.kieu === "nam" ? "YYYY-MM" : "YYYY-MM-DD";
  const r = await db.execute<{ moc: string; so_don: number; doanh_thu: string | null }>(sql`
    select to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', ${dang}) as moc,
           count(*)::int as so_don, sum(${tienHangDonSql("s")})::bigint as doanh_thu
    from shipping_orders s
    where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)}
    group by 1`);
  const m = new Map(r.rows.map((x) => [x.moc, { soDon: Number(x.so_don), doanhThu: Number(x.doanh_thu ?? 0) }]));
  const ra: DongThoiGian[] = [];
  if (ky.kieu === "nam") {
    for (let i = 1; i <= 12; i++) {
      const khoa = `${ky.giaTri}-${String(i).padStart(2, "0")}`;
      ra.push({ khoa, nhan: `Tháng ${i}`, ...(m.get(khoa) ?? { soDon: 0, doanhThu: 0 }) });
    }
  } else {
    for (let t = ky.from.getTime(); t <= ky.to.getTime(); t += 86_400_000) {
      const khoa = new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
      ra.push({ khoa, nhan: `${khoa.slice(8)}/${khoa.slice(5, 7)}/${khoa.slice(0, 4)}`, ...(m.get(khoa) ?? { soDon: 0, doanhThu: 0 }) });
    }
  }
  return ra;
}

export type SpBanCham = {
  nhanhId: number;
  ma: string | null;
  ten: string;
  ton: number;
  giaBan: number;
  giaTriTon: number;
  slKy: number;
  slKyTruoc: number;
};

/**
 * HÀNG BÁN CHẬM: SP đang bán (active), CÒN TỒN, mà trong kỳ bán ít nhất — xếp theo số bán
 * tăng dần rồi giá trị tồn giảm dần (hàng nằm im nhiều tiền nhất lên đầu). Danh mục lấy
 * đúng cửa hàng Nhanh của job (nhanh_settings.nhanh_business_id, trống = cửa hàng chung).
 */
async function hangBanCham(projectId: number, ky: Ky, kyTruoc: Ky, user: Pick<User, "role">, soDong = 50): Promise<SpBanCham[]> {
  const r = await db.execute<{ nhanh_id: number; code: string | null; name: string; remain: number; price: string | null; sl: string | null; sl_truoc: string | null }>(sql`
    with ch as (
      select coalesce((select nullif(ns.nhanh_business_id, '') from nhanh_settings ns where ns.project_id = ${projectId}), '') as bid
    ),
    ban as (
      select ${maDongSql("p")} as ma,
             sum(${slDongSql("p")}) filter (where s.created_at >= ${ky.from}) as sl,
             sum(${slDongSql("p")}) filter (where s.created_at < ${ky.from}) as sl_truoc
      from shipping_orders s
      cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
      where ${donTinhDoanhThuSql("s", projectId, kyTruoc.from, ky.to, user)}
      group by 1
    )
    select np.nhanh_id, np.code, np.name, np.remain, np.price::text as price,
           coalesce(b.sl, 0)::text as sl, coalesce(b.sl_truoc, 0)::text as sl_truoc
    from nhanh_products np
    left join ban b on b.ma = np.nhanh_id::text
    where np.business_id = (select bid from ch) and np.active = true and coalesce(np.remain, 0) > 0
    order by coalesce(b.sl, 0) asc, coalesce(np.remain, 0) * coalesce(np.price, 0) desc
    limit ${soDong}`);
  return r.rows.map((x) => {
    const ton = Number(x.remain ?? 0);
    const giaBan = Number(x.price ?? 0);
    return {
      nhanhId: Number(x.nhanh_id),
      ma: x.code,
      ten: x.name,
      ton,
      giaBan,
      giaTriTon: ton * giaBan,
      slKy: Number(x.sl ?? 0),
      slKyTruoc: Number(x.sl_truoc ?? 0),
    };
  });
}

/** Tồn kho theo mã SP Nhanh — gắn vào bảng SP bán chạy. */
async function tonTheoMa(projectId: number, ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const r = await db.execute<{ nhanh_id: number; remain: number | null }>(sql`
    select np.nhanh_id, np.remain from nhanh_products np
    where np.business_id = coalesce((select nullif(ns.nhanh_business_id, '') from nhanh_settings ns where ns.project_id = ${projectId}), '')
      and np.nhanh_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  return new Map(r.rows.map((x) => [Number(x.nhanh_id), Number(x.remain ?? 0)]));
}

/** Số cuộc gọi trong kỳ theo tài khoản (lead_activities loại `goi`). */
async function cuocGoiTheoNguoi(projectId: number, ky: Pick<Ky, "from" | "to">): Promise<Map<number, number>> {
  const r = await db.execute<{ uid: number; n: number }>(sql`
    select a.user_id as uid, count(*)::int as n
    from lead_activities a join leads l on l.id = a.lead_id
    where l.project_id = ${projectId} and a.type = 'goi' and a.created_at >= ${ky.from} and a.created_at <= ${ky.to}
      and a.user_id is not null
    group by 1`);
  return new Map(r.rows.map((x) => [Number(x.uid), Number(x.n)]));
}

export type NhanVienBc = SoNguoi & { cuocGoi: number; giaTriTb: number | null; tyTrong: number | null };
export type SpBc = PhanTichSp & { ton: number | null; tyTrong: number | null };

export type BaoCaoTongThe = {
  ky: Ky;
  kyTruoc: Ky;
  doanhThu: { soDon: number; doanhThu: number; giaTriTb: number | null };
  doanhThuTruoc: { soDon: number; doanhThu: number; giaTriTb: number | null };
  trangThai: TrangThaiDon[];
  tongDonLen: number;
  soDonHuyHoan: number;
  tienHuyHoan: number;
  lead: Awaited<ReturnType<typeof phieuLead>>;
  leadTruoc: Awaited<ReturnType<typeof phieuLead>>;
  khach: { moi: number; cu: number };
  /** Doanh thu khách mới / quay lại + tần suất tái mua (03/12/2026). */
  khachChiTiet: KhachMoiCuKy;
  khachChiTietTruoc: KhachMoiCuKy;
  theoMoc: DongThoiGian[];
  taiChinh: KetQuaTaiChinh;
  taiChinhTruoc: KetQuaTaiChinh;
  chiPhiTheoLoai: { nhan: string; nhom: string; soTien: number }[];
  soChiPhi: DongChiPhi[];
  giaVonPhanTram: number | null;
  sanPham: SpBc[];
  tongDoanhThuSp: number;
  banCham: SpBanCham[];
  nhanVien: NhanVienBc[];
  nhanXet: NhanXet[];
  /** Doanh thu Shopee — NGUỒN RIÊNG, không cộng vào doanhThu (05/10/2026, lib/don-san.ts). null = job không bán sàn. */
  san: { nay: TongSan; truoc: TongSan } | null;
};

const tb = (x: { soDon: number; doanhThu: number }) => ({ ...x, giaTriTb: x.soDon ? Math.round(x.doanhThu / x.soDon) : null });

export async function baoCaoTongThe(projectId: number, ky: Ky, user: Pick<User, "role">): Promise<BaoCaoTongThe> {
  const kyTruoc = kyTruocCua(ky);
  const n = kyThanhNgay(ky.from, ky.to);
  const nT = kyThanhNgay(kyTruoc.from, kyTruoc.to);

  const [dt, dtT, trangThai, lead, leadT, kct, kctT, theoMoc, cp, cpT, soChiPhi, giaVonPt, sp, banCham, mn, goi] = await Promise.all([
    doanhThuDonNhanh(projectId, ky.from, ky.to, user),
    doanhThuDonNhanh(projectId, kyTruoc.from, kyTruoc.to, user),
    donTheoTrangThai(projectId, ky, user),
    phieuLead(projectId, ky, user),
    phieuLead(projectId, kyTruoc, user),
    khachMoiCuKy(projectId, ky, user),
    khachMoiCuKy(projectId, kyTruoc, user),
    doanhThuTheoMoc(projectId, ky, user),
    tongChiPhiKy(projectId, n.tu, n.den),
    tongChiPhiKy(projectId, nT.tu, nT.den),
    docSoChiPhi(projectId, n.tu, n.den),
    docGiaVonPhanTram(projectId),
    phanTichSanPham(projectId, ky.from, ky.to, kyTruoc.from, kyTruoc.to, user, 300),
    hangBanCham(projectId, ky, kyTruoc, user),
    soLieuMoiNguoi(projectId, ky, user),
    cuocGoiTheoNguoi(projectId, ky),
  ]);
  const san = (await coDonSan(projectId))
    ? {
        nay: await tongDoanhThuSan(projectId, ky.from, ky.to),
        truoc: await tongDoanhThuSan(projectId, kyTruoc.from, kyTruoc.to),
      }
    : null;

  const khach = { moi: kct.moi.soKhach, cu: kct.cu.soKhach };
  const taiChinh = tinhTaiChinh({ doanhThu: dt.doanhThu, giaVonPhanTram: giaVonPt, chiPhi: cp.tong });
  const taiChinhTruoc = tinhTaiChinh({ doanhThu: dtT.doanhThu, giaVonPhanTram: giaVonPt, chiPhi: cpT.tong });
  const chiPhiTheoLoai = [
    // Meta tự lấy chỉ tính khi KHÔNG nhập tay ads_meta (tinhTaiChinh) — bảng khớp tổng.
    ...(cp.tong.adsMeta != null && !((cp.tong.theoLoai.ads_meta ?? 0) > 0)
      ? [{ nhan: "Quảng cáo Meta (tự lấy)", nhom: "PR", soTien: cp.tong.adsMeta }]
      : []),
    ...LOAI_CHI_PHI.map((l) => ({ nhan: l.nhan, nhom: l.nhom === "pr" ? "PR" : "Vận hành", soTien: cp.tong.theoLoai[l.loai] ?? 0 })),
  ];

  const huyHoan = trangThai.filter((t) => t.status === "huy" || t.status === "tra_hang");
  const tongDonLen = trangThai.reduce((t, x) => t + x.soDon, 0);
  const soDonHuyHoan = huyHoan.reduce((t, x) => t + x.soDon, 0);

  const ton = await tonTheoMa(projectId, sp.ds.map((s) => s.nhanhId).filter((x): x is number => x != null));
  const sanPham: SpBc[] = sp.ds.map((s) => ({
    ...s,
    ton: s.nhanhId != null ? (ton.get(s.nhanhId) ?? null) : null,
    tyTrong: tiLe(s.doanhThu, sp.tongDoanhThu),
  }));

  const tongDtNv = mn.nguoi.reduce((t, x) => t + x.doanhThu, 0);
  const nhanVien: NhanVienBc[] = mn.nguoi
    .filter((x) => x.dangLam || x.doanhThu > 0 || x.soDon > 0)
    .map((x) => ({
      ...x,
      cuocGoi: x.userId != null ? (goi.get(x.userId) ?? 0) : 0,
      giaTriTb: x.soDon ? Math.round(x.doanhThu / x.soDon) : null,
      tyTrong: tiLe(x.doanhThu, tongDtNv),
    }))
    .sort((a, b) => b.doanhThu - a.doanhThu);

  const tot = [...theoMoc].sort((a, b) => b.doanhThu - a.doanhThu)[0];
  const nhanXet = nhanXetBaoCao({
    nhanKy: ky.nhan,
    nhanKyTruoc: kyTruoc.nhan,
    doanhThu: dt.doanhThu,
    doanhThuTruoc: dtT.doanhThu,
    soDon: dt.soDon,
    soDonTruoc: dtT.soDon,
    // QL (30/10/2026): nhận xét không nói lãi / lỗ (suy ra giá vốn).
    loiNhuan: giaVonPt == null || !xemGiaVon(user.role) ? null : taiChinh.loiNhuan,
    bienLoiNhuan: xemGiaVon(user.role) ? taiChinh.bienLoiNhuan : null,
    tiLePr: taiChinh.tiLePr,
    soDonHuyHoan,
    tongDonLen,
    khachMoi: khach.moi,
    khachCu: khach.cu,
    sanPham,
    tongDoanhThuSp: sp.tongDoanhThu,
    banCham: banCham.filter((b) => b.slKy === 0),
    nhanVien,
    ngayTotNhat: ky.kieu === "ngay" || !tot ? null : { nhan: ky.kieu === "nam" ? tot.nhan.toLowerCase() : `ngày ${tot.nhan}`, doanhThu: tot.doanhThu },
  });

  return {
    ky,
    kyTruoc,
    doanhThu: tb(dt),
    doanhThuTruoc: tb(dtT),
    trangThai,
    tongDonLen,
    soDonHuyHoan,
    tienHuyHoan: huyHoan.reduce((t, x) => t + x.tien, 0),
    lead,
    leadTruoc: leadT,
    khach,
    khachChiTiet: kct,
    khachChiTietTruoc: kctT,
    theoMoc,
    taiChinh,
    taiChinhTruoc,
    chiPhiTheoLoai,
    soChiPhi,
    giaVonPhanTram: giaVonPt,
    sanPham,
    tongDoanhThuSp: sp.tongDoanhThu,
    banCham,
    nhanVien,
    nhanXet,
    san,
  };
}

/**
 * Bản NHẸ cho dải "Báo cáo theo kỳ" trên Dashboard — chỉ những số đọc nhanh (không chạy
 * phân tích SP / nhân viên / Meta).
 */
export async function soLieuKyNhanh(projectId: number, ky: Ky, user: Pick<User, "role">) {
  const kyTruoc = kyTruocCua(ky);
  const [dt, dtT, trangThai, lead, coSan] = await Promise.all([
    doanhThuDonNhanh(projectId, ky.from, ky.to, user),
    doanhThuDonNhanh(projectId, kyTruoc.from, kyTruoc.to, user),
    donTheoTrangThai(projectId, ky, user),
    phieuLead(projectId, ky, user),
    coDonSan(projectId),
  ]);
  // Shopee (05/10/2026 — chủ: "Tôi muốn thêm vào Dashboard"): nguồn riêng, null = job không bán sàn.
  const san = coSan
    ? await Promise.all([tongDoanhThuSan(projectId, ky.from, ky.to), tongDoanhThuSan(projectId, kyTruoc.from, kyTruoc.to)])
    : null;
  const tongDonLen = trangThai.reduce((t, x) => t + x.soDon, 0);
  const soDonHuyHoan = trangThai.filter((t) => t.status === "huy" || t.status === "tra_hang").reduce((t, x) => t + x.soDon, 0);
  return {
    kyTruoc,
    doanhThu: tb(dt),
    doanhThuTruoc: tb(dtT),
    tongDonLen,
    soDonHuyHoan,
    lead,
    san: san ? { nay: san[0], truoc: san[1] } : null,
  };
}
