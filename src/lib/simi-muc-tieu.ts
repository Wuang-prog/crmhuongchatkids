import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { doanhThuTheoNguon } from "@/lib/doanh-thu-nguon";
import { tongDoanhThuSan } from "@/lib/doanh-thu-san";
import { donChoXuLy } from "@/lib/don-hien-tai";
import { dsKhachDangCho } from "@/lib/khach-dang-cho";
import { docKy } from "@/lib/ky-loc";
import { NGUONG_CAO } from "@/lib/inbox-tiem-nang-thuan";
import { dsKhachNhac } from "@/lib/nhac-cham-hang";
import { NGUONG_MAC_DINH } from "@/lib/nhac-cham-hang-thuan";
import { nhomCuaNguon, TEN_NHOM } from "@/lib/nhom-nguon-don";
import { NHAN_TRANG_THAI, tinhBamMucTieu, type BamMucTieu, type NhomBoPhan } from "@/lib/simi-muc-tieu-thuan";
import { formatMoney } from "@/lib/format";

// SIMI BÁM MỤC TIÊU (04/12/2026) — phần đọc số. Xem simi-muc-tieu-thuan.ts. Doanh thu CÙNG LUẬT thẻ
// "Tổng doanh số" trên Dashboard (đơn Nhanh lên trong kỳ trừ huỷ/hoàn, theo nguồn → nhóm, + Shopee).

const ADMIN = { role: "admin" } as Pick<User, "role">;

async function theoNhom(projectId: number, from: Date, to: Date): Promise<{ nhom: NhomBoPhan; ten: string; daDat: number }[]> {
  if (to.getTime() < from.getTime()) return [];
  const ky = { from, to };
  const [ds, san] = await Promise.all([doanhThuTheoNguon(projectId, ky, ky, ADMIN), tongDoanhThuSan(projectId, from, to)]);
  const m = new Map<NhomBoPhan, number>();
  for (const x of ds) {
    const n = nhomCuaNguon(x.nguon);
    m.set(n, (m.get(n) ?? 0) + x.doanhThu);
  }
  if (san.doanhThu) m.set("shopee", (m.get("shopee") ?? 0) + san.doanhThu);
  return [...m.entries()].map(([nhom, daDat]) => ({ nhom, ten: TEN_NHOM[nhom], daDat }));
}

const cong = (ds: { daDat: number }[]) => ds.reduce((t, x) => t + x.daDat, 0);

/**
 * Bám mục tiêu cho ngày `homNay` (VN "YYYY-MM-DD"): số tới HẾT HÔM QUA. `biet` = số báo cáo sáng đã có
 * sẵn (hàng chờ, việc quá hạn, mã sắp hết) để khỏi đếm lại.
 */
export async function bamMucTieu(
  projectId: number,
  homNay: string,
  biet?: { hangCho: number; viecQuaHan: number; khoSapHet: number },
): Promise<BamMucTieu> {
  const thang = homNay.slice(0, 7);
  const nam = homNay.slice(0, 4);
  const dauThang = docKy("thang", thang).from;
  const dauHomNay = docKy("ngay", homNay).from;
  const hetHomQua = new Date(dauHomNay.getTime() - 1);
  const dauHomQua = new Date(dauHomNay.getTime() - 86_400_000);
  const [y, m] = thang.split("-").map(Number);
  const t3 = m > 3 ? `${y}-${String(m - 3).padStart(2, "0")}` : `${y - 1}-${String(m + 9).padStart(2, "0")}`;
  const dau3Thang = docKy("thang", t3).from;
  const mt = await db.execute<{ thang: string; doanh_thu: number }>(sql`
    select thang, doanh_thu from muc_tieu_thang where project_id = ${projectId} and thang like ${`${nam}-%`} and doanh_thu > 0`);
  // Năm so từ tháng ĐẦU TIÊN có đặt mục tiêu (2026 đặt từ tháng 9 — cộng doanh thu từ tháng 1 thì % năm cao ảo).
  const tuThangNam = mt.rows.map((r) => r.thang).filter((t) => t <= thang).sort()[0] ?? `${nam}-01`;

  const [nhomThang, nhom3, nhomNam, homQua, dem, khachCho, cho, nhac] = await Promise.all([
    theoNhom(projectId, dauThang, hetHomQua),
    theoNhom(projectId, dau3Thang, new Date(dauThang.getTime() - 1)),
    theoNhom(projectId, docKy("thang", tuThangNam).from, hetHomQua),
    theoNhom(projectId, dauHomQua, hetHomQua),
    db.execute<{ cho_len: number; inbox: number; viec_nay: number; hang_cho: number; qua_han: number }>(sql`
      select
        (select count(*) from cho_len_don where project_id = ${projectId} and trang_thai = 'cho')::int as cho_len,
        (select count(*) from inbox_tiem_nang where project_id = ${projectId} and trang_thai = 'cho' and diem >= ${NGUONG_CAO})::int as inbox,
        (select count(*) from care_tasks where project_id = ${projectId} and status = 'cho'
           and due_at >= ${dauHomNay} and due_at < ${new Date(dauHomNay.getTime() + 86_400_000)})::int as viec_nay,
        (select count(*) from leads where project_id = ${projectId} and status = 'cho_chia' and an_luc is null and gop_vao is null)::int as hang_cho,
        (select count(*) from care_tasks where project_id = ${projectId} and status = 'cho' and due_at < ${dauHomNay})::int as qua_han`),
    dsKhachDangCho(projectId, { tuPhut: 5, toiDaGio: 24 }),
    donChoXuLy(projectId, ADMIN),
    dsKhachNhac(projectId, NGUONG_MAC_DINH).catch(() => []),
  ]);
  const d = dem.rows[0];
  return tinhBamMucTieu({
    homNay,
    mucTieuThang: Number(mt.rows.find((r) => r.thang === thang)?.doanh_thu ?? 0) || null,
    nhomThang,
    nhom3Thang: nhom3.map((x) => ({ nhom: x.nhom, doanhThu: x.daDat })),
    homQua: cong(homQua),
    mucTieuNam: Object.fromEntries(mt.rows.map((r) => [r.thang, Number(r.doanh_thu)])),
    daDatNam: cong(nhomNam),
    tuThangNam,
    donBay: {
      choLenDon: Number(d?.cho_len ?? 0),
      khachDangCho: khachCho.length,
      inboxTiemNang: Number(d?.inbox ?? 0),
      donWebCho: cho.web,
      hangCho: biet?.hangCho ?? Number(d?.hang_cho ?? 0),
      viecChamHomNay: Number(d?.viec_nay ?? 0),
      viecQuaHan: biet?.viecQuaHan ?? Number(d?.qua_han ?? 0),
      khachLauChuaMua: nhac.filter((k) => k.lauChuaMua).length,
      khachSapLenHang: nhac.filter((k) => k.sapLenHang).length,
      khoSapHet: biet?.khoSapHet ?? 0,
    },
  });
}
/** Số bám mục tiêu viết sẵn bằng chữ cho AI (tiền dạng 1.234.000đ) — AI không tự tính. */
export function moTaMucTieuChoAi(b: BamMucTieu) {
  const f = formatMoney;
  return {
    thang: b.thang,
    trangThai: NHAN_TRANG_THAI[b.trangThai],
    mucTieuThang: f(b.mucTieu ?? 0),
    daDatToiHetHomQua: `${f(b.daDat)} (${b.phanTram}%)`,
    leRaPhaiDat: `${b.phanTramLeRa}% (đã qua ${b.ngayDaQua}/${b.soNgayThang} ngày)`,
    nhipThucTeMoiNgay: f(b.nhipThucTe),
    duKienCuoiThangNeuGiuNhip: f(b.duKienCuoiThang),
    thieuNeuGiuNhip: f(b.thieuDuKien),
    chiTieuHomNayVaMoiNgayConLai: f(b.canHomNay ?? 0),
    ngayConLaiTinhCaHomNay: b.ngayConLai,
    homQua: `${f(b.homQua)} (${b.phanTramHomQua ?? 0}% bình quân ngày ${f(b.binhQuanNgay ?? 0)})`,
    nam:
      b.nam.mucTieu > 0
        ? {
            mucTieuCacThangDaDat: `${f(b.nam.mucTieu)} (${b.nam.soThangDat} tháng đã đặt)`,
            daDat: `${f(b.nam.daDat)} (${b.nam.phanTram}%) — tính từ tháng ${b.nam.tuThang}, tháng đầu có mục tiêu`,
            leRaPhaiDatToiHomQua: `${f(b.nam.leRa)} (${b.nam.phanTramLeRa}%)`,
          }
        : "chưa đặt mục tiêu các tháng trong năm",
    boPhan: b.boPhan.map((p) => ({
      boPhan: p.ten,
      chiTieuDeXuat: `${f(p.chiTieu)} (${Math.round(p.tiTrong * 100)}% theo 3 tháng trước)`,
      daDat: `${f(p.daDat)} (${p.phanTram}%, lẽ ra ${p.phanTramLeRa}%)`,
      canMoiNgayTuHomNay: f(p.canMoiNgay),
    })),
    donBay: {
      khachChotChuaLenDon: b.donBay.choLenDon,
      khachInboxTiemNangCao: b.donBay.inboxTiemNang,
      khachDangChoTraLoi: b.donBay.khachDangCho,
      donWebChuaLen: b.donBay.donWebCho,
      hangChoChuaChia: b.donBay.hangCho,
      viecChamDenHanHomNay: b.donBay.viecChamHomNay,
      viecChamQuaHan: b.donBay.viecQuaHan,
      khachHangLauChuaMua: b.donBay.khachLauChuaMua,
      khachSapLenHang: b.donBay.khachSapLenHang,
      maBanChaySapHet: b.donBay.khoSapHet,
    },
  };
}
