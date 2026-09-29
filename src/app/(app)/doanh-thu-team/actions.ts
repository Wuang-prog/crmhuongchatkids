"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { mucTieuCaNhan, nhanSuBanHang, nhomBanHang } from "@/db/schema";
import { requireUser } from "@/lib/auth";

// CÔNG CỤ CHIA TEAM + MỤC TIÊU TỪNG NGƯỜI (01/10/2026) — CHỈ ADMIN (chủ: "đối với tài
// khoản admin, admin có công cụ chia các sale thành từng nhóm").

type KetQua = { ok: true } | { ok: false; loi: string };

async function chiAdmin(): Promise<{ id: number } | null> {
  const u = await requireUser();
  return u.role === "admin" ? { id: u.id } : null;
}

async function nhanSuCuaJob(nhanSuId: number, projectId: number) {
  return db.query.nhanSuBanHang.findFirst({
    where: and(eq(nhanSuBanHang.id, nhanSuId), eq(nhanSuBanHang.projectId, projectId)),
  });
}
async function teamCuaJob(teamId: number, projectId: number) {
  return db.query.nhomBanHang.findFirst({
    where: and(eq(nhomBanHang.id, teamId), eq(nhomBanHang.projectId, projectId)),
  });
}

export async function taoTeam(projectId: number, ten: string): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được chia team." };
  const t = ten.trim().slice(0, 60);
  if (!t) return { ok: false, loi: "Nhập tên team." };
  const ds = await db.select({ ten: nhomBanHang.ten }).from(nhomBanHang).where(eq(nhomBanHang.projectId, projectId));
  if (ds.some((x) => x.ten.toLowerCase() === t.toLowerCase())) return { ok: false, loi: "Đã có team tên này." };
  await db.insert(nhomBanHang).values({ projectId, ten: t, thuTu: ds.length, updatedBy: a.id });
  revalidatePath("/doanh-thu-team");
  return { ok: true };
}

export async function doiTenTeam(projectId: number, teamId: number, ten: string): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được chia team." };
  const t = ten.trim().slice(0, 60);
  if (!t) return { ok: false, loi: "Nhập tên team." };
  if (!(await teamCuaJob(teamId, projectId))) return { ok: false, loi: "Team không thuộc job này." };
  await db.update(nhomBanHang).set({ ten: t, updatedBy: a.id }).where(eq(nhomBanHang.id, teamId));
  revalidatePath("/doanh-thu-team");
  return { ok: true };
}

/** Xoá team — thành viên về "Chưa vào nhóm" (FK ON DELETE SET NULL). */
export async function xoaTeam(projectId: number, teamId: number): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được chia team." };
  if (!(await teamCuaJob(teamId, projectId))) return { ok: false, loi: "Team không thuộc job này." };
  await db.delete(nhomBanHang).where(eq(nhomBanHang.id, teamId));
  revalidatePath("/doanh-thu-team");
  return { ok: true };
}

export async function ganTeam(projectId: number, nhanSuId: number, teamId: number | null): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được chia team." };
  if (!(await nhanSuCuaJob(nhanSuId, projectId))) return { ok: false, loi: "Người này không thuộc job." };
  if (teamId != null && !(await teamCuaJob(teamId, projectId))) return { ok: false, loi: "Team không thuộc job này." };
  await db
    .update(nhanSuBanHang)
    .set({ nhomBanHangId: teamId, updatedBy: a.id, updatedAt: new Date() })
    .where(eq(nhanSuBanHang.id, nhanSuId));
  revalidatePath("/doanh-thu-team");
  return { ok: true };
}

/** Mục tiêu doanh thu THÁNG của một người. `doanhThu` null/0 = xoá mục tiêu tháng đó. */
export async function datMucTieuNguoi(
  projectId: number,
  nhanSuId: number,
  thang: string,
  doanhThu: number | null,
): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được đặt mục tiêu." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(thang)) return { ok: false, loi: "Tháng không hợp lệ." };
  if (!(await nhanSuCuaJob(nhanSuId, projectId))) return { ok: false, loi: "Người này không thuộc job." };
  const so = doanhThu == null ? 0 : Math.round(Number(doanhThu));
  if (!Number.isFinite(so) || so < 0 || so > 100_000_000_000) return { ok: false, loi: "Mục tiêu không hợp lệ." };
  if (so === 0) {
    await db.delete(mucTieuCaNhan).where(and(eq(mucTieuCaNhan.nhanSuId, nhanSuId), eq(mucTieuCaNhan.thang, thang)));
  } else {
    await db
      .insert(mucTieuCaNhan)
      .values({ projectId, nhanSuId, thang, doanhThu: so, updatedBy: a.id })
      .onConflictDoUpdate({
        target: [mucTieuCaNhan.nhanSuId, mucTieuCaNhan.thang],
        set: { doanhThu: so, updatedBy: a.id, updatedAt: new Date() },
      });
  }
  revalidatePath("/doanh-thu-team");
  revalidatePath("/sale-page");
  return { ok: true };
}
