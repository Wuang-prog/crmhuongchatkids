import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { laDoiBan, laDoiPage, lamHopThu, laVanPhong, TRANG_CHU_VAN_PHONG } from "@/lib/vai-tro";
import {
  conversations,
  projectMembers,
  projects,
  users,
  type Project,
  type User,
} from "@/db/schema";

export const PROJECT_COOKIE = "hc_project";

/** Danh sách project user được thấy: admin = tất cả; còn lại = project mình là member. */
export async function getProjectsForUser(user: User): Promise<Project[]> {
  if (user.role === "admin") {
    return db.query.projects.findMany({ orderBy: asc(projects.id) });
  }
  const memberRows = await db
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(eq(projectMembers.userId, user.id));
  const ids = memberRows.map((r) => r.projectId);
  if (ids.length === 0) return [];
  return db.query.projects.findMany({
    where: inArray(projects.id, ids),
    orderBy: asc(projects.id),
  });
}

/** Project đang chọn (cookie hc_project), fallback project đầu tiên. */
export async function getSelectedProject(
  user: User,
): Promise<{ projects: Project[]; project: Project | null }> {
  const list = await getProjectsForUser(user);
  if (list.length === 0) return { projects: [], project: null };
  const cookieStore = await cookies();
  const raw = cookieStore.get(PROJECT_COOKIE)?.value;
  const selected = list.find((p) => p.id === Number(raw)) ?? list[0];
  return { projects: list, project: selected };
}

/** Chặn page theo role — sai role đá về trang chủ (tự redirect tiếp theo role). */
export function requireRolePage(user: User, roles: User["role"][]): void {
  if (!roles.includes(user.role)) redirect("/");
}

// ════════════════════════════════════════════════════════════════════════════
// VAI TRÒ THEO TỪNG JOB  (23/08/2026)
//
// Mọi chỗ phân quyền PHẢI đi qua các hàm dưới đây thay vì đọc thẳng `user.role`.
// Lý do: `user.role` là vai trò TOÀN CỤC — một người là `ql` thì là QL ở mọi job.
// Khảo sát 23/08 đếm được 234 chỗ đọc vai trò, 105 chỗ mà bỏ sót là mất quyền hoặc
// LỘ quyền giữa các job. Gom về một cửa thì rà được, viết tay từng nơi thì không.
//
// Quy ước:
//   - admin hệ thống  → qua mọi cửa, thấy mọi job (tạo job, khách sỉ, quản trị người)
//   - project_admin   → toàn quyền TRONG job mình, không thấy job khác
//   - ql / sale / resale → như cũ, nhưng chỉ trong job được gán
// ════════════════════════════════════════════════════════════════════════════

export type VaiTroJob =
  | "project_admin"
  | "ql"
  | "sale"
  | "resale"
  | "cskh"
  | "sale_page"
  | "ke_toan"
  | "kho"
  | "marketing";
/** Vai trò hiệu dụng tại một job: vai trò job, hoặc "admin" nếu là admin hệ thống. */
export type VaiTroHieuDung = VaiTroJob | "admin";

/** Admin HỆ THỐNG — cấp duy nhất xuyên job. Khách sỉ và tạo job chỉ cấp này. */
export function laAdminHeThong(user: Pick<User, "role">): boolean {
  return user.role === "admin";
}

/** Bảng tra job → vai trò của MỘT người. Một truy vấn, dùng lại cho cả request. */
export async function getMemberships(
  userId: number,
): Promise<Map<number, VaiTroJob>> {
  const rows = await db
    .select({ projectId: projectMembers.projectId, role: projectMembers.role })
    .from(projectMembers)
    .where(eq(projectMembers.userId, userId));
  return new Map(rows.map((r) => [r.projectId, r.role as VaiTroJob]));
}

/**
 * Vai trò hiệu dụng của `user` tại `projectId`. `null` = không thuộc job này.
 *
 * Admin hệ thống luôn trả "admin" kể cả khi không có dòng project_members —
 * họ không được gán job bao giờ (đã kiểm: tài khoản admin có 0 dòng thành viên).
 */
export async function getProjectRole(
  user: Pick<User, "id" | "role">,
  projectId: number,
): Promise<VaiTroHieuDung | null> {
  if (laAdminHeThong(user)) return "admin";
  // VĂN PHÒNG (kế toán/kho/marketing — 01/10/2026) chỉ XEM: không có vai trò làm việc
  // trong job → mọi server action kiểm vai trò job đều từ chối họ. Trang họ được xem
  // lấy job qua getSelectedProject (theo dòng thành viên), không qua hàm này.
  // 02/10/2026 — TRỪ MARKETING: làm hộp thư như CSKH page nên cần vai trò job "marketing"
  // (mọi action quản lý / telesale vẫn từ chối vì không có trong danh sách chấp nhận).
  if (laVanPhong(user.role) && user.role !== "marketing") return null;
  const row = await db.query.projectMembers.findFirst({
    where: and(
      eq(projectMembers.userId, user.id),
      eq(projectMembers.projectId, projectId),
    ),
  });
  const vt = (row?.role as VaiTroJob | undefined) ?? null;
  return vt && laVanPhong(vt) && vt !== "marketing" ? null : vt;
}

/** Vai trò này có nằm trong nhóm được phép không (admin hệ thống luôn qua). */
export function vaiTroDat(
  vaiTro: VaiTroHieuDung | null,
  chapNhan: readonly VaiTroJob[],
): boolean {
  if (vaiTro === "admin") return true;
  return vaiTro != null && chapNhan.includes(vaiTro);
}

/** Nhóm "quản lý trong job" — dùng thay cho `isManager` cũ (admin || ql). */
export const QUAN_LY_JOB = ["project_admin", "ql"] as const;

/**
 * Cổng quyền cho SERVER ACTION và ROUTE API.
 * Trả về vai trò hiệu dụng nếu qua; ném lỗi nếu không.
 *
 * Dùng khi đã biết `projectId` (lấy từ lead, từ body, hoặc job đang chọn).
 */
export async function requireProjectAccess(
  user: Pick<User, "id" | "role">,
  projectId: number,
  chapNhan: readonly VaiTroJob[] = ["project_admin", "ql", "sale", "resale"],
): Promise<VaiTroHieuDung> {
  const vt = await getProjectRole(user, projectId);
  if (!vaiTroDat(vt, chapNhan)) {
    throw new LoiQuyen(
      vt == null ? "Bạn không thuộc job này." : "Không đủ quyền trong job này.",
    );
  }
  return vt!;
}

/** Lỗi phân quyền — chỗ gọi bắt để trả 403 hoặc câu tiếng Việt cho người dùng. */
export class LoiQuyen extends Error {
  readonly maLoi = "khong_du_quyen";
}

export function homePathForRole(role: User["role"]): string {
  if (role === "sale" || role === "resale") return "/my";
  // Đội page (CSKH page + Sale page) làm việc ở hộp thư, không có hàng gọi (/my) nào.
  if (laDoiPage(role)) return "/hop-thu";
  if (laVanPhong(role)) return TRANG_CHU_VAN_PHONG[role];
  return "/dashboard";
}

/** Nhân sự sale active của project — dropdown gán lead GỌI (chia tay + reassign). */
export async function getProjectStaff(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "username">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        // 23/08/2026 — lọc theo vai trò TRONG JOB, không phải vai trò toàn cục.
        // Trước đây `eq(users.role,"sale")`: người làm sale ở job này nhưng là QL ở
        // job khác sẽ BIẾN MẤT khỏi dropdown chia lead — không chia được cho họ.
        eq(projectMembers.role, "sale"),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/**
 * NGƯỜI NHẬN SỐ Ở HÀNG CHỜ (29/11/2026 — chủ: "tài khoản Đỗ Hoàng có thể phân chia công việc
 * về cho các sale trong phần hàng chờ"; chọn "CSKH + Sale page"). HCMAB không còn tài khoản
 * vai trò `sale` nên `getProjectStaff` rỗng → ô "Chia cho" trống. Nay = cả đội bán của job
 * (sale · resale · sale_page · cskh, vai trò TRONG JOB), kèm nhãn vai trò để chọn đúng người.
 * Route /api/leads/assign kiểm lại bằng `laDoiBan`.
 */
export async function getNguoiNhanChia(
  projectId: number,
): Promise<(Pick<User, "id" | "displayName" | "username"> & { vaiTro: string })[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
      vaiTro: sql<string>`${projectMembers.role}::text`,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        inArray(projectMembers.role, ["sale", "resale", "sale_page", "cskh"]),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(projectMembers.role), asc(users.displayName));
}

/** Toàn đội active của project (sale + resale + ql) kèm role — cho khối "Đội ngũ". */
export async function getProjectTeam(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "role">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      // Vai trò TRONG JOB — UI "Đội ngũ" phải ghi đúng vai trò tại job đang xem,
      // không phải vai trò toàn cục của người đó ở job khác.
      role: sql<User["role"]>`${projectMembers.role}::text`,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        // vai trò TRONG JOB (23/08/2026) — xem chú thích ở getProjectStaff
        inArray(projectMembers.role, ["project_admin", "ql", "sale", "resale", "cskh", "sale_page"]),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/**
 * Nhân sự nhận CHĂM SÓC SAU BÁN của project — dropdown chia hàng chờ resale.
 *
 * KIÊM NHIỆM (chốt 24/07/2026): 1 tài khoản làm được NHIỀU việc — vd vừa telesale vừa
 * resale. Vì thế dropdown nhận cả `sale` và `ql`, không chỉ `resale`. Tài khoản sale đã
 * sẵn có tab "Chăm sóc" ở /my (lọc theo resale_user_id) nên giao cho họ là chạy được ngay.
 * Trả kèm `role` để UI ghi rõ ai là sale / resale, tránh giao nhầm.
 */
export async function getProjectResaleStaff(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "username" | "role">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
      role: sql<User["role"]>`${projectMembers.role}::text`,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        // vai trò TRONG JOB (23/08/2026) — người làm resale ở job này nhưng vai trò
        // toàn cục khác sẽ mất khỏi dropdown chia chăm sóc nếu lọc theo users.role
        // + cskh (03/11/2026 — chủ: "muốn chia số cho Thủy Tiên nhưng trong tài khoản quản lý không thấy tên"):
        // CSKH page cũng nhận chăm sóc sau bán; trang Việc cần làm hôm nay vốn đã cho CSKH theo resale_user_id.
        inArray(projectMembers.role, ["project_admin", "ql", "sale", "resale", "cskh"]),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/** User được xem lead này không (đọc chi tiết). */
export function canViewLead(
  user: User,
  lead: {
    projectId: number;
    assignedTo: number | null;
    resaleUserId: number | null;
    wholesale?: boolean;
    /** Admin đã ẩn khách (01/10/2026) — chỉ admin mở được. */
    anLuc?: Date | null;
    /**
     * Khách này ĐÃ NHẮN PAGE của job (có hội thoại nối vào lead) — quyền xem của vai trò
     * `cskh`. Không truyền = coi như không (CSKH page bị chặn), để 26 chỗ gọi cũ vẫn đúng:
     * chỉ trang nào CẦN cho CSKH page vào mới tự tra rồi truyền (xem `laKhachNhanPage`).
     */
    khachNhanPage?: boolean;
  },
  /**
   * Vai trò của user theo TỪNG job (getMemberships). Vẫn nhận mảng id như cũ để
   * 26 chỗ gọi hiện tại không gãy — khi đó rơi về `users.role` như hành vi cũ.
   */
  thanhVien: number[] | Map<number, VaiTroJob>,
): boolean {
  if (laAdminHeThong(user)) return true;
  // KHÁCH SỈ: sếp giữ riêng, telesale không được gọi → chặn kể cả khi lead đang được gán
  // cho chính họ (số cũ có thể đã gán trước khi đưa vào danh sách khách sỉ).
  if (lead.wholesale) return false;
  if (lead.anLuc) return false;

  // 23/08/2026 — vai trò TRONG JOB CỦA LEAD, không phải vai trò toàn cục.
  // Trước đây `user.role === "ql"` cho phép QL của job A xem mọi lead ở job B nơi họ
  // chỉ là sale. Đây đúng là đường rò lead giữa các job.
  let vaiTro: VaiTroJob | undefined;
  if (thanhVien instanceof Map) {
    vaiTro = thanhVien.get(lead.projectId);
    if (!vaiTro) return false;
  } else {
    if (!thanhVien.includes(lead.projectId)) return false;
    vaiTro = user.role === "admin" ? "project_admin" : (user.role as VaiTroJob);
  }

  if (vaiTro === "project_admin" || vaiTro === "ql") return true;
  // resale: CHỈ thấy lead được giao chăm (resale_user_id) — không thấy lead gọi
  // + số QL CHIA GỌI cho chính họ ở hàng chờ (assigned_to — 29/11/2026).
  if (vaiTro === "resale") return lead.resaleUserId === user.id || lead.assignedTo === user.id;
  // cskh (25/09/2026): khách ĐÃ NHẮN PAGE của job — ai trực page cũng phục vụ được, như
  // Pancake. Không thấy khách telesale/resale đang giữ mà chưa từng nhắn page.
  // Marketing làm hộp thư như CSKH page (02/10/2026) — cùng phạm vi khách đã nhắn page.
  // + khách GÁN CHO CHÍNH HỌ (06/10/2026 — khách đội page tự tạo ở "Tạo đơn hàng", chưa nhắn page).
  // + khách QL GIAO CHĂM cho chính họ (resale_user_id — 03/11/2026, CSKH nhận chia số chăm sóc).
  if (lamHopThu(vaiTro))
    return lead.khachNhanPage === true || lead.assignedTo === user.id || lead.resaleUserId === user.id;
  // Văn phòng (kế toán/kho/marketing) không mở hồ sơ khách.
  if (laVanPhong(vaiTro)) return false;
  // sale: thấy lead mình gọi (assigned_to) HOẶC lead mình chăm (resale_user_id legacy)
  return lead.assignedTo === user.id || lead.resaleUserId === user.id;
}

/**
 * TRA CỨU KHÁCH (CHỈ ĐỌC) — 01/10/2026, chủ: "tất cả người dùng vai trò sale và resale đều
 * tra cứu được thông tin chi tiết tất cả khách hàng trên hệ thống nhưng không được chỉnh sửa
 * bất kì chức năng nào". Mở được hồ sơ 360 (/khach-hang/[id]) của MỌI khách trong job mình
 * là thành viên — trừ khách sỉ (sếp giữ riêng) và khách admin đã ẩn. Trang tự ẩn mọi nút
 * làm việc khi `canViewLead` = false (khách không phải của mình).
 */
export async function traCuuDuocKhach(
  user: Pick<User, "id" | "role">,
  lead: { projectId: number; wholesale?: boolean; anLuc?: Date | null },
): Promise<boolean> {
  // 02/10/2026 — mở cho CẢ đội bán (thêm Sale page, CSKH page): "giống như admin".
  if (!laDoiBan(user.role)) return false;
  if (lead.wholesale || lead.anLuc) return false;
  return (await getProjectRole(user, lead.projectId)) != null;
}

/** Người xem "đầy đủ" cho màn TRA CỨU: sale/resale thấy trọn hồ sơ như quản lý (chỉ đọc). */
export function nguoiXemTraCuu<T extends Pick<User, "id" | "role">>(user: T): T {
  return laDoiBan(user.role) ? { ...user, role: "ql" } : user;
}

/**
 * Khách (lead) này ĐÃ NHẮN PAGE của đúng job chưa — có hội thoại nối vào lead. Quyền xem
 * và lên đơn của tài khoản CSKH page (25/09/2026) dựa trên đây: ai trực page cũng phục vụ
 * được khách đã nhắn page, như Pancake; khách telesale/resale đang giữ mà chưa từng nhắn
 * page thì không đụng tới. Chỉ mục `conversations_lead_idx` → một lần dò.
 */
export async function laKhachNhanPage(leadId: number, projectId: number): Promise<boolean> {
  const r = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.leadId, leadId), eq(conversations.projectId, projectId)))
    .limit(1);
  return r.length > 0;
}
