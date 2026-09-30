/**
 * HẠNG THÀNH VIÊN theo TỔNG ĐÃ MUA (đơn Nhanh đã giao, mọi hồ sơ cùng SĐT trong job — cột
 * `leads.tong_mua`). Dưới hạng thấp nhất: chưa có hạng, không giảm.
 *
 * 30/09/2026 — chủ đổi ngưỡng + thêm Platinum, và muốn ADMIN TỰ CHỈNH: danh sách hạng giờ
 * nằm trong CSDL (`hang_thanh_vien_cau_hinh`, sửa ở /settings/hang-thanh-vien), mảng dưới
 * chỉ là MẶC ĐỊNH khi chưa ai lưu. Mọi hàm nhận `ds` — phía máy chủ lấy bằng
 * `layDsHangTv()` (hang-thanh-vien-db.ts), phía trình duyệt bằng `useDsHangTv()`.
 *
 * Khác "hạng khách" cũ (VIP / thân thiết / mới / rủi ro — theo HÀNH VI mua): hạng thành
 * viên là QUYỀN LỢI giảm giá, nhân viên cần biết để áp khi lên đơn.
 */

/** Bảng màu cho nhãn hạng — admin chọn một trong các khoá này (mau-hang-tv.ts). */
export const MAU_HANG_TV = ["silver", "gold", "diamond", "platinum", "ruby", "emerald", "bronze"] as const;
export type MauHangTv = (typeof MAU_HANG_TV)[number];

export type HangTv = {
  /** Mã ổn định (dùng cho lọc ?tv= và gửi web) — chữ thường, số, gạch. */
  khoa: string;
  ten: string;
  /** Tổng đã mua TỪ mức này (đồng) — hạng kế trên là trần (không gồm). */
  tu: number;
  /** % giảm tự điền khi lên đơn mới. */
  giam: number;
  mau: MauHangTv;
};

/** Mặc định (chủ chốt 30/09/2026; % giảm khớp bảng của web huongchatkids.vn 01/10/2026:
 *  5 / 7 / 10 / 12). Xếp TỪ CAO XUỐNG THẤP. */
export const HANG_TV_MAC_DINH: HangTv[] = [
  { khoa: "platinum", ten: "Platinum", tu: 100_000_000, giam: 12, mau: "platinum" },
  { khoa: "diamond", ten: "Diamond", tu: 40_000_000, giam: 10, mau: "diamond" },
  { khoa: "gold", ten: "Gold", tu: 20_000_000, giam: 7, mau: "gold" },
  { khoa: "silver", ten: "Silver", tu: 5_000_000, giam: 5, mau: "silver" },
];

export function hangThanhVien(
  tongMua: number | null | undefined,
  ds: HangTv[] = HANG_TV_MAC_DINH,
): HangTv | null {
  const t = Number(tongMua ?? 0);
  return ds.find((h) => t >= h.tu) ?? null;
}

/** Còn bao nhiêu nữa thì lên hạng kế (null = đã cao nhất). */
export function conThieuLenHang(
  tongMua: number | null | undefined,
  ds: HangTv[] = HANG_TV_MAC_DINH,
): { hang: HangTv; thieu: number } | null {
  const t = Number(tongMua ?? 0);
  const ke = [...ds].reverse().find((h) => t < h.tu);
  return ke ? { hang: ke, thieu: ke.tu - t } : null;
}

export function timHangTv(khoa: unknown, ds: HangTv[] = HANG_TV_MAC_DINH): HangTv | null {
  return ds.find((h) => h.khoa === khoa) ?? null;
}

/**
 * Khoảng tổng mua của một hạng — để LỌC theo hạng (trang Thông tin khách hàng, Excel).
 * `den` = ngưỡng hạng kế trên (không gồm), null = không trần.
 */
export function khoangHangTv(h: HangTv, ds: HangTv[] = HANG_TV_MAC_DINH): { tu: number; den: number | null } {
  const i = ds.findIndex((x) => x.khoa === h.khoa);
  return { tu: h.tu, den: i > 0 ? ds[i - 1].tu : null };
}

const TOI_DA = 8;

/**
 * Kiểm + chuẩn hoá danh sách admin gửi lên. Trả lỗi tiếng Việt khi sai. Kết quả xếp từ
 * cao xuống thấp — mọi hàm trên dựa vào thứ tự này.
 */
export function chuanHoaDsHang(
  vao: unknown,
): { ok: true; ds: HangTv[] } | { ok: false; loi: string } {
  if (!Array.isArray(vao) || vao.length === 0) return { ok: false, loi: "Cần ít nhất 1 hạng." };
  if (vao.length > TOI_DA) return { ok: false, loi: `Tối đa ${TOI_DA} hạng.` };
  const ds: HangTv[] = [];
  for (const x of vao as Record<string, unknown>[]) {
    const ten = String(x?.ten ?? "").trim().slice(0, 30);
    if (!ten) return { ok: false, loi: "Hạng nào cũng phải có tên." };
    const tu = Math.round(Number(x?.tu));
    if (!Number.isFinite(tu) || tu <= 0) return { ok: false, loi: `Hạng ${ten}: mức tổng mua phải lớn hơn 0.` };
    const giam = Number(x?.giam ?? 0);
    if (!Number.isFinite(giam) || giam < 0 || giam > 50) {
      return { ok: false, loi: `Hạng ${ten}: % giảm phải từ 0 đến 50.` };
    }
    const mau = (MAU_HANG_TV as readonly string[]).includes(String(x?.mau)) ? (x.mau as MauHangTv) : "silver";
    const khoa = taoKhoa(String(x?.khoa ?? "") || ten);
    if (!khoa) return { ok: false, loi: `Hạng ${ten}: tên cần có chữ hoặc số.` };
    ds.push({ khoa, ten, tu, giam: Math.round(giam * 10) / 10, mau });
  }
  const trung = (f: (h: HangTv) => unknown) => new Set(ds.map(f)).size !== ds.length;
  if (trung((h) => h.ten.toLowerCase())) return { ok: false, loi: "Có hai hạng trùng tên." };
  if (trung((h) => h.khoa)) return { ok: false, loi: "Có hai hạng trùng mã." };
  if (trung((h) => h.tu)) return { ok: false, loi: "Có hai hạng cùng mức tổng mua." };
  ds.sort((a, b) => b.tu - a.tu);
  return { ok: true, ds };
}

/** "Kim Cương 2" → "kim-cuong-2". */
export function taoKhoa(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
}

/**
 * HẠNG HIỆU LỰC (30/09/2026 — admin nâng hạng tay): cao hơn giữa hạng theo tổng mua và hạng
 * admin đặt (`leads.hang_tv_ghi_de`). Ghi đè là SÀN — khách mua thêm vượt lên thì lên tiếp.
 * Mã ghi đè không còn trong danh sách (admin xoá hạng đó) → bỏ qua. `nangTay` = đang nhờ
 * ghi đè mới được hạng này.
 */
export function hangHieuLuc(
  tongMua: number | null | undefined,
  ghiDe: string | null | undefined,
  ds: HangTv[] = HANG_TV_MAC_DINH,
): (HangTv & { nangTay: boolean }) | null {
  const theoTien = hangThanhVien(tongMua, ds);
  const tay = ghiDe ? timHangTv(ghiDe, ds) : null;
  if (tay && (!theoTien || tay.tu > theoTien.tu)) return { ...tay, nangTay: true };
  return theoTien ? { ...theoTien, nangTay: false } : null;
}

/** Tổng mua "quy đổi" để lọc/đếm bằng SQL: max(tổng mua, ngưỡng của hạng ghi đè). */
export function tongHieuLuc(
  tongMua: number | null | undefined,
  ghiDe: string | null | undefined,
  ds: HangTv[] = HANG_TV_MAC_DINH,
): number {
  const tay = ghiDe ? timHangTv(ghiDe, ds) : null;
  return Math.max(Number(tongMua ?? 0), tay?.tu ?? 0);
}
