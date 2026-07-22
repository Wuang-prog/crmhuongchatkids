"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, LoaderCircle, Play, Minus, Power, PlayCircle, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatMoney } from "@/lib/format";

// GĐ1 SHADOW: hiện MỌI quyết định agent ĐỊNH làm (chưa ghi Meta). Nút "Chạy ngay" để
// admin kích 1 lượt xem ngay (ngoài cron */30'). Nhãn SHADOW rõ = chưa đụng Meta.
type Decision = {
  id: number;
  adName: string | null;
  campaignName: string | null;
  action: string;
  reason: string;
  layers: { layer: string; note: string }[] | null;
  metrics: Record<string, number | string | null> | null;
  llmSuggestion: string | null;
  shadow: boolean;
  executed: boolean;
  createdAt: string;
};
type Config = {
  enabled: boolean;
  shadow: boolean;
  scalePct: number;
  scaleCooldownHours: number;
  minClicks: number;
  minLeads: number;
  dailySpendCap: number | null;
  prefixes: string;
  roasTarget: number;
  roasFloor: number;
  cplTarget: number;
  minAgeHours: number;
} | null;

const LAYER_COLOR: Record<string, string> = {
  PIXEL: "bg-status-bo/15 text-status-bo",
  TARGET: "bg-accent-warm/15 text-accent-warm",
  CONTENT: "bg-status-hen-lai/15 text-status-hen-lai",
  LANDING: "bg-primary/15 text-primary",
};

export function AgentPanel({
  decisions,
  config,
}: {
  decisions: Decision[];
  config: Config;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);

  async function runNow() {
    setRunning(true);
    try {
      const r = await fetch("/api/ads/agent/run");
      const d = await r.json();
      if (d.ok) {
        const llm = d.llmEnabled
          ? ` · LLM soạn ${d.llmDrafted} đề xuất`
          : " · LLM tắt (thiếu GROQ_API_KEY)";
        const meta = d.shadow
          ? " · SHADOW (chưa ghi Meta)"
          : ` · GĐ2 GHI META: ${d.executed ?? 0} thao tác`;
        toast.success(
          `Agent chạy: ${d.logged} quyết định (${d.summary.pause} tắt · ${d.summary.scale} scale · ${d.summary.activate ?? 0} bật)${meta}${llm}`,
        );
        router.refresh();
      } else {
        toast.error(`Lỗi: ${d.error ?? "?"}`);
      }
    } catch (e) {
      toast.error(`Lỗi: ${String(e)}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="border-border bg-card space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading flex items-center gap-2 text-base font-semibold">
          <Bot className="text-primary size-4" aria-hidden />
          Agent — quyết định
          {config &&
            (config.shadow ? (
              <span className="bg-accent-warm/15 text-accent-warm rounded px-1.5 py-0.5 text-[11px] font-medium">
                SHADOW · chưa ghi Meta
              </span>
            ) : (
              <span className="bg-status-chot/15 text-status-chot rounded px-1.5 py-0.5 text-[11px] font-medium">
                GĐ2 · GHI META THẬT
              </span>
            ))}
        </h2>
        <Button size="sm" onClick={runNow} disabled={running}>
          {running ? <LoaderCircle className="animate-spin" /> : <Play />}
          Chạy ngay
        </Button>
      </div>

      {config && (
        <p className="text-muted-foreground text-xs">
          Đo <b>toàn đời camp</b> (lifetime). Scale +{config.scalePct}% khi ROAS &gt;{" "}
          {config.roasTarget} &amp; CPL &lt; {formatMoney(config.cplTarget)} · pause khi 🔴 hoặc ROAS &lt;{" "}
          {config.roasFloor} &amp; CPL cao · bật lại ad PAUSED đạt ngưỡng · chặn ad &lt;{config.minAgeHours}h ·
          cooldown {config.scaleCooldownHours}h · đủ-data ≥{config.minClicks} click &amp; ≥{config.minLeads} lead ·
          trần/ngày {config.dailySpendCap != null ? formatMoney(config.dailySpendCap) : "chưa set"} · prefix{" "}
          {config.prefixes}. Quyết bằng RULE SỐ; LLM chỉ soạn đề xuất fix (chủ set tay).
        </p>
      )}

      {decisions.length === 0 ? (
        <p className="text-muted-foreground py-3 text-center text-sm">
          Chưa có quyết định nào. Bấm “Chạy ngay” hoặc chờ cron chạy lượt đầu.
        </p>
      ) : (
        <div className="border-border overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="px-2 py-2 text-left">Lúc</th>
                <th className="px-2 py-2 text-left">Hành động</th>
                <th className="px-2 py-2 text-left">Ad</th>
                <th className="px-2 py-2 text-right">Spend</th>
                <th className="px-2 py-2 text-left">Lý do (rule số) + tầng lỗi</th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((d) => (
                <tr key={d.id} className="border-border/60 border-t align-top">
                  <td className="text-muted-foreground px-2 py-2 text-xs whitespace-nowrap">
                    {formatDateTime(d.createdAt)}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {d.action === "pause" ? (
                      <span className="text-status-bo inline-flex items-center gap-1 font-medium">
                        <Power className="size-3" /> Tắt
                      </span>
                    ) : d.action === "scale" ? (
                      <span className="text-status-chot inline-flex items-center gap-1 font-medium">
                        <TrendingUp className="size-3" /> Scale +{Number(d.metrics?.scalePct) || 30}%
                      </span>
                    ) : d.action === "activate" ? (
                      <span className="text-status-chot inline-flex items-center gap-1 font-medium">
                        <PlayCircle className="size-3" /> Bật lại
                      </span>
                    ) : d.action === "reduce" ? (
                      <span className="text-accent-warm inline-flex items-center gap-1 font-medium">
                        <Minus className="size-3" /> Giảm
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{d.action}</span>
                    )}
                    {d.executed ? (
                      <span className="ml-1 text-[10px] text-status-chot">✓ đã ghi</span>
                    ) : (
                      <span className="text-muted-foreground/60 ml-1 text-[10px]">shadow</span>
                    )}
                  </td>
                  <td className="max-w-[200px] px-2 py-2">
                    <div className="truncate font-medium">{d.adName || "—"}</div>
                    <div className="text-muted-foreground truncate text-xs">
                      {d.campaignName}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatMoney(Number(d.metrics?.spend) || 0)}
                  </td>
                  <td className="text-muted-foreground max-w-[360px] px-2 py-2 text-xs">
                    {d.reason}
                    {d.metrics?.since && (
                      <span className="text-muted-foreground/70 ml-1">
                        (đo từ {String(d.metrics.since)})
                      </span>
                    )}
                    {d.layers && d.layers.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {d.layers.map((l, i) => (
                          <span
                            key={i}
                            className={
                              "rounded px-1 py-0.5 text-[10px] font-semibold " +
                              (LAYER_COLOR[l.layer] ?? "bg-muted")
                            }
                          >
                            {l.layer}
                          </span>
                        ))}
                      </div>
                    )}
                    {d.llmSuggestion && (
                      <div className="border-primary/40 bg-primary/5 mt-1.5 rounded border-l-2 py-1 pr-1 pl-2">
                        <div className="text-primary/80 mb-0.5 text-[10px] font-semibold tracking-wide">
                          ĐỀ XUẤT FIX (LLM · chủ set tay)
                        </div>
                        <div className="text-foreground/80 whitespace-pre-line text-[11px] leading-snug">
                          {d.llmSuggestion}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
