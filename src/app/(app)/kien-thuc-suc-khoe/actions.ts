"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { kienThucSucKhoe } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { chaySoanBai } from "@/lib/ai/soan-suc-khoe";
import { CHU_DE, NOI_DUNG_BAI_TOI_DA, PHUT_SOAN_TOI_DA } from "@/lib/ai/suc-khoe-thuan";

type KetQua = { ok: true; tinNhan?: string } | { ok: false; error: string };

const DUONG = "/kien-thuc-suc-khoe";
/** Cùng lúc tối đa chừng này bài đang soạn — mỗi bài tốn tiền và chạy vài phút. */
const DANG_SOAN_TOI_DA = 3;

/** Chủ chốt 17/11/2026: CHỈ ADMIN soạn và duyệt kiến thức sức khoẻ. */
async function chiAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("Chỉ admin dùng được chức năng này.");
  return user;
}

async function soDangSoan(): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(kienThucSucKhoe)
    .where(and(eq(kienThucSucKhoe.trangThai, "dang_soan"), sql`${kienThucSucKhoe.capNhatLuc} > now() - make_interval(mins => ${PHUT_SOAN_TOI_DA})`));
  return Number(r?.n ?? 0);
}

export async function soanBaiMoi(chuDe: string, doTuoi: string, yeuCau: string): Promise<KetQua> {
  const user = await chiAdmin();
  if (!CHU_DE.some((c) => c.id === chuDe)) return { ok: false, error: "Chọn chủ đề." };
  const yc = yeuCau.trim().slice(0, 1000);
  if (chuDe === "khac" && !yc) return { ok: false, error: "Chủ đề khác: ghi rõ cần soạn về gì." };
  if ((await soDangSoan()) >= DANG_SOAN_TOI_DA) return { ok: false, error: `Đang soạn ${DANG_SOAN_TOI_DA} bài, đợi xong rồi soạn tiếp.` };
  const [r] = await db
    .insert(kienThucSucKhoe)
    .values({ chuDe, doTuoi: doTuoi.trim().slice(0, 50), yeuCau: yc, taoBoi: user.id })
    .returning({ id: kienThucSucKhoe.id });
  after(() => chaySoanBai(r.id));
  revalidatePath(DUONG);
  return { ok: true, tinNhan: "Đang soạn, thường mất 2–5 phút. Trang tự cập nhật." };
}

/** Soạn lại bài lỗi / chưa ưng (bài đã duyệt phải ẩn hoặc sửa tay — không ghi đè nội dung đang dùng). */
export async function soanLai(id: number): Promise<KetQua> {
  await chiAdmin();
  const bai = await db.query.kienThucSucKhoe.findFirst({ where: eq(kienThucSucKhoe.id, id) });
  if (!bai) return { ok: false, error: "Không tìm thấy bài." };
  if (bai.trangThai === "da_duyet") return { ok: false, error: "Bài đang được SIMI dùng. Ẩn bài trước rồi soạn lại." };
  if ((await soDangSoan()) >= DANG_SOAN_TOI_DA) return { ok: false, error: `Đang soạn ${DANG_SOAN_TOI_DA} bài, đợi xong rồi soạn tiếp.` };
  await db.update(kienThucSucKhoe).set({ trangThai: "dang_soan", loi: null, capNhatLuc: new Date() }).where(eq(kienThucSucKhoe.id, id));
  after(() => chaySoanBai(id));
  revalidatePath(DUONG);
  return { ok: true, tinNhan: "Đang soạn lại." };
}

export async function luuBai(id: number, tieuDe: string, noiDung: string, trangThai: "nhap" | "da_duyet" | "an"): Promise<KetQua> {
  const user = await chiAdmin();
  if (!["nhap", "da_duyet", "an"].includes(trangThai)) return { ok: false, error: "Trạng thái không hợp lệ." };
  const nd = noiDung.trim();
  if (nd.length > NOI_DUNG_BAI_TOI_DA) return { ok: false, error: "Nội dung quá dài." };
  if (trangThai === "da_duyet" && (!nd || !tieuDe.trim())) return { ok: false, error: "Cần có tiêu đề và nội dung mới duyệt được." };
  const bai = await db.query.kienThucSucKhoe.findFirst({ where: eq(kienThucSucKhoe.id, id) });
  if (!bai || bai.trangThai === "dang_soan") return { ok: false, error: "Bài đang soạn, đợi xong đã." };
  await db
    .update(kienThucSucKhoe)
    .set({
      tieuDe: tieuDe.trim().slice(0, 200),
      noiDung: nd,
      trangThai,
      capNhatLuc: new Date(),
      ...(trangThai === "da_duyet" ? { duyetBoi: user.id, duyetLuc: new Date(), loi: null } : {}),
    })
    .where(eq(kienThucSucKhoe.id, id));
  revalidatePath(DUONG);
  return { ok: true, tinNhan: trangThai === "da_duyet" ? "Đã duyệt — SIMI dùng được bài này." : trangThai === "an" ? "Đã ẩn." : "Đã lưu nháp." };
}

export async function xoaBai(id: number): Promise<KetQua> {
  await chiAdmin();
  const bai = await db.query.kienThucSucKhoe.findFirst({ where: eq(kienThucSucKhoe.id, id) });
  if (!bai) return { ok: true };
  if (bai.trangThai === "da_duyet") return { ok: false, error: "Bài đang được SIMI dùng. Ẩn trước rồi xoá." };
  await db.delete(kienThucSucKhoe).where(eq(kienThucSucKhoe.id, id));
  revalidatePath(DUONG);
  return { ok: true, tinNhan: "Đã xoá." };
}
