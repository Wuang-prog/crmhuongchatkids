/**
 * NHẮC CHĂM KHÁCH THEO HẠNG THÀNH VIÊN (29/11/2026 — chủ: "nhắc nhở các bạn được phân chia
 * cho khách đó, các khách hạng bạc trở lên lâu ngày chưa mua, chưa chăm, các khách nào chỉ
 * cần còn thiếu bao nhiêu tiền để thăng hạng… để các sale nắm bắt được và chăm khách tốt hơn").
 *
 * Phần THUẦN (không CSDL, có test): xếp một khách vào 3 nhóm nhắc. Một khách có thể thuộc
 * nhiều nhóm cùng lúc (vd lâu chưa mua VÀ lâu chưa chăm).
 *  · lâu chưa mua — hạng Bạc trở lên (hạng thấp nhất trong cấu hình), đơn cuối ≥ `ngayMua` ngày
 *  · lâu chưa chăm — hạng Bạc trở lên, lần liên hệ cuối của nhân viên ≥ `ngayCham` ngày (hoặc chưa từng)
 *  · sắp lên hạng — còn thiếu ≤ `tyLeGan` × ngưỡng hạng kế (gồm cả khách CHƯA có hạng sắp lên Bạc)
 */
import { conThieuLenHang, hangHieuLuc, type HangTv } from "@/lib/hang-thanh-vien";

export const NGAY_CHUA_MUA = 60;
export const NGAY_CHUA_CHAM = 14;
/** "Sắp lên hạng" = còn thiếu ≤ 20% ngưỡng hạng kế (Bạc 5tr → thiếu ≤ 1tr; Vàng 20tr → ≤ 4tr). */
export const TY_LE_GAN_LEN_HANG = 0.2;

export type NguongNhac = { ngayMua: number; ngayCham: number; tyLeGan: number };
export const NGUONG_MAC_DINH: NguongNhac = {
  ngayMua: NGAY_CHUA_MUA,
  ngayCham: NGAY_CHUA_CHAM,
  tyLeGan: TY_LE_GAN_LEN_HANG,
};

export type KhachNhacVao = {
  tongMua: number;
  ghiDe: string | null;
  /** Đơn cuối (chưa huỷ/hoàn) hoặc đơn tái mua cuối. */
  muaCuoi: Date | null;
  /** Lần liên hệ cuối của NHÂN VIÊN (gọi, ghi chú, chăm, nhắn page, bấm xong việc chăm). */
  chamCuoi: Date | null;
};

export type KetQuaNhac = {
  hang: HangTv | null;
  lauChuaMua: boolean;
  lauChuaCham: boolean;
  sapLenHang: boolean;
  /** null = đã ở hạng cao nhất. */
  lenHang: { hang: HangTv; thieu: number } | null;
  soNgayMua: number | null;
  soNgayCham: number | null;
};

const NGAY = 86_400_000;
const soNgay = (tu: Date | null, den: Date) =>
  tu ? Math.max(0, Math.floor((den.getTime() - tu.getTime()) / NGAY)) : null;

/** Hạng thấp nhất (ds xếp cao → thấp). */
export function hangThapNhat(ds: HangTv[]): HangTv | null {
  return ds.length ? ds[ds.length - 1] : null;
}

/** Tổng "quy đổi" tối thiểu để một khách lọt vào danh sách (để SQL lọc sơ bộ). */
export function tongToiThieuXet(ds: HangTv[], tyLeGan = TY_LE_GAN_LEN_HANG): number {
  const thap = hangThapNhat(ds);
  return thap ? Math.floor(thap.tu * (1 - tyLeGan)) : 0;
}

export function xepNhac(k: KhachNhacVao, ds: HangTv[], bayGio: Date, n: NguongNhac = NGUONG_MAC_DINH): KetQuaNhac {
  const hang = hangHieuLuc(k.tongMua, k.ghiDe, ds);
  // Hạng ghi đè là SÀN: còn thiếu tính từ ngưỡng của hạng hiệu lực nếu cao hơn tổng mua thật.
  const tong = Math.max(k.tongMua, hang?.tu ?? 0);
  const lenHang = conThieuLenHang(tong, ds);
  const soNgayMua = soNgay(k.muaCuoi, bayGio);
  const soNgayCham = soNgay(k.chamCuoi, bayGio);
  const coHang = hang != null;
  return {
    hang,
    lauChuaMua: coHang && soNgayMua != null && soNgayMua >= n.ngayMua,
    lauChuaCham: coHang && (soNgayCham == null || soNgayCham >= n.ngayCham),
    sapLenHang: lenHang != null && lenHang.thieu > 0 && lenHang.thieu <= lenHang.hang.tu * n.tyLeGan,
    lenHang,
    soNgayMua,
    soNgayCham,
  };
}

/** Đọc ngưỡng từ query (?mua=&cham=) — kẹp trong khoảng hợp lý, sai thì mặc định. */
export function docNguong(sp: { mua?: string; cham?: string }): NguongNhac {
  const so = (v: string | undefined, md: number, max: number) => {
    const x = Number(v);
    return Number.isInteger(x) && x >= 1 && x <= max ? x : md;
  };
  return {
    ngayMua: so(sp.mua, NGAY_CHUA_MUA, 365),
    ngayCham: so(sp.cham, NGAY_CHUA_CHAM, 180),
    tyLeGan: TY_LE_GAN_LEN_HANG,
  };
}
