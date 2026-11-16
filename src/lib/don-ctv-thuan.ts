// ════════════════════════════════════════════════════════════════════════════
// ĐƠN CTV — phần THUẦN (10/11/2026, test ở don-ctv-thuan.test.ts).
// Nhanh v3 KHÔNG ghi được "Mã giới thiệu" (channel.affiliate.code) qua order/edit — đo đơn 882081666: trả code 1 mà đọc lại
// vẫn trống. Nhãn đơn (info.tagIds) thì ghi chắc chắn → CTV hiện trên Nhanh bằng NHÃN: "CTV" (chung) và "CTV <MÃ>" (riêng
// từng CTV, nếu anh tạo trên Nhanh). Nhãn phải tạo trên Nhanh trước — API chỉ đọc danh sách, không tạo được.
// ════════════════════════════════════════════════════════════════════════════

export type NhanNhanh = { id: number; name: string; status?: number };

const chuan = (s: string) =>
  s
    .normalize("NFC")
    .toUpperCase()
    .replace(/[\s_:\-–—.]+/g, " ")
    .trim();

/** Id nhãn Nhanh gắn cho đơn CTV `ma`: nhãn chung "CTV" + nhãn riêng "CTV <MÃ>" (chấp nhận "CTV-MÃ", "CTV: MÃ"…), bỏ nhãn đã tắt. */
export function chonNhanCtv(tags: NhanNhanh[], ma: string): number[] {
  const song = tags.filter((t) => t.status == null || Number(t.status) === 1);
  const chung = song.find((t) => chuan(t.name) === "CTV");
  const rieng = song.find((t) => chuan(t.name) === `CTV ${chuan(ma)}`);
  return [chung?.id, rieng?.id].filter((x): x is number => typeof x === "number");
}

/** Id nhãn Nhanh đúng tên (không phân biệt hoa thường / khoảng trắng), bỏ nhãn đã tắt — vd nhãn "Upsale" (16/11/2026). */
export function chonNhanTheoTen(tags: NhanNhanh[], ten: string): number[] {
  const t = tags.find((x) => (x.status == null || Number(x.status) === 1) && chuan(x.name) === chuan(ten));
  return t ? [t.id] : [];
}

/** Gộp nhãn khách (Khách nội/tỉnh) với nhãn CTV, không trùng. */
export function gopNhan(...ds: (number[] | undefined)[]): number[] {
  return [...new Set(ds.flatMap((x) => x ?? []))];
}
