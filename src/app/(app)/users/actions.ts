"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, nhanSuBanHang, projectMembers, users } from "@/db/schema";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { hashPassword, requireUser } from "@/lib/auth";
import {
  getMemberships,
  getProjectsForUser,
  laAdminHeThong,
} from "@/lib/scope";
import { laDoiPage } from "@/lib/vai-tro";
import { decryptSecret } from "@/lib/crypto";

type Result = { ok: true } | { ok: false; error: string };

const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;

/**
 * Phạm vi quản trị nhân sự của người đang thao tác.
 *
 * 23/08/2026 — TÍNH THEO VAI TRÒ TRONG TỪNG JOB.
 * Trước đây dựa vào `users.role` toàn cục nên `ql` là QL ở mọi job họ tham gia.
 * Giờ: chỉ những job mà người này là `project_admin` hoặc `ql` mới nằm trong phạm vi.
 * `project_admin` được tạo nhân sự cho job mình (chốt của chủ 23/08).
 */
async function getActorScope() {
  const actor = await requireUser();
  if (laAdminHeThong(actor)) {
    const all = (await getProjectsForUser(actor)).map((p) => p.id);
    return { actor, allowedProjects: all, laAdmin: true, vaiTroCaoNhat: "admin" as const };
  }
  const thanhVien = await getMemberships(actor.id);
  const quanLy = [...thanhVien.entries()]
    .filter(([, vt]) => vt === "project_admin" || vt === "ql")
    .map(([pid]) => pid);
  if (quanLy.length === 0) return { actor, error: "Không có quyền." };
  const laQuanTriJob = [...thanhVien.values()].includes("project_admin");
  return {
    actor,
    allowedProjects: quanLy,
    laAdmin: false,
    vaiTroCaoNhat: laQuanTriJob ? ("project_admin" as const) : ("ql" as const),
  };
}

/**
 * Vai trò mà người thao tác được phép GÁN cho người khác.
 * Chặn leo thang: không ai gán được vai trò cao hơn chính mình, và không ai
 * ngoài admin hệ thống tạo ra được admin hệ thống.
 */
function vaiTroDuocGan(vaiTroCaoNhat: "admin" | "project_admin" | "ql"): string[] {
  // Vai trò VĂN PHÒNG (kế toán / kho / marketing — 01/10/2026) xem được tiền cả job →
  // CHỈ admin hệ thống gán.
  if (vaiTroCaoNhat === "admin")
    return ["admin", "project_admin", "ql", "sale", "resale", "cskh", "sale_page", "ke_toan", "kho", "marketing"];
  if (vaiTroCaoNhat === "project_admin") return ["ql", "sale", "resale", "cskh", "sale_page"];
  return ["sale", "resale", "cskh", "sale_page"];
}

/**
 * Người thao tác có được đụng vào tài khoản `targetId` không.
 *
 * LUẬT TẬP CON — vá lỗ hổng phát hiện 21/08: trước đây chỉ cần target CHUNG MỘT job
 * với actor là qua. Nghĩa là QL của job A đặt lại được mật khẩu của người kiêm nhiệm
 * job A+B, rồi đăng nhập bằng tài khoản đó để đọc toàn bộ job B. Hiện đã có 4 người
 * kiêm nhiệm 2 job nên đây là đường đi thật, không phải giả định.
 *
 * Giờ: MỌI job của target đều phải nằm trong phạm vi quản trị của actor.
 */
async function duocDungTaiKhoan(
  targetId: number,
  allowedProjects: number[],
): Promise<boolean> {
  const cua = await getMemberships(targetId);
  const ds = [...cua.keys()];
  if (ds.length === 0) return false; // chưa thuộc job nào → chỉ admin hệ thống lo
  return ds.every((pid) => allowedProjects.includes(pid));
}

/**
 * NGƯỜI TRONG HỘP THƯ = ĐỘI PAGE (chủ 28/09/2026: "cả những người trong hộp thư đều là đội
 * Page — CSKH page / Sale page; họ chưa có tài khoản CRM, tạo sau"). Họ là dòng nhân sự
 * nhóm "sale" (chat Pancake, lên đơn Nhanh) chưa nối tài khoản. Tên hiển thị trùng khớp
 * (chuẩn hoá) với tên / tên Nhanh / thẻ Pancake của một dòng như vậy → là người đó.
 */
function khopNhanSuPage<
  T extends { ten: string; tenNhanh: string[]; thePancake: string[] },
>(ds: T[], ten: string): T | null {
  const k = chuanHoaTen(ten);
  if (!k) return null;
  const trung = ds.filter((d) =>
    [d.ten, ...d.tenNhanh, ...d.thePancake].some((t) => chuanHoaTen(t) === k),
  );
  return trung.length === 1 ? trung[0] : null;
}

export async function createUser(input: {
  username: string;
  displayName: string;
  password: string;
  role: "project_admin" | "ql" | "sale" | "resale" | "cskh" | "sale_page" | "ke_toan" | "kho" | "marketing";
  projectIds: number[];
  /** Dòng nhân sự hộp thư chọn tay (chỉ khi role cskh). null = tự khớp theo tên. */
  nhanSuId?: number | null;
}): Promise<{ ok: true; noiVoi?: string | null } | { ok: false; error: string }> {
  const { allowedProjects, error, vaiTroCaoNhat } = await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const username = input.username.trim().toLowerCase();
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: "Username 3-30 ký tự: a-z, 0-9, _ hoặc dấu chấm." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "Mật khẩu tối thiểu 6 ký tự." };
  }
  if (!input.displayName.trim()) {
    return { ok: false, error: "Nhập tên hiển thị." };
  }
  // Whitelist role theo actor (server action gọi thẳng được — KHÔNG tin type client).
  // admin: tạo admin/ql/sale/resale; ql: CHỈ tạo sale/resale (nhân sự trong project,
  // không leo thang được lên admin/ql).
  const allowedRoles = vaiTroDuocGan(vaiTroCaoNhat!);
  if (!allowedRoles.includes(input.role)) {
    return { ok: false, error: "Vai trò không hợp lệ hoặc vượt quyền." };
  }
  const projectIds = [...new Set(input.projectIds)].filter((id) =>
    allowedProjects.includes(id),
  );

  const existing = await db.query.users.findFirst({
    where: eq(users.username, username),
  });
  if (existing) return { ok: false, error: "Username đã tồn tại." };

  // Người trong hộp thư chưa có tài khoản (đội Page) — trong các job được gán.
  const nhanSuPage =
    projectIds.length > 0
      ? await db
          .select({
            id: nhanSuBanHang.id,
            ten: nhanSuBanHang.ten,
            tenNhanh: nhanSuBanHang.tenNhanh,
            thePancake: nhanSuBanHang.thePancake,
          })
          .from(nhanSuBanHang)
          .where(
            and(
              inArray(nhanSuBanHang.projectId, projectIds),
              eq(nhanSuBanHang.nhom, "sale"),
              sql`${nhanSuBanHang.userId} is null`,
            ),
          )
      : [];
  let noi: { id: number; ten: string } | null = null;
  if (laDoiPage(input.role)) {
    if (input.nhanSuId != null) {
      noi = nhanSuPage.find((d) => d.id === input.nhanSuId) ?? null;
      if (!noi) return { ok: false, error: "Người trong hộp thư đã chọn không hợp lệ hoặc đã có tài khoản." };
    } else {
      noi = khopNhanSuPage(nhanSuPage, input.displayName);
    }
  } else if (input.role === "sale" || input.role === "resale") {
    // Chặn tạo nhầm người hộp thư vào đội TLsale — họ sẽ mất hộp thư và đơn đi sai nguồn.
    const trung = khopNhanSuPage(nhanSuPage, input.displayName);
    if (trung) {
      return {
        ok: false,
        error: `"${trung.ten}" là người trong hộp thư (đội Page) — chọn vai trò CSKH page / Sale page.`,
      };
    }
  }

  await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        username,
        displayName: input.displayName.trim(),
        passwordHash: hashPassword(input.password),
        // `users.role` giữ làm mặc định + cờ admin hệ thống. Vai trò THẬT dùng để
        // phân quyền nằm ở project_members.role bên dưới.
        role: input.role === "project_admin" ? "ql" : input.role,
      })
      .returning();
    if (projectIds.length > 0) {
      await tx.insert(projectMembers).values(
        projectIds.map((projectId) => ({
          userId: created.id,
          projectId,
          role: input.role,
        })),
      );
    }
    // Nối dòng nhân sự → tài khoản thấy ngay đơn Nhanh + mess mang tên mình.
    if (noi) {
      await tx
        .update(nhanSuBanHang)
        .set({ userId: created.id, updatedAt: new Date() })
        .where(and(eq(nhanSuBanHang.id, noi.id), sql`${nhanSuBanHang.userId} is null`));
    }
  });

  revalidatePath("/users");
  revalidatePath("/sale");
  return { ok: true, noiVoi: noi?.ten ?? null };
}

export async function updateUser(input: {
  userId: number;
  displayName?: string;
  password?: string;
  active?: boolean;
  /** NÂNG/GIẢM QUYỀN (chốt 24/07/2026) — trước đây không đổi được quyền sau khi tạo. */
  role?: "admin" | "project_admin" | "ql" | "sale" | "resale" | "cskh" | "sale_page" | "ke_toan" | "kho" | "marketing";
  projectIds?: number[];
}): Promise<Result> {
  const { actor, allowedProjects, error, laAdmin, vaiTroCaoNhat } =
    await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const target = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
  });
  if (!target) return { ok: false, error: "Không tìm thấy user." };
  if (!laAdmin && laAdminHeThong(target)) {
    return { ok: false, error: "Không được sửa tài khoản quản trị hệ thống." };
  }
  // LUẬT TẬP CON — xem chú thích ở duocDungTaiKhoan. Chỉ sửa được người mà MỌI job
  // của họ đều nằm trong phạm vi quản trị của mình.
  if (!laAdmin && !(await duocDungTaiKhoan(target.id, allowedProjects))) {
    return {
      ok: false,
      error: "Người này còn thuộc job khác ngoài phạm vi của bạn — nhờ quản trị hệ thống.",
    };
  }
  if (target.id === actor.id && input.active === false) {
    return { ok: false, error: "Không thể tự khóa chính mình." };
  }
  // ĐỔI QUYỀN — cùng whitelist với createUser (server tự kiểm, KHÔNG tin client):
  // admin đặt được mọi vai; ql CHỈ đặt sale/resale (không tự nâng ai lên ql/admin).
  if (input.role !== undefined && input.role !== target.role) {
    const allowedRoles = vaiTroDuocGan(vaiTroCaoNhat!);
    if (!allowedRoles.includes(input.role)) {
      return { ok: false, error: "Vai trò không hợp lệ hoặc vượt quyền." };
    }
    // Tự đổi quyền chính mình → dễ tự khóa mình ra khỏi hệ (vd admin hạ xuống sale rồi
    // không còn ai quản trị). Muốn đổi thì nhờ admin khác.
    if (target.id === actor.id) {
      return { ok: false, error: "Không thể tự đổi vai trò của chính mình." };
    }
  }
  if (input.password !== undefined && input.password.length < 6) {
    return { ok: false, error: "Mật khẩu tối thiểu 6 ký tự." };
  }
  if (input.displayName !== undefined && !input.displayName.trim()) {
    return { ok: false, error: "Tên hiển thị không được rỗng." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        ...(input.displayName !== undefined && {
          displayName: input.displayName.trim(),
        }),
        // Đặt lại mật khẩu → tăng session_epoch để ĐUỔI mọi phiên đang mở của người đó
        // (nhân viên nghỉ việc / máy dùng chung vẫn còn cookie 30 ngày).
        ...(input.password !== undefined && {
          passwordHash: hashPassword(input.password),
          sessionEpoch: sql`${users.sessionEpoch} + 1`,
        }),
        ...(input.active !== undefined && { active: input.active }),
        // `users.role` chỉ còn là mặc định + cờ admin hệ thống. Vai trò thật để
        // phân quyền nằm ở project_members.role (ghi bên dưới).
        ...(input.role !== undefined && {
          role: input.role === "project_admin" ? ("ql" as const) : input.role,
        }),
      })
      .where(eq(users.id, target.id));

    if (input.projectIds !== undefined) {
      // Chỉ đụng membership trong phạm vi project actor thấy được
      const chosen = [...new Set(input.projectIds)].filter((id) =>
        allowedProjects.includes(id),
      );
      await tx
        .delete(projectMembers)
        .where(
          and(
            eq(projectMembers.userId, target.id),
            inArray(projectMembers.projectId, allowedProjects),
            chosen.length > 0
              ? notInArray(projectMembers.projectId, chosen)
              : undefined,
          ),
        );
      if (chosen.length > 0) {
        const vaiTroJob =
          input.role === undefined || input.role === "admin"
            ? undefined
            : input.role;
        await tx
          .insert(projectMembers)
          .values(
            chosen.map((projectId) => ({
              userId: target.id,
              projectId,
              ...(vaiTroJob ? { role: vaiTroJob } : {}),
            })),
          )
          .onConflictDoNothing();
        // Đổi vai trò thì áp cho ĐÚNG các job trong phạm vi actor — không đụng job
        // ngoài phạm vi (dù luật tập con đã chặn, vẫn giữ điều kiện cho chắc).
        if (vaiTroJob) {
          await tx
            .update(projectMembers)
            .set({ role: vaiTroJob })
            .where(
              and(
                eq(projectMembers.userId, target.id),
                inArray(projectMembers.projectId, chosen),
              ),
            );
        }
      }
    }
  });

  revalidatePath("/users");
  return { ok: true };
}

/**
 * Xóa CỨNG user. Chỉ cho phép khi user CHƯA có lịch sử (không lead nào gán
 * assigned_to/resale_user_id, không hoạt động nào user_id trỏ tới) — để giữ
 * nhật ký append-only. User đã có lịch sử → dùng Khóa (active=false) thay vì xóa.
 */
export async function deleteUser(input: { userId: number }): Promise<Result> {
  const { actor, allowedProjects, error, laAdmin, vaiTroCaoNhat } =
    await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const target = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
  });
  if (!target) return { ok: false, error: "Không tìm thấy user." };
  if (target.id === actor.id) return { ok: false, error: "Không thể tự xóa mình." };
  if (laAdminHeThong(target)) {
    return { ok: false, error: "Không xóa được tài khoản quản trị hệ thống." };
  }
  // Cùng LUẬT TẬP CON như updateUser: xóa còn nặng hơn đổi mật khẩu, nên tuyệt đối
  // không cho người quản một job xóa tài khoản còn đang làm ở job khác.
  if (!laAdmin && !(await duocDungTaiKhoan(target.id, allowedProjects))) {
    return {
      ok: false,
      error: "Người này còn thuộc job khác ngoài phạm vi của bạn — nhờ quản trị hệ thống.",
    };
  }
  // Không xóa được người có vai trò ngang/cao hơn mình trong bất kỳ job nào.
  if (!laAdmin) {
    const vtTarget = await getMemberships(target.id);
    const duocGan = vaiTroDuocGan(vaiTroCaoNhat!);
    for (const vt of vtTarget.values()) {
      if (!duocGan.includes(vt)) {
        return { ok: false, error: "Không xóa được người có vai trò cao hơn bạn." };
      }
    }
  }

  // Chặn xóa nếu đã có lịch sử (giữ toàn vẹn nhật ký)
  const [{ n: leadRefs }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(
      or(eq(leads.assignedTo, target.id), eq(leads.resaleUserId, target.id)),
    );
  const [{ n: actRefs }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leadActivities)
    .where(eq(leadActivities.userId, target.id));
  if (Number(leadRefs) > 0 || Number(actRefs) > 0) {
    return {
      ok: false,
      error:
        "User đã có lịch sử (lead/hoạt động) — không xóa được. Hãy Khóa (tắt active) để giữ nhật ký.",
    };
  }

  await db.transaction(async (tx) => {
    await tx.delete(projectMembers).where(eq(projectMembers.userId, target.id));
    await tx.delete(users).where(eq(users.id, target.id));
  });

  revalidatePath("/users");
  return { ok: true };
}

/**
 * HỒ SƠ CÁ NHÂN của một nhân viên (23/10/2026) — CHỈ admin hệ thống xem (có số CCCD đầy đủ).
 * Nhân viên tự điền ở menu tài khoản (account/actions.ts luuHoSoCuaToi).
 */
export async function docHoSoNhanVien(
  userId: number,
): Promise<{ ok: true; ten: string; ngaySinh: string; diaChi: string; cccd: string; capNhat: string | null } | { ok: false; error: string }> {
  const actor = await requireUser();
  if (actor.role !== "admin") return { ok: false, error: "Chỉ admin xem được hồ sơ cá nhân." };
  const u = await db.query.users.findFirst({ where: eq(users.id, Number(userId)) });
  if (!u) return { ok: false, error: "Không thấy tài khoản." };
  let cccd = "";
  try {
    cccd = u.cccdCipher ? decryptSecret(u.cccdCipher) : "";
  } catch {
    cccd = "(không giải mã được)";
  }
  return {
    ok: true,
    ten: u.displayName,
    ngaySinh: u.ngaySinh ?? "",
    diaChi: u.diaChi ?? "",
    cccd,
    capNhat: u.hoSoLuc ? u.hoSoLuc.toISOString() : null,
  };
}
