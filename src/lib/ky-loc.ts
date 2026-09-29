/**
 * KỲ LỌC NGÀY / THÁNG / NĂM (01/10/2026 — dashboard Sale page, Doanh thu team). Giờ VN
 * (UTC+7, không đổi giờ mùa hè). Thuần — có test (ky-loc.test.ts).
 */
export type KieuKy = "ngay" | "thang" | "nam";

export type Ky = {
  kieu: KieuKy;
  /** "YYYY-MM-DD" | "YYYY-MM" | "YYYY" */
  giaTri: string;
  from: Date;
  to: Date;
  nhan: string;
};

const VN = 7 * 3600_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** Hôm nay theo giờ VN "YYYY-MM-DD". */
export function homNayVn(now = Date.now()): string {
  return new Date(now + VN).toISOString().slice(0, 10);
}

export function soNgayTrongThang(thang: string): number {
  const [y, m] = thang.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Đọc kỳ từ tham số URL; sai/thiếu → tháng hiện tại. */
export function docKy(kieu: string | undefined, giaTri: string | undefined, now = Date.now()): Ky {
  const hn = homNayVn(now);
  const k: KieuKy = kieu === "ngay" || kieu === "nam" ? kieu : "thang";
  let v = (giaTri ?? "").trim();
  if (k === "ngay" && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) v = hn;
  if (k === "thang" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) v = hn.slice(0, 7);
  if (k === "nam" && !/^20\d{2}$/.test(v)) v = hn.slice(0, 4);

  if (k === "ngay") {
    const from = new Date(`${v}T00:00:00.000+07:00`);
    return { kieu: k, giaTri: v, from, to: new Date(from.getTime() + 86_400_000 - 1), nhan: `ngày ${v.slice(8)}/${v.slice(5, 7)}/${v.slice(0, 4)}` };
  }
  if (k === "thang") {
    const [y, m] = v.split("-").map(Number);
    const from = new Date(`${v}-01T00:00:00.000+07:00`);
    const sau = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
    return { kieu: k, giaTri: v, from, to: new Date(new Date(`${sau}-01T00:00:00.000+07:00`).getTime() - 1), nhan: `tháng ${pad(m)}/${y}` };
  }
  const y = Number(v);
  return {
    kieu: k,
    giaTri: v,
    from: new Date(`${y}-01-01T00:00:00.000+07:00`),
    to: new Date(new Date(`${y + 1}-01-01T00:00:00.000+07:00`).getTime() - 1),
    nhan: `năm ${y}`,
  };
}

/**
 * Các tháng kỳ phủ + tỉ lệ số ngày của kỳ trong tháng đó — để quy MỤC TIÊU THÁNG ra mục
 * tiêu của kỳ: ngày = mục tiêu tháng / số ngày tháng; tháng = nguyên; năm = cộng 12 tháng.
 */
export function thangCuaKy(ky: Ky): { thang: string; heSo: number }[] {
  if (ky.kieu === "thang") return [{ thang: ky.giaTri, heSo: 1 }];
  if (ky.kieu === "ngay") {
    const t = ky.giaTri.slice(0, 7);
    return [{ thang: t, heSo: 1 / soNgayTrongThang(t) }];
  }
  return Array.from({ length: 12 }, (_, i) => ({ thang: `${ky.giaTri}-${pad(i + 1)}`, heSo: 1 }));
}

/** Mục tiêu của kỳ từ bảng mục tiêu theo tháng. null = chưa đặt tháng nào. */
export function mucTieuCuaKy(ky: Ky, theoThang: Map<string, number>): number | null {
  let co = false;
  let tong = 0;
  for (const { thang, heSo } of thangCuaKy(ky)) {
    const v = theoThang.get(thang);
    if (v == null) continue;
    co = true;
    tong += v * heSo;
  }
  return co ? Math.round(tong) : null;
}
