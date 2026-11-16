/**
 * BẢNG LƯƠNG — phần THUẦN (02/11/2026, chủ gửi 12 dòng công thức). Không đọc CSDL; lib/luong.ts lấy số tự động,
 * trang /luong hiển thị. Mỗi nhân sự = danh sách THÀNH PHẦN; mỗi thành phần cần vài CHỈ SỐ (doanh thu, số đơn…).
 * Chỉ số lấy: số nhập tay tháng đó (nếu có) → số CRM tự tính → 0 (báo "thiếu số").
 */

export type ThanhPhan =
  | { loai: "co_dinh"; tien: number }
  | { loai: "pt_doanh_thu"; pt: number }
  | { loai: "pt_doanh_thu_nguon"; pt: number; nguon: string }
  | { loai: "don_van_chuyen"; noi: number; tinh: number; san: number }
  | { loai: "theo_bai"; donGia: number }
  | { loai: "pt_san"; pt: number }
  | { loai: "pt_ads"; pt: number }
  | { loai: "pt_loi_nhuan_nguon"; pt: number; nguon: string }
  | { loai: "lieu_trinh"; donGia: number }
  | { loai: "pt_upsale"; pt: number };

export type LoaiThanhPhan = ThanhPhan["loai"];

export const NHAN_THANH_PHAN: Record<LoaiThanhPhan, string> = {
  co_dinh: "Lương cứng / tháng",
  pt_doanh_thu: "% doanh thu của người này (đã trừ hoàn huỷ)",
  pt_doanh_thu_nguon: "% doanh thu một nguồn đơn (vd Web)",
  don_van_chuyen: "Theo đơn vận chuyển (nội / tỉnh / sàn)",
  theo_bai: "Theo bài viết",
  pt_san: "% (doanh thu Shopee thành công − chi phí hoàn huỷ − ads sàn)",
  pt_ads: "% tổng chi phí ads (chưa thuế)",
  pt_loi_nhuan_nguon: "% lợi nhuận một nguồn đơn (vd TLsale)",
  lieu_trinh: "Thưởng liệu trình (3 thùng Lotte)",
  pt_upsale: "% doanh thu upsale của người này (đơn web, đã trừ hoàn huỷ)",
};

/** Mẫu mặc định khi thêm thành phần. */
export function thanhPhanMoi(loai: LoaiThanhPhan): ThanhPhan {
  switch (loai) {
    case "co_dinh":
      return { loai, tien: 0 };
    case "pt_doanh_thu":
      return { loai, pt: 1 };
    case "pt_doanh_thu_nguon":
      return { loai, pt: 1, nguon: "Web" };
    case "don_van_chuyen":
      return { loai, noi: 10000, tinh: 11000, san: 7000 };
    case "theo_bai":
      return { loai, donGia: 20000 };
    case "pt_san":
      return { loai, pt: 1.5 };
    case "pt_ads":
      return { loai, pt: 5 };
    case "pt_loi_nhuan_nguon":
      return { loai, pt: 20, nguon: "TLsale" };
    case "lieu_trinh":
      return { loai, donGia: 20000 };
    case "pt_upsale":
      return { loai, pt: 5 };
  }
}

/** Khoá chỉ số (dùng cho số tự tính và số nhập tay). */
export const khoaNguon = (nguon: string) => `dtNguon:${nguon.trim().toLowerCase()}`;
export const khoaLoiNhuan = (nguon: string) => `lnNguon:${nguon.trim().toLowerCase()}`;
export const khoaGiaVonNguon = (nguon: string) => `gvNguon:${nguon.trim().toLowerCase()}`;
export const khoaChiPhiNguon = (nguon: string) => `cpNguon:${nguon.trim().toLowerCase()}`;

/** `tuyChon`: bỏ trống = 0 (chi phí "nếu có") hoặc = không dùng (ô sửa đè cả số) — không tính là "cần nhập". */
export type ChiSo = { khoa: string; nhan: string; tien: boolean; tuyChon?: "bang0" | "sua_de" };

/** Chỉ số một thành phần cần. */
export function chiSoCuaThanhPhan(t: ThanhPhan): ChiSo[] {
  switch (t.loai) {
    case "co_dinh":
      return [];
    case "pt_doanh_thu":
      return [{ khoa: "dt", nhan: "Doanh thu (trừ hoàn huỷ)", tien: true }];
    case "pt_doanh_thu_nguon":
      return [{ khoa: khoaNguon(t.nguon), nhan: `Doanh thu nguồn ${t.nguon}`, tien: true }];
    case "don_van_chuyen":
      return [
        { khoa: "donNoi", nhan: "Đơn nội (tự vận chuyển)", tien: false },
        { khoa: "donTinh", nhan: "Đơn tỉnh (hãng vận chuyển)", tien: false },
        { khoa: "donSan", nhan: "Đơn sàn", tien: false },
      ];
    case "theo_bai":
      return [{ khoa: "soBai", nhan: "Số bài trong tháng", tien: false }];
    case "pt_san":
      return [
        { khoa: "dtSan", nhan: "Doanh thu sàn thành công", tien: true },
        { khoa: "cpHoanSan", nhan: "Chi phí hoàn huỷ sàn (nhập tay nếu có)", tien: true, tuyChon: "bang0" },
        { khoa: "adsSan", nhan: "Chi phí quảng cáo Shopee", tien: true },
      ];
    case "pt_ads":
      return [{ khoa: "ads", nhan: "Tổng chi phí ads (chưa thuế)", tien: true }];
    case "pt_loi_nhuan_nguon":
      // Chủ 02/11/2026: lợi nhuận TLS = doanh thu TLS − giá vốn − lương − chi phí (nhập tay nếu có).
      return [
        { khoa: khoaNguon(t.nguon), nhan: `Doanh thu nguồn ${t.nguon}`, tien: true },
        { khoa: khoaGiaVonNguon(t.nguon), nhan: `Giá vốn đơn nguồn ${t.nguon}`, tien: true },
        { khoa: khoaChiPhiNguon(t.nguon), nhan: `Chi phí nguồn ${t.nguon} (nếu có)`, tien: true, tuyChon: "bang0" },
        { khoa: khoaLoiNhuan(t.nguon), nhan: `Lợi nhuận nguồn ${t.nguon} (sửa đè cả số)`, tien: true, tuyChon: "sua_de" },
      ];
    case "lieu_trinh":
      return [{ khoa: "lieuTrinh", nhan: "Số liệu trình (3 thùng Lotte)", tien: false }];
    case "pt_upsale":
      return [{ khoa: "upsale", nhan: "Doanh thu upsale (trừ hoàn huỷ)", tien: true }];
  }
}

/** "bang0" = ô tuỳ chọn bỏ trống, tính 0. */
export type GiaTriChiSo = { so: number; nguon: "nhap" | "tu_dong" | "thieu" | "bang0" };
export type DongLuong = { nhan: string; coSo: string; tien: number };
export type KetQuaLuong = { dong: DongLuong[]; chiSo: Record<string, GiaTriChiSo & { nhan: string; tien: boolean }>; thuongKhac: number; truKhac: number; tong: number };

const tien = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
const soDem = (n: number) => Math.round(n).toLocaleString("vi-VN");
const pt = (n: number) => `${n.toLocaleString("vi-VN")}%`;

/** Số trong ô nhập tay hợp lệ (số hữu hạn) hay không. */
function soNhap(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Tính lương một người. `tuDong`: số CRM tự tính (thiếu khoá = CRM không tính được). `nhap`: số nhập tay tháng
 * (thắng số tự động) + thuongKhac / truKhac.
 */
export function tinhLuong(congThuc: ThanhPhan[], tuDong: Record<string, number | undefined>, nhap: Record<string, unknown>): KetQuaLuong {
  const chiSo: KetQuaLuong["chiSo"] = {};
  const lay = (c: ChiSo): number => {
    const n = soNhap(nhap[c.khoa]);
    const t = tuDong[c.khoa];
    const v: GiaTriChiSo =
      n != null
        ? { so: n, nguon: "nhap" }
        : t != null && Number.isFinite(t)
          ? { so: t, nguon: "tu_dong" }
          : { so: 0, nguon: c.tuyChon === "bang0" ? "bang0" : "thieu" };
    chiSo[c.khoa] = { ...v, nhan: c.nhan, tien: c.tien };
    return v.so;
  };
  const dong: DongLuong[] = [];
  // % lợi nhuận nguồn tính SAU CÙNG: lợi nhuận trừ "lương" = các phần lương khác của chính người này.
  const thuTu = [...congThuc.filter((t) => t.loai !== "pt_loi_nhuan_nguon"), ...congThuc.filter((t) => t.loai === "pt_loi_nhuan_nguon")];
  for (const t of thuTu) {
    const cs = chiSoCuaThanhPhan(t);
    switch (t.loai) {
      case "co_dinh":
        dong.push({ nhan: "Lương cứng", coSo: "", tien: t.tien });
        break;
      case "pt_doanh_thu": {
        const dt = lay(cs[0]);
        dong.push({ nhan: `${pt(t.pt)} doanh thu`, coSo: `${pt(t.pt)} × ${tien(dt)}`, tien: (dt * t.pt) / 100 });
        break;
      }
      case "pt_doanh_thu_nguon": {
        const dt = lay(cs[0]);
        dong.push({ nhan: `${pt(t.pt)} doanh thu ${t.nguon}`, coSo: `${pt(t.pt)} × ${tien(dt)}`, tien: (dt * t.pt) / 100 });
        break;
      }
      case "don_van_chuyen": {
        const [noi, tinh, san] = cs.map(lay);
        dong.push({ nhan: "Đơn nội", coSo: `${soDem(noi)} đơn × ${tien(t.noi)}`, tien: noi * t.noi });
        dong.push({ nhan: "Đơn tỉnh", coSo: `${soDem(tinh)} đơn × ${tien(t.tinh)}`, tien: tinh * t.tinh });
        dong.push({ nhan: "Đơn sàn", coSo: `${soDem(san)} đơn × ${tien(t.san)}`, tien: san * t.san });
        break;
      }
      case "theo_bai": {
        const n = lay(cs[0]);
        dong.push({ nhan: "Bài viết", coSo: `${soDem(n)} bài × ${tien(t.donGia)}`, tien: n * t.donGia });
        break;
      }
      case "pt_san": {
        // Chủ 02/11/2026: doanh thu đơn Shopee thành công − chi phí hoàn huỷ − chi phí quảng cáo, × 1,5%.
        const [dt, hoan, ads] = cs.map(lay);
        dong.push({
          nhan: `${pt(t.pt)} sàn`,
          coSo: `${pt(t.pt)} × (${tien(dt)} − hoàn huỷ ${tien(hoan)} − ads ${tien(ads)})`,
          tien: (Math.max(0, dt - hoan - ads) * t.pt) / 100,
        });
        break;
      }
      case "pt_ads": {
        const a = lay(cs[0]);
        dong.push({ nhan: `${pt(t.pt)} chi phí ads`, coSo: `${pt(t.pt)} × ${tien(a)}`, tien: (a * t.pt) / 100 });
        break;
      }
      case "pt_loi_nhuan_nguon": {
        const [cDt, cGv, cCp, cLn] = cs;
        const suaDe = soNhap(nhap[cLn.khoa]);
        let ln: number;
        let coSo: string;
        if (suaDe != null) {
          chiSo[cLn.khoa] = { so: suaDe, nguon: "nhap", nhan: cLn.nhan, tien: true };
          ln = suaDe;
          coSo = `${pt(t.pt)} × ${tien(ln)} (lợi nhuận nhập tay)`;
        } else {
          const dt = lay(cDt);
          const gv = lay(cGv);
          const cp = lay(cCp);
          const luong = dong.reduce((s, d) => s + Math.round(d.tien), 0);
          ln = dt - gv - luong - cp;
          coSo = `${pt(t.pt)} × (${tien(dt)} − GV ${tien(gv)} − lương ${tien(luong)} − CP ${tien(cp)})`;
        }
        dong.push({ nhan: `${pt(t.pt)} lợi nhuận ${t.nguon}`, coSo, tien: Math.max(0, ln) * t.pt / 100 });
        break;
      }
      case "pt_upsale": {
        const dt = lay(cs[0]);
        dong.push({ nhan: `${pt(t.pt)} upsale`, coSo: `${pt(t.pt)} × ${tien(dt)}`, tien: (dt * t.pt) / 100 });
        break;
      }
      case "lieu_trinh": {
        const n = lay(cs[0]);
        dong.push({ nhan: "Thưởng liệu trình", coSo: `${soDem(n)} liệu trình × ${tien(t.donGia)}`, tien: n * t.donGia });
        break;
      }
    }
  }
  for (const d of dong) d.tien = Math.round(d.tien);
  const thuongKhac = Math.round(soNhap(nhap.thuongKhac) ?? 0);
  const truKhac = Math.round(soNhap(nhap.truKhac) ?? 0);
  const tong = dong.reduce((s, d) => s + d.tien, 0) + thuongKhac - truKhac;
  return { dong, chiSo, thuongKhac, truKhac, tong };
}

/** Kiểm & làm sạch công thức gửi từ trình duyệt. Trả null nếu sai. */
export function docCongThuc(v: unknown): ThanhPhan[] | null {
  if (!Array.isArray(v) || v.length > 12) return null;
  const so = (x: unknown, max: number) => {
    const n = Number(x);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  };
  const chu = (x: unknown) => (typeof x === "string" && x.trim() && x.trim().length <= 60 ? x.trim() : null);
  const ra: ThanhPhan[] = [];
  for (const t of v as Record<string, unknown>[]) {
    if (!t || typeof t !== "object") return null;
    const TIEN = 1_000_000_000;
    switch (t.loai) {
      case "co_dinh": {
        const a = so(t.tien, TIEN);
        if (a == null) return null;
        ra.push({ loai: "co_dinh", tien: a });
        break;
      }
      case "pt_doanh_thu":
      case "pt_san":
      case "pt_ads":
      case "pt_upsale": {
        const a = so(t.pt, 100);
        if (a == null) return null;
        ra.push({ loai: t.loai, pt: a });
        break;
      }
      case "pt_doanh_thu_nguon":
      case "pt_loi_nhuan_nguon": {
        const a = so(t.pt, 100);
        const n = chu(t.nguon);
        if (a == null || !n) return null;
        ra.push({ loai: t.loai, pt: a, nguon: n });
        break;
      }
      case "don_van_chuyen": {
        const a = so(t.noi, TIEN), b = so(t.tinh, TIEN), c = so(t.san, TIEN);
        if (a == null || b == null || c == null) return null;
        ra.push({ loai: "don_van_chuyen", noi: a, tinh: b, san: c });
        break;
      }
      case "theo_bai":
      case "lieu_trinh": {
        const a = so(t.donGia, TIEN);
        if (a == null) return null;
        ra.push({ loai: t.loai, donGia: a });
        break;
      }
      default:
        return null;
    }
  }
  return ra;
}

/** "YYYY-MM" → khoảng giờ VN [đầu tháng, cuối tháng]. */
export function kyCuaThang(thang: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(thang);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  const from = new Date(`${m[1]}-${m[2]}-01T00:00:00+07:00`);
  const ny = mo === 12 ? y + 1 : y;
  const nm = mo === 12 ? 1 : mo + 1;
  const to = new Date(new Date(`${ny}-${String(nm).padStart(2, "0")}-01T00:00:00+07:00`).getTime() - 1);
  return { from, to };
}

/** Công thức cho MỘT NGÀY: lương cứng ÷ số ngày của tháng; phần % / đơn / bài giữ nguyên (tính trên số của ngày). */
export function congThucTheoNgay(ct: ThanhPhan[], soNgayThang: number): ThanhPhan[] {
  return ct.map((t) => (t.loai === "co_dinh" ? { ...t, tien: t.tien / soNgayThang } : t));
}

/** Số nhập tay cả tháng chia đều mỗi ngày (bỏ ghi chú). */
export function chiaNhapTheoNgay(nhap: Record<string, unknown>, soNgayThang: number): Record<string, number> {
  const ra: Record<string, number> = {};
  for (const [k, v] of Object.entries(nhap)) {
    if (k === "ghiChu" || v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) ra[k] = n / soNgayThang;
  }
  return ra;
}
