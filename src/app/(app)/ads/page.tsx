import Link from "next/link";
import { eq } from "drizzle-orm";
import { Megaphone } from "lucide-react";
import { db } from "@/db";
import { projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { AdsClient } from "./ads-client";
import { NoProject } from "@/components/no-project";

// Trang Quảng cáo — CHỈ ĐỌC (ROAS/CPA per campaign từ Meta insights).
// ĐÃ GỠ (23/07/2026): agent tự tối ưu, panel CPL, nút tắt/scale tay và mọi đường GHI
// Meta. Không còn route ghi (/api/ads/action, /api/ads/agent/*) trong repo.

export const metadata = { title: "Quảng cáo · Hương Chất Kids - CRM" };

export default async function AdsPage() {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Marketing (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "marketing"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, project.id),
  });
  const ready = Boolean(cfg?.enabled && cfg.fbAdAccountId && cfg.fbTokenCipher);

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
    </div>
  );
}
