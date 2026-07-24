import { desc, eq, sql } from "drizzle-orm";
import { Lock } from "lucide-react";
import { db } from "@/db";
import { leads, users, wholesaleCustomers } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { WholesaleClient, type WholesaleRow } from "./wholesale-client";

export const metadata = { title: "Khách sỉ · HC CRM" };

export default async function WholesalePage() {
  // requireAdmin tự đá về trang chủ nếu không phải admin — menu ẩn chỉ là lớp ngoài.
  await requireAdmin();

  const rows = await db
    .select({
      id: wholesaleCustomers.id,
      phone: wholesaleCustomers.phone,
      name: wholesaleCustomers.name,
      note: wholesaleCustomers.note,
      createdAt: wholesaleCustomers.createdAt,
      createdByName: users.displayName,
      // Số lead đang bị ẩn theo số này — cho admin thấy việc chặn có ăn hay không.
      leadCount: sql<number>`(
        select count(*) from ${leads} l where l.wholesale = true and (
          case
            when regexp_replace(l.phone, '\\D', '', 'g') like '84%'
              then '0' || substring(regexp_replace(l.phone, '\\D', '', 'g') from 3)
            when regexp_replace(l.phone, '\\D', '', 'g') like '0%'
              then regexp_replace(l.phone, '\\D', '', 'g')
            else '0' || regexp_replace(l.phone, '\\D', '', 'g')
          end
        ) = ${wholesaleCustomers.phone}
      )::int`,
    })
    .from(wholesaleCustomers)
    .leftJoin(users, eq(users.id, wholesaleCustomers.createdBy))
    .orderBy(desc(wholesaleCustomers.createdAt));

  const list: WholesaleRow[] = rows.map((r) => ({
    id: r.id,
    phone: r.phone,
    name: r.name,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    createdByName: r.createdByName,
    leadCount: Number(r.leadCount ?? 0),
  }));

  const tongLead = list.reduce((s, r) => s + r.leadCount, 0);

  return (
    <div className="mx-auto max-w-4xl xl:max-w-none">
      <PageHeader
        className="mb-4"
        icon={Lock}
        title="Khách sỉ"
        description={`${list.length} số · đang ẩn ${tongLead} lead khỏi telesale`}
      />
      <WholesaleClient rows={list} />
    </div>
  );
}
