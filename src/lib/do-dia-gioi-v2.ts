/**
 * TỰ NHẬN TỈNH + PHƯỜNG/XÃ (ĐỊA CHỈ 2 CẤP) TỪ DÒNG ĐỊA CHỈ — thuần, có test
 * (do-dia-gioi-v2.test.ts). 02/10/2026. Khách đọc địa chỉ mới dạng "số 5 ngõ 10, Phường
 * Ngọc Hà, Hà Nội": tìm tỉnh trước (ưu tiên phần CUỐI địa chỉ), rồi phường/xã thuộc tỉnh
 * đó. Không chắc thì để trống — KHÔNG đoán bừa (sai địa giới = giao sai).
 */
export type XaV2 = { wardId: number; ward: string };
export type TinhV2 = { cityId: number; city: string; wards: XaV2[] };

export function chuanTen(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const TIEN_TO_TINH = /^(thanh pho|tinh|tp)\s+/;
const TIEN_TO_XA = /^(phuong|xa|thi tran|dac khu|p|x)\s+/;

function coCum(chuoi: string, cum: string): number {
  // Vị trí khớp NGUYÊN CỤM từ (không khớp giữa chữ) — -1 nếu không có.
  const i = ` ${chuoi} `.lastIndexOf(` ${cum} `);
  return i;
}

export function doDiaGioiV2(
  diaChi: string,
  cay: TinhV2[],
): { cityId: number | null; wardId: number | null } {
  const c = chuanTen(diaChi);
  if (!c) return { cityId: null, wardId: null };
  let tinh: TinhV2 | null = null;
  let viTri = -1;
  for (const t of cay) {
    const ten = chuanTen(t.city).replace(TIEN_TO_TINH, "");
    const bien = [ten, ten === "ho chi minh" ? "hcm" : "", ten === "ho chi minh" ? "sai gon" : "", ten === "ha noi" ? "hn" : ""].filter(Boolean);
    for (const b of bien) {
      const i = coCum(c, b);
      if (i > viTri) {
        viTri = i;
        tinh = t;
      }
    }
  }
  if (!tinh) return { cityId: null, wardId: null };
  // Phường/xã: khớp tên đầy đủ có tiền tố ("phuong ngoc ha") trước, rồi tên trần dài nhất.
  let xa: XaV2 | null = null;
  let diem = 0;
  for (const w of tinh.wards) {
    const day = chuanTen(w.ward);
    const tran = day.replace(TIEN_TO_XA, "");
    if (coCum(c, day) >= 0 && day.length + 100 > diem) {
      xa = w;
      diem = day.length + 100;
    } else if (tran.length >= 4 && coCum(c, tran) >= 0 && tran.length > diem) {
      xa = w;
      diem = tran.length;
    }
  }
  return { cityId: tinh.cityId, wardId: xa?.wardId ?? null };
}
