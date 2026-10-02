/**
 * TÀI KHOẢN NHẬN TIỀN CỌC / CHUYỂN KHOẢN — phần THUẦN (02/10/2026, chủ: "thêm ô Tài khoản
 * ngân hàng (TK nhận tiền cọc/ck)"). Test ở tai-khoan-nhan.test.ts.
 *
 * Nhanh BẮT BUỘC chọn tài khoản kế toán khi đơn có tiền cọc/CK: thiếu là từ chối cả đơn
 * ("Bạn chưa chọn tài khoản đặt cọc" — 6 đơn thật bị trả về, 06/09 → 01/10/2026). Danh
 * sách lấy từ /v3.0/accounting/account (lib/tai-khoan-nhan-nhanh.ts).
 */

export type TaiKhoanNhan = { id: number; ten: string; loai: "ngan_hang" | "tien_mat" };

type DongNhanh = { id?: unknown; type?: unknown; name?: unknown; status?: unknown };

/**
 * Chỉ tài khoản NGÂN HÀNG (type 1) / TIỀN MẶT (type 3) đang dùng (status 1). Bỏ các tài
 * khoản "Đối soát …" (đối soát COD hãng vận chuyển / sàn) — khách không chuyển vào đó.
 * Ngân hàng lên trước, rồi theo tên.
 */
export function locTaiKhoanNhan(ds: unknown): TaiKhoanNhan[] {
  if (!Array.isArray(ds)) return [];
  const ra: TaiKhoanNhan[] = [];
  for (const x of ds as DongNhanh[]) {
    const id = Number(x?.id);
    const type = Number(x?.type);
    const ten = typeof x?.name === "string" ? x.name.trim() : "";
    if (!Number.isInteger(id) || id <= 0 || !ten) continue;
    if (x.status != null && Number(x.status) !== 1) continue;
    if (type !== 1 && type !== 3) continue;
    if (/đối\s*soát/i.test(ten.normalize("NFC"))) continue;
    ra.push({ id, ten, loai: type === 1 ? "ngan_hang" : "tien_mat" });
  }
  return ra.sort((a, b) => (a.loai === b.loai ? a.ten.localeCompare(b.ten, "vi") : a.loai === "ngan_hang" ? -1 : 1));
}

/** Hình thức trả trước: "ck" = khách chuyển khoản (Nhanh `transfer`), "coc" = đặt cọc (Nhanh `deposit`). */
export type HinhThucTraTruoc = "ck" | "coc";

export function laHinhThucTraTruoc(v: unknown): v is HinhThucTraTruoc {
  return v === "ck" || v === "coc";
}

/** Đọc ngược từ request đã gửi (sửa đơn): số tiền, hình thức, tài khoản. */
export function docThanhToan(pay: unknown): { soTien: number; hinhThuc: HinhThucTraTruoc; taiKhoanId: number | null } {
  const p = (pay && typeof pay === "object" ? pay : {}) as Record<string, unknown>;
  const coc = Number(p.depositAmount) || 0;
  const ck = Number(p.transferAmount) || 0;
  if (coc > 0) return { soTien: coc, hinhThuc: "coc", taiKhoanId: Number(p.depositAccountId) || null };
  return { soTien: ck, hinhThuc: "ck", taiKhoanId: Number(p.transferAccountId) || null };
}
