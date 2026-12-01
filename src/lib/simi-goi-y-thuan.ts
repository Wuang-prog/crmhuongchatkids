/**
 * TĂNG DOANH THU CÙNG SIMI (01/12/2026 — chủ: "simi sẽ như là 1 người trợ lý cho tất cả mọi người.
 * Các công việc cần làm, khách nào cần chăm, gợi ý nên chăm khách nào hôm nay để tăng doanh thu…
 * Simi sẽ tự thông báo về máy tất cả mọi người").
 *
 * Phần THUẦN (có test): MÁY chọn và xếp khách nên chăm hôm nay — Claude chỉ viết lời nhắn + câu mở
 * lời (lib/simi-goi-y.ts). Lý do nào cũng là sự thật đo được từ đơn / nhật ký, không đoán.
 *
 * Điểm (càng cao càng nên gọi hôm nay):
 *  · đến chu kỳ mua lại: ≥2 đơn và đã qua ~chu kỳ trung bình (0,9×–2×) · 1 đơn và 25–60 ngày
 *  · sắp lên hạng: thiếu ≤ 20% mốc hạng kế
 *  · khách lớn lâu chưa mua: có hạng và ≥ 60 ngày chưa mua
 *  · lâu chưa chăm: ≥ 14 ngày hoặc chưa từng
 *  · cộng theo giá trị khách (tổng mua, tối đa +20)
 *  · VỪA liên hệ trong 3 ngày → bỏ (để khách thở); đang có đơn chưa giao → bỏ.
 */
import { conThieuLenHang, hangHieuLuc, type HangTv } from "@/lib/hang-thanh-vien";

export type KhachUngVien = {
  leadId: number;
  ten: string;
  sdt: string;
  tongMua: number;
  ghiDe: string | null;
  soDon: number;
  /** Ngày giữa đơn đầu và đơn cuối (đơn đã giao) — tính chu kỳ mua. */
  ngayDauDenCuoi: number | null;
  soNgayMua: number | null;
  soNgayCham: number | null;
  dangCoDon: boolean;
  spGanNhat: string | null;
};

export type LyDo = "chu_ky" | "len_hang" | "lau_chua_mua" | "lau_chua_cham";

export const NHAN_LY_DO: Record<LyDo, string> = {
  chu_ky: "Đến chu kỳ mua lại",
  len_hang: "Sắp lên hạng",
  lau_chua_mua: "Khách lớn lâu chưa mua",
  lau_chua_cham: "Lâu chưa chăm",
};

export type GoiYKhach = KhachUngVien & {
  diem: number;
  lyDo: LyDo[];
  hang: string | null;
  lenHang: { hang: string; thieu: number } | null;
  chuKy: number | null;
};

export const SO_GOI_Y = 10;

/** Chu kỳ mua TB (ngày) — cần ≥ 2 đơn. */
export function chuKyMua(soDon: number, ngayDauDenCuoi: number | null): number | null {
  if (soDon < 2 || ngayDauDenCuoi == null || ngayDauDenCuoi <= 0) return null;
  return Math.max(15, Math.round(ngayDauDenCuoi / (soDon - 1)));
}

export function chamDiem(k: KhachUngVien, ds: HangTv[]): GoiYKhach | null {
  if (k.dangCoDon) return null;
  if (k.soNgayCham != null && k.soNgayCham < 3) return null;
  const hangTv = hangHieuLuc(k.tongMua, k.ghiDe, ds);
  const tong = Math.max(k.tongMua, hangTv?.tu ?? 0);
  const len = conThieuLenHang(tong, ds);
  const chuKy = chuKyMua(k.soDon, k.ngayDauDenCuoi);
  const lyDo: LyDo[] = [];
  let diem = 0;

  if (k.soNgayMua != null) {
    if (chuKy != null && k.soNgayMua >= chuKy * 0.9 && k.soNgayMua <= chuKy * 2) {
      lyDo.push("chu_ky");
      diem += 40;
    } else if (k.soDon === 1 && k.soNgayMua >= 25 && k.soNgayMua <= 60) {
      lyDo.push("chu_ky");
      diem += 25;
    }
  }
  if (len && len.thieu > 0 && len.thieu <= len.hang.tu * 0.2) {
    lyDo.push("len_hang");
    diem += 30 + Math.round(10 * (1 - len.thieu / (len.hang.tu * 0.2)));
  }
  if (hangTv && k.soNgayMua != null && k.soNgayMua >= 60 && !lyDo.includes("chu_ky")) {
    lyDo.push("lau_chua_mua");
    diem += 20;
  }
  if (k.soNgayCham == null || k.soNgayCham >= 14) {
    lyDo.push("lau_chua_cham");
    diem += 15;
  }
  // Chỉ "lâu chưa chăm" mà không có cơ hội mua nào thì không đủ để vào danh sách gợi ý.
  if (lyDo.length === 0 || (lyDo.length === 1 && lyDo[0] === "lau_chua_cham" && !hangTv)) return null;
  diem += Math.min(20, Math.floor(k.tongMua / 5_000_000) * 2);
  return {
    ...k,
    diem,
    lyDo,
    hang: hangTv?.ten ?? null,
    lenHang: len ? { hang: len.hang.ten, thieu: len.thieu } : null,
    chuKy,
  };
}

/** Xếp ứng viên → tối đa `n` gợi ý, điểm cao trước, hoà thì khách mua nhiều trước. */
export function chonGoiY(ds: KhachUngVien[], hang: HangTv[], n = SO_GOI_Y): GoiYKhach[] {
  return ds
    .map((k) => chamDiem(k, hang))
    .filter((x): x is GoiYKhach => x != null)
    .sort((a, b) => b.diem - a.diem || b.tongMua - a.tongMua)
    .slice(0, n);
}

export type ViecHomNay = {
  chamDenHan: number;
  chamQuaHan: number;
  henGoi: number;
  soMoiChuaGoi: number;
  henCham: number;
};

/** Lời nhắn khi không có AI (hết credit / lỗi) — vẫn đủ ý, không tiền, không SĐT. */
export function loiNhanMau(ten: string, v: ViecHomNay, soGoiY: number): string {
  const viec = [
    v.chamDenHan + v.chamQuaHan > 0 ? `${v.chamDenHan + v.chamQuaHan} việc chăm (${v.chamQuaHan} quá hạn)` : null,
    v.henGoi > 0 ? `${v.henGoi} hẹn gọi tới giờ` : null,
    v.soMoiChuaGoi > 0 ? `${v.soMoiChuaGoi} số mới chưa gọi` : null,
    v.henCham > 0 ? `${v.henCham} hẹn chăm` : null,
  ].filter(Boolean);
  const dau = `Chào ${ten}! `;
  const giua = viec.length ? `Hôm nay có ${viec.join(", ")}. ` : "Hôm nay chưa có việc đến hạn. ";
  return dau + giua + (soGoiY > 0 ? `SIMI gợi ý ${soGoiY} khách nên chăm để tăng doanh thu, bắt đầu từ khách đầu danh sách nhé.` : "");
}

/** Nội dung thông báo đẩy buổi sáng — không tiền, không SĐT, không tên khách. */
export function thongBaoSang(ten: string, v: ViecHomNay, soGoiY: number, job?: string) {
  const phan = [
    v.chamDenHan + v.chamQuaHan > 0 ? `${v.chamDenHan + v.chamQuaHan} việc chăm` : null,
    v.henGoi + v.soMoiChuaGoi > 0 ? `${v.henGoi + v.soMoiChuaGoi} khách cần gọi` : null,
    soGoiY > 0 ? `${soGoiY} khách SIMI gợi ý chăm để tăng doanh thu` : null,
  ].filter(Boolean);
  return {
    tieuDe: `✨ SIMI${job ? ` · ${job}` : ""}: chào ${ten}, việc hôm nay`,
    noiDung: phan.length ? `${phan.join(" · ")}. Mở để xem gợi ý.` : "Hôm nay chưa có việc đến hạn. Mở để xem khách nên chăm.",
    url: "/tang-doanh-thu",
    tag: "simi-sang",
  };
}
