/**
 * BÁO CÁO TỔNG THỂ — phần THUẦN (02/10/2026, chủ: "làm cho tôi 1 báo cáo tổng thể cho chủ
 * doanh nghiệp có thể đọc được tất cả các chỉ số"). Test ở bao-cao-nhan-xet.test.ts.
 *
 *   · kyTruocCua: kỳ liền trước CÙNG KIỂU để so sánh (ngày → hôm trước, tháng → tháng
 *     trước, năm → năm trước).
 *   · nhanXetBaoCao: biến bảng số thành vài câu tiếng Việt chủ đọc là hiểu — tăng/giảm,
 *     lãi/lỗ, huỷ/hoàn, sản phẩm kéo doanh thu, hàng tồn nằm im, ai bán tốt, ai cần kèm.
 */
import { docKy, type Ky } from "@/lib/ky-loc";

const pad = (n: number) => String(n).padStart(2, "0");

export function kyTruocCua(ky: Ky): Ky {
  if (ky.kieu === "ngay") {
    const d = new Date(`${ky.giaTri}T12:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return docKy("ngay", d.toISOString().slice(0, 10));
  }
  if (ky.kieu === "thang") {
    const [y, m] = ky.giaTri.split("-").map(Number);
    return docKy("thang", m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`);
  }
  return docKy("nam", String(Number(ky.giaTri) - 1));
}

/** % thay đổi, 1 số lẻ; null khi kỳ trước = 0 (không có mốc so). */
export function thayDoi(nay: number, truoc: number): number | null {
  if (!truoc) return null;
  return Math.round(((nay - truoc) / truoc) * 1000) / 10;
}

/** % làm tròn 1 số lẻ; null khi mẫu 0. */
export function tiLe(tu: number, mau: number): number | null {
  if (!mau) return null;
  return Math.round((tu / mau) * 1000) / 10;
}

export type DauVaoNhanXet = {
  nhanKy: string;
  nhanKyTruoc: string;
  doanhThu: number;
  doanhThuTruoc: number;
  soDon: number;
  soDonTruoc: number;
  /** null = chưa đủ dữ liệu chi phí để nói lãi/lỗ (chưa khai giá vốn). */
  loiNhuan: number | null;
  bienLoiNhuan: number | null;
  tiLePr: number | null;
  soDonHuyHoan: number;
  tongDonLen: number;
  khachMoi: number;
  khachCu: number;
  sanPham: { ten: string; doanhThu: number; doanhThuKyTruoc: number }[];
  tongDoanhThuSp: number;
  banCham: { ten: string; ton: number; giaTriTon: number }[];
  nhanVien: { ten: string; nhom?: "sale" | "cskh"; doanhThu: number; soDon: number; tinNhan: number; hieuSuat: number | null; dat: number | null }[];
  ngayTotNhat: { nhan: string; doanhThu: number } | null;
};

const tien = (v: number) => {
  const a = Math.abs(v);
  const s =
    a >= 1e9
      ? `${(v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`
      : a >= 1e6
        ? `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu`
        : `${Math.round(v).toLocaleString("vi-VN")} ₫`;
  return s;
};
const ptr = (v: number) => `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

export type NhanXet = { muc: "tot" | "xau" | "chu_y" | "thong_tin"; noiDung: string };

/** Hiệu suất (đơn / tin nhắn) chỉ xét người có ít nhất ngần này tin — tránh "1/1 = 100%". */
const TIN_TOI_THIEU = 10;

export function nhanXetBaoCao(v: DauVaoNhanXet): NhanXet[] {
  const ra: NhanXet[] = [];

  // 1. Doanh thu so kỳ trước.
  if (v.doanhThu === 0 && v.soDon === 0) {
    ra.push({ muc: "chu_y", noiDung: `Chưa có đơn thành công nào trong ${v.nhanKy}.` });
  } else {
    const td = thayDoi(v.doanhThu, v.doanhThuTruoc);
    const tb = v.soDon ? v.doanhThu / v.soDon : 0;
    let cau = `Doanh thu ${v.nhanKy}: ${tien(v.doanhThu)} từ ${v.soDon.toLocaleString("vi-VN")} đơn (trung bình ${tien(tb)}/đơn)`;
    if (td == null) cau += ` — ${v.nhanKyTruoc} chưa có doanh thu để so.`;
    else cau += `, ${td >= 0 ? "tăng" : "giảm"} ${ptr(Math.abs(td))} so với ${v.nhanKyTruoc} (${tien(v.doanhThuTruoc)}).`;
    ra.push({ muc: td == null ? "thong_tin" : td >= 0 ? "tot" : "xau", noiDung: cau });
  }

  // 2. Lãi / lỗ.
  if (v.loiNhuan != null && v.doanhThu > 0) {
    ra.push(
      v.loiNhuan >= 0
        ? {
            muc: "tot",
            noiDung: `Lợi nhuận tạm tính ${tien(v.loiNhuan)} (biên ${ptr(v.bienLoiNhuan ?? 0)} doanh thu).`,
          }
        : { muc: "xau", noiDung: `Đang LỖ tạm tính ${tien(-v.loiNhuan)} — chi phí + giá vốn vượt doanh thu.` },
    );
  }
  if (v.tiLePr != null && v.tiLePr > 30) {
    ra.push({ muc: "chu_y", noiDung: `Chi phí quảng cáo/PR chiếm ${ptr(v.tiLePr)} doanh thu — cao, nên xem lại hiệu quả quảng cáo.` });
  }

  // 3. Huỷ / hoàn.
  const huy = tiLe(v.soDonHuyHoan, v.tongDonLen);
  if (huy != null && v.soDonHuyHoan > 0) {
    ra.push({
      muc: huy >= 15 ? "xau" : huy >= 8 ? "chu_y" : "thong_tin",
      noiDung: `${v.soDonHuyHoan} đơn huỷ/hoàn trên ${v.tongDonLen} đơn lên (${ptr(huy)})${huy >= 15 ? " — cao, cần kiểm tra khâu xác nhận và giao hàng" : ""}.`,
    });
  }

  // 4. Khách mới / khách quay lại.
  const tongKhach = v.khachMoi + v.khachCu;
  if (tongKhach > 0) {
    ra.push({
      muc: "thong_tin",
      noiDung: `${tongKhach.toLocaleString("vi-VN")} khách mua: ${v.khachMoi.toLocaleString("vi-VN")} khách mới, ${v.khachCu.toLocaleString("vi-VN")} khách quay lại (${ptr(tiLe(v.khachCu, tongKhach) ?? 0)}).`,
    });
  }

  // 5. Sản phẩm.
  const sp = v.sanPham.filter((s) => s.doanhThu > 0);
  if (sp.length > 0 && v.tongDoanhThuSp > 0) {
    const dau = sp[0];
    const top3 = sp.slice(0, 3).reduce((t, s) => t + s.doanhThu, 0);
    ra.push({
      muc: "tot",
      noiDung: `Bán chạy nhất: ${dau.ten} — ${tien(dau.doanhThu)} (${ptr(tiLe(dau.doanhThu, v.tongDoanhThuSp) ?? 0)} doanh thu). Top 3 sản phẩm chiếm ${ptr(tiLe(top3, v.tongDoanhThuSp) ?? 0)}.`,
    });
    // Tăng / giảm mạnh nhất trong nhóm có doanh thu đáng kể (≥ 2% tổng) để không nêu SP lặt vặt.
    const dangKe = v.sanPham.filter((s) => s.doanhThuKyTruoc > 0 && Math.max(s.doanhThu, s.doanhThuKyTruoc) >= v.tongDoanhThuSp * 0.02);
    const tang = [...dangKe].sort((a, b) => (thayDoi(b.doanhThu, b.doanhThuKyTruoc) ?? 0) - (thayDoi(a.doanhThu, a.doanhThuKyTruoc) ?? 0))[0];
    const giam = [...dangKe].sort((a, b) => (thayDoi(a.doanhThu, a.doanhThuKyTruoc) ?? 0) - (thayDoi(b.doanhThu, b.doanhThuKyTruoc) ?? 0))[0];
    const tdTang = tang ? thayDoi(tang.doanhThu, tang.doanhThuKyTruoc) : null;
    const tdGiam = giam ? thayDoi(giam.doanhThu, giam.doanhThuKyTruoc) : null;
    if (tang && tdTang != null && tdTang >= 20)
      ra.push({ muc: "tot", noiDung: `Tăng mạnh: ${tang.ten} +${ptr(tdTang)} so với ${v.nhanKyTruoc}.` });
    if (giam && tdGiam != null && tdGiam <= -20)
      ra.push({ muc: "xau", noiDung: `Giảm mạnh: ${giam.ten} ${ptr(tdGiam)} so với ${v.nhanKyTruoc} — nên xem lại giá, quảng cáo hoặc tồn kho.` });
  }
  if (v.banCham.length > 0) {
    const giaTri = v.banCham.reduce((t, s) => t + s.giaTriTon, 0);
    ra.push({
      muc: "chu_y",
      noiDung: `${v.banCham.length} sản phẩm còn tồn nhưng bán chậm (giá trị tồn ước ${tien(giaTri)}), nặng nhất: ${v.banCham
        .slice(0, 3)
        .map((s) => s.ten)
        .join(", ")}. Cân nhắc khuyến mãi / combo để xả.`,
    });
  }

  // 6. Nhân viên.
  const nv = v.nhanVien.filter((n) => n.doanhThu > 0 || n.soDon > 0);
  if (nv.length > 0) {
    const dau = [...nv].sort((a, b) => b.doanhThu - a.doanhThu)[0];
    ra.push({ muc: "tot", noiDung: `Doanh số cao nhất: ${dau.ten} — ${tien(dau.doanhThu)}, ${dau.soDon} đơn.` });
    // So hiệu suất TRONG CÙNG NHÓM: Sale = đơn / tin nhắn nhận, CSKH = đơn / khách được
    // giao chăm — hai thước đo khác nhau, trộn vào một bảng xếp hạng là so táo với cam.
    for (const [nhom, mau] of [
      ["sale", "đơn / tin nhắn"],
      ["cskh", "đơn / khách được giao"],
    ] as const) {
      const hs = v.nhanVien
        .filter((n) => (n.nhom ?? "sale") === nhom && n.tinNhan >= TIN_TOI_THIEU && n.hieuSuat != null)
        .sort((a, b) => (b.hieuSuat ?? 0) - (a.hieuSuat ?? 0));
      if (hs.length >= 2)
        ra.push({
          muc: "thong_tin",
          noiDung: `${nhom === "sale" ? "Sale" : "CSKH"} chốt hiệu quả nhất (${mau}): ${hs[0].ten} ${ptr(hs[0].hieuSuat ?? 0)}; thấp nhất: ${hs[hs.length - 1].ten} ${ptr(hs[hs.length - 1].hieuSuat ?? 0)}.`,
        });
    }
    const cham = v.nhanVien.filter((n) => n.dat != null && n.dat < 70);
    if (cham.length > 0)
      ra.push({
        muc: "chu_y",
        noiDung: `Dưới 70% mục tiêu: ${cham
          .slice(0, 5)
          .map((n) => `${n.ten} (${ptr(n.dat ?? 0)})`)
          .join(", ")}.`,
      });
  }

  if (v.ngayTotNhat && v.ngayTotNhat.doanhThu > 0)
    ra.push({ muc: "thong_tin", noiDung: `Bán tốt nhất: ${v.ngayTotNhat.nhan} — ${tien(v.ngayTotNhat.doanhThu)}.` });

  return ra;
}
