"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { conversations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { vaoHoiThoai } from "@/lib/quyen-zalo-oa";

/**
 * GIAO MỘT HỘI THOẠI CHO NGƯỜI CHĂM.
 *
 * Vì sao cần (08/09/2026): CRM đang giữ 69.347 hội thoại Facebook nhưng KHÔNG cái nào có
 * người phụ trách — cột `assigned_to` của bảng `conversations` có sẵn từ đầu mà chưa có
 * màn hình nào ghi vào. Hệ quả: hộp thư chỉ là kho đọc. Ai cũng thấy mọi hội thoại, nên
 * không ai thấy việc của riêng mình; khách chờ thì cả đội cùng tưởng người khác trả lời.
 * Lead thì đã có luồng chia rành mạch từ lâu — tin nhắn thì chưa.
 *
 * Ai giao được: quản lý job giao cho bất kỳ ai trong job; nhân viên chỉ TỰ NHẬN về mình
 * (hoặc buông ra) — giống cách hàng chờ lead vận hành, để không ai đẩy việc sang người khác.
 */

export type GiaoResult = { ok: true; ten: string | null } | { ok: false; error: string };

export async function giaoHoiThoai(input: {
  conversationId: number;
  /** null = bỏ người phụ trách (trả về hàng chờ chung). */
  userId: number | null;
}): Promise<GiaoResult> {
  const me = await requireUser();
  if (!(await vaoHoiThoai(me, input.conversationId))) return { ok: false, error: "Bạn không có quyền với hội thoại này." };

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, input.conversationId),
    columns: { id: true, projectId: true, assignedTo: true },
  });
  if (!ht) return { ok: false, error: "Không thấy hội thoại." };

  const vaiTro = await getProjectRole(me, ht.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };
  const laQuanLy = vaiTroDat(vaiTro, ["project_admin", "ql"]);

  // Nhân viên: chỉ tự nhận về mình, hoặc buông chính việc mình đang giữ.
  if (!laQuanLy) {
    const tuNhan = input.userId === me.id;
    const tuBuong = input.userId === null && ht.assignedTo === me.id;
    if (!tuNhan && !tuBuong) {
      return { ok: false, error: "Bạn chỉ tự nhận hoặc bỏ hội thoại của mình." };
    }
  }

  let ten: string | null = null;
  if (input.userId != null) {
    const nv = await db.query.users.findFirst({
      where: eq(users.id, input.userId),
      columns: { id: true, displayName: true, active: true },
    });
    if (!nv || !nv.active) {
      return { ok: false, error: "Tài khoản không tồn tại hoặc đã khoá." };
    }
    ten = nv.displayName;
  }

  await db
    .update(conversations)
    .set({ assignedTo: input.userId })
    .where(eq(conversations.id, input.conversationId));

  revalidatePath("/hop-thu");
  return { ok: true, ten };
}

/**
 * GIAO HÀNG LOẠT — quản lý rải một mẻ hội thoại đang chờ cho một người.
 *
 * Trần 200 cùng tinh thần với lệnh chia lead: một lệnh quá lớn thì người bấm không kiểm
 * soát nổi mình vừa làm gì, và lỡ tay là phải gỡ từng cái.
 */
// KHÔNG export: file "use server" chỉ được export hàm async — export một hằng số
// làm cả bundle client hỏng với lỗi rất khó lần (build đứt ở tận trang /hop-thu).
const TRAN_GIAO_MOT_LAN = 200;

export async function giaoNhieuHoiThoai(input: {
  projectId: number;
  conversationIds: number[];
  userId: number;
}): Promise<{ ok: true; soGiao: number } | { ok: false; error: string }> {
  const me = await requireUser();
  const vaiTro = await getProjectRole(me, input.projectId);
  if (!vaiTroDat(vaiTro, ["project_admin", "ql"])) {
    return { ok: false, error: "Chỉ quản lý job mới giao hàng loạt được." };
  }
  const ids = [...new Set(input.conversationIds)].filter(Number.isInteger);
  if (ids.length === 0) return { ok: false, error: "Chưa chọn hội thoại nào." };
  if (ids.length > TRAN_GIAO_MOT_LAN) {
    return {
      ok: false,
      error: `Mỗi lần giao tối đa ${TRAN_GIAO_MOT_LAN} hội thoại — chia thành nhiều đợt.`,
    };
  }

  const nv = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
    columns: { id: true, active: true },
  });
  if (!nv || !nv.active) return { ok: false, error: "Tài khoản không hợp lệ." };

  // Chặn theo project ngay trong WHERE: id gửi từ trình duyệt không được phép chạm
  // sang hội thoại của job khác.
  const rows = await db
    .update(conversations)
    .set({ assignedTo: nv.id })
    .where(
      and(
        inArray(conversations.id, ids),
        eq(conversations.projectId, input.projectId),
      ),
    )
    .returning({ id: conversations.id });

  revalidatePath("/hop-thu");
  return { ok: true, soGiao: rows.length };
}
