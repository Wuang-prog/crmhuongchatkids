// ĐỌC CHI TIẾT SẢN PHẨM CỦA MỘT ĐƠN GIAO.
//
// Vì sao cần: CSKH nhận khách từ sale nhưng chỉ thấy một dòng chữ tóm tắt
// (`leads.product`) và tổng tiền — không biết khách mua những gì, mỗi thứ giá bao
// nhiêu. Gọi chăm mà không biết khách đang dùng sản phẩm nào thì không tư vấn được.
//
// TIN TỐT: dữ liệu ĐÃ CÓ SẴN, không phải thu thập lại. Đo 23/08/2026 trên CSDL thật:
// 7.010 / 7.026 đơn có `raw_response.products` do Nhanh trả về, gồm mã, tên, giá,
// số lượng. Chỉ thiếu chỗ hiện ra.
//
// Hai nguồn khác nhau về hình dạng:
//   - Đơn NHẬP từ Nhanh  → raw_response.products  (7.010 đơn)
//   - Đơn CRM tự lên     → raw_request.productList (2 đơn, tăng dần từ nay)

export type DongSanPhamDon = {
  ma: string | null;
  ten: string;
  soLuong: number;
  donGia: number;
  thanhTien: number;
};

function so(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

function chuoi(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Chuẩn hoá một phần tử bất kể đến từ nguồn nào. `null` = không đủ dữ liệu. */
function doiDong(raw: unknown): DongSanPhamDon | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const ten = chuoi(o.name) ?? chuoi(o.productName);
  if (!ten) return null;
  // Nhanh trả `quantity`; đơn CRM cũng dùng `quantity`. Thiếu thì coi là 1 để không
  // ra thành tiền bằng 0 và làm người đọc tưởng đơn miễn phí.
  const soLuong = Math.max(1, Math.round(so(o.quantity)) || 1);
  const donGia = so(o.price);
  return {
    ma: chuoi(o.code) ?? chuoi(o.productCode),
    ten,
    soLuong,
    donGia,
    thanhTien: donGia * soLuong,
  };
}

/**
 * Lấy các dòng sản phẩm của một đơn giao.
 * Trả mảng rỗng khi đơn không kèm chi tiết — chỗ gọi tự quyết định ẩn khối đi.
 */
export function dongSanPhamCuaDon(don: {
  rawRequest?: unknown;
  rawResponse?: unknown;
}): DongSanPhamDon[] {
  const nguon: unknown[] = [];
  for (const goc of [don.rawResponse, don.rawRequest]) {
    if (!goc || typeof goc !== "object") continue;
    const g = goc as Record<string, unknown>;
    for (const khoa of ["products", "productList"]) {
      const v = g[khoa];
      if (Array.isArray(v) && v.length > 0) {
        nguon.push(...v);
        // Lấy nguồn ĐẦU TIÊN có dữ liệu rồi dừng: gộp cả hai sẽ nhân đôi số dòng
        // với đơn vừa có request vừa có response.
        return nguon.map(doiDong).filter((d): d is DongSanPhamDon => d !== null);
      }
    }
  }
  return [];
}

/** Tổng tiền hàng theo các dòng — để đối chiếu với COD, phát hiện lệch. */
export function tongTienDong(dong: DongSanPhamDon[]): number {
  return dong.reduce((t, d) => t + d.thanhTien, 0);
}
