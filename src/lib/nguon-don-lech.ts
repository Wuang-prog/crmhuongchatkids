/**
 * ĐỐI CHIẾU NGUỒN ĐƠN: CRM GỬI vs NHANH GHI (21/09/2026).
 *
 * Vì sao: nguồn CRM gửi đã khoá cứng từ 12/09 (không ai sửa được lúc lên đơn), nhưng
 * người có tài khoản Nhanh riêng vẫn sửa được đơn SAU KHI tạo. Đo ngày 20/09 trên 58 đơn
 * CSKH: 53 đúng TLsale, 2 là lỗi cũ trước 12/09, và 3 đơn bị đổi TLsale → CSKH bên Nhanh
 * mà CRM không hề biết — chị QL theo dõi doanh số theo nguồn nên ba đơn đó rơi khỏi báo
 * cáo trong im lặng.
 *
 * NHANH TRẢ NGUỒN Ở BA DẠNG KHÁC NHAU (đo thật, đừng rút gọn):
 *   • webhook  : raw.data.channel.trafficSource = { id: 9, name: "CSKH" }
 *   • v3 khác  : raw.channel.trafficSource      = { id: 9, name: "CSKH" }
 *   • order/list v3: raw.channel.trafficSource  = "TLsale"   ← CHUỖI TRẦN
 * Đọc thiếu một dạng là cảnh báo sai hàng loạt, nên gom về một hàm duy nhất ở đây.
 *
 * Thuần, không phụ thuộc server — test ở nguon-don-lech.test.ts.
 */

function chuoi(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function doc(o: unknown, ...duong: string[]): unknown {
  let cur: unknown = o;
  for (const k of duong) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** Tên nguồn trong một khối `channel` bất kể Nhanh trả chuỗi hay object. */
function tenTrongChannel(channel: unknown): string | null {
  const ts = doc(channel, "trafficSource");
  if (ts == null) return null;
  if (typeof ts === "string") return chuoi(ts);
  return chuoi(doc(ts, "name"));
}

/** Nguồn Nhanh ĐANG ghi cho đơn, đọc từ `raw_response`. null = chưa biết. */
export function nguonNhanhGhi(rawResponse: unknown): string | null {
  return (
    tenTrongChannel(doc(rawResponse, "data", "channel")) ??
    tenTrongChannel(doc(rawResponse, "channel")) ??
    tenTrongChannel(doc(rawResponse, "_v3", "channel")) ??
    chuoi(doc(rawResponse, "_v3", "trafficSourceName")) ??
    chuoi(doc(rawResponse, "trafficSourceName"))
  );
}

/** Nguồn CRM ĐÃ gửi khi tạo đơn, đọc từ `raw_request`. null = đơn không do CRM tạo. */
export function nguonCrmGui(rawRequest: unknown): string | null {
  return (
    chuoi(doc(rawRequest, "channel", "sourceName")) ??
    chuoi(doc(rawRequest, "channel", "trafficSource"))
  );
}

/**
 * Hai nguồn có LỆCH không. So không phân biệt hoa/thường và khoảng trắng thừa —
 * "TLsale" vs "tlsale " là một. Thiếu một vế → KHÔNG kết luận lệch (tránh báo động giả
 * cho đơn chưa đồng bộ hoặc đơn khách tự mua).
 */
export function lechNguon(
  gui: string | null | undefined,
  ghi: string | null | undefined,
): boolean {
  const a = (gui ?? "").trim().toLowerCase();
  const b = (ghi ?? "").trim().toLowerCase();
  if (!a || !b) return false;
  return a !== b;
}

export type DonLechNguon = {
  id: number;
  leadId: number;
  nhanhOrderId: string | null;
  customerName: string;
  createdAt: string;
  nguoiLen: string | null;
  guiDi: string;
  nhanhGhi: string;
};
