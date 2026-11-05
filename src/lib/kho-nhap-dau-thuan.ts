// TỒN ĐẦU + PHIẾU NHẬP — phần THUẦN (05/11/2026, test ở kho-nhap-dau-thuan.test.ts). Dùng được cả trình duyệt lẫn máy chủ.

export type DongPhieu = { thanhTien: number; tienCk: number; giaTri: number };

/** Thành tiền = SL × đơn giá; tiền CK = thành tiền × %; giá trị nhập = thành tiền − CK. Làm tròn tới đồng. */
export function tinhDongPhieu(sl: number, donGia: number, tyLeCk: number): DongPhieu {
  const thanhTien = Math.round(Math.max(0, sl) * Math.max(0, donGia));
  const pt = Math.min(100, Math.max(0, tyLeCk));
  const tienCk = Math.round((thanhTien * pt) / 100);
  return { thanhTien, tienCk, giaTri: thanhTien - tienCk };
}

/**
 * Ngày tồn đầu / ngày phiếu: không ở tương lai, không trước mốc reset kho. Trước mốc CRM không còn sổ xuất kho
 * (đơn lúc đó ghi "trước mốc"), nên tồn đầu ngày ấy không tính tiếp được.
 */
export function loiNgayKho(ngay: string, mocNgay: string, homNay: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay) || Number.isNaN(Date.parse(`${ngay}T00:00:00+07:00`))) return "Ngày không hợp lệ.";
  if (ngay > homNay) return "Ngày không được ở tương lai.";
  if (ngay < mocNgay) return `Ngày phải từ ${mocNgay.split("-").reverse().join("/")} (mốc tồn kho CRM) trở đi.`;
  return null;
}

/** Thời điểm ghi vào sổ cho phiếu: hôm nay = lúc này; ngày trước = 12h trưa ngày đó, không sớm hơn mốc. */
export function lucGhiPhieu(ngay: string, homNay: string, mocLuc: string, bayGio = new Date()): Date {
  if (ngay === homNay) return bayGio;
  const trua = new Date(`${ngay}T12:00:00+07:00`);
  const moc = new Date(mocLuc);
  return trua < moc ? moc : trua;
}

// ── ĐẨY PHIẾU SANG NHANH (05/11/2026) ──────────────────────────────────────────────────────────────────────

const DAU_CRM = /\[CRM:NK\d+\]/;

/** Mô tả phiếu trên Nhanh: dấu [CRM:NK…] đứng đầu để Nhanh có cắt bớt thì dấu vẫn còn. */
export function moTaPhieuNhanh(p: { soPhieu: string; ngay: string; ncc?: string | null; dienGiai?: string | null }): string {
  const phan = [`[CRM:${p.soPhieu}]`, `ngày hạch toán ${p.ngay.split("-").reverse().join("/")}`];
  if (p.ncc) phan.push(`NCC ${p.ncc}`);
  if (p.dienGiai) phan.push(p.dienGiai);
  return phan.join(" · ").slice(0, 250);
}

/** Phiếu Nhanh do CRM đẩy sang: CRM đã cộng tồn lúc lập phiếu, đọc ngược về thì không cộng lần nữa. */
export function laPhieuTuCrm(ghiChu: string | null | undefined): boolean {
  return DAU_CRM.test(ghiChu ?? "");
}

export type KetQuaDayNhanh = { loai: "ok"; billId: number } | { loai: "tu_choi"; loi: string } | { loai: "chua_ro" };

/**
 * Đọc phản hồi tạo phiếu. Chỉ coi là từ chối khi Nhanh TRẢ LỜI rõ code khác 1. Không có phản hồi hợp lệ thì
 * không biết phiếu đã tạo chưa; Nhanh không có mã chống trùng nên không được tự đẩy lại.
 */
export function docKetQuaDayNhanh(j: unknown): KetQuaDayNhanh {
  const r = (j ?? {}) as { code?: unknown; data?: { id?: unknown }; errorCode?: unknown; messages?: unknown };
  if (r.code === 1) {
    const id = Number(r.data?.id);
    return Number.isFinite(id) && id > 0 ? { loai: "ok", billId: id } : { loai: "chua_ro" };
  }
  if (r.code === 0 || r.errorCode != null) {
    if (r.errorCode === "ERR_403") return { loai: "tu_choi", loi: "Token Nhanh chưa có quyền tạo phiếu kho. Chủ cửa hàng cần cấp quyền màn hình kho cho ứng dụng trên Nhanh." };
    const tb = typeof r.messages === "string" ? r.messages : JSON.stringify(r.messages ?? r.errorCode ?? "không rõ lý do");
    return { loai: "tu_choi", loi: `Nhanh từ chối: ${tb}`.slice(0, 300) };
  }
  return { loai: "chua_ro" };
}
