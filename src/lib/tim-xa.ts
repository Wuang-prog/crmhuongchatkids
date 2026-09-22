// ════════════════════════════════════════════════════════════════════════════
// TÌM XÃ/PHƯỜNG THEO TÊN MỚI (sau sáp nhập 01/07/2025) HOẶC TÊN CŨ
//
// 22/09/2026 — chị QL: "phần mềm thiếu nhiều huyện xã nên không lên được". Không thiếu:
// Nhanh vẫn khuyên lên đơn bằng bộ mã 3 cấp CŨ (locationVersion v1), còn khách nay đọc
// địa chỉ MỚI — "Xã Phúc Thịnh, Hà Nội", không có huyện, tên xã đã gộp. Sale kẹt ở ô
// Quận/Huyện vì không biết huyện nào, và tên xã mới không có trong danh sách cũ.
//
// Bảng nhanh_dia_gioi_moi (migration 0048) cho biết mỗi xã cũ nay thuộc xã mới nào. Ở
// đây: gõ tên mới → ra các xã CŨ đã gộp vào nó (xã cũ trùng tên xếp đầu — lựa chọn an
// toàn nhất khi khách không nhớ tên cũ); gõ tên cũ → ra thẳng xã cũ như trước.
// Thuần — không đụng DB, chạy được cả ở trình duyệt.
// ════════════════════════════════════════════════════════════════════════════

import { boTienTo, chuanHoa } from "./do-dia-gioi";

export type CayXa = {
  cityId: number;
  city: string;
  districts: {
    districtId: number;
    district: string;
    wards: { wardId: number; ward: string; moi?: string; tinhMoi?: string }[];
  }[];
}[];

export type KetQuaTimXa = {
  cityId: number;
  districtId: number;
  wardId: number;
  ward: string;
  district: string;
  city: string;
  /** Tên xã mới xã cũ này đã gộp vào (có thể "A / B" nếu bị chia). */
  moi: string | null;
  /** Tỉnh mới nếu khác tỉnh cũ. */
  tinhMoi: string | null;
  /** Khớp vì TÊN MỚI (khách đọc địa chỉ sau sáp nhập) chứ không phải tên cũ. */
  theoTenMoi: boolean;
  /** Xã cũ trùng tên xã mới — thường là "lõi" của xã mới. */
  cungTen: boolean;
};

/**
 * Tên đã chuẩn hoá, nhớ theo CHÍNH object xã trong cây (cây tải một lần mỗi phiên).
 * Không nhớ thì mỗi lần gõ một chữ phải chuẩn hoá lại ~20.000 tên (10.554 xã cũ + tên
 * mới) — trên điện thoại đủ để ô gõ bị giật.
 */
const NHO = new WeakMap<
  object,
  { cu: string; mois: string[]; tinhMoi: string }
>();
function tenChuan(w: { ward: string; moi?: string; tinhMoi?: string }) {
  let t = NHO.get(w);
  if (!t) {
    t = {
      cu: boTienTo(w.ward),
      mois: (w.moi ?? "").split(" / ").filter(Boolean).map(boTienTo),
      tinhMoi: w.tinhMoi ? boTienTo(w.tinhMoi) : "",
    };
    NHO.set(w, t);
  }
  return t;
}
const NHO_TINH = new WeakMap<object, string>();
function tinhChuan(c: { city: string }) {
  let t = NHO_TINH.get(c);
  if (t === undefined) {
    t = boTienTo(c.city);
    NHO_TINH.set(c, t);
  }
  return t;
}

/** 3 = trùng hẳn · 2 = mở đầu bằng · 1.5 = khớp đầu một từ · 1 = chứa · 0 = không. */
function diem(ten: string, q: string): number {
  if (!ten || !q) return 0;
  if (ten === q) return 3;
  if (ten.startsWith(q)) return 2;
  if ((" " + ten).includes(" " + q)) return 1.5;
  if (ten.includes(q)) return 1;
  return 0;
}

/**
 * `q` dạng "phúc thịnh" hoặc "phúc thịnh, hà nội" (sau dấu phẩy = lọc theo tỉnh, khớp
 * cả tỉnh cũ lẫn tỉnh mới).
 */
export function timXa(q: string, cay: CayXa, toiDa = 12): KetQuaTimXa[] {
  const [phanTen = "", ...phanTinh] = q.split(",");
  const ten = boTienTo(phanTen);
  const tinh = boTienTo(phanTinh.join(" "));
  if (ten.length < 2) return [];

  const ds: (KetQuaTimXa & { d: number })[] = [];
  for (const c of cay) {
    const tenTinhCu = tinhChuan(c);
    for (const dn of c.districts) {
      for (const w of dn.wards) {
        const tinhMoi = w.tinhMoi ?? null;
        const tc = tenChuan(w);
        if (tinh) {
          const hop =
            tenTinhCu.includes(tinh) ||
            (tc.tinhMoi !== "" && tc.tinhMoi.includes(tinh));
          if (!hop) continue;
        }
        const tenCu = tc.cu;
        const mois = tc.mois;
        const dMoi = Math.max(0, ...mois.map((m) => diem(m, ten)));
        const dCu = diem(tenCu, ten);
        const d = Math.max(dMoi, dCu);
        if (d === 0) continue;
        const theoTenMoi = dMoi > 0 && dMoi >= dCu;
        // "Cùng tên" tính theo ĐÚNG xã mới đang khớp, không phải bất kỳ xã mới nào: xã cũ
        // bị chia (vd Thị trấn Đông Anh → Phúc Thịnh / Thư Lâm / Đông Anh) chỉ cùng tên
        // với Xã Đông Anh — gắn nhãn khi tìm "Phúc Thịnh" là dắt sale chọn nhầm.
        const cungTen =
          theoTenMoi && mois.some((m) => m === tenCu && diem(m, ten) === dMoi);
        ds.push({
          cityId: c.cityId,
          districtId: dn.districtId,
          wardId: w.wardId,
          ward: w.ward,
          district: dn.district,
          city: c.city,
          moi: w.moi ?? null,
          tinhMoi,
          theoTenMoi,
          cungTen,
          // Trong cùng một xã mới: xã cũ trùng tên lên đầu.
          d: d + (theoTenMoi && cungTen ? 0.5 : 0),
        });
      }
    }
  }
  ds.sort((a, b) => b.d - a.d || a.ward.localeCompare(b.ward, "vi"));
  return ds.slice(0, toiDa).map((x) => {
    const r: KetQuaTimXa & { d?: number } = { ...x };
    delete r.d;
    return r;
  });
}

export type GoiYDiaChiMoi = {
  /** Tên xã mới đọc được trong địa chỉ, để hiện lại cho sale. */
  tenMoi: string;
  ds: KetQuaTimXa[];
};

const MO_DAU_XA = /^(xa|phuong|thi tran|tt|p|x|dac khu)\b/;

/**
 * Sale gõ cả dòng địa chỉ kiểu MỚI ("số 5 thôn Đông, Xã Phúc Thịnh, Hà Nội") mà máy không
 * dò ra xã cũ → tìm đoạn "Xã/Phường …" trong địa chỉ, lọc theo tỉnh ở đoạn cuối, trả các
 * xã CŨ đã gộp vào xã mới đó. CHỈ nhận khớp trùng hẳn tên mới — gợi ý sai tệ hơn không
 * gợi ý. Không có gì chắc thì trả null.
 */
export function goiYTheoDiaChiMoi(
  diaChi: string,
  cay: CayXa,
): GoiYDiaChiMoi | null {
  const doan = diaChi
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (doan.length === 0) return null;
  const tinhGoiY = doan.length > 1 ? doan[doan.length - 1] : "";
  // Đoạn xã thường nằm ngay trước tỉnh → duyệt từ cuối lên.
  for (let i = doan.length - 1; i >= 0; i--) {
    const d = doan[i];
    if (!MO_DAU_XA.test(chuanHoa(d))) continue;
    const q = tinhGoiY && i < doan.length - 1 ? `${d}, ${tinhGoiY}` : d;
    const ds = timXa(q, cay, 20).filter(
      (r) =>
        r.theoTenMoi &&
        (r.moi ?? "").split(" / ").some((m) => boTienTo(m) === boTienTo(d)),
    );
    if (ds.length > 0 && ds.length <= 12) return { tenMoi: d, ds };
  }
  return null;
}
