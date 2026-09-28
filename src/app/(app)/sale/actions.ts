"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanSuBanHang, projectMembers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { chuanHoaTen, tachDanhSach } from "@/lib/nhan-su-ban-hang";

type KetQua = { ok: true } | { ok: false; error: string };

async function kiemQuyen(projectId: number): Promise<{ userId: number } | { error: string }> {
  const user = await requireUser();
  // Bảng nhân sự QUYẾT ĐỊNH ĐƠN NÀO LÀ CỦA AI (lib/pham-vi-don.ts) — ai sửa được nó là tự
  // gán được đơn người khác cho mình để xem. Chỉ admin hệ thống (28/09/2026).
  if (user.role !== "admin" && user.role !== "ql") return { error: "Chỉ admin / quản lý mới sửa được danh sách nhân sự bán hàng." };
  void projectId;
  return { userId: user.id };
}

/**
 * Thêm / sửa MỘT dòng nhân sự bán hàng. Chặn khai TRÙNG ngay lúc lưu (một thẻ Pancake,
 * một tên Nhanh, một tài khoản chỉ thuộc MỘT người) — trùng thì doanh số của người này
 * bị đếm cho người kia mà màn hình không có cách nào phân xử.
 */
export async function luuNhanSu(input: {
  projectId: number;
  id?: number | null;
  ten: string;
  nhom: string;
  userId?: number | null;
  thePancake: string;
  tenNhanh: string;
  dangLam: boolean;
}): Promise<KetQua> {
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId)) return { ok: false, error: "Thiếu job." };
  const q = await kiemQuyen(projectId);
  if ("error" in q) return { ok: false, error: q.error };

  const ten = input.ten.normalize("NFC").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!ten) return { ok: false, error: "Nhập tên người." };
  if (input.nhom !== "sale" && input.nhom !== "cskh")
    return { ok: false, error: "Chọn nhóm Sale hoặc CSKH." };
  const the = tachDanhSach(input.thePancake).slice(0, 20);
  const nhanh = tachDanhSach(input.tenNhanh).slice(0, 20);
  const userId = input.userId ? Number(input.userId) : null;

  if (userId != null) {
    const tv = await db.query.projectMembers.findFirst({
      where: and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)),
    });
    if (!tv) return { ok: false, error: "Tài khoản này không thuộc job." };
  }

  // Đối chiếu với các dòng KHÁC của job.
  const khac = (
    await db.select().from(nhanSuBanHang).where(eq(nhanSuBanHang.projectId, projectId))
  ).filter((r) => r.id !== input.id);
  for (const r of khac) {
    if (chuanHoaTen(r.ten) === chuanHoaTen(ten))
      return { ok: false, error: `Đã có người tên "${r.ten}".` };
    if (userId != null && r.userId === userId)
      return { ok: false, error: `Tài khoản này đã gán cho "${r.ten}".` };
    const theKhac = new Set(r.thePancake.map(chuanHoaTen));
    const trungThe = the.find((t) => theKhac.has(chuanHoaTen(t)));
    if (trungThe) return { ok: false, error: `Thẻ "${trungThe}" đã gán cho "${r.ten}".` };
    const nhanhKhac = new Set(r.tenNhanh.map(chuanHoaTen));
    const trungNhanh = nhanh.find((t) => nhanhKhac.has(chuanHoaTen(t)));
    if (trungNhanh)
      return { ok: false, error: `Tên Nhanh "${trungNhanh}" đã gán cho "${r.ten}".` };
  }

  const giaTri = {
    ten,
    nhom: input.nhom as "sale" | "cskh",
    userId,
    thePancake: the,
    tenNhanh: nhanh,
    dangLam: Boolean(input.dangLam),
    updatedBy: q.userId,
    updatedAt: new Date(),
  };
  if (input.id) {
    const cu = await db.query.nhanSuBanHang.findFirst({ where: eq(nhanSuBanHang.id, input.id) });
    if (!cu || cu.projectId !== projectId) return { ok: false, error: "Không thấy dòng này." };
    await db.update(nhanSuBanHang).set(giaTri).where(eq(nhanSuBanHang.id, input.id));
  } else {
    await db.insert(nhanSuBanHang).values({ projectId, ...giaTri });
  }
  revalidatePath("/sale");
  return { ok: true };
}

/**
 * Xoá một dòng. Người đã nghỉ nên TẮT "đang làm" thay vì xoá: xoá là đơn cũ của họ rơi
 * về "chưa nối", báo cáo các tháng trước đổi số.
 */
export async function xoaNhanSu(input: { projectId: number; id: number }): Promise<KetQua> {
  const projectId = Number(input.projectId);
  const q = await kiemQuyen(projectId);
  if ("error" in q) return { ok: false, error: q.error };
  await db
    .delete(nhanSuBanHang)
    .where(and(eq(nhanSuBanHang.id, Number(input.id)), eq(nhanSuBanHang.projectId, projectId)));
  revalidatePath("/sale");
  return { ok: true };
}
