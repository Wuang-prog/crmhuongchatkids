import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh, hoiAiNhatKy, khoKienThuc, khoKienThucAnh, nhanhProducts, type User } from "@/db/schema";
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

type KetQuaSimi = { traLoi: string; sanPham: TheSanPham[]; tiepTheo?: string };
import { cuaHangCuaJob } from "@/lib/kho";

// ════════════════════════════════════════════════════════════════════════════
// SIMI (09/11/2026 — chủ: "SIMI AI sẽ không dùng bất kì token nào từ anthropic", chọn tắt AI toàn bộ SIMI).
// Không gọi model nào: chữ thì tìm trong Kho kiến thức + kịch bản ĐÃ DUYỆT + giá, tồn Nhanh và hiện NGUYÊN VĂN;
// ảnh thì so bằng mô hình mở chạy trên VPS (lib/ai/anh-san-pham.ts). Không ai soạn lại nội dung sản phẩm trẻ em.
// Kho kiến thức DÙNG CHUNG mọi job: 67 mục nằm ở HC Kids nhưng HC COS bán cùng sản phẩm (kho job đó trống, sale không ra công dụng).
// ════════════════════════════════════════════════════════════════════════════

const NGUON_NHAT_KY = "tim-kiem-noi-bo";

export async function cauHinhHoiAi() {
  const r = await db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1) });
  return { nguoi: r?.hoiAiNguoi ?? [] };
}

/** Admin luôn được dùng để kiểm tra; còn lại theo danh sách chủ / quản lý chọn. */
export function duocHoiAi(user: Pick<User, "id" | "role">, nguoi: number[]): boolean {
  return user.role === "admin" || nguoi.includes(user.id);
}

async function traLoiTheoChu(projectId: number, cauHoiGoc: string, truoc?: string): Promise<KetQuaSimi> {
  // "Công dụng", "cách dùng"… không có tên hàng: hiểu là hỏi tiếp sản phẩm vừa xem.
  const cauHoi = truoc && tuKhoaSanPham(cauHoiGoc).length === 0 && !coCauTuVan(cauHoiGoc) ? truoc : cauHoiGoc;
  const tk = tuKhoaSanPham(cauHoi);
  const tkKichBan = tuKhoa(cauHoiGoc);
  const ch = await cuaHangCuaJob(projectId);
  const [khoGoc, anhKho, sp, kichBan] = await Promise.all([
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
    timKichBanDaDuyet(
      projectId,
      (ten, nd) => {
        const t = demTu(tkKichBan, ten);
        const n = demTu(tkKichBan, nd);
        return t + n >= Math.min(2, tkKichBan.length) ? t * 4 + n : 0;
      },
      2,
    ),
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
  const thanhMuc = (x: Muc) => ({
    ten: x.ten,
    noiDung: x.noiDung,
    the: {
      ten: x.ten,
      ma: null,
      giaNhanh: null,
      tinhTrangTon: moTaTon(null),
      anh: anhCuaMuc.has(x.id) ? `/api/kho-kien-thuc/anh/${anhCuaMuc.get(x.id)}` : null,
    } satisfies TheSanPham,
  });
  const nhanh: TheSanPham[] = nhanhChon.map((x) => ({ ten: x.ten, ma: x.ma, giaNhanh: x.gia, tinhTrangTon: moTaTon(x.ton), anh: anhSanPham(x.anh) }));
  const khoThe = khoChon.map(thanhMuc);
  const goiYThe = goiY.map(thanhMuc);
  const coHang = khoTheoTen || nhanh.length > 0;
  const kichBanHien = !coHang || coCauTuVan(cauHoiGoc) ? kichBan : [];
  // Nhớ sản phẩm vừa xem để câu sau chỉ cần hỏi "công dụng", "cách dùng".
  const tiepTheo = nhanhChon[0]?.ma ? `${nhanhChon[0].ten} (mã ${nhanhChon[0].ma})` : khoTheoTen ? khoChon[0].ten : undefined;
  return {
    traLoi: soanTraLoiChu({ kho: khoThe, khoTheoTen, nhanh, kichBan: kichBanHien, goiY: goiYThe }),
    sanPham: theCuaTraLoi(goiYThe, false, theCuaTraLoi(khoThe, khoTheoTen, nhanh)),
    tiepTheo,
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

export async function traLoiSimi(v: {
  user: Pick<User, "id">;
  projectId: number;
  cauHoi: string;
  /** JPEG base64 đã qua loiAnh. Không lưu. */
  anh?: string;
  /** Sản phẩm của câu trước, để câu chỉ hỏi "công dụng" biết đang nói về hàng nào. */
  truoc?: string;
}): Promise<KetQuaSimi & { id: number }> {
  const kq = v.anh ? await traLoiTheoAnh(v.projectId, v.anh) : await traLoiTheoChu(v.projectId, v.cauHoi, v.truoc);
  const [dong] = await db
    .insert(hoiAiNhatKy)
    .values({
      projectId: v.projectId,
      userId: v.user.id,
      cauHoi: v.anh ? `[Có ảnh] ${v.cauHoi || "Đây là sản phẩm gì?"}` : v.cauHoi,
      traLoi: kq.traLoi,
      model: NGUON_NHAT_KY,
    })
    .returning({ id: hoiAiNhatKy.id });
  return { id: dong.id, ...kq };
}
