/**
 * NGUỒN ĐƠN THEO PAGE (29/09/2026 — chủ chọn "tự chọn theo page"). Đội page vẫn chọn tay
 * trên Nhanh 1 trong 4 nguồn mỗi page: "<tiền tố> <ads|mess> <mới|cũ>" (KT = page Kids,
 * KM = page Mommy). Đơn lên từ HỘP THƯ CRM giờ tự chọn đúng như vậy:
 *   · ads  = hội thoại có mã quảng cáo (khách bấm quảng cáo rồi nhắn), không thì mess;
 *   · cũ   = khách đã có đơn giao thành công (cùng SĐT), không thì mới.
 * Nhân viên đổi được sang 1 trong 4 biến thể của page trước khi gửi (máy chủ kiểm lại).
 * Hàm thuần ở đây (test); phần đọc CSDL / hỏi Nhanh ở nguon-page-db.ts.
 */

export type NguonNhanh = { id: number; ten: string };

const bo = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export function tenNguonPage(tienTo: string, laAds: boolean, laKhachCu: boolean): string {
  return `${tienTo.trim()} ${laAds ? "ads" : "mess"} ${laKhachCu ? "cũ" : "mới"}`;
}

/** 4 biến thể của một page, lấy ID từ danh sách nguồn thật của Nhanh (so tên bỏ dấu). */
export function bienTheNguonPage(tienTo: string, dsNhanh: NguonNhanh[]): NguonNhanh[] {
  const ra: NguonNhanh[] = [];
  for (const ads of [true, false])
    for (const cu of [false, true]) {
      const ten = tenNguonPage(tienTo, ads, cu);
      const n = dsNhanh.find((x) => bo(x.ten) === bo(ten));
      if (n) ra.push(n);
    }
  return ra;
}

/** Nguồn tự chọn + các biến thể để đổi; null = page chưa gắn tiền tố / Nhanh không có nguồn. */
export function chonNguonPage(
  tienTo: string | null | undefined,
  laAds: boolean,
  laKhachCu: boolean,
  dsNhanh: NguonNhanh[],
): { chon: NguonNhanh; bienThe: NguonNhanh[] } | null {
  if (!tienTo?.trim()) return null;
  const bienThe = bienTheNguonPage(tienTo, dsNhanh);
  const ten = tenNguonPage(tienTo, laAds, laKhachCu);
  const chon = bienThe.find((x) => bo(x.ten) === bo(ten));
  return chon ? { chon, bienThe } : null;
}
