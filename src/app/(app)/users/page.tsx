import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { leads, nhanSuBanHang, projectMembers, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { UsersClient } from "./users-client";
import { docChucDanh } from "@/lib/chuc-danh";
import { linkAnhNv } from "@/lib/anh-dai-dien-nv";

export const metadata = { title: "Người dùng · Hương Chất Kids - CRM" };

export default async function UsersPage() {
  const actor = await requireUser();
  requireRolePage(actor, ["admin", "ql"]);
  const visibleProjects = await getProjectsForUser(actor);
  const projectIds = visibleProjects.map((p) => p.id);

  let list;
  if (actor.role === "admin") {
    list = await db.query.users.findMany({ orderBy: asc(users.id) });
  } else {
    // QL thấy user là member các project của mình (trừ admin)
    const memberRows =
      projectIds.length > 0
        ? await db
            .select({ userId: projectMembers.userId })
            .from(projectMembers)
            .where(inArray(projectMembers.projectId, projectIds))
        : [];
    const ids = [...new Set(memberRows.map((r) => r.userId)), actor.id];
    list = (
      await db.query.users.findMany({
        where: inArray(users.id, ids),
        orderBy: asc(users.id),
      })
    ).filter((u) => u.role !== "admin");
  }

  // Chỉ lấy membership TRONG các project actor được xem (admin = mọi project nên
  // vô hại; QL không rò project_id ngoài phạm vi quản lý).
  const memberships =
    list.length > 0 && projectIds.length > 0
      ? await db
          .select()
          .from(projectMembers)
          .where(
            and(
              inArray(
                projectMembers.userId,
                list.map((u) => u.id),
              ),
              inArray(projectMembers.projectId, projectIds),
            ),
          )
      : [];

  // MỤC 15 — mỗi nhân sự ĐANG CẦM bao nhiêu data (để công ty kiểm soát tải):
  //  • gọi  = lead được gán cho họ, còn đang xử lý (mới / đang gọi / hẹn lại)
  //  • chăm = khách sau bán họ đang phụ trách (resale_user_id)
  // Chỉ đếm trong các project actor được xem (QL không thấy số của project ngoài phạm vi).
  const userIds = list.map((u) => u.id);
  const [callRows, careRows] = await Promise.all([
    userIds.length > 0 && projectIds.length > 0
      ? db
          .select({ uid: leads.assignedTo, n: count() })
          .from(leads)
          .where(
            and(
              inArray(leads.projectId, projectIds),
              inArray(leads.assignedTo, userIds),
              inArray(leads.status, ["moi", "dang_goi", "hen_lai"]),
            ),
          )
          .groupBy(leads.assignedTo)
      : Promise.resolve([]),
    userIds.length > 0 && projectIds.length > 0
      ? db
          .select({ uid: leads.resaleUserId, n: count() })
          .from(leads)
          .where(
            and(
              inArray(leads.projectId, projectIds),
              inArray(leads.resaleUserId, userIds),
              inArray(leads.status, ["chot", "len_don"]),
            ),
          )
          .groupBy(leads.resaleUserId)
      : Promise.resolve([]),
  ]);
  const callBy = new Map(callRows.map((r) => [r.uid, Number(r.n)]));
  const careBy = new Map(careRows.map((r) => [r.uid, Number(r.n)]));

  // NGƯỜI TRONG HỘP THƯ CHƯA CÓ TÀI KHOẢN (28/09/2026): dòng nhân sự nhóm "sale" (chat
  // Pancake, lên đơn Nhanh) chưa nối tài khoản — tạo tài khoản cho họ là đội Page.
  const nhanSuPage =
    projectIds.length > 0
      ? await db
          .select({
            id: nhanSuBanHang.id,
            ten: nhanSuBanHang.ten,
            projectId: nhanSuBanHang.projectId,
          })
          .from(nhanSuBanHang)
          .where(
            and(
              inArray(nhanSuBanHang.projectId, projectIds),
              eq(nhanSuBanHang.nhom, "sale"),
              eq(nhanSuBanHang.dangLam, true),
              isNull(nhanSuBanHang.userId),
            ),
          )
          .orderBy(asc(nhanSuBanHang.ten))
      : [];

  // Chức danh NS / PS / LS tháng này (18/11/2026) — chỉ đội bán có.
  const chucDanh = await docChucDanh(list.map((u) => u.id)).catch(() => new Map<number, { ma: string; doanhThu: number }>());

  return (
    <div>
      <UsersClient
        nhanSuPage={nhanSuPage}
        actorId={actor.id}
        actorRole={actor.role}
        users={list.map((u) => ({
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          role: u.role,
          active: u.active,
          callCount: callBy.get(u.id) ?? 0,
          careCount: careBy.get(u.id) ?? 0,
          projectIds: memberships
            .filter((m) => m.userId === u.id)
            .map((m) => m.projectId),
          // Chỉ cờ có/không — số CCCD không rời máy chủ ở đây (admin bấm xem mới giải mã).
          chucDanh: chucDanh.get(u.id) ?? null,
          anh: linkAnhNv(u.id, u.anhDaiDienLuc),
          hoSo: { ngaySinh: Boolean(u.ngaySinh), diaChi: Boolean(u.diaChi?.trim()), cccd: Boolean(u.cccdCipher) },
        }))}
        projects={visibleProjects.map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
