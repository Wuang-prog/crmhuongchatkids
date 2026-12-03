/**
 * KHÁCH ĐÃ CHỐT MÀ CHƯA LÊN ĐƠN — phần THUẦN (04/12/2026, có test). CSDL + thông báo ở lib/cho-len-don.ts.
 *
 * Chủ: "agent check bạn sale nào sau khi khách cho thông tin gửi hàng mà sau 5 phút chưa lên CRM".
 * Đo 7 ngày HCMAB (04/12): 43 đơn từ page, 40 có tín hiệu bên dưới trước khi lên đơn; 29 đơn lên SAU
 * 5 phút, 11 sau 30 phút, 4 sau 6 giờ (có đơn chốt chat 11:45 hôm trước, 15:16 hôm sau mới lên).
 *
 * Tín hiệu "khách đã chốt / đã cho thông tin nhận hàng" — MÁY đọc, không cần AI:
 *  · `shop_chot`  — tin SHOP gửi có SĐT di động VN + dấu hiệu đơn (giá "250k" / "250.000", ship, tổng,
 *                   giảm, COD) hoặc địa chỉ. Đây là tin tóm tắt đơn sale gửi khách "C gửi đơn e nhé".
 *  · `khach_dia_chi` — khách gửi mẫu địa chỉ của Facebook (đính kèm type "address").
 *  · `khach_sdt`  — khách gửi SĐT di động VN trong tin ngắn.
 * SĐT của shop (hotline xuất hiện trong tin shop ở ≥ 3 hội thoại) bị loại — không phải khách.
 */

export const PHUT_BAO_NGUOI = 5;
export const PHUT_BAO_QL = 30;

export type NguonTinHieu = "shop_chot" | "khach_sdt" | "khach_dia_chi";

export const NHAN_NGUON: Record<NguonTinHieu, string> = {
  shop_chot: "Sale gửi tin chốt đơn",
  khach_sdt: "Khách gửi SĐT",
  khach_dia_chi: "Khách gửi địa chỉ",
};

// Cho phép dấu cách / chấm / gạch GIỮA các số, nhưng không nối sang số đứng sau ("0987654321 1 thùng").
const RE_SDT = /(?<!\d)(?:\+?84|0)[\s.\-]?([35789](?:[\s.\-]?\d){8})(?!\d)/;
const RE_DON =
  /(\d+\s?k(?![a-zà-ỹ])|\d{2,3}\.000|\bship|tổng|giảm|\bcod\b|thanh toán|chuyển khoản|\d+\s*(hộp|lọ|chai|thùng|gói|tuýp|hũ|vỉ|combo|set))/i;
const RE_DIA_CHI =
  /(số nhà|ngõ|ngách|hẻm|đường|phố|thôn|xóm|ấp|phường|xã|quận|huyện|thị trấn|tỉnh|thành phố|tp\.?\s|hà nội|hcm|kđt|chung cư|tòa|toà)/i;

/** 9 số cuối SĐT di động VN đầu tiên trong chuỗi (bỏ khoảng trắng / chấm / gạch). */
export function sdtTrongTin(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = s.match(RE_SDT);
  return m ? m[1].replace(/\D/g, "") : null;
}

/** Facebook "mẫu địa chỉ" trong đính kèm (mảng kiểu Pancake). Trả SĐT trong mẫu nếu có. */
function diaChiDinhKem(dinhKem: unknown): { co: boolean; s9: string | null } {
  if (!Array.isArray(dinhKem)) return { co: false, s9: null };
  for (const d of dinhKem) {
    const o = d as Record<string, unknown> | null;
    if (o && o.type === "address") {
      const sdt = [o.phone_number, o.phone, o.mobile].find((x) => typeof x === "string") as string | undefined;
      return { co: true, s9: sdtTrongTin(sdt) };
    }
  }
  return { co: false, s9: null };
}

export type TinNhan = { tuKhach: boolean; noiDung: string | null; dinhKem: unknown };

/** Tin này có phải tín hiệu "khách đã chốt / đã cho thông tin nhận hàng" không. */
export function docTinHieu(t: TinNhan, soShop: Set<string>): { nguon: NguonTinHieu; s9: string | null } | null {
  const nd = (t.noiDung ?? "").trim();
  if (t.tuKhach) {
    const dc = diaChiDinhKem(t.dinhKem);
    if (dc.co) return { nguon: "khach_dia_chi", s9: dc.s9 ?? sdtTrongTin(nd) };
    if (nd.length > 0 && nd.length <= 400) {
      const s9 = sdtTrongTin(nd);
      if (s9 && !soShop.has(s9)) return { nguon: "khach_sdt", s9 };
    }
    return null;
  }
  // Tin shop dài (CTKM gửi hàng loạt) không phải tin chốt đơn.
  if (nd.length === 0 || nd.length > 700) return null;
  const s9 = sdtTrongTin(nd);
  if (!s9 || soShop.has(s9)) return null;
  if (!RE_DON.test(nd) && !RE_DIA_CHI.test(nd)) return null;
  return { nguon: "shop_chot", s9 };
}

/** Nhóm thời gian lên đơn cho bảng báo cáo. */
export function nhomPhut(phut: number | null): "le5" | "tu5_30" | "tren30" | null {
  if (phut == null) return null;
  if (phut <= PHUT_BAO_NGUOI) return "le5";
  if (phut <= PHUT_BAO_QL) return "tu5_30";
  return "tren30";
}

export function chuPhut(phut: number): string {
  if (phut < 60) return `${phut} phút`;
  if (phut < 1440) return `${Math.floor(phut / 60)} giờ${phut % 60 ? ` ${phut % 60} phút` : ""}`;
  return `${Math.floor(phut / 1440)} ngày ${Math.floor((phut % 1440) / 60)} giờ`;
}

/** Thông báo đẩy — tên khách được, KHÔNG SĐT / tiền. */
export function tbChoLenDon(
  kieu: "nguoi" | "ql",
  h: { id: number; conversationId: number; khach: string; phut: number; nguoiTen: string | null; zalo: boolean },
) {
  if (kieu === "nguoi")
    return {
      tieuDe: `⏰ ${h.khach}: đã chốt, chưa lên đơn`,
      noiDung: `Khách đã gửi thông tin nhận hàng ${chuPhut(h.phut)} trước mà CRM chưa có đơn. Lên đơn ngay nhé.`,
      url: `${h.zalo ? "/zalo-oa" : "/hop-thu"}?c=${h.conversationId}`,
      tag: `cho-len-don-${h.id}`,
    };
  return {
    tieuDe: `⏰ ${h.nguoiTen ?? "Chưa rõ ai phụ trách"} · khách chốt ${chuPhut(h.phut)} chưa lên đơn`,
    noiDung: `Khách ${h.khach}. Mở danh sách "Chốt chưa lên đơn" để nhắc bạn sale.`,
    url: "/cho-len-don",
    tag: `cho-len-don-ql-${h.id}`,
  };
}

export function tbChoLenDonGop(n: number) {
  return {
    tieuDe: `⏰ ${n} khách đã chốt nhưng chưa lên đơn`,
    noiDung: "Các khách đã gửi thông tin nhận hàng mà CRM chưa có đơn. Mở danh sách để lên đơn.",
    url: "/cho-len-don",
    tag: "cho-len-don-gop",
  };
}
