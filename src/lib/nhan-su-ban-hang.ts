/**
 * NHÂN SỰ BÁN HÀNG — phần THUẦN (không đụng CSDL), test ở nhan-su-ban-hang.test.ts.
 *
 * Một người để lại dấu vết ở ba hệ khác nhau và mỗi hệ viết tên một kiểu:
 *   · thẻ trên hội thoại Pancake  "Nhu quynh" / "Thu huyền" / "Thu Huyền"
 *   · tên NV trên đơn Nhanh        "Quỳnh Như" / "Phạm Thu Huyền"
 *   · tài khoản CRM                 id người dùng
 * Bảng `nhan_su_ban_hang` là nơi QL chốt ai là ai; file này biến bảng đó thành bộ tra
 * cứu và CHỈ RA chỗ khai trùng (một thẻ gán cho hai người = doanh số bị đếm cho ai?).
 */

export type NhomBanHang = "sale" | "cskh";

export type DongNhanSu = {
  id: number;
  ten: string;
  nhom: NhomBanHang;
  userId: number | null;
  thePancake: string[];
  tenNhanh: string[];
  dangLam: boolean;
  /** Team (nhom_ban_hang) — null = chưa vào nhóm. */
  teamId?: number | null;
};

/**
 * Chuẩn hoá tên để so khớp: NFC (dấu tiếng Việt gõ tổ hợp vs dựng sẵn là hai chuỗi khác
 * nhau), bỏ khoảng trắng thừa, không phân biệt hoa/thường. Pancake có cả "Thu huyền" lẫn
 * "Thu Huyền", cả "CLy" lẫn "CLy " — đều phải về một.
 */
export function chuanHoaTen(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Tách ô nhập "a, b; c" hoặc mỗi dòng một tên → danh sách sạch, không trùng. */
export function tachDanhSach(raw: string): string[] {
  const ra: string[] = [];
  const daCo = new Set<string>();
  for (const p of raw.split(/[,;\n]+/)) {
    const t = p.normalize("NFC").trim().replace(/\s+/g, " ");
    const k = chuanHoaTen(t);
    if (!t || daCo.has(k)) continue;
    daCo.add(k);
    ra.push(t);
  }
  return ra;
}

export type ChoTrung = { loai: "the" | "nhanh" | "user"; giaTri: string; ten: string[] };

export type BoTraCuu = {
  /** thẻ Pancake (đã chuẩn hoá) → id dòng nhân sự */
  theoThe: Map<string, number>;
  /** tên NV Nhanh (đã chuẩn hoá) → id dòng */
  theoNhanh: Map<string, number>;
  /** tài khoản CRM → id dòng */
  theoUser: Map<number, number>;
  /** Khai trùng — dòng khai TRƯỚC giữ quyền, các dòng sau bị bỏ qua cho giá trị đó. */
  trung: ChoTrung[];
};

/**
 * Dựng bộ tra cứu. Người ĐÃ NGHỈ (`dangLam=false`) vẫn được tra: đơn cũ trong kỳ của họ
 * vẫn phải về đúng tên họ, không rơi vào "chưa nối".
 */
export function dungTraCuu(ds: DongNhanSu[]): BoTraCuu {
  const theoThe = new Map<string, number>();
  const theoNhanh = new Map<string, number>();
  const theoUser = new Map<number, number>();
  const tenTheoId = new Map(ds.map((d) => [d.id, d.ten]));
  const trungMap = new Map<string, ChoTrung>();

  const ghiTrung = (loai: ChoTrung["loai"], giaTri: string, idGiu: number, idMoi: number) => {
    const k = `${loai}:${chuanHoaTen(giaTri)}`;
    const c = trungMap.get(k) ?? { loai, giaTri, ten: [tenTheoId.get(idGiu) ?? "?"] };
    c.ten.push(tenTheoId.get(idMoi) ?? "?");
    trungMap.set(k, c);
  };

  for (const d of ds) {
    for (const t of d.thePancake) {
      const k = chuanHoaTen(t);
      if (!k) continue;
      const cu = theoThe.get(k);
      if (cu === undefined) theoThe.set(k, d.id);
      else if (cu !== d.id) ghiTrung("the", t, cu, d.id);
    }
    for (const n of d.tenNhanh) {
      const k = chuanHoaTen(n);
      if (!k) continue;
      const cu = theoNhanh.get(k);
      if (cu === undefined) theoNhanh.set(k, d.id);
      else if (cu !== d.id) ghiTrung("nhanh", n, cu, d.id);
    }
    if (d.userId != null) {
      const cu = theoUser.get(d.userId);
      if (cu === undefined) theoUser.set(d.userId, d.id);
      else if (cu !== d.id) ghiTrung("user", String(d.userId), cu, d.id);
    }
  }
  return { theoThe, theoNhanh, theoUser, trung: [...trungMap.values()] };
}

/**
 * Đơn Nhanh thuộc về ai: đơn CRM tạo → theo NGƯỜI BẤM (tài khoản CRM); đơn lên thẳng
 * trên Nhanh → theo tên NV Nhanh. KHÔNG dùng tên Nhanh cho đơn CRM tạo: mọi đơn đó mang
 * chung tên "Telesale" (tài khoản Nhanh dùng chung), ghép theo tên là dồn hết cho một người.
 */
export function chuDon(
  tra: BoTraCuu,
  don: { createdBy: number | null; tenNhanh: string | null },
): number | null {
  if (don.createdBy != null) return tra.theoUser.get(don.createdBy) ?? null;
  if (don.tenNhanh) return tra.theoNhanh.get(chuanHoaTen(don.tenNhanh)) ?? null;
  return null;
}

/** Hội thoại mang những thẻ này thuộc về ai (một hội thoại có thể có 2 sale cùng gắn). */
export function chuHoiThoai(tra: BoTraCuu, nhan: string[] | null): number[] {
  const ra = new Set<number>();
  for (const t of nhan ?? []) {
    const id = tra.theoThe.get(chuanHoaTen(t));
    if (id !== undefined) ra.add(id);
  }
  return [...ra];
}

/**
 * Số NGÀY của kỳ để chia "trung bình/ngày" — tính tới HÔM NAY nếu kỳ chưa hết (tháng
 * này mới qua 25 ngày thì chia 25, chia 30 là kéo trung bình xuống oan). Tối thiểu 1.
 * Ngày theo lịch VN (UTC+7, không đổi giờ mùa hè).
 */
export function soNgayCuaKy(from: Date, to: Date, now: Date = new Date()): number {
  const ngayVn = (d: Date) => Math.floor((d.getTime() + 7 * 3600_000) / 86_400_000);
  const cuoi = Math.min(ngayVn(to), ngayVn(now));
  return Math.max(1, cuoi - ngayVn(from) + 1);
}

/** % làm tròn 1 chữ số; null khi mẫu số 0 (hiện "—", không bịa 0%). */
export function phanTram(tu: number, mau: number): number | null {
  if (!(mau > 0)) return null;
  return Math.round((tu / mau) * 1000) / 10;
}
