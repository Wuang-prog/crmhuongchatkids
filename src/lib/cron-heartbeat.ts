import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cronHeartbeat } from "@/db/schema";

/**
 * Ghi NHỊP TIM của một cron khi nó chạy xong. Gọi ở cuối mỗi cron route.
 * Không bao giờ được làm hỏng cron nếu ghi lỗi — nuốt lỗi, chỉ log.
 */
export async function ghiNhipCron(
  name: string,
  ok = true,
  note?: string,
): Promise<void> {
  try {
    await db
      .insert(cronHeartbeat)
      .values({ name, ranAt: new Date(), ok, note: note ?? null })
      .onConflictDoUpdate({
        target: cronHeartbeat.name,
        set: { ranAt: new Date(), ok, note: note ?? null },
      });
  } catch (e) {
    console.error(`ghiNhipCron(${name}) loi:`, e);
  }
}

export type NhipCron = {
  name: string;
  ranAt: Date | null;
  ok: boolean;
  note: string | null;
};

/** Đọc toàn bộ nhịp tim cho bảng Sức khỏe hệ thống. */
export async function docNhipCron(): Promise<Map<string, NhipCron>> {
  const rows = await db
    .select()
    .from(cronHeartbeat)
    .orderBy(sql`${cronHeartbeat.name}`);
  return new Map(
    rows.map((r) => [
      r.name,
      { name: r.name, ranAt: r.ranAt, ok: r.ok, note: r.note },
    ]),
  );
}
