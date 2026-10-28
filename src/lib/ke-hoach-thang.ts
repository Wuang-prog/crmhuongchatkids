import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { mucTieuCaNhan, type User } from "@/db/schema";
import { docKy, homNayVn } from "@/lib/ky-loc";
import { docGiaVonPhanTram } from "@/lib/chi-phi";
import { coDonSan, tongDoanhThuSan } from "@/lib/doanh-thu-san";
import { doanhThuTheoNguon } from "@/lib/doanh-thu-nguon";
import { soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { phanTichSanPham } from "@/lib/phan-tich-san-pham-db";
import { tonKhoJob } from "@/lib/kho";
import { soLieuKhoang } from "@/lib/so-sanh-thang";
import { khoangSoSanh } from "@/lib/so-sanh-thang-thuan";
import { tiLe } from "@/lib/bao-cao-nhan-xet";
import { doanhThuDonNhanh } from "@/lib/doanh-thu-don";
import { soNgayThang, thangSau, type DauVaoKeHoach, type Muc } from "@/lib/ke-hoach-thang-thuan";

// ════════════════════════════════════════════════════════════════════════════
// ĐẶT MỤC TIÊU THÁNG TỚI (28/10/2026, migration 0090) — gom số THẬT của tháng đang chạy (+ 2 tháng trước cho từng
// nhân viên) để trình duyệt tính 3 mức gợi ý (lib/ke-hoach-thang-thuan.ts); lưu kế hoạch đã áp dụng để theo dõi.
// ════════════════════════════════════════════════════════════════════════════

export type NguoiGoiY = { nhanSuId: number; ten: string; nhom: string; thang: (number | null)[]; mucTieuDaDat: number | null };
export type NguonGoiY = { nguon: string; nayQuy: number; cungKyQuy: number };
export type SpGoiY = { ten: string; slQuy: number; coTheBan: number | null };

export type GoiYKeHoach = {
  thangNay: string;
  thangToi: string;
  ngayToi: number;
  dauVao: DauVaoKeHoach;
  nguoi: NguoiGoiY[];
  nguon: NguonGoiY[];
  sp: SpGoiY[];
  daLuu: KeHoachDaLuu | null;
};

export type KeHoachDaLuu = { thang: string; muc: Muc; duLieu: DuLieuKeHoach; luc: string; boi: string | null };

/** Nội dung kế hoạch lưu (snapshot lúc áp dụng). */
export type DuLieuKeHoach = {
  doanhThuCrm: number;
  doanhThuSan: number;
  tong: number;
  soDon: number | null;
  giaTriTb: number | null;
  donKhachCu: number | null;
  donKhachMoi: number | null;
  khachTiemNangCan: number | null;
  nganSachQc: number | null;
  tuan: { nhan: string; tuNgay: number; denNgay: number; mucTieu: number }[];
  nguon: { nguon: string; mucTieu: number }[];
  nguoi: { nhanSuId: number; ten: string; mucTieu: number }[];
  sp: { ten: string; slMucTieu: number; canNhap: number }[];
  kpi: { tyLeHuyToiDa: number; tyLeChamToiThieu: number; tyLeQuayLaiToiThieu: number; giaTriTbToiThieu: number | null };
  ghiChu?: string;
};

const thangTruoc = (t: string, n: number) => {
  const [y, m] = t.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export async function docKeHoach(projectId: number, thang: string): Promise<KeHoachDaLuu | null> {
  const r = await db.execute<{ thang: string; muc: Muc; du_lieu: DuLieuKeHoach; updated_at: string; boi: string | null }>(sql`
    select k.thang, k.muc, k.du_lieu, k.updated_at, u.display_name as boi
    from ke_hoach_thang k left join users u on u.id = k.updated_by
    where k.project_id = ${projectId} and k.thang = ${thang}`);
  const x = r.rows[0];
  return x ? { thang: x.thang, muc: x.muc, duLieu: x.du_lieu, luc: new Date(x.updated_at).toISOString(), boi: x.boi } : null;
}

export async function goiYKeHoach(projectId: number, user: Pick<User, "role">): Promise<GoiYKeHoach> {
  const thangNay = homNayVn().slice(0, 7);
  const thangToi = thangSau(thangNay);
  const ngayToi = soNgayThang(thangToi);
  const k = khoangSoSanh(thangNay);
  const [giaVonPt, coSan] = await Promise.all([docGiaVonPhanTram(projectId), coDonSan(projectId)]);
  const kyNay = { kieu: "thang" as const, giaTri: thangNay, from: k.nay.from, to: k.nay.to, nhan: thangNay };
  const [a, nvNay, nv1, nv2, nguon, sp, kho, daDat, daLuu] = await Promise.all([
    soLieuKhoang(projectId, k.nay, user, giaVonPt, coSan),
    soLieuMoiNguoi(projectId, kyNay, user),
    soLieuMoiNguoi(projectId, docKy("thang", thangTruoc(thangNay, 1)), user),
    soLieuMoiNguoi(projectId, docKy("thang", thangTruoc(thangNay, 2)), user),
    doanhThuTheoNguon(projectId, k.nay, k.cungKy, user),
    phanTichSanPham(projectId, k.nay.from, k.nay.to, k.cungKy.from, k.cungKy.to, user, 300),
    tonKhoJob(projectId).catch(() => null),
    db.select({ id: mucTieuCaNhan.nhanSuId, dt: mucTieuCaNhan.doanhThu }).from(mucTieuCaNhan)
      .where(and(eq(mucTieuCaNhan.projectId, projectId), eq(mucTieuCaNhan.thang, thangToi))),
    docKeHoach(projectId, thangToi),
  ]);
  const quy = (v: number) => (v / k.soNgay) * k.soNgayThang;
  const m1 = new Map(nv1.nguoi.map((x) => [x.id, x.doanhThu]));
  const m2 = new Map(nv2.nguoi.map((x) => [x.id, x.doanhThu]));
  const datMap = new Map(daDat.map((x) => [x.id, Number(x.dt)]));
  const nguoi: NguoiGoiY[] = nvNay.nguoi
    .filter((x) => x.dangLam)
    .map((x) => ({
      nhanSuId: x.id,
      ten: x.ten,
      nhom: x.nhom,
      thang: [x.doanhThu > 0 ? Math.round(quy(x.doanhThu)) : null, m1.get(x.id) || null, m2.get(x.id) || null],
      mucTieuDaDat: datMap.get(x.id) ?? null,
    }))
    .filter((x) => x.thang.some((v) => v != null) || x.mucTieuDaDat != null)
    .sort((p, q) => (q.thang[0] ?? 0) - (p.thang[0] ?? 0));

  const tonMap = new Map((kho?.ds ?? []).map((r) => [r.nhanhId, r.coTheBan]));
  const spGoiY: SpGoiY[] = sp.ds
    .filter((s) => s.doanhThu > 0)
    .slice(0, 10)
    .map((s) => ({ ten: s.ten, slQuy: Math.round((s.soLuong / k.soNgay) * ngayToi), coTheBan: s.nhanhId != null ? (tonMap.get(s.nhanhId) ?? null) : null }));

  return {
    thangNay,
    thangToi,
    ngayToi,
    dauVao: {
      doanhThuCrm: a.doanhThu,
      doanhThuSan: a.doanhThuSan,
      soDonCrm: a.soDon,
      khachMoi: a.khachMoi,
      khachCu: a.khachCu,
      khachTiemNang: a.lead + a.hopThu,
      chiPhiQc: a.chiPhiPr,
      tyLeHuy: tiLe(a.soHuy, a.tongDonLen),
      tyLeChamSoc: tiLe(a.cham.daLam, a.cham.denHan),
      soNgay: k.soNgay,
      ngayToi,
    },
    nguoi,
    nguon: nguon.map((x) => ({ nguon: x.nguon, nayQuy: Math.round((x.doanhThu / k.soNgay) * ngayToi), cungKyQuy: Math.round((x.doanhThuTruoc / k.soNgay) * ngayToi) })),
    sp: spGoiY,
    daLuu,
  };
}

export type TienDoKeHoach = {
  keHoach: KeHoachDaLuu;
  soNgay: number;
  ngayThang: number;
  daCo: { doanhThuCrm: number; doanhThuSan: number; soDon: number; tyLeHuy: number | null; tyLeCham: number | null; tyLeQuayLai: number | null; giaTriTb: number | null };
  tuan: { nhan: string; mucTieu: number; daCo: number; dangChay: boolean }[];
};

/** Tiến độ kế hoạch của tháng đang chạy (null = tháng chưa có kế hoạch). */
export async function tienDoKeHoach(projectId: number, user: Pick<User, "role">): Promise<TienDoKeHoach | null> {
  const thang = homNayVn().slice(0, 7);
  const keHoach = await docKeHoach(projectId, thang);
  if (!keHoach) return null;
  const k = khoangSoSanh(thang);
  const [giaVonPt, coSan] = await Promise.all([docGiaVonPhanTram(projectId), coDonSan(projectId)]);
  const a = await soLieuKhoang(projectId, k.nay, user, giaVonPt, coSan);
  const dau = k.nay.from.getTime();
  const tuan = await Promise.all(
    keHoach.duLieu.tuan.map(async (t) => {
      const from = new Date(dau + (t.tuNgay - 1) * 86_400_000);
      const to = new Date(Math.min(dau + t.denNgay * 86_400_000 - 1, k.nay.to.getTime()));
      const dangChay = k.soNgay >= t.tuNgay && k.soNgay <= t.denNgay;
      if (k.soNgay < t.tuNgay) return { nhan: t.nhan, mucTieu: t.mucTieu, daCo: 0, dangChay };
      const crm = await doanhThuDonNhanh(projectId, from, to, user);
      const san = coSan ? await tongDoanhThuSan(projectId, from, to) : null;
      return { nhan: t.nhan, mucTieu: t.mucTieu, daCo: crm.doanhThu + (san?.doanhThu ?? 0), dangChay };
    }),
  );
  const khach = a.khachMoi + a.khachCu;
  return {
    keHoach,
    soNgay: k.soNgay,
    ngayThang: k.soNgayThang,
    daCo: {
      doanhThuCrm: a.doanhThu,
      doanhThuSan: a.doanhThuSan,
      soDon: a.soDon,
      tyLeHuy: tiLe(a.soHuy, a.tongDonLen),
      tyLeCham: tiLe(a.cham.daLam, a.cham.denHan),
      tyLeQuayLai: tiLe(a.khachCu, khach),
      giaTriTb: a.soDon ? Math.round(a.doanhThu / a.soDon) : null,
    },
    tuan,
  };
}
