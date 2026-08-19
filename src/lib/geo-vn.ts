/**
 * ĐỊA GIỚI VN → user_data.ct / user_data.st của Meta CAPI (nâng EMQ - match quality).
 *
 * Meta yêu cầu ct/st đã CHUẨN HOÁ trước khi hash SHA-256: chữ thường, bỏ dấu, bỏ dấu câu
 * và khoảng trắng ("Thành phố Hồ Chí Minh" → "hochiminh"). Gửi sai chuỗi còn hại hơn
 * không gửi (Meta không khớp được mà vẫn tính là tín hiệu bẩn) nên ở đây KHÔNG đoán bừa:
 * chỉ trả về khi chuỗi khớp DANH SÁCH TỈNH/THÀNH thật; không khớp → null → bỏ field.
 *
 * File THUẦN (không DB, không server-only) để dùng được cả ở fb-capi lẫn test.
 */

// U+0300–U+036F = dấu thanh/dấu mũ tiếng Việt sau khi NFD tách khỏi nguyên âm.
const COMBINING_MARKS = /[̀-ͯ]/g;

/**
 * Bỏ dấu tiếng Việt + chữ thường + bỏ tiền tố hành chính + bỏ mọi ký tự không phải a-z.
 * "TP. Hồ Chí Minh" → "hochiminh" · "Tỉnh Thanh Hoá" → "thanhhoa" · "!!! 123" → "".
 *
 * Tiền tố CHỈ cắt khi đứng riêng thành từ (có khoảng trắng sau) — cắt kiểu chuỗi con sẽ
 * phá "Quảng Ninh" thành "gninh" (vì bắt đầu bằng "quan").
 */
export function normalizeGeoToken(raw: string | null | undefined): string {
  const base = (raw ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(/đ/g, "d") // "đ" — NFD KHÔNG tách được chữ này
    .replace(/[^a-z\s]/g, " ") // dấu câu + CHỮ SỐ → khoảng trắng (số nhà không phải tên tỉnh)
    .replace(/\s+/g, " ")
    .trim();
  // "thanh pho" đứng trước "tp" trong alternation để chuỗi dài được ưu tiên khớp.
  const stripped = base.replace(
    /^(?:thanh pho|thi xa|tinh|tp|t p|tx|quan|huyen)\s+/,
    "",
  );
  return stripped.replace(/\s/g, "");
}

/**
 * 63 tỉnh/thành (bộ mã cũ — cũng là bộ `nhanh_locations` đang dùng, locationVersion v1).
 * Sau sáp nhập 01/07/2025 tên tỉnh mới đều nằm trong danh sách này nên không cần bảng thứ 2.
 * Khoá = dạng đã chuẩn hoá (CHÍNH LÀ chuỗi đem đi hash). Giá trị = biệt danh hay gặp
 * trong địa chỉ khách gõ tay.
 */
export const VN_PROVINCES: Record<string, string[]> = {
  angiang: [],
  bariavungtau: ["vungtau", "brvt"],
  bacgiang: [],
  backan: [],
  baclieu: [],
  bacninh: [],
  bentre: [],
  binhdinh: [],
  binhduong: [],
  binhphuoc: [],
  binhthuan: [],
  camau: [],
  cantho: [],
  caobang: [],
  danang: [],
  daklak: ["daclac", "daclak"],
  daknong: ["dacnong"],
  dienbien: [],
  dongnai: [],
  dongthap: [],
  gialai: [],
  hagiang: [],
  hanam: [],
  hanoi: [],
  hatinh: [],
  haiduong: [],
  haiphong: [],
  haugiang: [],
  hoabinh: [],
  hungyen: [],
  khanhhoa: ["nhatrang"],
  kiengiang: [],
  kontum: [],
  laichau: [],
  lamdong: ["dalat"],
  langson: [],
  laocai: [],
  longan: [],
  namdinh: [],
  nghean: [],
  ninhbinh: [],
  ninhthuan: [],
  phutho: [],
  phuyen: [],
  quangbinh: [],
  quangnam: [],
  quangngai: [],
  quangninh: [],
  quangtri: [],
  soctrang: [],
  sonla: [],
  tayninh: [],
  thaibinh: [],
  thainguyen: [],
  thanhhoa: [],
  hue: ["thuathienhue"],
  tiengiang: [],
  hochiminh: ["tphcm", "hcm", "saigon", "sgn"],
  travinh: [],
  tuyenquang: [],
  vinhlong: [],
  vinhphuc: [],
  yenbai: [],
};

// Dựng sẵn bảng tra (chuỗi cần tìm → khoá chuẩn) 1 lần khi nạp module.
const LOOKUP: { needle: string; key: string }[] = Object.entries(VN_PROVINCES)
  .flatMap(([key, aliases]) =>
    [key, ...aliases].map((needle) => ({ needle, key })),
  )
  .sort((a, b) => b.needle.length - a.needle.length);

/**
 * Tìm tỉnh/thành trong một chuỗi bất kỳ (tên tỉnh riêng lẻ HOẶC cả địa chỉ tự do).
 * Trả về khoá chuẩn ("hanoi", "hochiminh"…) hoặc null nếu không chắc.
 *
 * Lấy khớp NẰM CUỐI chuỗi (địa chỉ VN viết từ nhỏ → lớn, tỉnh luôn ở cuối) — nhờ vậy
 * "Thôn Hà, Nội Duệ, Bắc Ninh" ra Bắc Ninh chứ không phải Hà Nội (chuỗi "hanoi" lọt vào
 * do các chữ dính nhau khi bỏ khoảng trắng). Cùng vị trí thì lấy chuỗi khớp DÀI hơn.
 */
export function resolveVnProvince(
  raw: string | null | undefined,
): string | null {
  const s = normalizeGeoToken(raw);
  if (s.length < 3) return null;
  let best: string | null = null;
  let bestIdx = -1;
  let bestLen = 0;
  for (const { needle, key } of LOOKUP) {
    const idx = s.lastIndexOf(needle);
    if (idx < 0) continue;
    if (idx > bestIdx || (idx === bestIdx && needle.length > bestLen)) {
      best = key;
      bestIdx = idx;
      bestLen = needle.length;
    }
  }
  return best;
}
