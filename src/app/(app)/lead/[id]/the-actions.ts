"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { lamSachNhan } from "@/lib/nhan-khach";

/**
 * GẮN THẺ CHO LEAD (14/09/2026 — chị QL yêu cầu).
 *
 * Ai trong job cũng gắn được — thẻ là công cụ làm việc của người cầm khách, không phải
 * quyền quản lý. Mỗi lần đổi ghi một dòng nhật ký để sau này biết thẻ "Boom hàng" là ai
 * dán, lúc nào.
 */
export async function datTheLead(input: {
  leadId: number;
  nhan: string[];
}): Promise<{ ok: true; nhan: string[] } | { ok: false; error: string }> {
  const user = await requireUser();
  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, input.leadId),
    columns: { id: true, projectId: true, nhan: true },
  });
  if (!lead) return { ok: false, error: "Không thấy lead." };
  const vaiTro = await getProjectRole(user, lead.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };

  const moi = lamSachNhan(input.nhan);
  const cu = lead.nhan ?? [];
  const them = moi.filter((x) => !cu.includes(x));
  const bo = cu.filter((x) => !moi.includes(x));

  await db.update(leads).set({ nhan: moi, updatedAt: new Date() }).where(eq(leads.id, lead.id));

  if (them.length || bo.length) {
    await db.insert(leadActivities).values({
      leadId: lead.id,
      userId: user.id,
      type: "note",
      content:
        "Thẻ: " +
        [
          them.length ? `+ ${them.join(", ")}` : "",
          bo.length ? `− ${bo.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
    });
  }

  revalidatePath(`/lead/${lead.id}`);
  revalidatePath("/leads");
  return { ok: true, nhan: moi };
}
