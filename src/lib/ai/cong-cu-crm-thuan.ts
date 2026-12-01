/**
 * Phần THUẦN của công cụ CRM cho SIMI (01/12/2026, lib/ai/cong-cu-crm.ts) — có test.
 * Bảng quyền theo vai trò khớp các màn tương ứng:
 *  · admin / QL: mọi công cụ, số cả job.
 *  · đội bán (sale, resale, CSKH page, Sale page): tra khách cả job (như tra cứu), đơn của mình /
 *    khách mình chăm, doanh số của chính mình, khách cần chăm + nhật ký của mình.
 *  · kế toán: doanh thu cả job + bảng nhân viên · marketing: doanh thu cả job.
 *  · kho: tra đơn (không tên khách, không tiền) + đơn tự vận chuyển tồn.
 */
import { docKy, type Ky } from "@/lib/ky-loc";

export type VaiTroCongCu = {
  admin: boolean;
  quanLy: boolean;
  kho: boolean;
  /** Doanh thu cả job (xemToanBoDon). */
  xemCaJob: boolean;
  traKhach: boolean;
  traDon: boolean;
  doanhThu: boolean;
  bangNhanVien: boolean;
  donTuVc: boolean;
};

const DOI_BAN = new Set(["sale", "resale", "cskh", "sale_page"]);

export function vaiTroCongCu(role: string): VaiTroCongCu {
  const admin = role === "admin";
  const quanLy = admin || role === "ql";
  const doiBan = DOI_BAN.has(role);
  const kho = role === "kho";
  const xemCaJob = quanLy || role === "ke_toan" || role === "marketing";
  return {
    admin,
    quanLy,
    kho,
    xemCaJob,
    traKhach: quanLy || doiBan,
    traDon: quanLy || doiBan || kho,
    doanhThu: xemCaJob || doiBan,
    bangNhanVien: quanLy || role === "ke_toan",
    donTuVc: quanLy || kho,
  };
}

/** SĐT che còn 3 số cuối — đủ để nhân viên nhận ra khách, không gửi số đầy đủ sang AI. */
export function sdtChe(phone: string | null | undefined): string {
  const so = (phone ?? "").replace(/\D/g, "");
  return so.length >= 3 ? `***${so.slice(-3)}` : "";
}

/** Kỳ từ tham số công cụ (kieu ngay/thang/nam + gia_tri); sai/trống → kỳ hiện tại. */
export function kyChoCongCu(kieu: unknown, giaTri: unknown, now = Date.now()): Ky {
  return docKy(typeof kieu === "string" ? kieu : undefined, typeof giaTri === "string" ? giaTri : undefined, now);
}

/** Rút gọn dòng nhật ký cho AI: giờ VN, người, khách, loại, nội dung ≤ 200 ký tự. */
export function baiNhatKyTheoNguoi(
  dong: { luc: string; nhanVien: string; ten: string; loai: string; noiDung: string }[],
  toiDa: number,
): { luc: string; nhanVien: string; khach: string; loai: string; noiDung: string }[] {
  return dong.slice(0, toiDa).map((d) => ({
    luc: new Date(d.luc).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }),
    nhanVien: d.nhanVien,
    khach: d.ten,
    loai: d.loai,
    noiDung: d.noiDung.length > 200 ? `${d.noiDung.slice(0, 200)}…` : d.noiDung,
  }));
}
