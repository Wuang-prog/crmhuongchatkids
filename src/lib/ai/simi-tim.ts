import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { khoKienThuc, khoKienThucAnh, nhanhProducts } from "@/db/schema";
import { timTheoAnh } from "@/lib/ai/anh-san-pham";
import { timKichBanDaDuyet } from "@/lib/ai/kich-ban-sale";
import {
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
  type DongTon,
  type TheSanPham,
} from "@/lib/ai/hoi-ai-thuan";
import { cuaHangCuaJob } from "@/lib/kho";

// ════════════════════════════════════════════════════════════════════════════
// SIMI — TRA CỨU KHÔNG QUA AI (09/11/2026). Một nguồn tra cứu chung cho cả hai chế độ: công cụ của AI (lib/ai/simi-ai.ts)
// và chế độ dự phòng khi hết credit. Dự phòng hiện NGUYÊN VĂN nội dung đã duyệt, không ai soạn lại nội dung sản phẩm trẻ em.
// Kho kiến thức DÙNG CHUNG mọi job: 67 mục nằm ở HC Kids nhưng HC COS bán cùng sản phẩm.
// CHỈ gợi ý sản phẩm trong Kho kiến thức (chủ, 09/11/2026). Nhanh chỉ để báo tồn của đúng sản phẩm đó và để hiểu mã / tên Nhanh sale gõ.
// ════════════════════════════════════════════════════════════════════════════

export type KetQuaSimi = { traLoi: string; sanPham: TheSanPham[]; tiepTheo?: string };
export type MucHoSo = { ten: string; noiDung: string; the: TheSanPham };

export type HoSo = { kho: MucHoSo[]; khoTheoTen: boolean; ton: DongTon[]; goiY: MucHoSo[]; tiepTheo?: string };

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
            ton: nhanhProducts.remain,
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
    if (muc) {
      khoChon = [muc];
      khoTheoTen = true;
      nhanhChon = [dungMa];
    } else goiY = goiYKho(dungMa.ten, kho, 3);
  } else {
    const k = xepKetQua(kho, tk, (x) => x.ten, (x) => x.noiDung, 4);
    const n = xepKetQua(sp, tk, (x) => `${x.ten} ${x.ma ?? ""}`, () => "", 6);
    if (k.theoTen) {
      khoChon = k.ds;
      khoTheoTen = true;
      // Chỉ mã đã gắn hoặc ghép chắc chắn: mã tên na ná có thể là hàng khác, báo tồn sẽ sai.
      nhanhChon = sp.filter((x) => khoCuaSp(x, kho)?.id === k.ds[0].id).slice(0, 6);
    } else if (n.theoTen) {
      const coMuc = n.ds.find((x) => khoCuaSp(x, kho));
      const muc = coMuc ? khoCuaSp(coMuc, kho) : null;
      if (muc) {
        khoChon = [muc];
        khoTheoTen = true;
        nhanhChon = n.ds.filter((x) => khoCuaSp(x, kho)?.id === muc.id);
      } else goiY = goiYKho(n.ds[0].ten, kho, 3);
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
    ton: nhanhChon.map((x) => ({ ten: x.ten, ma: x.ma, tinhTrangTon: moTaTon(x.ton) })),
    goiY: goiY.map(thanhMuc),
    // Nhớ sản phẩm vừa xem để câu sau chỉ cần hỏi "công dụng", "cách dùng".
    tiepTheo: khoTheoTen ? khoChon[0].ten : undefined,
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
  return {
    traLoi: soanTraLoiChu({ kho: hs.kho, khoTheoTen: hs.khoTheoTen, ton: hs.ton, kichBan: !hs.khoTheoTen || coCauTuVan(cauHoiGoc) ? kichBan : [], goiY: hs.goiY }),
    sanPham: theCuaTraLoi(hs.goiY, false, theCuaTraLoi(hs.kho, hs.khoTheoTen, [])),
    tiepTheo: hs.tiepTheo,
  };
}

async function traLoiTheoAnh(anh: string): Promise<KetQuaSimi> {
  const sanPham = await timTheoAnh(anh);
  if (sanPham.length === 0) return { traLoi: CAU_KHONG_THAY, sanPham };
  const dong = sanPham.map(
    (x) => `- ${x.ten}`,
  );
  return {
    traLoi: `Ảnh này giống các sản phẩm dưới đây, giống nhất ở trên cùng. Đây là gợi ý theo hình dáng, SIMI không đọc chữ trên nhãn nên hãy đối chiếu lại rồi bấm thẻ đúng để xem thông tin:\n${dong.join("\n")}`,
    sanPham,
  };
}

/** Chế độ dự phòng: không gọi AI, không tốn token. */
export function traLoiKhongAi(v: { projectId: number; cauHoi: string; anh?: string; truoc?: string }): Promise<KetQuaSimi> {
  return v.anh ? traLoiTheoAnh(v.anh) : traLoiTheoChu(v.projectId, v.cauHoi, v.truoc);
}
