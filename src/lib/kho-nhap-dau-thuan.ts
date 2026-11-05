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
