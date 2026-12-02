import { and, eq, notInArray } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { DUONG_ZALO, VAI_TRO_KHONG_ZALO } from "@/lib/quyen-zalo-oa";
import { PageHeader } from "@/components/page-header";
import { QuyenZaloForm } from "./quyen-client";

export const metadata = { title: "Quyền xem Zalo OA · Hương Chất Kids - CRM" };

/** PHÂN QUYỀN XEM ZALO OA (02/12/2026, lib/quyen-zalo-oa.ts) — chỉ admin. Admin luôn xem được. */
export default async function QuyenZaloPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const ds = await db
    .select({ id: users.id, ten: users.displayName, role: users.role, xem: users.xemZaloOa })
    .from(users)
    .where(
      and(
        eq(users.active, true),
        notInArray(users.role, [...VAI_TRO_KHONG_ZALO, "admin"] as (typeof users.role.enumValues)[number][]),
      ),
    )
    .orderBy(users.displayName);
  return (
    <div className="space-y-4">
      <PageHeader
        icon={ShieldCheck}
        title="Quyền xem Zalo OA"
        description="Tick người được vào mục Zalo OA (xem, trả lời, giao hội thoại, nhận thông báo tin Zalo). Admin luôn xem được."
      />
      <Link href={DUONG_ZALO} className="text-primary text-sm font-semibold underline">
        ← Về Zalo OA
      </Link>
      <QuyenZaloForm ds={ds.map((x) => ({ id: x.id, ten: x.ten, role: x.role, xem: x.xem }))} />
    </div>
  );
}
