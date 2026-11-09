"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh, khoKienThuc, nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { chonModel, chuanMa, noiDungTuWeb, tachSanPhamWeb, TRANG_THAI_KHO, type TrangThaiKho } from "@/lib/ai/hoi-ai-thuan";

type KetQua = { ok: true; tinNhan?: string } | { ok: false; error: string };

const DUONG = "/kho-kien-thuc";
const WEB = "https://huongchatkids.vn";
const NOI_DUNG_TOI_DA = 20_000;

/** Duyệt nội dung: admin hoặc quản lý CỦA job đó. */
async function quanLyJob(projectId: number) {
  const user = await requireUser();
  const vt = await getProjectRole(user, projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") throw new Error("Chỉ admin / quản lý job dùng được chức năng này.");
  return user;
}

/** Nhập nội dung từ website thành NHÁP. Không đụng nội dung đã duyệt: web đổi thì chỉ gắn cờ để người duyệt đọc lại. */
export async function nhapTuWebsite(projectId: number): Promise<KetQua> {
  await quanLyJob(projectId);
  const job = await duAnWeb();
  if (job?.id !== projectId) return { ok: false, error: "Website huongchatkids.vn thuộc job khác." };
  let js: string;
  try {
    const r = await fetch(`${WEB}/js/data.js?day-du=1`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return { ok: false, error: `Website trả lỗi ${r.status}.` };
    js = await r.text();
  } catch {
    return { ok: false, error: "Không tải được dữ liệu website, thử lại sau." };
  }
  const ds = tachSanPhamWeb(js);
  if (!ds?.length) return { ok: false, error: "Không đọc được danh sách sản phẩm từ website (cấu trúc đã đổi)." };

  const cu = await db
    .select({ id: khoKienThuc.id, maWeb: khoKienThuc.maWeb, trangThai: khoKienThuc.trangThai, noiDungWeb: khoKienThuc.noiDungWeb })
    .from(khoKienThuc)
    .where(eq(khoKienThuc.projectId, projectId));
  const theoMa = new Map(cu.map((x) => [x.maWeb, x]));
  let moi = 0;
  let doi = 0;
  await db.transaction(async (tx) => {
    for (const p of ds) {
      const noiDung = noiDungTuWeb(p);
      const ten = p.short?.trim() || p.name;
      const url = `${WEB}/product.html?id=${encodeURIComponent(p.id)}`;
      const c = theoMa.get(p.id);
      if (!c) {
        await tx.insert(khoKienThuc).values({ projectId, maWeb: p.id, ten, urlNguon: url, noiDung, noiDungWeb: noiDung });
        moi++;
      } else if (c.noiDungWeb !== noiDung) {
        const nhap = c.trangThai === "nhap";
        await tx
          .update(khoKienThuc)
          .set({ ten, urlNguon: url, noiDungWeb: noiDung, ...(nhap ? { noiDung } : { webDaDoi: true }), capNhatLuc: new Date() })
          .where(eq(khoKienThuc.id, c.id));
        doi++;
      }
    }
  });
  revalidatePath(DUONG);
  return { ok: true, tinNhan: `Đã đọc ${ds.length} sản phẩm: ${moi} mới, ${doi} có thay đổi.` };
}

export async function luuMucKho(projectId: number, id: number, noiDung: string, trangThai: string): Promise<KetQua> {
  const user = await quanLyJob(projectId);
  if (!(TRANG_THAI_KHO as readonly string[]).includes(trangThai)) return { ok: false, error: "Trạng thái không hợp lệ." };
  const nd = noiDung.trim();
  if (nd.length > NOI_DUNG_TOI_DA) return { ok: false, error: "Nội dung quá dài." };
  const tt = trangThai as TrangThaiKho;
  if (tt === "da_duyet" && !nd) return { ok: false, error: "Nội dung trống thì không duyệt được." };
  await db
    .update(khoKienThuc)
    .set({
      noiDung: nd,
      trangThai: tt,
      capNhatLuc: new Date(),
      ...(tt === "da_duyet" ? { duyetBoi: user.id, duyetLuc: new Date(), webDaDoi: false } : {}),
    })
    .where(and(eq(khoKienThuc.id, id), eq(khoKienThuc.projectId, projectId)));
  revalidatePath(DUONG);
  return { ok: true };
}

/** Gắn mã Nhanh cho mục kho: sale tìm hoặc bấm thẻ mã đó sẽ ra đúng nội dung này. Mã gõ sai vẫn báo để sửa. */
export async function luuMaNhanh(projectId: number, id: number, vanBan: string): Promise<KetQua> {
  await quanLyJob(projectId);
  const nhap = [...new Set(vanBan.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))].slice(0, 100);
  await db
    .update(khoKienThuc)
    .set({ maNhanh: nhap, capNhatLuc: new Date() })
    .where(and(eq(khoKienThuc.id, id), eq(khoKienThuc.projectId, projectId)));
  revalidatePath(DUONG);
  if (nhap.length === 0) return { ok: true, tinNhan: "Đã bỏ mã Nhanh của mục này." };
  const co = await db.select({ ma: nhanhProducts.code }).from(nhanhProducts).where(sql`lower(${nhanhProducts.code}) in (${sql.join(nhap.map((m) => sql`${chuanMa(m)}`), sql`, `)})`);
  const daThay = new Set(co.map((x) => chuanMa(x.ma ?? "")));
  const sai = nhap.filter((m) => !daThay.has(chuanMa(m)));
  return { ok: true, tinNhan: sai.length ? `Đã lưu. Không thấy trên Nhanh: ${sai.join(", ")}` : `Đã gắn ${nhap.length} mã Nhanh.` };
}

export async function themMucKho(projectId: number, ten: string, noiDung: string): Promise<KetQua> {
  await quanLyJob(projectId);
  const t = ten.trim();
  if (!t) return { ok: false, error: "Nhập tên sản phẩm." };
  if (noiDung.length > NOI_DUNG_TOI_DA) return { ok: false, error: "Nội dung quá dài." };
  await db.insert(khoKienThuc).values({ projectId, ten: t.slice(0, 200), noiDung: noiDung.trim() });
  revalidatePath(DUONG);
  return { ok: true };
}

/** Người được dùng SIMI AI + model: cấu hình chung, là chi phí công ty nên giữ ở admin / quản lý. */
export async function luuThuNghiem(projectId: number, nguoi: number[], model: string): Promise<KetQua> {
  const user = await quanLyJob(projectId);
  const ds = [...new Set(nguoi.filter((x) => Number.isInteger(x) && x > 0))].slice(0, 200);
  const giaTri = { hoiAiNguoi: ds, hoiAiModel: chonModel(model), capNhatBoi: user.id, capNhatLuc: new Date() };
  await db
    .insert(aiCauHinh)
    .values({ id: 1, ...giaTri })
    .onConflictDoUpdate({ target: aiCauHinh.id, set: giaTri });
  revalidatePath(DUONG);
  return { ok: true };
}
