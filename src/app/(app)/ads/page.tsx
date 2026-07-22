import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Megaphone } from "lucide-react";
import { db } from "@/db";
import { agentConfig, agentDecisions, projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { AdsClient } from "./ads-client";
import { CplPanel } from "./cpl-panel";
import { AgentPanel } from "./agent-panel";

export const metadata = { title: "Quảng cáo · HC CRM" };

export default async function AdsPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, project.id),
  });
  const ready = Boolean(cfg?.enabled && cfg.fbAdAccountId && cfg.fbTokenCipher);

  // Agent shadow: quyết định gần nhất + config rule (chỉ admin thấy panel agent).
  const agentCfg =
    user.role === "admin" ? ((await db.query.agentConfig.findFirst()) ?? null) : null;
  const agentDecs =
    user.role === "admin"
      ? await db
          .select()
          .from(agentDecisions)
          .where(eq(agentDecisions.projectId, project.id))
          .orderBy(desc(agentDecisions.createdAt))
          .limit(50)
      : [];

  if (!ready) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          icon={Megaphone}
          title="Quảng cáo"
          description={project.name}
        />
        <EmptyState
          icon={Megaphone}
          title="Chưa bật ads cho job này"
          description={
            user.role === "admin" ? (
              <>
                Vào{" "}
                <Link
                  href="/projects"
                  className="text-primary underline-offset-2 hover:underline"
                >
                  Project &amp; webhook
                </Link>{" "}
                → mục Ads Meta để nhập ad account + token và bật.
              </>
            ) : (
              "Nhờ admin cấu hình tài khoản ads Meta cho job này."
            )
          }
          className="mt-4"
        />
      </div>
    );
  }

  return (
    // key theo project → đổi job (router.refresh mềm) remount AdsClient để chips/
    // preset/data reset đúng config project đang chọn (không giữ state project cũ).
    <div className="space-y-4">
      <AdsClient
        key={project.id}
        projectId={project.id}
        projectName={project.name}
        defaultCampaignIds={cfg?.campaignIds ?? ""}
      />
      {/* PHẦN 2 (CHỈ ĐỌC): panel tối ưu CPL — chấm điểm ad, nút ghi còn khóa tới PHẦN 3. */}
      <CplPanel key={`cpl-${project.id}`} projectId={project.id} />
      {/* Agent shadow (chỉ admin): quyết định agent ĐỊNH làm — GĐ1 chưa ghi Meta. */}
      {user.role === "admin" && (
        <AgentPanel
          decisions={agentDecs.map((d) => ({
            id: d.id,
            adName: d.adName,
            campaignName: d.campaignName,
            action: d.action,
            reason: d.reason,
            layers: d.layers as { layer: string; note: string }[] | null,
            metrics: d.metrics as Record<string, number | string | null> | null,
            llmSuggestion: d.llmSuggestion,
            shadow: d.shadow,
            executed: d.executed,
            createdAt: d.createdAt.toISOString(),
          }))}
          config={agentCfg}
        />
      )}
    </div>
  );
}
