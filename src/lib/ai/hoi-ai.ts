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
  moTaTon,
  soanTraLoiChu,
  theCuaTraLoi,
  tuKhoa,
  tuKhoaSanPham,
  xepKetQua,
  type TheSanPham,
} from "@/lib/ai/hoi-ai-thuan";
import { cuaHangCuaJob } from "@/lib/kho";

// ════════════════════════════════════════════════════════════════════════════
// SIMI (09/11/2026 — chủ: "SIMI AI sẽ không dùng bất kì token nào từ anthropic", chọn tắt AI toàn bộ SIMI).
// Không gọi model nào: chữ thì tìm trong Kho kiến thức + kịch bản ĐÃ DUYỆT + giá, tồn Nhanh và hiện NGUYÊN VĂN;
// ảnh thì so bằng mô hình mở chạy trên VPS (lib/ai/anh-san-pham.ts). Không ai soạn lại nội dung sản phẩm trẻ em.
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

async function traLoiTheoChu(projectId: number, cauHoi: string): Promise<{ traLoi: string; sanPham: TheSanPham[] }> {
  const tk = tuKhoaSanPham(cauHoi);
  const tkKichBan = tuKhoa(cauHoi);
  const ch = await cuaHangCuaJob(projectId);
  const [kho, anhKho, sp, kichBan] = await Promise.all([
    db
      .select({ id: khoKienThuc.id, ten: khoKienThuc.ten, noiDung: khoKienThuc.noiDung })
      .from(khoKienThuc)
      .where(and(eq(khoKienThuc.projectId, projectId), eq(khoKienThuc.trangThai, "da_duyet"))),
    db
      .select({ khoId: khoKienThucAnh.khoId, id: sql<number>`min(${khoKienThucAnh.id})::int` })
      .from(khoKienThucAnh)
      .where(eq(khoKienThucAnh.projectId, projectId))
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

  const anhCuaMuc = new Map(anhKho.map((a) => [a.khoId, a.id]));
  const chonKho = xepKetQua(kho, tk, (x) => x.ten, (x) => x.noiDung, 4);
  const chonNhanh = xepKetQua(sp, tk, (x) => `${x.ten} ${x.ma ?? ""}`, () => "", 6);
  const coTen = chonKho.theoTen || chonNhanh.theoTen;
  const nhanh: TheSanPham[] = chonNhanh.theoTen
    ? chonNhanh.ds.map((x) => ({ ten: x.ten, ma: x.ma, giaNhanh: x.gia, tinhTrangTon: moTaTon(x.ton), anh: anhSanPham(x.anh) }))
    : [];
  const khoThe = chonKho.ds.map((x) => ({
    ten: x.ten,
    noiDung: x.noiDung,
    the: {
      ten: x.ten,
      ma: null,
      giaNhanh: null,
      tinhTrangTon: moTaTon(null),
      anh: anhCuaMuc.has(x.id) ? `/api/kho-kien-thuc/anh/${anhCuaMuc.get(x.id)}` : null,
    } satisfies TheSanPham,
  }));
  const kichBanHien = !coTen || coCauTuVan(cauHoi) ? kichBan : [];
  return {
    traLoi: soanTraLoiChu({ kho: khoThe, khoTheoTen: chonKho.theoTen, nhanh, kichBan: kichBanHien }),
    sanPham: theCuaTraLoi(khoThe, chonKho.theoTen, nhanh),
  };
}

async function traLoiTheoAnh(projectId: number, anh: string): Promise<{ traLoi: string; sanPham: TheSanPham[] }> {
  const sanPham = await timTheoAnh(projectId, anh);
  if (sanPham.length === 0) return { traLoi: CAU_KHONG_THAY, sanPham };
  const dong = sanPham.map(
    (x) => `- ${x.ten}${x.ma ? ` (mã ${x.ma})` : ""}${x.giaNhanh != null ? ` · ${x.giaNhanh.toLocaleString("vi-VN")}₫` : ""}`,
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
}): Promise<{ id: number; traLoi: string; sanPham: TheSanPham[] }> {
  const kq = v.anh ? await traLoiTheoAnh(v.projectId, v.anh) : await traLoiTheoChu(v.projectId, v.cauHoi);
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
