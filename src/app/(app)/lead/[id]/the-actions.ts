"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { lamSachNhan } from "@/lib/nhan-khach";
import { coTheKhongPhanHoi, doiTheKhongPhanHoi, MAU_THAT_BAI, NGAY_DEM_THAT_BAI } from "@/lib/khong-phan-hoi";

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

/**
 * THẺ "KHÔNG PHẢN HỒI" một chạm (02/12/2026 — lib/khong-phan-hoi.ts): bật / tắt riêng thẻ này, giữ các thẻ khác.
 * Cùng quyền + nhật ký với datTheLead.
 */
export async function datKhongPhanHoi(input: {
  leadId: number;
  bat: boolean;
}): Promise<{ ok: true; nhan: string[] } | { ok: false; error: string }> {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(input.leadId)), columns: { nhan: true } });
  if (!lead) return { ok: false, error: "Không thấy khách." };
  const r = await datTheLead({ leadId: Number(input.leadId), nhan: doiTheKhongPhanHoi(lead.nhan, input.bat === true) });
  if (r.ok) {
    revalidatePath("/viec-hom-nay");
    revalidatePath("/my");
  }
  return r;
}

/** Số lần chăm không thành công (nhật ký do người ghi khớp MAU_THAT_BAI, 180 ngày) + đã gắn thẻ chưa — để nhắc gắn thẻ. */
export async function demKhongPhanHoi(leadId: number): Promise<{ so: number; daGan: boolean } | null> {
  const user = await requireUser();
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(leadId)), columns: { id: true, projectId: true, nhan: true } });
  if (!lead || !(await getProjectRole(user, lead.projectId))) return null;
  const r = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from lead_activities
    where lead_id = ${lead.id} and user_id is not null
      and created_at > now() - make_interval(days => ${NGAY_DEM_THAT_BAI})
      and content ~* ${MAU_THAT_BAI}`);
  return { so: Number(r.rows[0]?.n ?? 0), daGan: coTheKhongPhanHoi(lead.nhan) };
}
