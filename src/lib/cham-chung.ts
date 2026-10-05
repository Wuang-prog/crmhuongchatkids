import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";

/**
 * CHĂM CHUNG (05/10/2026, migration 0073 — bật cho HC COS): việc chăm D3…D60 của khách CHƯA
 * AI PHỤ TRÁCH (leads.resale_user_id null) không nằm ở "Chờ phân công" mà xếp thẳng vào các D
 * cho cả đội của job; nhân viên mở / cập nhật được việc đó. Job tắt cờ giữ luật cũ.
 */
export async function laChamChung(projectId: number): Promise<boolean> {
  const r = await db.query.projects.findFirst({
    where: eq(projects.id, projectId),
    columns: { chamChung: true },
  });
  return Boolean(r?.chamChung);
}

/** Vai trò làm việc chăm được trong job chăm chung (ngoài người phụ trách / quản lý). */
export const VAI_TRO_CHAM = ["sale", "resale", "cskh"] as const;
