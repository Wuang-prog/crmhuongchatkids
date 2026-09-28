"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { kichBanCham } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { MOC_KICH_BAN, type NoiDungMoc } from "@/lib/kich-ban-cham";

/**
 * KỊCH BẢN CHĂM (28/09/2026): admin + QL soạn; CHỈ ADMIN DUYỆT (nội dung phải dựa trên
 * hướng dẫn sử dụng đã duyệt). QL sửa bản đã duyệt → về "chờ duyệt", nhân viên thôi thấy
 * cho tới khi admin duyệt lại.
 */
type KetQua = { ok: true } | { ok: false; error: string };

export type KichBanNhap = {
  id?: number;
  projectId: number;
  ten: string;
  tuKhoa: string;
  thuTu: number;
  theoMoc: Record<string, NoiDungMoc>;
  duyet: boolean;
};

async function kiemQuyen(projectId: number) {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, projectId);
  if (!vaiTroDat(vaiTro, ["project_admin", "ql"])) throw new Error("Chỉ QL / admin sửa kịch bản.");
  return { user, laAdmin: user.role === "admin" };
}

export async function luuKichBan(n: KichBanNhap): Promise<KetQua> {
  const { user, laAdmin } = await kiemQuyen(n.projectId);
  const ten = n.ten.trim().slice(0, 80);
  if (!ten) return { ok: false, error: "Nhập tên nhóm sản phẩm." };
  const tuKhoa = n.tuKhoa
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 30);
  const theoMoc: Record<string, NoiDungMoc> = {};
  for (const m of MOC_KICH_BAN) {
    const x = n.theoMoc[String(m)];
    if (!x) continue;
    theoMoc[String(m)] = {
      cauHoi: (x.cauHoi ?? []).map((c) => c.trim()).filter(Boolean).slice(0, 10),
      tinNhan: (x.tinNhan ?? "").trim().slice(0, 2000),
    };
  }
  const duyet = laAdmin && n.duyet;
  const giaTri = {
    ten,
    tuKhoa,
    thuTu: Number.isInteger(n.thuTu) ? n.thuTu : 100,
    theoMoc,
    daDuyet: duyet,
    duyetBoi: duyet ? user.id : null,
    duyetLuc: duyet ? new Date() : null,
    capNhatLuc: new Date(),
  };
  if (n.id) {
    await db
      .update(kichBanCham)
      .set(giaTri)
      .where(and(eq(kichBanCham.id, n.id), eq(kichBanCham.projectId, n.projectId)));
  } else {
    await db.insert(kichBanCham).values({ projectId: n.projectId, ...giaTri });
  }
  revalidatePath("/kich-ban-cham");
  return { ok: true };
}

export async function xoaKichBan(projectId: number, id: number): Promise<KetQua> {
  await kiemQuyen(projectId);
  const k = await db.query.kichBanCham.findFirst({
    where: and(eq(kichBanCham.id, id), eq(kichBanCham.projectId, projectId)),
  });
  if (!k) return { ok: false, error: "Không thấy kịch bản." };
  if (k.macDinh) return { ok: false, error: "Không xoá được kịch bản mặc định — chỉ sửa." };
  await db.delete(kichBanCham).where(eq(kichBanCham.id, id));
  revalidatePath("/kich-ban-cham");
  return { ok: true };
}
