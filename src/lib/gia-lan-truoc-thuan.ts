// GIÁ KHÁCH NÀY MUA LẦN TRƯỚC — phần thuần (17/11/2026 — chủ chọn mục 1: "làm 1 trước đi").
//
// Ô đơn giá lúc lên đơn mặc định vẫn là GIÁ BÁN đã cài (không trôi theo đơn trước). Bên dưới
// hiện "Khách mua lần trước: …" — sale chạm 1 lần để dùng lại đúng giá + chiết khấu khách quen
// đã được hưởng. Hàm này đọc các đơn cũ (mới → cũ) và lấy, cho TỪNG MÃ SP, dòng gần nhất.
//
// Hai hình dạng dòng (đo 17/11/2026 trên CSDL thật):
//   - raw_response.products (Nhanh trả): id = mã SP Nhanh, price = nguyên giá,
//     discount = CK TRÊN 1 SẢN PHẨM, totalAmount = SL × (giá − CK).
//   - raw_request.products (CRM gửi):    id, price, discount = CK CẢ DÒNG, quantity.
// Ưu tiên response (đúng cái Nhanh ghi nhận); không có mới dùng request.

export type GiaLanTruoc = {
  /** Nguyên giá 1 sản phẩm lần trước. */
  gia: number;
  /** Chiết khấu trên 1 sản phẩm (0 = không giảm). */
  ckMotSp: number;
  /** Ngày đơn (ISO). */
  ngay: string;
};

export type DonCu = {
  createdAt: Date | string;
  rawRequest?: unknown;
  rawResponse?: unknown;
};

const so = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};

function dongCua(don: DonCu): { id: string; gia: number; ckMotSp: number }[] {
  const lay = (goc: unknown, ckLaCaDong: boolean) => {
    if (!goc || typeof goc !== "object") return null;
    const ds = (goc as Record<string, unknown>).products;
    if (!Array.isArray(ds) || ds.length === 0) return null;
    const ra: { id: string; gia: number; ckMotSp: number }[] = [];
    for (const x of ds) {
      if (!x || typeof x !== "object") continue;
      const o = x as Record<string, unknown>;
      const id = so(o.productId) || so(o.id);
      const gia = Math.round(so(o.price));
      if (!id || gia <= 0) continue; // quà tặng 0đ không phải "giá đã mua"
      const sl = Math.max(1, Math.round(so(o.quantity)) || 1);
      const ck = Math.max(0, so(o.discount));
      const ckMotSp = Math.min(gia, Math.round(ckLaCaDong ? ck / sl : ck));
      ra.push({ id: String(id), gia, ckMotSp });
    }
    return ra;
  };
  return lay(don.rawResponse, false) ?? lay(don.rawRequest, true) ?? [];
}

/** Từ các đơn cũ của khách → giá lần gần nhất theo mã SP Nhanh. Không phụ thuộc thứ tự đầu vào. */
export function giaLanTruocTuDon(dons: DonCu[]): Record<string, GiaLanTruoc> {
  const ra: Record<string, GiaLanTruoc> = {};
  const sx = [...dons].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  for (const d of sx) {
    const ngay = new Date(d.createdAt).toISOString();
    for (const x of dongCua(d)) if (!ra[x.id]) ra[x.id] = { gia: x.gia, ckMotSp: x.ckMotSp, ngay };
  }
  return ra;
}

/**
 * Điền lại vào dòng của form: nguyên giá + chiết khấu dòng. CK tròn % (5%, 7,5%) thì điền %
 * để đổi số lượng vẫn đúng; lẻ thì điền tiền CK cả dòng theo số lượng hiện tại.
 */
export function dienGiaLanTruoc(g: GiaLanTruoc, soLuong: number): { price: string; ckPct: string; ckTien: string } {
  if (g.ckMotSp <= 0) return { price: String(g.gia), ckPct: "", ckTien: "" };
  const pct = (g.ckMotSp / g.gia) * 100;
  const pctTron = Math.round(pct * 2) / 2;
  if (Math.abs(pct - pctTron) < 1e-9) return { price: String(g.gia), ckPct: String(pctTron), ckTien: "" };
  return { price: String(g.gia), ckPct: "", ckTien: String(g.ckMotSp * Math.max(1, soLuong)) };
}
