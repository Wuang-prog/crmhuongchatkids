"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle,
  Plus,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createProject } from "./actions";
import { AdConfigForm, type AdConfigView } from "./ad-config-form";
import { NhanhConfigForm, type NhanhConfigView } from "./nhanh-config-form";

type ProjectRow = {
  id: number;
  name: string;
  slug: string;
  webhookSecret: string;
};

const EMPTY_AD_CONFIG: AdConfigView = {
  fbAdAccountId: "",
  hasToken: false,
  tokenMasked: "",
  campaignIds: "",
  enabled: false,
  lastTestAt: null,
  lastTestOk: null,
  lastTestNote: null,
  fbPixelId: "",
  hasCapiToken: false,
  capiTokenMasked: "",
  capiEnabled: false,
  capiTestEventCode: "",
};

const emptyNhanhConfig = (configured: boolean): NhanhConfigView => ({
  sourceDefault: "TLsale",
  sourceInbox: "",
  sourceInboxId: "",
  staffName: "TLsale",
  staffId: "",
  configured,
  nhanSu: [],
  cuaHang: { loai: "chua", app: { appId: "", coSecret: false, coWebhook: false } },
});

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7"
      aria-label={label}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        toast.success("Đã copy");
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="text-status-chot" /> : <Copy />}
    </Button>
  );
}

function ProjectCard({
  p,
  baseUrl,
  isAdmin,
  cryptoReady,
  adConfig,
  nhanhConfig,
}: {
  p: ProjectRow;
  baseUrl: string;
  isAdmin: boolean;
  cryptoReady: boolean;
  adConfig: AdConfigView;
  nhanhConfig: NhanhConfigView;
}) {
  const [reveal, setReveal] = useState(false);
  const webhookUrl = `${baseUrl}/api/webhook/lead/${p.slug}`;
  // Webhook LƯỢT XEM landing (mẫu số của tỉ lệ điền form ở /reports/funnel). Landing tự
  // suy ra URL này từ CRM_WEBHOOK_URL (đổi "lead" → "pageview") và dùng CHUNG secret bên
  // dưới, nên KHÔNG phải cấu hình thêm gì — hiện ra đây để đối chiếu/gọi thử bằng tay.
  const pageViewUrl = `${baseUrl}/api/webhook/pageview/${p.slug}`;
  const curl = `curl -X POST "${webhookUrl}" \\\n  -H "x-webhook-secret: ${p.webhookSecret}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Nguyễn Văn A","phone":"0901234567","product":"Combo sữa","qty":1,"value":550000,"source_meta":{"utm_source":"facebook"}}'`;
  const curlPageView = `curl -X POST "${pageViewUrl}" \\\n  -H "x-webhook-secret: ${p.webhookSecret}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"visitor_id":"test-0001","slug":"vang-sua","campaign_id":"120000000000","ad_id":"120000000001"}'`;

  return (
    <Card className="hc-panel">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading text-base">
          {p.name}{" "}
          <span className="text-muted-foreground ml-1 font-mono text-xs">
            /{p.slug}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div>
          <p className="text-muted-foreground mb-1 font-mono text-[11px] tracking-[0.06em] uppercase">
            URL webhook
          </p>
          <div className="flex items-center gap-1">
            <code className="bg-muted min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs">
              {webhookUrl}
            </code>
            <CopyButton value={webhookUrl} label="Copy URL webhook" />
          </div>
        </div>
        <div>
          <p className="text-muted-foreground mb-1 font-mono text-[11px] tracking-[0.06em] uppercase">
            URL webhook lượt xem (dùng CHUNG secret)
          </p>
          <div className="flex items-center gap-1">
            <code className="bg-muted min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs">
              {pageViewUrl}
            </code>
            <CopyButton value={pageViewUrl} label="Copy URL webhook lượt xem" />
          </div>
        </div>
        <div>
          <p className="text-muted-foreground mb-1 font-mono text-[11px] tracking-[0.06em] uppercase">
            Secret (header x-webhook-secret)
          </p>
          <div className="flex items-center gap-1">
            <code className="bg-muted min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs">
              {reveal ? p.webhookSecret : "•".repeat(24)}
            </code>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={reveal ? "Ẩn secret" : "Hiện secret"}
              onClick={() => setReveal(!reveal)}
            >
              {reveal ? <EyeOff /> : <Eye />}
            </Button>
            <CopyButton value={p.webhookSecret} label="Copy secret" />
          </div>
        </div>
        <details>
          <summary className="text-muted-foreground cursor-pointer text-sm hover:underline">
            Lệnh curl mẫu cho landing
          </summary>
          <div className="relative mt-2">
            <pre className="bg-graphite text-primary-foreground overflow-x-auto rounded-lg p-3 font-mono text-xs leading-relaxed">
              {curl}
            </pre>
            <div className="absolute top-1.5 right-1.5">
              <CopyButton value={curl} label="Copy lệnh curl" />
            </div>
          </div>
        </details>
        <details>
          <summary className="text-muted-foreground cursor-pointer text-sm hover:underline">
            Lệnh curl mẫu — lượt xem landing
          </summary>
          <div className="relative mt-2">
            <pre className="bg-graphite text-primary-foreground overflow-x-auto rounded-lg p-3 font-mono text-xs leading-relaxed">
              {curlPageView}
            </pre>
            <div className="absolute top-1.5 right-1.5">
              <CopyButton value={curlPageView} label="Copy lệnh curl lượt xem" />
            </div>
          </div>
        </details>

        {isAdmin && (
          <>
            <AdConfigForm
              projectId={p.id}
              cryptoReady={cryptoReady}
              initial={adConfig}
            />
            <NhanhConfigForm projectId={p.id} initial={nhanhConfig} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function ProjectsClient({
  isAdmin,
  cryptoReady,
  baseUrl,
  projects,
  adConfigs,
  nhanhConfigs,
  nhanhConfigured,
}: {
  isAdmin: boolean;
  cryptoReady: boolean;
  baseUrl: string;
  projects: ProjectRow[];
  adConfigs: Record<number, AdConfigView>;
  nhanhConfigs: Record<number, NhanhConfigView>;
  nhanhConfigured: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    startTransition(async () => {
      const res = await createProject({
        name: String(formData.get("name") ?? ""),
        slug: String(formData.get("slug") ?? ""),
      });
      if (res.ok) {
        toast.success("Đã tạo project");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div>
      <PageHeader
        icon={Webhook}
        title="Project & webhook"
        description="Mỗi job 1 project — landing bắn lead vào URL webhook tương ứng."
        actions={
          isAdmin && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus />
                  Thêm project
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle className="font-heading">Tạo project</DialogTitle>
                </DialogHeader>
                <form action={submit} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cp-name">Tên</Label>
                    <Input
                      id="cp-name"
                      name="name"
                      required
                      placeholder="HC Kids"
                      className="pointer-coarse:min-h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cp-slug">Slug (URL webhook)</Label>
                    <Input
                      id="cp-slug"
                      name="slug"
                      required
                      placeholder="hck"
                      autoCapitalize="none"
                      className="pointer-coarse:min-h-11"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={pending}
                    className="w-full pointer-coarse:min-h-11"
                  >
                    {pending && <LoaderCircle className="animate-spin" />}
                    Tạo (secret sinh tự động)
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          )
        }
        className="mb-4"
      />

      <div className="space-y-3">
        {projects.map((p) => (
          <ProjectCard
            key={p.id}
            p={p}
            baseUrl={baseUrl}
            isAdmin={isAdmin}
            cryptoReady={cryptoReady}
            adConfig={adConfigs[p.id] ?? EMPTY_AD_CONFIG}
            nhanhConfig={nhanhConfigs[p.id] ?? emptyNhanhConfig(nhanhConfigured)}
          />
        ))}
      </div>
    </div>
  );
}
