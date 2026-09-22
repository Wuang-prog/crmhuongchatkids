/**
 * HÀNH TRÌNH KHÁCH (Customer Journey) — dựng từ mốc THẬT trong CRM (18/09/2026).
 *
 * Không có "Nhận biết / Quan tâm / Cân nhắc" kiểu marketing vì CRM không đo được lúc
 * khách nhìn thấy quảng cáo. Những gì đo được, theo đúng luồng nghiệp vụ:
 *   Lead về → Chia sale → Gọi đầu → Chốt → Giao hàng → Chăm sóc → Tái mua
 * Khách kéo từ Nhanh (không qua telesale) nhảy thẳng Lead về → Giao hàng.
 *
 * Thuần, test được; trang Thông tin khách hàng gọi với dữ liệu đã đọc sẵn.
 */

export type BuocHanhTrinh = {
  key: "lead" | "chia" | "goi" | "chot" | "giao" | "cham" | "tai_mua";
  label: string;
  /** Mốc thời gian (ISO) — null = chưa tới. */
  luc: string | null;
  /** Một dòng ngữ cảnh: nguồn, ai gọi, giá trị… */
  moTa: string | null;
  trangThai: "xong" | "hien_tai" | "sap";
};

export type DauVaoHanhTrinh = {
  createdAt: string;
  nguon: string | null;
  assignedAt: string | null;
  assigneeName: string | null;
  /** Lần gọi đầu tiên (lead_activities type=goi, user_id not null). */
  goiDauAt: string | null;
  goiDauBoi: string | null;
  closedAt: string | null;
  realValue: number | null;
  deliveredAt: string | null;
  /** Bắt đầu chăm sóc: resale_assigned_at hoặc lần cham_soc đầu. */
  chamAt: string | null;
  chamBoi: string | null;
  /** Ngày giao thành công của đơn THỨ HAI trở đi (tái mua). */
  taiMuaAt: string | null;
  soDonGiao: number;
};

const iso = (s: string | null): string | null => {
  if (!s) return null;
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

export function dungHanhTrinh(v: DauVaoHanhTrinh): BuocHanhTrinh[] {
  const buoc: Omit<BuocHanhTrinh, "trangThai">[] = [
    { key: "lead", label: "Lead về", luc: iso(v.createdAt), moTa: v.nguon },
    {
      key: "chia",
      label: "Chia sale",
      luc: iso(v.assignedAt),
      moTa: v.assigneeName ? `cho ${v.assigneeName}` : null,
    },
    {
      key: "goi",
      label: "Gọi đầu",
      luc: iso(v.goiDauAt),
      moTa: v.goiDauBoi,
    },
    {
      key: "chot",
      label: "Chốt",
      luc: iso(v.closedAt),
      moTa: v.realValue != null ? `${v.realValue.toLocaleString("vi-VN")} ₫` : null,
    },
    { key: "giao", label: "Giao hàng", luc: iso(v.deliveredAt), moTa: null },
    {
      key: "cham",
      label: "Chăm sóc",
      luc: iso(v.chamAt),
      moTa: v.chamBoi ? `bởi ${v.chamBoi}` : null,
    },
    {
      key: "tai_mua",
      label: "Tái mua",
      luc: iso(v.taiMuaAt),
      moTa: v.soDonGiao >= 2 ? `${v.soDonGiao} đơn` : null,
    },
  ];

  // Bước "hiện tại" = bước ĐÃ TỚI xa nhất (không phải bước đầu tiên chưa tới): khách
  // đã giao hàng nhưng chưa ai gọi vẫn phải đứng ở "Giao hàng", không lùi về "Gọi đầu".
  let cuoi = -1;
  buoc.forEach((b, i) => {
    if (b.luc) cuoi = i;
  });
  return buoc.map((b, i) => ({
    ...b,
    trangThai: b.luc ? (i === cuoi ? "hien_tai" : "xong") : "sap",
  }));
}
