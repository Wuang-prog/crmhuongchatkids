/**
 * SIMI ĐỀ XUẤT — NGƯỜI BẤM DUYỆT (agent giai đoạn 2, 01/12/2026). Phần thuần, có test.
 *
 * SIMI không ghi gì: công cụ đề xuất chỉ trả một BẢN NHÁP (`DeXuat`) hiện thành thẻ trong khung chat.
 * Người dùng sửa được nội dung rồi bấm "Đồng ý" — trình duyệt gọi ĐÚNG API mà màn thường dùng
 * (ghi chú, hẹn chăm, hẹn gọi, chia hàng chờ), nên quyền vẫn do API đó kiểm như khi bấm tay.
 */

export type DeXuatGhiChu = { loai: "ghi_chu"; leadId: number; tenKhach: string; noiDung: string };
/** cach "cham": hẹn chăm (resale_next_at, khách mình được giao chăm) · "goi": hẹn gọi lại (trạng thái hen_lai). */
export type DeXuatHen = { loai: "hen"; cach: "cham" | "goi"; leadId: number; tenKhach: string; luc: string; ghiChu: string };
export type PhanChia = { userId: number; ten: string; vaiTro: string; dangGiu: number; leadIds: number[] };
export type DeXuatChia = { loai: "chia_hang_cho"; tong: number; conLai: number; phuongAn: PhanChia[] };
export type DeXuat = DeXuatGhiChu | DeXuatHen | DeXuatChia;

/**
 * Chia `leadIds` (đã xếp thứ tự ưu tiên) cho người nhận. `canBang`: người đang giữ ít số cần gọi
 * nhận trước, tới khi mọi người ngang tải (dangGiu + nhận thêm); không cân bằng thì chia vòng đều.
 * Hoà thì theo thứ tự danh sách người nhận. Trả về chỉ người có nhận ít nhất 1 số.
 */
export function chiaHangCho(
  leadIds: number[],
  nguoi: { userId: number; ten: string; vaiTro: string; dangGiu: number }[],
  canBang: boolean,
): PhanChia[] {
  if (nguoi.length === 0) return [];
  const ds = nguoi.map((n) => ({ ...n, leadIds: [] as number[] }));
  leadIds.forEach((id, i) => {
    let chon = ds[i % ds.length];
    if (canBang) {
      chon = ds[0];
      for (const d of ds) if (d.dangGiu + d.leadIds.length < chon.dangGiu + chon.leadIds.length) chon = d;
    }
    chon.leadIds.push(id);
  });
  return ds.filter((d) => d.leadIds.length > 0);
}

/**
 * Giờ hẹn SIMI đưa ("YYYY-MM-DD HH:mm" giờ VN, hoặc chuỗi ISO có múi giờ) → Date. Giờ trần hiểu là giờ VN.
 * Sai định dạng, quá khứ (trừ 5 phút dung sai), hoặc xa hơn 180 ngày → null.
 */
export function docGioHen(v: unknown, now = Date.now()): Date | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  const tran = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(s);
  const d = tran ? new Date(`${tran[1]}T${tran[2]}:${tran[3]}:00+07:00`) : /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? new Date(s) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  if (d.getTime() < now - 5 * 60_000 || d.getTime() > now + 180 * 86_400_000) return null;
  return d;
}

/** Chuỗi cho ô `datetime-local` (giờ VN) từ ISO. */
export function chuoiGioVn(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
}

/** Ô `datetime-local` (giờ VN, không múi giờ) → ISO. */
export function isoTuGioVn(s: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  const d = new Date(`${s}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Che dãy số dài (SĐT, số tài khoản) trong ghi chú trước khi gửi sang AI. */
export function cheSoDai(s: string): string {
  return s.replace(/\d[\d .-]{7,}\d/g, (m) => (m.replace(/\D/g, "").length >= 8 ? "[số]" : m));
}
