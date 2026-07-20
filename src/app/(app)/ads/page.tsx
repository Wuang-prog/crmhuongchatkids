import Link from "next/link";
import { eq } from "drizzle-orm";
import { Megaphone } from "lucide-react";
import { db } from "@/db";
import { projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { AdsClient } from "./ads-client";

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

  if (!ready) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="font-heading text-xl font-semibold">Quảng cáo</h1>
        <p className="text-muted-foreground mt-0.5 text-sm">{project.name}</p>
        <div className="border-border mt-4 rounded-lg border border-dashed px-6 py-14 text-center">
          <span className="bg-primary/10 text-primary mx-auto flex size-14 items-center justify-center rounded-full">
            <Megaphone className="size-7" aria-hidden />
          </span>
          <p className="mt-3 font-medium">Chưa bật ads cho job này</p>
          <p className="text-muted-foreground mx-auto mt-1 max-w-sm text-sm">
            {user.role === "admin" ? (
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
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    // key theo project → đổi job (router.refresh mềm) remount AdsClient để chips/
    // preset/data reset đúng config project đang chọn (không giữ state project cũ).
    <AdsClient
      key={project.id}
      projectId={project.id}
      projectName={project.name}
      defaultCampaignIds={cfg?.campaignIds ?? ""}
    />
  );
}
