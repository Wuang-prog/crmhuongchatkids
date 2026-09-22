import { headers } from "next/headers";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings, projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, getProjectTeam, requireRolePage } from "@/lib/scope";
import { dsNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import { ROLE_LABEL } from "@/lib/format";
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
    // Nhân sự + ghi đè nguồn của từng job (21/09/2026). Hiện cho MỌI job có cấu hình
    // Nhanh, kể cả job chưa có dòng nhanh_settings — nếu không thì job mới không có
    // chỗ khai ghi đè.
    const [teams, ghiDes] = await Promise.all([
      Promise.all(projectIds.map((pid) => getProjectTeam(pid))),
      Promise.all(projectIds.map((pid) => dsNguonNhanSu(pid))),
    ]);
    projectIds.forEach((pid, i) => {
      const cu = nRows.find((n) => n.projectId === pid);
      const theoUser = new Map(ghiDes[i].map((g) => [g.userId, g]));
      nhanhConfigs[pid] = {
        sourceDefault: cu?.sourceDefault || "TLsale",
        sourceInbox: cu?.sourceInbox ?? "",
        sourceInboxId: cu?.sourceInboxId ? String(cu.sourceInboxId) : "",
        sourceCskh: cu?.sourceCskh || "CSKH",
        sourceCskhId: String(cu?.sourceCskhId ?? 9),
        staffName: cu?.nhanhStaffName || "TLsale",
        staffId: cu?.nhanhStaffId ?? "",
        configured: nhanhConfigured,
        nhanSu: teams[i].map((u) => {
          const g = theoUser.get(u.id);
          return {
            userId: u.id,
            name: u.displayName,
            roleLabel: ROLE_LABEL[u.role] ?? u.role,
            trafficSource: g?.trafficSource ?? "",
            trafficSourceId: g?.trafficSourceId ? String(g.trafficSourceId) : "",
            nhanhSaleId: g?.nhanhSaleId ? String(g.nhanhSaleId) : "",
          };
        }),
      };
    });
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
