import { headers } from "next/headers";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings, projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { isAdsCryptoReady } from "@/lib/crypto";
import { isNhanhConfigured } from "@/lib/nhanh";
import { ProjectsClient } from "./projects-client";
import type { AdConfigView } from "./ad-config-form";
import type { NhanhConfigView } from "./nhanh-config-form";

export const metadata = { title: "Project & webhook · HC CRM" };

export default async function ProjectsPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const list = await getProjectsForUser(user);
  const isAdmin = user.role === "admin";

  const headerStore = await headers();
  const host = headerStore.get("host") ?? "localhost:3000";
  const proto = host.startsWith("localhost") ? "http" : "https";
  const baseUrl = `${proto}://${host}`;

  // Cấu hình ads chỉ nạp cho admin (người duy nhất được sửa). KHÔNG giải mã
  // token ở đây — chỉ báo hasToken; token thô lấy qua action revealAdToken khi bấm.
  const adConfigs: Record<number, AdConfigView> = {};
  const nhanhConfigs: Record<number, NhanhConfigView> = {};
  if (isAdmin && list.length > 0) {
    const projectIds = list.map((p) => p.id);
    const rows = await db.query.projectAdConfigs.findMany({
      where: inArray(projectAdConfigs.projectId, projectIds),
    });
    for (const c of rows) {
      adConfigs[c.projectId] = {
        fbAdAccountId: c.fbAdAccountId ?? "",
        hasToken: Boolean(c.fbTokenCipher),
        tokenMasked: c.fbTokenCipher ? "••••••••••••" : "",
        campaignIds: c.campaignIds ?? "",
        enabled: c.enabled,
        lastTestAt: c.lastTestAt?.toISOString() ?? null,
        lastTestOk: c.lastTestOk,
        lastTestNote: c.lastTestNote,
        fbPixelId: c.fbPixelId ?? "",
        hasCapiToken: Boolean(c.fbCapiTokenCipher),
        capiTokenMasked: c.fbCapiTokenCipher ? "••••••••••••" : "",
        capiEnabled: c.capiEnabled,
        capiTestEventCode: c.capiTestEventCode ?? "",
      };
    }
    const nhanhConfigured = isNhanhConfigured();
    const nRows = await db.query.nhanhSettings.findMany({
      where: inArray(nhanhSettings.projectId, projectIds),
    });
    for (const n of nRows) {
      nhanhConfigs[n.projectId] = {
        sourceDefault: n.sourceDefault || "TLsale",
        staffName: n.nhanhStaffName || "TLsale",
        staffId: n.nhanhStaffId ?? "",
        configured: nhanhConfigured,
      };
    }
  }

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <ProjectsClient
        isAdmin={isAdmin}
        cryptoReady={isAdsCryptoReady()}
        baseUrl={baseUrl}
        projects={list.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          webhookSecret: p.webhookSecret,
        }))}
        adConfigs={adConfigs}
        nhanhConfigs={nhanhConfigs}
        nhanhConfigured={isAdmin ? isNhanhConfigured() : false}
      />
    </div>
  );
}
