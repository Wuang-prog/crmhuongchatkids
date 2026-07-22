"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  LoaderCircle,
  Megaphone,
  PlugZap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import { revealAdToken, saveAdConfig, testAdConnection } from "./ad-actions";

export type AdConfigView = {
  fbAdAccountId: string;
  hasToken: boolean;
  tokenMasked: string;
  campaignIds: string;
  enabled: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestNote: string | null;
  // Purchase CAPI
  fbPixelId: string;
  hasCapiToken: boolean;
  capiTokenMasked: string;
  capiEnabled: boolean;
  capiTestEventCode: string;
};

export function AdConfigForm({
  projectId,
  cryptoReady,
  initial,
}: {
  projectId: number;
  cryptoReady: boolean;
  initial: AdConfigView;
}) {
  const router = useRouter();
  const [acct, setAcct] = useState(initial.fbAdAccountId);
  const [token, setToken] = useState(""); // rỗng = giữ token cũ
  const [showToken, setShowToken] = useState(false);
  const [campaigns, setCampaigns] = useState(initial.campaignIds);
  const [enabled, setEnabled] = useState(initial.enabled);
  // CAPI
  const [pixel, setPixel] = useState(initial.fbPixelId);
  const [capiToken, setCapiToken] = useState("");
  const [showCapiToken, setShowCapiToken] = useState(false);
  const [capiEnabled, setCapiEnabled] = useState(initial.capiEnabled);
  const [testCode, setTestCode] = useState(initial.capiTestEventCode);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();

  function save() {
    startSave(async () => {
      const res = await saveAdConfig({
        projectId,
        fbAdAccountId: acct,
        token,
        campaignIds: campaigns,
        enabled,
        fbPixelId: pixel,
        capiToken,
        capiEnabled,
        capiTestEventCode: testCode,
      });
      if (res.ok) {
        toast.success("Đã lưu cấu hình ads");
        setToken("");
        setShowToken(false);
        setCapiToken("");
        setShowCapiToken(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  async function revealCapi() {
    if (showCapiToken) {
      setShowCapiToken(false);
      return;
    }
    if (capiToken) {
      setShowCapiToken(true);
      return;
    }
    if (initial.hasCapiToken) {
      const res = await revealAdToken({ projectId, which: "capi" });
      if (res.ok) {
        setCapiToken(res.token);
        setShowCapiToken(true);
      } else {
        toast.error(res.error);
      }
    }
  }

  function test() {
    startTest(async () => {
      const res = await testAdConnection({ projectId });
      if (res.ok) toast.success(`Kết nối OK · ${res.name} (${res.currency})`);
      else toast.error(res.error);
      router.refresh();
    });
  }

  async function reveal() {
    if (showToken) {
      setShowToken(false);
      return;
    }
    if (token) {
      setShowToken(true);
      return;
    }
    // Field trống + đã có token lưu -> lấy token thô về hiển thị
    if (initial.hasToken) {
      const res = await revealAdToken({ projectId });
      if (res.ok) {
        setToken(res.token);
        setShowToken(true);
      } else {
        toast.error(res.error);
      }
    }
  }

  return (
    <details className="border-border rounded-lg border">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
        <Megaphone className="text-muted-foreground size-4" aria-hidden />
        Ads Meta
        {initial.enabled ? (
          <span className="bg-status-chot/10 text-status-chot rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
            Bật
          </span>
        ) : (
          <span className="text-muted-foreground bg-muted rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
            Tắt
          </span>
        )}
        {initial.lastTestAt && (
          <span
            className={
              "ml-auto flex items-center gap-1 text-xs " +
              (initial.lastTestOk ? "text-status-chot" : "text-destructive")
            }
          >
            {initial.lastTestOk ? (
              <CircleCheck className="size-3.5" aria-hidden />
            ) : (
              <CircleAlert className="size-3.5" aria-hidden />
            )}
            {initial.lastTestOk ? "Kết nối OK" : "Lỗi"}
          </span>
        )}
      </summary>

      <div className="space-y-3 px-3 pt-1 pb-3">
        {!cryptoReady && (
          <p className="text-destructive flex items-start gap-1.5 text-xs">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Server chưa cấu hình <code className="font-mono">ADS_TOKEN_SECRET</code> —
            chưa lưu/mã hóa token được (xem docs).
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`acct-${projectId}`}>Ad Account ID</Label>
          <Input
            id={`acct-${projectId}`}
            value={acct}
            onChange={(e) => setAcct(e.target.value)}
            placeholder="act_1234567890 hoặc 1234567890"
            autoCapitalize="none"
            className="pointer-coarse:min-h-11"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`tok-${projectId}`}>
            System User Token (quyền ads_read)
          </Label>
          <div className="flex items-center gap-1">
            <Input
              id={`tok-${projectId}`}
              type={showToken ? "text" : "password"}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={
                initial.hasToken
                  ? `${initial.tokenMasked} · để trống nếu giữ`
                  : "Dán token chỉ-đọc"
              }
              autoComplete="off"
              className="pointer-coarse:min-h-11"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 pointer-coarse:size-11"
              aria-label={showToken ? "Ẩn token" : "Hiện token"}
              onClick={reveal}
            >
              {showToken ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            Token lưu mã hóa (AES-256-GCM), chỉ admin xem được.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`camp-${projectId}`}>
            Từ khóa / campaign theo dõi (tùy chọn, cách nhau dấu phẩy)
          </Label>
          <Input
            id={`camp-${projectId}`}
            value={campaigns}
            onChange={(e) => setCampaigns(e.target.value)}
            placeholder="CANXI, D3K2 (từ khóa tên) hoặc 120xxx (id) — trống = cả tài khoản"
            autoCapitalize="none"
            className="pointer-coarse:min-h-11"
          />
          <p className="text-muted-foreground text-xs">
            Từ khóa tự khớp mọi campaign có tên chứa từ đó (kể cả camp mới cùng mẫu tên).
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Bật ads" />
          Bật trang Quảng cáo cho project này
        </label>

        {/* ---- Purchase CAPI ---- */}
        <div className="border-border mt-1 space-y-3 border-t pt-3">
          <p className="text-muted-foreground font-mono text-[10px] tracking-[0.06em] uppercase">
            Purchase CAPI (bắn khi chốt)
          </p>
          <div className="space-y-1.5">
            <Label htmlFor={`pixel-${projectId}`}>Pixel ID</Label>
            <Input
              id={`pixel-${projectId}`}
              value={pixel}
              onChange={(e) => setPixel(e.target.value)}
              placeholder="1234567890 (khác với Ad Account ID)"
              autoCapitalize="none"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`capitok-${projectId}`}>Conversions API Token</Label>
            <div className="flex items-center gap-1">
              <Input
                id={`capitok-${projectId}`}
                type={showCapiToken ? "text" : "password"}
                value={capiToken}
                onChange={(e) => setCapiToken(e.target.value)}
                placeholder={
                  initial.hasCapiToken
                    ? `${initial.capiTokenMasked} · để trống nếu giữ`
                    : "Token CAPI (khác token ads_read)"
                }
                autoComplete="off"
                className="pointer-coarse:min-h-11"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 shrink-0 pointer-coarse:size-11"
                aria-label={showCapiToken ? "Ẩn token CAPI" : "Hiện token CAPI"}
                onClick={revealCapi}
              >
                {showCapiToken ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`testcode-${projectId}`}>
              Test Event Code (nhập khi test → event vào Test Events; xóa = bật thật)
            </Label>
            <Input
              id={`testcode-${projectId}`}
              value={testCode}
              onChange={(e) => setTestCode(e.target.value)}
              placeholder="TEST12345 — để trống = tính thật"
              autoCapitalize="none"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={capiEnabled}
              onCheckedChange={setCapiEnabled}
              aria-label="Bật CAPI"
            />
            Bật bắn Purchase CAPI khi chốt
          </label>
        </div>

        {initial.lastTestAt && (
          <p className="text-muted-foreground text-xs">
            Test gần nhất: {formatDateTime(initial.lastTestAt)}
            {initial.lastTestNote && ` · ${initial.lastTestNote}`}
          </p>
        )}

        <div className="flex gap-2">
          <Button
            onClick={save}
            disabled={saving}
            size="sm"
            className="pointer-coarse:min-h-11"
          >
            {saving && <LoaderCircle className="animate-spin" />}
            Lưu
          </Button>
          <Button
            onClick={test}
            disabled={testing || !initial.hasToken}
            variant="outline"
            size="sm"
            className="pointer-coarse:min-h-11"
          >
            {testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}
            Test kết nối
          </Button>
        </div>
      </div>
    </details>
  );
}
