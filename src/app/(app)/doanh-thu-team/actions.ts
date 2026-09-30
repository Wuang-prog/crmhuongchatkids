"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { mucTieuCaNhan, nhanSuBanHang, nhomBanHang, projectMembers, users } from "@/db/schema";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { laVanPhong } from "@/lib/vai-tro";
import { requireUser } from "@/lib/auth";

// CÔNG CỤ CHIA TEAM + MỤC TIÊU TỪNG NGƯỜI (01/10/2026) — CHỈ ADMIN (chủ: "đối với tài
// khoản admin, admin có công cụ chia các sale thành từng nhóm").

type KetQua = { ok: true } | { ok: false; loi: string };

async function chiAdmin(): Promise<{ id: number } | null> {
  const u = await requireUser();
  return u.role === "admin" ? { id: u.id } : null;
}

/**
 * DÒNG NHÂN SỰ CỦA MỘT TÀI KHOẢN (01/10/2026 — chủ: "chia người vào team lấy danh sách từ
 * tài khoản người dùng để đồng bộ dữ liệu cho từng cá nhân"). Số liệu (đơn, tin nhắn, mục
 * tiêu) tính theo dòng `nhan_su_ban_hang`, nên mỗi tài khoản cần đúng MỘT dòng nối `user_id`:
 *   1. đã có dòng nối tài khoản → dùng luôn;
 *   2. có đúng MỘT dòng CHƯA nối trùng tên (tên / tên Nhanh / thẻ Pancake) → nối vào dòng đó
 *      (giữ thẻ + tên Nhanh QL đã khai, đơn cũ vẫn về đúng người);
 *   3. không có → tạo dòng mới (resale = nhóm CSKH, còn lại = nhóm Sale).
 * null = tài khoản không thuộc job / là vai trò văn phòng.
 */
async function nhanSuCuaUser(projectId: number, userId: number, actorId: number): Promise<number | null> {
  const [tv] = await db
    .select({ role: projectMembers.role, ten: users.displayName, active: users.active })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  if (!tv || !tv.active || laVanPhong(tv.role)) return null;
  const co = await db.query.nhanSuBanHang.findFirst({
    where: and(eq(nhanSuBanHang.projectId, projectId), eq(nhanSuBanHang.userId, userId)),
  });
  if (co) return co.id;
  const k = chuanHoaTen(tv.ten);
  const chuaNoi = await db
    .select()
    .from(nhanSuBanHang)
    .where(and(eq(nhanSuBanHang.projectId, projectId), isNull(nhanSuBanHang.userId)));
  const trung = chuaNoi.filter((d) => [d.ten, ...d.tenNhanh, ...d.thePancake].some((t) => chuanHoaTen(t) === k));
  if (k && trung.length === 1) {
    await db
      .update(nhanSuBanHang)
      .set({ userId, updatedBy: actorId, updatedAt: new Date() })
      .where(eq(nhanSuBanHang.id, trung[0].id));
    return trung[0].id;
  }
  const [moi] = await db
    .insert(nhanSuBanHang)
    .values({ projectId, ten: tv.ten, nhom: tv.role === "resale" ? "cskh" : "sale", userId, updatedBy: actorId })
    .returning({ id: nhanSuBanHang.id });
  return moi.id;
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

export async function ganTeam(projectId: number, userId: number, teamId: number | null): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được chia team." };
  if (teamId != null && !(await teamCuaJob(teamId, projectId))) return { ok: false, loi: "Team không thuộc job này." };
  const nhanSuId = await nhanSuCuaUser(projectId, userId, a.id);
  if (nhanSuId == null) return { ok: false, loi: "Tài khoản không thuộc job này." };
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
  userId: number,
  thang: string,
  doanhThu: number | null,
): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được đặt mục tiêu." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(thang)) return { ok: false, loi: "Tháng không hợp lệ." };
  const nhanSuId = await nhanSuCuaUser(projectId, userId, a.id);
  if (nhanSuId == null) return { ok: false, loi: "Tài khoản không thuộc job này." };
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
