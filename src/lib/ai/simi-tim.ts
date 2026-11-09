import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { khoKienThuc, khoKienThucAnh, nhanhProducts } from "@/db/schema";
import { timTheoAnh } from "@/lib/ai/anh-san-pham";
import { timKichBanDaDuyet } from "@/lib/ai/kich-ban-sale";
import {
  anhSanPham,
  CAU_KHONG_THAY,
  coCauTuVan,
  demTu,
  goiYKho,
  khoCuaSp,
  lapChiMucKho,
  moTaTon,
  soanTraLoiChu,
  theCuaTraLoi,
  timTheoMa,
  tuKhoa,
  tuKhoaSanPham,
  xepKetQua,
  type TheSanPham,
} from "@/lib/ai/hoi-ai-thuan";
import { cuaHangCuaJob } from "@/lib/kho";

// ════════════════════════════════════════════════════════════════════════════
// SIMI — TRA CỨU KHÔNG QUA AI (09/11/2026). Một nguồn tra cứu chung cho cả hai chế độ: công cụ của AI (lib/ai/simi-ai.ts)
// và chế độ dự phòng khi hết credit. Dự phòng hiện NGUYÊN VĂN nội dung đã duyệt, không ai soạn lại nội dung sản phẩm trẻ em.
// Kho kiến thức DÙNG CHUNG mọi job: 67 mục nằm ở HC Kids nhưng HC COS bán cùng sản phẩm.
// ════════════════════════════════════════════════════════════════════════════

export type KetQuaSimi = { traLoi: string; sanPham: TheSanPham[]; tiepTheo?: string };
export type MucHoSo = { ten: string; noiDung: string; the: TheSanPham };

export type HoSo = { kho: MucHoSo[]; khoTheoTen: boolean; nhanh: TheSanPham[]; goiY: MucHoSo[]; tiepTheo?: string };

/** `longTu`: AI truyền cả từ tả nhu cầu, câu toàn từ tình huống vẫn được tìm. */
export async function timHoSo(projectId: number, cauHoi: string, opts?: { longTu?: boolean }): Promise<HoSo> {
  const tkHang = tuKhoaSanPham(cauHoi);
  const tk = tkHang.length === 0 && opts?.longTu ? tuKhoa(cauHoi) : tkHang;
  const ch = await cuaHangCuaJob(projectId);
  const [khoGoc, anhKho, sp] = await Promise.all([
    db
      .select({ id: khoKienThuc.id, ten: khoKienThuc.ten, noiDung: khoKienThuc.noiDung, maNhanh: khoKienThuc.maNhanh })
      .from(khoKienThuc)
      .where(eq(khoKienThuc.trangThai, "da_duyet")),
    db
      .select({ khoId: khoKienThucAnh.khoId, id: sql<number>`min(${khoKienThucAnh.id})::int` })
      .from(khoKienThucAnh)
      .groupBy(khoKienThucAnh.khoId),
    ch
      ? db
          .select({
            ten: nhanhProducts.name,
            ma: nhanhProducts.code,
            gia: nhanhProducts.price,
            ton: nhanhProducts.remain,
            anh: sql<string | null>`${nhanhProducts.raw} #>> '{images,avatar}'`,
          })
          .from(nhanhProducts)
          .where(and(eq(nhanhProducts.businessId, ch.khoa), eq(nhanhProducts.active, true)))
      : Promise.resolve([]),
  ]);

  const kho = lapChiMucKho(khoGoc);
  type Muc = (typeof kho)[number];
  type Sp = (typeof sp)[number];
  let khoChon: Muc[] = [];
  let khoTheoTen = false;
  let nhanhChon: Sp[] = [];
  let goiY: Muc[] = [];

  const dungMa = timTheoMa(sp, cauHoi);
  if (dungMa) {
    const muc = khoCuaSp(dungMa, kho);
    nhanhChon = [dungMa];
    if (muc) {
      khoChon = [muc];
      khoTheoTen = true;
    } else goiY = goiYKho(dungMa.ten, kho, 3);
  } else {
    const k = xepKetQua(kho, tk, (x) => x.ten, (x) => x.noiDung, 4);
    const n = xepKetQua(sp, tk, (x) => `${x.ten} ${x.ma ?? ""}`, () => "", 6);
    if (k.theoTen) {
      khoChon = k.ds;
      khoTheoTen = true;
      const lienKet = sp.filter((x) => khoCuaSp(x, kho)?.id === k.ds[0].id).slice(0, 6);
      nhanhChon = lienKet.length > 0 ? lienKet : n.theoTen ? n.ds : [];
    } else if (n.theoTen) {
      const coMuc = n.ds.find((x) => khoCuaSp(x, kho));
      const muc = coMuc ? khoCuaSp(coMuc, kho) : null;
      if (muc) {
        khoChon = [muc];
        khoTheoTen = true;
        nhanhChon = n.ds.filter((x) => khoCuaSp(x, kho)?.id === muc.id);
      } else {
        nhanhChon = n.ds;
        goiY = goiYKho(n.ds[0].ten, kho, 3);
      }
    } else khoChon = k.ds;
  }

  const anhCuaMuc = new Map(anhKho.map((a) => [a.khoId, a.id]));
  const thanhMuc = (x: Muc): MucHoSo => ({
    ten: x.ten,
    noiDung: x.noiDung,
    the: {
      ten: x.ten,
      ma: null,
      giaNhanh: null,
      tinhTrangTon: moTaTon(null),
      anh: anhCuaMuc.has(x.id) ? `/api/kho-kien-thuc/anh/${anhCuaMuc.get(x.id)}` : null,
    },
  });
  return {
    kho: khoChon.map(thanhMuc),
    khoTheoTen,
    nhanh: nhanhChon.map((x) => ({ ten: x.ten, ma: x.ma, giaNhanh: x.gia, tinhTrangTon: moTaTon(x.ton), anh: anhSanPham(x.anh) })),
    goiY: goiY.map(thanhMuc),
    // Nhớ sản phẩm vừa xem để câu sau chỉ cần hỏi "công dụng", "cách dùng".
    tiepTheo: nhanhChon[0]?.ma ? `${nhanhChon[0].ten} (mã ${nhanhChon[0].ma})` : khoTheoTen ? khoChon[0].ten : undefined,
  };
}

export function timKichBan(projectId: number, q: string, soLuong: number) {
  const tk = tuKhoa(q);
  return timKichBanDaDuyet(
    projectId,
    (ten, nd) => {
      const t = demTu(tk, ten);
      const n = demTu(tk, nd);
      return t + n >= Math.min(2, tk.length) ? t * 4 + n : 0;
    },
    soLuong,
  );
}

async function traLoiTheoChu(projectId: number, cauHoiGoc: string, truoc?: string): Promise<KetQuaSimi> {
  // "Công dụng", "cách dùng"… không có tên hàng: hiểu là hỏi tiếp sản phẩm vừa xem.
  const cauHoi = truoc && tuKhoaSanPham(cauHoiGoc).length === 0 && !coCauTuVan(cauHoiGoc) ? truoc : cauHoiGoc;
  const [hs, kichBan] = await Promise.all([timHoSo(projectId, cauHoi), timKichBan(projectId, cauHoiGoc, 2)]);
  const coHang = hs.khoTheoTen || hs.nhanh.length > 0;
  return {
    traLoi: soanTraLoiChu({ kho: hs.kho, khoTheoTen: hs.khoTheoTen, nhanh: hs.nhanh, kichBan: !coHang || coCauTuVan(cauHoiGoc) ? kichBan : [], goiY: hs.goiY }),
    sanPham: theCuaTraLoi(hs.goiY, false, theCuaTraLoi(hs.kho, hs.khoTheoTen, hs.nhanh)),
    tiepTheo: hs.tiepTheo,
  };
}

async function traLoiTheoAnh(projectId: number, anh: string): Promise<KetQuaSimi> {
  const sanPham = await timTheoAnh(projectId, anh);
  if (sanPham.length === 0) return { traLoi: CAU_KHONG_THAY, sanPham };
  const dong = sanPham.map(
    (x) => `- ${x.ten}${x.ma ? ` (mã ${x.ma})` : ""}${x.giaNhanh ? ` · ${x.giaNhanh.toLocaleString("vi-VN")}₫` : ""}`,
  );
  return {
    traLoi: `Ảnh này giống các sản phẩm dưới đây, giống nhất ở trên cùng. Đây là gợi ý theo hình dáng, SIMI không đọc chữ trên nhãn nên hãy đối chiếu lại rồi bấm thẻ đúng để xem thông tin:\n${dong.join("\n")}`,
    sanPham,
  };
}

/** Chế độ dự phòng: không gọi AI, không tốn token. */
export function traLoiKhongAi(v: { projectId: number; cauHoi: string; anh?: string; truoc?: string }): Promise<KetQuaSimi> {
  return v.anh ? traLoiTheoAnh(v.projectId, v.anh) : traLoiTheoChu(v.projectId, v.cauHoi, v.truoc);
}
