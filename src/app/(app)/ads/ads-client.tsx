"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  ChevronRight,
  CircleAlert,
  Coins,
  CreditCard,
  LoaderCircle,
  Megaphone,
  Plus,
  RefreshCw,
  Tag,
  Target,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveAdKeywords } from "@/app/(app)/projects/ad-actions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { StatTile } from "@/components/stat-tile";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const PRESETS: { value: string; label: string }[] = [
  { value: "today", label: "Hôm nay" },
  { value: "yesterday", label: "Hôm qua" },
  { value: "last_7d", label: "7 ngày qua" },
  { value: "last_14d", label: "14 ngày qua" },
  { value: "last_30d", label: "30 ngày qua" },
  { value: "this_month", label: "Tháng này" },
  { value: "last_month", label: "Tháng trước" },
  { value: "maximum", label: "Toàn thời gian" },
];

type Row = {
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  clicks: number;
  leadPixel: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
  cpl: number | null;
  cpa: number | null;
  roas: number | null;
};
type Totals = {
  spend: number;
  leadPixel: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
  cpl: number | null;
  cpa: number | null;
  roas: number | null;
  // Doanh thu card = TOÀN BỘ đơn chốt trong kỳ (theo ngày chốt). crmRevenue/crmClosed
  // (ở trên) = phần "theo dõi" → "ngoài danh sách" = full − theo dõi.
  fullRevenue: number;
  fullClosed: number;
};
type ApiResp = {
  ok: boolean;
  error?: string;
  basis?: "close" | "created";
  account?: { name: string; currency: string };
  terms?: string[];
  matchByTerm?: Record<string, number>;
  matchedCampaigns?: number;
  currencyWarning?: string | null;
  timezoneWarning?: string | null;
  rows?: Row[];
  totals?: Totals;
  cached?: boolean;
};

export function AdsClient({
  projectId,
  projectName,
  defaultCampaignIds,
}: {
  projectId: number;
  projectName: string;
  defaultCampaignIds: string;
}) {
  const [preset, setPreset] = useState("today");
  const [basis, setBasis] = useState<"close" | "created">("close");
  const [chips, setChips] = useState<string[]>(
    defaultCampaignIds.split(",").map((s) => s.trim()).filter(Boolean),
  );
  const [chipInput, setChipInput] = useState("");
  const [data, setData] = useState<ApiResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (p: string, ids: string[], b: string) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          project: String(projectId),
          preset: p,
          basis: b,
        });
        if (ids.length) qs.set("terms", ids.join(","));
        const res = await fetch(`/api/ads?${qs}`);
        const json: ApiResp = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || "Không tải được dữ liệu ads");
        setData(json);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Lỗi không xác định");
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void load(preset, chips, basis), 300);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [preset, chips, basis, load]);

  // LƯU từ khóa vào config job để F5 KHÔNG mất (chip trước đây chỉ là state → reload mất).
  // Bỏ qua lần mount đầu (chips = config đã lưu, không cần ghi lại). Debounce 600ms.
  const firstChipSync = useRef(true);
  useEffect(() => {
    if (firstChipSync.current) {
      firstChipSync.current = false;
      return;
    }
    const id = setTimeout(() => {
      void saveAdKeywords({ projectId, terms: chips.join(",") });
    }, 600);
    return () => clearTimeout(id);
  }, [chips, projectId]);

  function addChips(raw: string) {
    const toAdd = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!toAdd.length) return;
    setChips((prev) => [...new Set([...prev, ...toAdd])]);
    setChipInput("");
  }

  const currency = data?.account?.currency ?? "VND";
  const money = useMemo(() => {
    return (n: number | null | undefined) => {
      if (n === null || n === undefined) return "—";
      if (currency === "VND") return formatMoney(n);
      return `${Math.round(n).toLocaleString("vi-VN")} ${currency}`;
    };
  }, [currency]);
  const moneyCompact = useMemo(() => {
    return (n: number) =>
      currency === "VND" ? formatMoneyCompact(n) : `${Math.round(n).toLocaleString("vi-VN")} ${currency}`;
  }, [currency]);

  const t = data?.totals;
  const rows = data?.rows ?? [];
  // "Kỳ rỗng" = không tiêu đồng nào VÀ không lead nào (cả pixel lẫn CRM) VÀ không đơn.
  // Chỉ khi cả 4 cùng 0 mới thay 8 ô bằng 1 dòng — có 1 chỉ số khác 0 là vẫn hiện đủ ô.
  const emptyPeriod =
    !!t &&
    t.spend === 0 &&
    t.leadPixel === 0 &&
    t.crmLeads === 0 &&
    t.fullClosed === 0;
  const presetLabel =
    PRESETS.find((p) => p.value === preset)?.label ?? preset;

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Megaphone}
        title="Quảng cáo"
        description={
          <>
            {projectName}
            {data?.account?.name ? ` · ${data.account.name}` : ""} · đối chiếu chi
            tiêu Meta với lead/đơn thật trong CRM
          </>
        }
        actions={
          <>
            <Select
              value={basis}
              onValueChange={(v: string) => setBasis(v as "close" | "created")}
            >
              <SelectTrigger
                size="sm"
                className="w-44"
                aria-label="Mốc tính đơn chốt/doanh thu"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="close">Chốt: theo ngày chốt</SelectItem>
                <SelectItem value="created">Chốt: theo ngày lead vào</SelectItem>
              </SelectContent>
            </Select>
            <Select value={preset} onValueChange={setPreset}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESETS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              className="size-9"
              onClick={() => void load(preset, chips, basis)}
              disabled={loading}
              aria-label="Tải lại"
            >
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </Button>
          </>
        }
      />

      {data?.currencyWarning && (
        <p className="text-accent-warm border-accent-warm/30 bg-accent-warm/5 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Tài khoản dùng đơn vị {data.currencyWarning} (không phải VND) — số tiền
          hiển thị theo {data.currencyWarning}, không quy đổi.
        </p>
      )}

      {data?.timezoneWarning && (
        <p className="text-accent-warm border-accent-warm/30 bg-accent-warm/5 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Tài khoản ads ở múi giờ {data.timezoneWarning} (không phải giờ VN) — chi
          tiêu Meta và lead CRM có thể lệch ở biên ngày (nhất là “Hôm nay”).
        </p>
      )}

      {/* Theo dõi bằng TỪ KHÓA tên campaign (vd "HCMAB", "CANXI", "D3K2") — server tự
          khớp MỌI campaign có tên chứa từ khóa, kể cả camp mới cùng mẫu đặt tên. Hết
          phải dán từng campaign_id 18 số. Vẫn dán được id (toàn số) nếu muốn ghim đích. */}
      <details className="group bg-card border-border rounded-lg border px-3 py-2.5" open>
        <summary className="marker:content-none flex cursor-pointer list-none flex-wrap items-center gap-1.5 select-none">
          <ChevronRight
            className="text-muted-foreground size-3.5 shrink-0 transition-transform duration-150 group-open:rotate-90"
            aria-hidden
          />
          <span className="text-muted-foreground text-sm">Theo dõi từ khóa:</span>
          {chips.length === 0 ? (
            <span className="text-muted-foreground text-sm">
              cả tài khoản (chưa lọc)
            </span>
          ) : (
            <span className="text-foreground text-sm font-medium">
              {chips.length} từ khóa
              {data?.matchedCampaigns != null && (
                <span className="text-muted-foreground font-normal">
                  {" "}
                  → khớp {data.matchedCampaigns} campaign
                </span>
              )}
            </span>
          )}
        </summary>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {chips.map((term) => {
            const isId = /^\d{5,}$/.test(term);
            const matched = data?.matchByTerm?.[term];
            return (
              <span
                key={term}
                className={cn(
                  "inline-flex max-w-[24rem] items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs",
                  matched === 0
                    ? "bg-accent-warm/15 text-accent-warm"
                    : "bg-primary/12 text-primary",
                )}
                title={isId ? `campaign_id: ${term}` : `từ khóa: ${term}`}
              >
                <span className="truncate">{term}</span>
                <span className="shrink-0 opacity-70">
                  {isId ? "· id" : matched != null ? `· ${matched}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setChips((prev) => prev.filter((x) => x !== term))}
                  aria-label={`Bỏ ${term}`}
                  className="hover:bg-foreground/10 ml-0.5 shrink-0 rounded-full p-0.5 transition-colors"
                >
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
        </div>

        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addChips(chipInput);
          }}
        >
          <Input
            value={chipInput}
            onChange={(e) => setChipInput(e.target.value)}
            placeholder="Từ khóa tên campaign (vd CANXI) hoặc campaign_id — Enter/phẩy để thêm"
            className="h-9 pointer-coarse:min-h-11"
            autoCapitalize="none"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!chipInput.trim()}>
            <Plus /> Thêm
          </Button>
          {chips.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setChips([])}>
              Xóa lọc
            </Button>
          )}
        </form>
        <p className="text-muted-foreground mt-2 text-xs">
          Chip <span className="text-accent-warm">cam</span> = từ khóa chưa khớp campaign
          nào trong kỳ. Số sau từ khóa = số campaign khớp tên.
        </p>
      </details>

      {error && (
        <p className="text-destructive flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {/* Kỳ không có chi tiêu lẫn lead: 8 ô toàn số 0 / dấu "—" là 8 ô rác, đọc mất công
          mà không nói được gì. Thay bằng MỘT dòng nói thẳng "chưa có dữ liệu". */}
      {t && emptyPeriod && (
        <div className="border-border/70 bg-card/50 text-muted-foreground flex items-center gap-2.5 rounded-lg border border-dashed px-4 py-5 text-sm">
          <Megaphone className="size-4 shrink-0 opacity-60" aria-hidden />
          <span>
            Kỳ <b className="text-foreground">{presetLabel}</b> chưa có chi tiêu lẫn
            lead nào. Chọn kỳ dài hơn ở góc phải để xem số.
          </span>
        </div>
      )}

      {/* Card tổng */}
      {t && !emptyPeriod && (
        <div className="hc-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile icon={CreditCard} label="Chi tiêu" value={moneyCompact(t.spend)} />
          <StatTile icon={Target} tone="muted" label="Lead pixel (Meta)" value={String(t.leadPixel)} />
          <StatTile icon={Users} label="Lead thật (CRM)" value={String(t.crmLeads)} />
          <StatTile icon={BadgeCheck} tone="green" label="Đơn chốt (CRM)" value={String(t.crmClosed)} />
          <StatTile icon={Tag} label="CPL thật" value={money(t.cpl)} />
          <StatTile icon={Coins} tone="amber" accent label="CPA thật" value={money(t.cpa)} />
          <StatTile
            icon={TrendingUp}
            tone="amber"
            accent
            label="ROAS thật"
            value={t.roas != null ? `${t.roas.toFixed(2)}x` : "—"}
          />
          <StatTile
            icon={Wallet}
            tone="amber"
            accent
            label={
              data?.basis === "created" ? "Doanh thu (lead kỳ)" : "Doanh thu chốt kỳ"
            }
            value={moneyCompact(t.fullRevenue)}
            sub={`${t.fullClosed} đơn${
              t.fullClosed > t.crmClosed || t.fullRevenue !== t.crmRevenue
                ? ` · ngoài dõi ${moneyCompact(t.fullRevenue - t.crmRevenue)}`
                : ""
            }`}
          />
        </div>
      )}
      {t && !emptyPeriod && (
        <p className="text-muted-foreground text-xs leading-relaxed">
          {data?.basis === "created" ? (
            <>
              <span className="font-medium">Đơn chốt · CPA · ROAS · Doanh thu</span>{" "}
              tính theo <span className="font-medium">ngày LEAD VÀO</span> (ROI thuần:
              lead ads sinh trong kỳ đã chốt bao nhiêu — có thể chốt ở ngày sau).
            </>
          ) : (
            <>
              <span className="font-medium">Đơn chốt · CPA · ROAS · Doanh thu</span>{" "}
              tính theo <span className="font-medium">ngày CHỐT</span> (khớp Báo cáo
              tháng &amp; Dashboard — hôm nay tiêu ads rồi CHỐT ra bao nhiêu đơn/tiền
              trong ngày, kể cả lead cũ).
            </>
          )}{" "}
          <span className="font-medium">Lead thật · CPL</span> luôn theo{" "}
          <span className="font-medium">ngày lead vào</span>. Chỉ số CRM tính{" "}
          {chips.length > 0
            ? `trên ${chips.length} campaign đang theo dõi`
            : "trên toàn bộ campaign"}
          ; riêng card Doanh thu gồm TOÀN BỘ đơn (cả ngoài danh sách theo dõi).
        </p>
      )}

      {/* Mobile: card dọc — không cuộn ngang */}
      <ul className="space-y-2 md:hidden">
        {loading && rows.length === 0 && (
          <li className="text-muted-foreground flex h-24 items-center justify-center rounded-lg border border-dashed">
            <LoaderCircle className="size-5 animate-spin" />
          </li>
        )}
        {!loading && rows.length === 0 && !error && (
          <li className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
            Không có dữ liệu trong khoảng này.
          </li>
        )}
        {rows.map((r) => (
          <li key={r.campaignId} className="border-border rounded-lg border p-3">
            <div className="min-w-0">
              <div className="truncate font-medium">
                {r.campaignName || "(không tên)"}
              </div>
              <div className="text-muted-foreground truncate font-mono text-xs">
                {r.campaignId}
              </div>
            </div>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {[
                ["Chi tiêu", r.spend > 0 ? money(r.spend) : "—", ""],
                ["Lead pixel", r.leadPixel, "text-muted-foreground"],
                ["Lead thật", r.crmLeads, "font-medium"],
                ["Chốt", r.crmClosed, "text-status-chot"],
                ["CPL thật", money(r.cpl), ""],
                ["CPA thật", money(r.cpa), "text-accent-warm font-medium"],
                ["ROAS", r.roas != null ? `${r.roas.toFixed(2)}x` : "—", ""],
              ].map(([label, val, cls]) => (
                <div key={label as string} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className={`tabular-nums ${cls}`}>{val}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      {/* Desktop: bảng */}
      <div className="border-border hidden overflow-x-auto rounded-lg border md:block">
        <Table className="min-w-[880px]">
          <TableHeader>
            <TableRow>
              <TableHead>Campaign</TableHead>
              <TableHead className="text-right">Chi tiêu</TableHead>
              <TableHead className="text-right">Lead pixel</TableHead>
              <TableHead className="text-right">Lead thật</TableHead>
              <TableHead className="text-right">Chốt</TableHead>
              <TableHead className="text-right">CPL thật</TableHead>
              <TableHead className="text-right">CPA thật</TableHead>
              <TableHead className="text-right">ROAS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
                  <LoaderCircle className="mx-auto size-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!loading && rows.length === 0 && !error && (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
                  Không có dữ liệu trong khoảng này.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.campaignId}>
                <TableCell className="max-w-[220px]">
                  <div className="truncate font-medium">
                    {r.campaignName || "(không tên)"}
                  </div>
                  <div className="text-muted-foreground truncate font-mono text-xs">
                    {r.campaignId}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.spend > 0 ? (
                    money(r.spend)
                  ) : (
                    <span className="text-muted-foreground/60">Chưa có chi phí</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground text-right tabular-nums">
                  {r.leadPixel}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {r.crmLeads}
                </TableCell>
                <TableCell className="text-status-chot text-right tabular-nums">
                  {r.crmClosed}
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(r.cpl)}</TableCell>
                <TableCell className="text-accent-warm text-right font-medium tabular-nums">
                  {money(r.cpa)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.roas != null ? `${r.roas.toFixed(2)}x` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-muted-foreground text-xs">
        Lead pixel = Meta báo · Lead thật/Chốt/Doanh thu = từ DB CRM
        (source_meta.campaign_id) · CPL/CPA/ROAS tính trên số CRM thật · cache 60s.
      </p>
    </div>
  );
}
