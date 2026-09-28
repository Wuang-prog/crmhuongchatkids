import { cuoiThangVn, dauThangVn } from "@/lib/thang-vn";

/**
 * PHÂN TÍCH SẢN PHẨM (28/09/2026 — chủ chỉ vào Top 5 trên Dashboard: "thiếu phần phân
 * tích sản phẩm"). Bảng cũ chỉ có tên · số lượng · doanh thu — không trả lời được câu chủ
 * cần: SP nào đang lên/xuống, phụ thuộc SP nào, khách có quay lại mua không, SP nào hoàn
 * nhiều. Hàm thuần (nhận xét) để test; truy vấn ở `phan-tich-san-pham-db.ts`.
 */

export type PhanTichSp = {
  nhanhId: number | null;
  ten: string;
  /** Số lượng BÁN (dòng có tiền) — quà tặng giá 0 đếm riêng. */
  soLuong: number;
  soLuongTang: number;
  doanhThu: number;
  /** Doanh thu CÙNG KỲ tháng trước (cùng số ngày tính từ đầu tháng). */
  doanhThuKyTruoc: number;
  soDon: number;
  soKhach: number;
  /** Khách trong kỳ ĐÃ TỪNG mua SP này trước kỳ = khách quay lại. */
  khachCu: number;
  /** Đơn có SP này bị huỷ / hoàn trong kỳ. */
  soDonHuy: number;
};

/** % làm tròn 0 số lẻ; null khi mẫu 0. */
export function phanTram(tu: number, mau: number): number | null {
  if (!mau) return null;
  return Math.round((tu / mau) * 100);
}

/** % thay đổi so với kỳ trước; null khi kỳ trước = 0 (SP mới — không có mốc so). */
export function tangGiam(nay: number, truoc: number): number | null {
  if (!truoc) return null;
  return Math.round(((nay - truoc) / truoc) * 100);
}

export function tiLeHuy(s: Pick<PhanTichSp, "soDon" | "soDonHuy">): number | null {
  return phanTram(s.soDonHuy, s.soDon + s.soDonHuy);
}

/**
 * Nhận xét tự động — chỉ luật rõ ràng, có ngưỡng, không đoán. Tối đa 5 dòng, việc cần
 * xử lý (hoàn/huỷ, tụt doanh thu) lên trước.
 */
export function nhanXetSanPham(
  ds: PhanTichSp[],
  tongDoanhThu: number,
): { loai: "canh_bao" | "tot" | "thong_tin"; noiDung: string }[] {
  const ra: { loai: "canh_bao" | "tot" | "thong_tin"; noiDung: string }[] = [];
  if (ds.length === 0) return ra;

  for (const s of ds) {
    const h = tiLeHuy(s);
    if (h != null && h >= 15 && s.soDon + s.soDonHuy >= 5)
      ra.push({
        loai: "canh_bao",
        noiDung: `${s.ten}: ${h}% đơn bị huỷ/hoàn (${s.soDonHuy}/${s.soDon + s.soDonHuy}) — kiểm tra lý do (giao, chất lượng, tư vấn).`,
      });
  }

  const coMoc = ds.filter((s) => s.doanhThuKyTruoc > 0);
  const giam = [...coMoc].sort(
    (a, b) => tangGiam(a.doanhThu, a.doanhThuKyTruoc)! - tangGiam(b.doanhThu, b.doanhThuKyTruoc)!,
  )[0];
  if (giam) {
    const g = tangGiam(giam.doanhThu, giam.doanhThuKyTruoc)!;
    if (g <= -20)
      ra.push({
        loai: "canh_bao",
        noiDung: `${giam.ten} giảm ${Math.abs(g)}% so với cùng kỳ tháng trước.`,
      });
  }
  const tang = [...coMoc].sort(
    (a, b) => tangGiam(b.doanhThu, b.doanhThuKyTruoc)! - tangGiam(a.doanhThu, a.doanhThuKyTruoc)!,
  )[0];
  if (tang) {
    const g = tangGiam(tang.doanhThu, tang.doanhThuKyTruoc)!;
    if (g >= 20)
      ra.push({ loai: "tot", noiDung: `${tang.ten} tăng ${g}% so với cùng kỳ tháng trước.` });
  }
  for (const s of ds)
    if (s.doanhThuKyTruoc === 0 && s.doanhThu > 0)
      ra.push({ loai: "thong_tin", noiDung: `${s.ten}: tháng trước cùng kỳ chưa bán — sản phẩm mới lên.` });

  const dau = ds[0];
  const tt = phanTram(dau.doanhThu, tongDoanhThu);
  if (tt != null && tt >= 50)
    ra.push({
      loai: "thong_tin",
      noiDung: `${dau.ten} chiếm ${tt}% doanh thu hàng — phụ thuộc lớn vào một sản phẩm.`,
    });

  const quayLai = ds
    .filter((s) => s.soKhach >= 10)
    .sort((a, b) => b.khachCu / b.soKhach - a.khachCu / a.soKhach)[0];
  if (quayLai) {
    const p = phanTram(quayLai.khachCu, quayLai.soKhach)!;
    if (p >= 30)
      ra.push({
        loai: "tot",
        noiDung: `${quayLai.ten}: ${p}% khách là khách cũ mua lại — sản phẩm giữ chân khách tốt, nên nhắc tái mua.`,
      });
  }

  for (const s of ds) {
    const p = phanTram(s.soLuongTang, s.soLuong);
    if (p != null && p >= 20)
      ra.push({
        loai: "thong_tin",
        noiDung: `${s.ten}: tặng kèm ${s.soLuongTang} (≈${p}% số bán) — tính vào giá vốn.`,
      });
  }

  const thuTu = { canh_bao: 0, tot: 1, thong_tin: 2 } as const;
  return ra.sort((a, b) => thuTu[a.loai] - thuTu[b.loai]).slice(0, 5);
}

/**
 * CÙNG KỲ tháng trước của tháng `thang` ("YYYY-MM"): cùng số ngày tính từ đầu tháng — tháng
 * đang chạy dở mà so với CẢ tháng trước thì SP nào cũng "giảm".
 */
export function kyTruocCungSoNgay(
  thang: string,
  tu: Date,
  den: Date,
  now = Date.now(),
): { tuTruoc: Date; denTruoc: Date } | null {
  const [nam, thg] = thang.split("-").map(Number);
  if (!nam || !thg) return null;
  const thangTruoc = thg === 1 ? `${nam - 1}-12` : `${nam}-${String(thg - 1).padStart(2, "0")}`;
  const tuTruoc = dauThangVn(thangTruoc);
  const cuoiTruoc = cuoiThangVn(thangTruoc);
  if (!tuTruoc || !cuoiTruoc) return null;
  const doDai = Math.max(Math.min(den.getTime(), now) - tu.getTime(), 0);
  return {
    tuTruoc,
    denTruoc: new Date(Math.min(cuoiTruoc.getTime(), tuTruoc.getTime() + doDai)),
  };
}
