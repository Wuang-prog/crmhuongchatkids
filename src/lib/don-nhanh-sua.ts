/**
 * ĐƠN BỊ SỬA TRÊN NHANH — phần THUẦN (test ở don-nhanh-sua.test.ts).
 *
 * 02/10/2026 — chủ: "khi sửa bất cứ thông tin gì (giá hay thêm sản phẩm) trên Nhanh thì CRM
 * cũng tự động sửa luôn". Trước đây đơn CRM tạo tính tiền theo `raw_request` (CRM gửi đi) và
 * `raw_response` chỉ được ghi lại khi ĐỔI TRẠNG THÁI → kho/sale sửa giá, thêm SP trên Nhanh
 * thì doanh thu, COD, lịch sử mua trong CRM vẫn số cũ (đo 30 ngày: 3/165 đơn lệch).
 * Giờ: cron đồng bộ so "vân tay" dòng SP + COD; khác là ghi bản Nhanh mới + nhật ký lead.
 * Tiền hàng đọc từ dòng SP Nhanh khi có (lib/tien-hang-don.ts) — khớp hàm `tienHang` ở đây.
 */

type Dong = Record<string, unknown>;

const so = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};

function dongSp(raw: unknown): Dong[] | null {
  if (!raw || typeof raw !== "object") return null;
  const p = (raw as Dong).products;
  return Array.isArray(p) && p.length > 0 ? (p as Dong[]) : null;
}

/** Tiền một dòng: totalAmount (v3 Nhanh) → productMoney (v2) → giá × SL − CK (payload CRM). */
export function tienDong(p: Dong): number {
  if ("totalAmount" in p) return so(p.totalAmount);
  if ("productMoney" in p) return so(p.productMoney);
  return so(p.price) * so(p.quantity) - so(p.discount);
}

/** Dòng SP đang hiệu lực của đơn: bản Nhanh trả về nếu có, không thì bản CRM đã gửi. */
export function dongHieuLuc(don: { rawRequest?: unknown; rawResponse?: unknown }): Dong[] {
  return dongSp(don.rawResponse) ?? dongSp(don.rawRequest) ?? [];
}

export function tienHang(dong: Dong[]): number {
  return dong.reduce((t, p) => t + tienDong(p), 0);
}

/** Vân tay để biết đơn có bị sửa: mã · SL · tiền từng dòng (bỏ thứ tự). */
export function vanTay(dong: Dong[]): string {
  return dong
    .map((p) => `${String(p.id ?? p.productId ?? "")}:${so(p.quantity)}:${Math.round(tienDong(p))}`)
    .sort()
    .join("|");
}

/** COD Nhanh đang ghi (payment.codAmount v3). null = không đọc được → đừng ghi đè. */
export function codNhanh(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const pay = (raw as Dong).payment;
  if (!pay || typeof pay !== "object") return null;
  const v = (pay as Dong).codAmount;
  return typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? so(v) : null;
}

export type SoSanhSua = {
  /** CRM chưa giữ dòng SP nào (body webhook / phản hồi lúc tạo / đơn nhập không SP) → không so được. */
  thieuCu: boolean;
  /** Bản Nhanh vừa hỏi có dòng SP. */
  coSpMoi: boolean;
  doiSp: boolean;
  tienCu: number;
  tienMoi: number;
  doiCod: boolean;
  codCu: number;
  codMoi: number | null;
};

/** So đơn trong CRM với bản Nhanh vừa hỏi. Bản Nhanh không có dòng SP → không kết luận gì về SP. */
export function soSanhDon(
  cu: { rawRequest?: unknown; rawResponse?: unknown; codAmount: number | null },
  moi: unknown,
): SoSanhSua {
  const dCu = dongHieuLuc(cu);
  const dMoi = dongSp(moi);
  const codMoi = codNhanh(moi);
  const codCu = cu.codAmount ?? 0;
  const thieuCu = dCu.length === 0;
  return {
    thieuCu,
    coSpMoi: dMoi != null,
    doiSp: dMoi != null && !thieuCu && vanTay(dCu) !== vanTay(dMoi),
    tienCu: tienHang(dCu),
    tienMoi: dMoi ? tienHang(dMoi) : tienHang(dCu),
    doiCod: codMoi != null && Math.round(codMoi) !== Math.round(codCu),
    codCu,
    codMoi,
  };
}

const tien = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}₫`;

/** Dòng nhật ký lead khi Nhanh sửa đơn. null = không có gì đổi. */
export function ghiChuSua(nhanhOrderId: string, s: SoSanhSua, tenSp: string | null): string | null {
  if (!s.doiSp && !s.doiCod) return null;
  const phan: string[] = [];
  if (s.doiSp)
    phan.push(
      Math.round(s.tienCu) === Math.round(s.tienMoi)
        ? `đổi SP / SL / quà tặng (tiền hàng giữ ${tien(s.tienMoi)})`
        : `tiền hàng ${tien(s.tienCu)} → ${tien(s.tienMoi)}`,
    );
  if (s.doiCod && s.codMoi != null) phan.push(`COD ${tien(s.codCu)} → ${tien(s.codMoi)}`);
  return `Đơn ${nhanhOrderId} được sửa trên Nhanh: ${phan.join(" · ")}${tenSp ? ` · SP: ${tenSp}` : ""}`;
}

/** Tên SP nối chuỗi từ dòng Nhanh (để nhật ký đọc được). */
export function tenSpTuDong(raw: unknown): string | null {
  const d = dongSp(raw);
  if (!d) return null;
  const ten = d
    .map((p) => `${String(p.name ?? p.productName ?? "").trim()}${so(p.quantity) > 1 ? ` ×${so(p.quantity)}` : ""}`)
    .filter((x) => x.trim());
  return ten.length ? ten.join(", ") : null;
}
