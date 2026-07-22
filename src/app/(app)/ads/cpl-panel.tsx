"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CircleAlert,
  Gauge,
  LoaderCircle,
  Minus,
  Power,
  ShieldCheck,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateField } from "@/components/date-field";
import { formatMoney, vnDateString } from "@/lib/format";

// PHẦN 2 (CHỈ ĐỌC): panel tối ưu CPL. Đọc /api/ads/insights-debug (đã chấm điểm mỗi ad),
// hiện bảng nhãn màu + số + lý do + nút hành động. Nút GHI (Tắt/Giảm/Scale) hiện nhưng
// KHÓA tới khi PHẦN 3 duyệt + token có ads_management (kiểm bằng nút "Kiểm quyền token").

type AdLabel = "scale" | "hold" | "cut" | "insufficient";
type Ad = {
  adId: string;
  adName: string;
  adsetId: string;
  campaignName: string;
  spend: number;
  linkClicks: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
  cvrLanding: number | null;
  cpl: number | null;
  roas: number | null;
  status?: string; // ACTIVE | PAUSED | ... (để hiện nút Tắt vs Bật)
  label: AdLabel;
  reason: string;
  diagnosis?: { layer: "PIXEL" | "CONTENT" | "TARGET" | "LANDING"; note: string }[];
};
type Resp = {
  ok: boolean;
  error?: string;
  account?: { name: string; currency: string; timezone: string };
  benchmarks?: { medCvr: number; medRoas: number; medSpend: number };
  perAd?: Ad[];
  myCampaigns?: { id: string; name: string }[];
};
type Perms = {
  ok: boolean;
  canWrite?: boolean;
  ads_management?: boolean;
  ads_read?: boolean;
  canManageAccount?: boolean;
  accountRole?: string[];
  note?: string;
  error?: string;
};

const LAYER_COLOR: Record<string, string> = {
  PIXEL: "bg-status-bo/15 text-status-bo",
  TARGET: "bg-accent-warm/15 text-accent-warm",
  CONTENT: "bg-status-hen-lai/15 text-status-hen-lai",
  LANDING: "bg-primary/15 text-primary",
};

const LABEL_META: Record<
  AdLabel,
  { dot: string; text: string; label: string; order: number }
> = {
  cut: { dot: "bg-status-bo", text: "text-status-bo", label: "🔴 Giảm/Tắt", order: 0 },
  scale: { dot: "bg-status-chot", text: "text-status-chot", label: "🟢 Scale", order: 1 },
  hold: { dot: "bg-status-hen-lai", text: "text-status-hen-lai", label: "🟡 Giữ", order: 2 },
  insufficient: {
    dot: "bg-muted-foreground/40",
    text: "text-muted-foreground",
    label: "⚪ Chưa đủ data",
    order: 3,
  },
};

const pct = (v: number | null) => (v == null ? "—" : (v * 100).toFixed(1) + "%");
const x = (v: number | null) => (v == null ? "—" : v.toFixed(1) + "×");

export function CplPanel({ projectId }: { projectId: number }) {
  const [since, setSince] = useState("2026-07-21");
  const [until, setUntil] = useState(vnDateString());
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(false);
  const [perms, setPerms] = useState<Perms | null>(null);
  const [permLoading, setPermLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(
        `/api/ads/insights-debug?project=${projectId}&since=${since}&until=${until}`,
      );
      setData(await r.json());
    } catch (e) {
      setData({ ok: false, error: String(e) });
    } finally {
      setLoading(false);
    }
  }, [projectId, since, until]);

  useEffect(() => {
    load();
  }, [load]);

  async function checkPerms() {
    setPermLoading(true);
    try {
      const r = await fetch(
        `/api/ads/insights-debug?project=${projectId}&checkPerms=1`,
      );
      setPerms(await r.json());
    } catch (e) {
      setPerms({ ok: false, error: String(e) });
    } finally {
      setPermLoading(false);
    }
  }

  // PHẦN 3 (ghi Meta): xác nhận 2 bước — bấm nút mở dialog, xác nhận mới gọi /api/ads/action.
  const [confirmTarget, setConfirmTarget] = useState<{
    ad: Ad;
    action: "pause" | "activate" | "scale";
    factor?: number;
    verb: string;
  } | null>(null);
  const [acting, setActing] = useState(false);

  async function doAction() {
    if (!confirmTarget) return;
    const { ad, action, factor } = confirmTarget;
    setActing(true);
    try {
      const res = await fetch("/api/ads/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, adId: ad.adId, action, factor }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.ok) {
        toast.success(
          `${confirmTarget.verb} OK: ${d.adName || ad.adId} (${d.before} → ${d.after})`,
        );
        setConfirmTarget(null);
        load();
      } else {
        toast.error(`Thất bại: ${d?.error ?? res.status}`);
      }
    } catch (e) {
      toast.error(`Lỗi: ${String(e)}`);
    } finally {
      setActing(false);
    }
  }

  const canWrite = perms?.canWrite === true; // PHẦN 3 mở khi token có ads_management + duyệt
  const ads = (data?.perAd ?? [])
    .slice()
    .sort(
      (a, b) =>
        LABEL_META[a.label].order - LABEL_META[b.label].order || b.spend - a.spend,
    );

  return (
    <section className="border-border bg-card space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading flex items-center gap-2 text-base font-semibold">
          <Gauge className="text-primary size-4" aria-hidden />
          Tối ưu CPL — chấm điểm ad
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <DateField value={since} onChange={setSince} className="w-[140px]" />
          <span className="text-muted-foreground text-xs">→</span>
          <DateField value={until} onChange={setUntil} className="w-[140px]" />
          <Button size="sm" onClick={load} disabled={loading}>
            {loading && <LoaderCircle className="animate-spin" />}
            Xem
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={checkPerms}
            disabled={permLoading}
            title="Kiểm token ads có quyền ads_management (bật/tắt ad) chưa"
          >
            {permLoading ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />}
            Kiểm quyền token
          </Button>
        </div>
      </div>

      {/* Trạng thái quyền ghi — quyết định PHẦN 3 mở được chưa */}
      {perms && (
        <p
          className={
            "flex items-start gap-1.5 rounded-md border px-3 py-2 text-xs " +
            (canWrite
              ? "border-status-chot/30 bg-status-chot/8 text-status-chot"
              : "border-accent-warm/40 bg-accent-warm/10 text-accent-warm")
          }
        >
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{perms.note ?? perms.error ?? "?"}</span>
        </p>
      )}

      {data && !data.ok && (
        <p className="text-destructive flex items-center gap-1.5 text-sm">
          <CircleAlert className="size-4" /> {data.error ?? "Lỗi tải dữ liệu"}
        </p>
      )}

      {data?.ok && data.benchmarks && (
        <p className="text-muted-foreground text-xs">
          Ngưỡng (trung vị account): CVR {pct(data.benchmarks.medCvr)} · ROAS{" "}
          {x(data.benchmarks.medRoas)} · spend {formatMoney(data.benchmarks.medSpend)}.
          {" "}Con 🔴 nổi đầu bảng. {data.myCampaigns?.length ?? 0} camp của shop.
        </p>
      )}

      {data?.ok && ads.length > 0 && (
        <div className="border-border overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="px-2 py-2 text-left">Nhãn</th>
                <th className="px-2 py-2 text-left">Ad</th>
                <th className="px-2 py-2 text-right">Spend</th>
                <th className="px-2 py-2 text-right">Lead</th>
                <th className="px-2 py-2 text-right">CVR</th>
                <th className="px-2 py-2 text-right">CPL</th>
                <th className="px-2 py-2 text-right">ROAS</th>
                <th className="px-2 py-2 text-left">Lý do</th>
                <th className="px-2 py-2 text-center">Hành động</th>
              </tr>
            </thead>
            <tbody>
              {ads.map((a) => {
                const m = LABEL_META[a.label];
                return (
                  <tr key={a.adId} className="border-border/60 border-t">
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className={"inline-flex items-center gap-1.5 font-medium " + m.text}>
                        <span className={"size-2 rounded-full " + m.dot} aria-hidden />
                        {m.label}
                      </span>
                    </td>
                    <td className="max-w-[220px] px-2 py-2">
                      <div className="truncate font-medium">{a.adName || a.adId}</div>
                      <div className="text-muted-foreground truncate text-xs">
                        {a.campaignName}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatMoney(a.spend)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{a.crmLeads}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{pct(a.cvrLanding)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {a.cpl == null ? "—" : formatMoney(a.cpl)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{x(a.roas)}</td>
                    <td className="text-muted-foreground max-w-[340px] px-2 py-2 text-xs">
                      {a.reason}
                      {a.diagnosis && a.diagnosis.length > 0 && (
                        <div className="mt-1 space-y-1">
                          {a.diagnosis.map((d, i) => (
                            <div key={i} className="flex items-start gap-1">
                              <span
                                className={
                                  "shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold " +
                                  (LAYER_COLOR[d.layer] ?? "bg-muted")
                                }
                              >
                                {d.layer}
                              </span>
                              <span className="text-foreground/75">{d.note}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={!canWrite}
                          onClick={() =>
                            setConfirmTarget(
                              a.status === "PAUSED"
                                ? { ad: a, action: "activate", verb: "Bật lại ad" }
                                : { ad: a, action: "pause", verb: "Tắt ad" },
                            )
                          }
                          title={canWrite ? "Bật/tắt ad này" : "Chờ token ads_management"}
                        >
                          <Power className="size-3" />
                          {a.status === "PAUSED" ? "Bật" : "Tắt"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={!canWrite}
                          onClick={() =>
                            setConfirmTarget({ ad: a, action: "scale", factor: 0.5, verb: "Giảm 50% ngân sách" })
                          }
                          title={canWrite ? "Giảm 50% daily_budget adset" : "Chờ token"}
                        >
                          <Minus className="size-3" /> −50%
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={!canWrite}
                          onClick={() =>
                            setConfirmTarget({ ad: a, action: "scale", factor: 1.5, verb: "Scale +50% ngân sách" })
                          }
                          title={canWrite ? "Tăng 50% daily_budget (trần +100%/lần)" : "Chờ token"}
                        >
                          <TrendingUp className="size-3" /> Scale
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-muted-foreground text-xs">
        {canWrite ? (
          <>
            Token <b>ads_management</b> OK — nút đã mở. Mỗi thao tác: xác nhận 2 bước +
            ghi audit, <b>từng ad một</b> (không hàng loạt). Scale trần +100%/lần.
          </>
        ) : (
          <>
            Nút Tắt / −50% / Scale còn <b>KHÓA</b> — bấm “Kiểm quyền token”; chỉ mở khi
            token có <b>ads_management</b>. Xác nhận 2 bước + audit, từng ad một.
          </>
        )}
      </p>

      {/* Xác nhận 2 bước — bấm nút mở dialog, xác nhận mới gọi Meta */}
      <Dialog
        open={!!confirmTarget}
        onOpenChange={(o: boolean) => !o && setConfirmTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <TriangleAlert className="text-accent-warm size-5" aria-hidden />
              Xác nhận: {confirmTarget?.verb}?
            </DialogTitle>
            <DialogDescription>
              Ghi lên Meta (từng ad 1) — có lưu audit. Kiểm kỹ số trước khi xác nhận.
            </DialogDescription>
          </DialogHeader>
          {confirmTarget && (
            <div className="border-border space-y-1 rounded-md border p-3 text-sm">
              <div className="font-medium">
                {confirmTarget.ad.adName || confirmTarget.ad.adId}
              </div>
              <div className="text-muted-foreground text-xs">
                {confirmTarget.ad.campaignName}
              </div>
              <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-xs">
                <span>spend {formatMoney(confirmTarget.ad.spend)}</span>
                <span>CVR {pct(confirmTarget.ad.cvrLanding)}</span>
                <span>
                  CPL{" "}
                  {confirmTarget.ad.cpl == null
                    ? "—"
                    : formatMoney(confirmTarget.ad.cpl)}
                </span>
                <span>ROAS {x(confirmTarget.ad.roas)}</span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={acting}
            >
              Hủy
            </Button>
            <Button onClick={doAction} disabled={acting}>
              {acting && <LoaderCircle className="animate-spin" />}
              Xác nhận {confirmTarget?.verb}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
