/**
 * HẠNG KHÁCH — một con số nói "khách này đáng giá thế nào" (18/09/2026).
 *
 * Vì sao: CRM đã có đủ số đơn, tổng tiền, ngày giao, đơn trả — nhưng nằm rải ở 4 bảng.
 * QL chia số chăm sóc phải mở từng khách mới biết ai mua 8 đơn, ai boom hàng. Một nhãn
 * duy nhất tính từ dữ liệu đơn THẬT (shipping_orders) để mọi màn hình nói cùng một thứ.
 *
 * Luật (chủ chốt 18/09/2026 — đổi ngưỡng ở NGUONG_HANG, KHÔNG rải số vào UI):
 *   • Rủi ro     : có ≥1 đơn trả hàng/hủy, trừ khi đã là VIP (10 đơn tốt + 1 trả vẫn VIP,
 *                  nhưng vẫn cắm cờ `coDonHong` để CSKH biết).
 *   • VIP        : ≥5 đơn giao thành công HOẶC tổng tiền ≥ 10 triệu.
 *   • Thân thiết : 2–4 đơn.
 *   • Mới        : 1 đơn.
 *   • Tiềm năng  : chưa mua (có lead / có chat).
 *   • Ngủ đông   : CỜ phụ, không phải hạng — đã mua nhưng đơn cuối > 180 ngày.
 *
 * Thuần, không phụ thuộc server — test được, import được từ client component.
 */

export const NGUONG_HANG = {
  VIP_DON: 5,
  VIP_TIEN: 10_000_000,
  THAN_THIET_DON: 2,
  NGU_DONG_NGAY: 180,
} as const;

export const HANG_KHACH = [
  "vip",
  "than_thiet",
  "moi",
  "tiem_nang",
  "rui_ro",
] as const;
export type HangKhach = (typeof HANG_KHACH)[number];

export function isHangKhach(v: unknown): v is HangKhach {
  return typeof v === "string" && (HANG_KHACH as readonly string[]).includes(v);
}

export type DauVaoHang = {
  /** Đơn giao THÀNH CÔNG (shipping_orders.status = da_giao, hoặc lead chốt chưa lên Nhanh). */
  soDonGiao: number;
  /** Tổng COD các đơn giao thành công (VND). */
  tongTien: number;
  /** Đơn trả hàng / hủy. */
  soDonHong: number;
  /** Đơn giao thành công gần nhất — để tính ngủ đông. */
  donCuoiAt: Date | string | null;
};

export type KetQuaHang = {
  hang: HangKhach;
  /** Đã mua nhưng im lặng quá NGU_DONG_NGAY. */
  nguDong: boolean;
  /** Có đơn trả/hủy (kể cả khi hạng vẫn là VIP). */
  coDonHong: boolean;
  /** Số ngày kể từ đơn cuối; null = chưa mua. */
  ngayTuDonCuoi: number | null;
};

export function tinhHangKhach(v: DauVaoHang, now = Date.now()): KetQuaHang {
  const soDon = Math.max(0, v.soDonGiao | 0);
  const hong = Math.max(0, v.soDonHong | 0);
  const tien = Math.max(0, Number(v.tongTien) || 0);

  let ngayTuDonCuoi: number | null = null;
  if (v.donCuoiAt) {
    const t = new Date(v.donCuoiAt).getTime();
    if (Number.isFinite(t)) ngayTuDonCuoi = Math.max(0, Math.floor((now - t) / 86_400_000));
  }

  const laVip = soDon >= NGUONG_HANG.VIP_DON || tien >= NGUONG_HANG.VIP_TIEN;
  let hang: HangKhach;
  if (hong >= 1 && !laVip) hang = "rui_ro";
  else if (laVip) hang = "vip";
  else if (soDon >= NGUONG_HANG.THAN_THIET_DON) hang = "than_thiet";
  else if (soDon === 1) hang = "moi";
  else hang = "tiem_nang";

  return {
    hang,
    nguDong:
      soDon > 0 &&
      ngayTuDonCuoi !== null &&
      ngayTuDonCuoi > NGUONG_HANG.NGU_DONG_NGAY,
    coDonHong: hong >= 1,
    ngayTuDonCuoi,
  };
}

/**
 * ĐIỂM KHÁCH 0–100 (trang Thông tin khách hàng, 18/09/2026) — cùng đầu vào với hạng,
 * nhưng liên tục để so hai khách cùng hạng. Công thức MINH BẠCH, không "AI":
 *   • Tần suất  0–35: số đơn giao / 7 đơn (trần)
 *   • Giá trị   0–35: tổng tiền / 10 triệu (trần)
 *   • Gần đây   0–30: 30 điểm nếu mua trong 30 ngày, giảm đều về 0 ở 365 ngày
 *   • Trừ 15 điểm mỗi đơn trả/hủy (không âm)
 * Chưa mua gì → 0. Đổi trọng số ở DIEM_TRONG_SO.
 */
export const DIEM_TRONG_SO = {
  TAN_SUAT: 35,
  TAN_SUAT_TRAN_DON: 7,
  GIA_TRI: 35,
  GIA_TRI_TRAN: 10_000_000,
  GAN_DAY: 30,
  GAN_DAY_TOT_NGAY: 30,
  GAN_DAY_HET_NGAY: 365,
  PHAT_DON_HONG: 15,
} as const;

export type DiemKhach = {
  diem: number;
  /** Ba thành phần đã tính, để giải thích cho người xem. */
  tanSuat: number;
  giaTri: number;
  ganDay: number;
  phat: number;
  nhan: string;
};

export function tinhDiemKhach(v: DauVaoHang, now = Date.now()): DiemKhach {
  const W = DIEM_TRONG_SO;
  const soDon = Math.max(0, v.soDonGiao | 0);
  const tien = Math.max(0, Number(v.tongTien) || 0);
  const hong = Math.max(0, v.soDonHong | 0);
  const tanSuat = Math.min(soDon, W.TAN_SUAT_TRAN_DON) / W.TAN_SUAT_TRAN_DON * W.TAN_SUAT;
  const giaTri = Math.min(tien, W.GIA_TRI_TRAN) / W.GIA_TRI_TRAN * W.GIA_TRI;
  let ganDay = 0;
  if (soDon > 0 && v.donCuoiAt) {
    const t = new Date(v.donCuoiAt).getTime();
    if (Number.isFinite(t)) {
      const ngay = Math.max(0, (now - t) / 86_400_000);
      if (ngay <= W.GAN_DAY_TOT_NGAY) ganDay = W.GAN_DAY;
      else if (ngay >= W.GAN_DAY_HET_NGAY) ganDay = 0;
      else
        ganDay =
          W.GAN_DAY *
          (1 - (ngay - W.GAN_DAY_TOT_NGAY) / (W.GAN_DAY_HET_NGAY - W.GAN_DAY_TOT_NGAY));
    }
  }
  const phat = hong * W.PHAT_DON_HONG;
  const diem = Math.max(0, Math.min(100, Math.round(tanSuat + giaTri + ganDay - phat)));
  const nhan =
    diem >= 80
      ? "Khách hàng tiềm năng cao"
      : diem >= 50
        ? "Tiềm năng khá"
        : diem >= 20
          ? "Cần chăm thêm"
          : hong > 0
            ? "Rủi ro trả / hủy"
            : soDon > 0
              ? "Đã lâu không mua"
              : "Chưa mua hàng";
  return {
    diem,
    tanSuat: Math.round(tanSuat),
    giaTri: Math.round(giaTri),
    ganDay: Math.round(ganDay),
    phat,
    nhan,
  };
}

/**
 * Nhãn + màu cho từng hạng. Màu bám token trạng thái sẵn có của theme (không thêm màu mới):
 * VIP dùng `--accent-warm` (vàng), thân thiết `--status-chot`, rủi ro `--status-bo`.
 */
export const HANG_META: Record<
  HangKhach,
  { label: string; moTa: string; cssVar: string; thuTu: number }
> = {
  vip: {
    label: "VIP",
    moTa: `≥${NGUONG_HANG.VIP_DON} đơn hoặc ≥${NGUONG_HANG.VIP_TIEN / 1_000_000} triệu`,
    cssVar: "--accent-warm",
    thuTu: 0,
  },
  than_thiet: {
    label: "Thân thiết",
    moTa: `${NGUONG_HANG.THAN_THIET_DON}–${NGUONG_HANG.VIP_DON - 1} đơn`,
    cssVar: "--status-chot",
    thuTu: 1,
  },
  moi: {
    label: "Mới mua",
    moTa: "1 đơn",
    cssVar: "--status-len-don",
    thuTu: 2,
  },
  tiem_nang: {
    label: "Tiềm năng",
    moTa: "chưa mua",
    cssVar: "--status-moi",
    thuTu: 3,
  },
  rui_ro: {
    label: "Rủi ro",
    moTa: "có đơn trả / hủy",
    cssVar: "--status-bo",
    thuTu: 4,
  },
};

/** Thứ tự hiện trong select lọc: giá trị cao trước. */
export const HANG_KHACH_LOC: { value: HangKhach; label: string }[] = [
  ...HANG_KHACH,
]
  .sort((a, b) => HANG_META[a].thuTu - HANG_META[b].thuTu)
  .map((h) => ({ value: h, label: HANG_META[h].label }));
