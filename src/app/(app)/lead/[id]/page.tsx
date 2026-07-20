import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { MapPin, Package } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { canViewLead, getProjectStaff } from "@/lib/scope";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LeadActions } from "./lead-actions";
import { ResaleForm } from "./resale-form";
import { Timeline } from "./timeline";

export const metadata = { title: "Chi tiết lead · HC CRM" };

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const leadId = Number(id);
  if (!Number.isInteger(leadId)) notFound();

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, leadId),
    with: {
      project: true,
      assignee: { columns: { id: true, displayName: true } },
      resaleUser: { columns: { id: true, displayName: true } },
      activities: {
        orderBy: (a, { desc: d }) => d(a.createdAt),
        with: { user: { columns: { displayName: true } } },
      },
    },
  });
  if (!lead) notFound();

  const memberIds = user.role === "admin" ? [] : await getMemberProjectIds(user.id);
  if (!canViewLead(user, lead, memberIds)) redirect("/");

  const isManager = user.role === "admin" || user.role === "ql";
  // sale: xử lý lead mình gọi (assigned_to); chăm lead mình chăm (resale_user_id)
  const canWork = isManager || (user.role === "sale" && lead.assignedTo === user.id);
  const canCare =
    (lead.status === "chot" || lead.status === "len_don") &&
    (isManager || (user.role === "sale" && lead.resaleUserId === user.id));

  const meta = (lead.sourceMeta as Record<string, unknown> | null) ?? {};
  const returning = Boolean(meta.returning);
  const priorLeads = returning
    ? await db.query.leads.findMany({
        where: and(
          eq(leads.projectId, lead.projectId),
          eq(leads.phone, lead.phone),
          ne(leads.id, lead.id),
        ),
        orderBy: desc(leads.createdAt),
        limit: 5,
      })
    : [];

  const telesales = isManager ? await getProjectStaff(lead.projectId) : [];

  const adInfo = ["utm_source", "utm_campaign", "campaign_name", "ad_name"]
    .map((k) => meta[k])
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join(" · ");

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-xl font-semibold">{lead.name}</h1>
          <StatusBadge status={lead.status} />
          {returning && <ReturningBadge />}
        </div>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {lead.project.name} · tạo {formatDateTime(lead.createdAt)}
          {lead.assignee && ` · gán cho ${lead.assignee.displayName}`}
        </p>
      </div>

      <Card>
        <CardContent className="space-y-2.5 pt-0">
          <p className="font-mono text-lg font-semibold tabular-nums">
            {lead.phone}
          </p>
          {lead.address && (
            <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
              <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {lead.address}
            </p>
          )}
          <p className="flex items-start gap-1.5 text-sm">
            <Package className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {lead.product ?? "—"}
              {lead.qty ? ` × ${lead.qty}` : ""} ·{" "}
              <span className="font-semibold">{formatMoney(lead.value)}</span>
              {lead.realValue !== null && (
                <>
                  {" "}
                  · thực chốt{" "}
                  <span className="text-status-chot font-semibold">
                    {formatMoney(lead.realValue)}
                  </span>
                </>
              )}
            </span>
          </p>
          {adInfo && (
            <p className="text-muted-foreground font-mono text-xs">{adInfo}</p>
          )}
          {lead.note && (
            <p className="bg-muted rounded-md px-2.5 py-1.5 text-sm">
              {lead.note}
            </p>
          )}
        </CardContent>
      </Card>

      {priorLeads.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Lịch sử khách cũ (cùng SĐT)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {priorLeads.map((p) => (
              <Link
                key={p.id}
                href={`/lead/${p.id}`}
                className="hover:bg-muted flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm"
              >
                <span>
                  #{p.id} · {formatDateTime(p.createdAt)}
                </span>
                <StatusBadge status={p.status} />
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {canWork && (
        <LeadActions
          leadId={lead.id}
          phone={lead.phone}
          status={lead.status}
          henLaiAt={lead.henLaiAt?.toISOString() ?? null}
          realValue={lead.realValue}
          isManager={isManager}
          assignedTo={lead.assignee?.id ?? null}
          telesales={telesales}
        />
      )}

      {canCare && (
        <ResaleForm
          leadId={lead.id}
          deliveredAt={lead.deliveredAt?.toISOString() ?? null}
          resaleNote={lead.resaleNote}
          resaleNextAt={lead.resaleNextAt?.toISOString() ?? null}
          resaleUserName={lead.resaleUser?.displayName ?? null}
        />
      )}

      <Timeline
        items={lead.activities.map((a) => ({
          id: a.id,
          type: a.type,
          content: a.content,
          userName: a.user?.displayName ?? "Hệ thống",
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
