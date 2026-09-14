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
import {
  CPL_MUC_TIEU,
  CPL_NGUONG_DO,
  MAU_NHO_TOI_THIEU,
  mucCpl,
} from "@/lib/ads-metrics";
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
// Dòng cấp AD / ADSET — cùng bộ chỉ số, khác khóa gộp.
type AdRow = {
  adId: string;
  adName: string;
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
  spend: number;
  leadPixel: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
  cpl: number | null;
  cpa: number | null;
  tiLeChot: number | null;
  roas: number | null;
  mauNho: boolean;
};
type AdsetRow = Omit<AdRow, "adId" | "adName">;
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
  adsets?: AdsetRow[];
  ads?: AdRow[];
  adsError?: string | null;
  totals?: Totals;
  cached?: boolean;
};

// Một dòng của bảng ad/adset sau khi chuẩn hóa (2 bảng dùng CHUNG 1 component).
type CapRow = {
  key: string;
  ten: string;
  phu: string;
  spend: number;
  leadPixel: number;
  crmLeads: number;
  crmClosed: number;
  crmRevenue: number;
  cpl: number | null;
  cpa: number | null;
  tiLeChot: number | null;
  roas: number | null;
  mauNho: boolean;
};

/** Màu theo ngưỡng CPL (ngưỡng mục tiêu đặt tại `src/lib/ads-metrics.ts`). */
const MAU_CPL: Record<string, string> = {
  xanh: "text-status-chot",
  vang: "text-accent-warm",
  do: "text-destructive",
};

function ChiPhiMoiLead({
  cpl,
  money,
}: {
  cpl: number | null;
  money: (n: number | null) => string;
}) {
  const muc = mucCpl(cpl);
  return (
    <span
      className={cn("font-medium tabular-nums", muc ? MAU_CPL[muc] : "")}
      title={
        muc === "xanh"
          ? `Đạt mục tiêu (≤ ${formatMoneyCompact(CPL_MUC_TIEU)})`
          : muc === "vang"
            ? `Trên mục tiêu (${formatMoneyCompact(CPL_MUC_TIEU)}–${formatMoneyCompact(CPL_NGUONG_DO)})`
            : muc === "do"
              ? `Quá đắt (> ${formatMoneyCompact(CPL_NGUONG_DO)})`
              : undefined
      }
    >
      {money(cpl)}
    </span>
  );
}

/**
 * Bảng cấp ad/adset — thu gọn được, sắp sẵn theo CPL tăng dần (rẻ nhất lên đầu).
 * Cột trái là 3 cột quyết định (Tên · CPL · Tỉ lệ chốt) để mobile cuộn ngang vẫn
 * đọc được ngay; toàn bảng nằm trong khung `overflow-x-auto` riêng, không phá layout.
 */
function BangCap({
  tieuDe,
  moTa,
  nhan,
  rows,
  money,
  moneyCompact,
  loading,
  loi,
  mo,
}: {
  tieuDe: string;
  moTa: string;
  nhan: string;
  rows: CapRow[];
  money: (n: number | null) => string;
  moneyCompact: (n: number) => string;
  loading: boolean;
  loi?: string | null;
  mo?: boolean;
}) {
  const soMauNho = rows.filter((r) => r.mauNho).length;
  return (
    <details
      className="group bg-card border-border rounded-lg border"
      open={mo}
    >
      <summary className="marker:content-none flex cursor-pointer list-none flex-wrap items-center gap-1.5 px-3 py-2.5 select-none">
        <ChevronRight
          className="text-muted-foreground size-3.5 shrink-0 transition-transform duration-150 group-open:rotate-90"
          aria-hidden
        />
        <span className="font-medium">{tieuDe}</span>
        <span className="text-muted-foreground text-sm">
          · {rows.length} {nhan}
          {soMauNho > 0 ? ` · ${soMauNho} mẫu nhỏ` : ""}
        </span>
        <span className="text-muted-foreground ml-auto text-xs">{moTa}</span>
      </summary>

      {loi && (
        <p className="text-accent-warm mx-3 mb-3 flex items-start gap-2 rounded-md border border-accent-warm/30 bg-accent-warm/5 px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Không lấy được số cấp {nhan} từ Meta: {loi}
        </p>
      )}

      {/* Khung cuộn RIÊNG: mobile kéo ngang trong bảng, layout ngoài không vỡ. */}
      <div className="border-border/70 overflow-x-auto border-t">
        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[200px]">Tên</TableHead>
              <TableHead className="text-right">CPL thật</TableHead>
              <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              <TableHead className="text-right">CPA thật</TableHead>
              <TableHead className="text-right">Chi tiêu</TableHead>
              <TableHead className="text-right">Lead pixel</TableHead>
              <TableHead className="text-right">Lead thật</TableHead>
              <TableHead className="text-right">Chốt</TableHead>
              <TableHead className="text-right">Doanh thu</TableHead>
              <TableHead className="text-right">ROAS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="text-muted-foreground h-20 text-center">
                  <LoaderCircle className="mx-auto size-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="text-muted-foreground h-20 text-center">
                  Không có dữ liệu trong khoảng này.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow
                key={r.key}
                // Mẫu nhỏ = nhiễu → làm mờ để mắt không bám vào mà quyết sai.
                className={r.mauNho ? "opacity-55" : undefined}
              >
                <TableCell className="max-w-[260px]">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">
                      {r.ten || "(không tên)"}
                    </span>
                    {r.mauNho && (
                      <span
                        className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap"
                        title={`Dưới ${MAU_NHO_TOI_THIEU} lead — số quá ít để kết luận, đừng cắt/scale theo dòng này`}
                      >
                        mẫu nhỏ
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground truncate text-xs">
                    {r.phu}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <ChiPhiMoiLead cpl={r.cpl} money={money} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.tiLeChot != null
                    ? `${(r.tiLeChot * 100).toFixed(1)}%`
                    : "—"}
                </TableCell>
                <TableCell className="text-accent-warm text-right font-medium tabular-nums">
                  {money(r.cpa)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.spend > 0 ? (
                    moneyCompact(r.spend)
                  ) : (
                    <span className="text-muted-foreground/60">—</span>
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
                <TableCell className="text-right tabular-nums">
                  {r.crmRevenue > 0 ? moneyCompact(r.crmRevenue) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.roas != null ? `${r.roas.toFixed(2)}x` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}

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
  /** Số thứ tự lần tải — chỉ phản hồi của lần MỚI NHẤT được phép ghi vào màn hình. */
  const soLanTai = useRef(0);

  const load = useCallback(
    async (p: string, ids: string[], b: string) => {
      // BỎ QUA PHẢN HỒI CŨ. /api/ads gọi sang Meta nên hay mất vài giây; đổi kỳ liên tục
      // là chuyện thường khi soi số. Chuỗi thật đã dính: chọn "30 ngày qua" (chậm) → 1
      // giây sau chọn "Hôm nay" (nhanh, về trước) → phản hồi 30 ngày về sau và GHI ĐÈ →
      // bộ chọn ghi "Hôm nay" mà số là 30 ngày. Chủ cắt/scale camp theo con số đó là
      // quyết sai tiền thật. Đánh số thứ tự mỗi lần gọi, chỉ lần MỚI NHẤT được ghi.
      const soLan = ++soLanTai.current;
      const conMoiNhat = () => soLan === soLanTai.current;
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
        if (!conMoiNhat()) return;
        if (!res.ok || !json.ok) throw new Error(json.error || "Không tải được dữ liệu ads");
        setData(json);
      } catch (e) {
        if (!conMoiNhat()) return;
        setError(e instanceof Error ? e.message : "Lỗi không xác định");
        setData(null);
      } finally {
        if (conMoiNhat()) setLoading(false);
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

  // Chuẩn hóa 2 khối mới về CHUNG 1 shape cho <BangCap>. Thứ tự (CPL tăng dần) do
  // server sắp sẵn — giữ nguyên, không sắp lại ở client để 2 phía không lệch nhau.
  const adRows: CapRow[] = useMemo(
    () =>
      (data?.ads ?? []).map((r) => ({
        key: r.adId,
        ten: r.adName || r.adId,
        phu: [r.adsetName, r.campaignName].filter(Boolean).join(" · ") || r.adId,
        spend: r.spend,
        leadPixel: r.leadPixel,
        crmLeads: r.crmLeads,
        crmClosed: r.crmClosed,
        crmRevenue: r.crmRevenue,
        cpl: r.cpl,
        cpa: r.cpa,
        tiLeChot: r.tiLeChot,
        roas: r.roas,
        mauNho: r.mauNho,
      })),
    [data?.ads],
  );
  const adsetRows: CapRow[] = useMemo(
    () =>
      (data?.adsets ?? []).map((r) => ({
        key: r.adsetId,
        ten: r.adsetName || r.adsetId,
        phu: r.campaignName || r.adsetId,
        spend: r.spend,
        leadPixel: r.leadPixel,
        crmLeads: r.crmLeads,
        crmClosed: r.crmClosed,
        crmRevenue: r.crmRevenue,
        cpl: r.cpl,
        cpa: r.cpa,
        tiLeChot: r.tiLeChot,
        roas: r.roas,
        mauNho: r.mauNho,
      })),
    [data?.adsets],
  );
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
              <SelectTrigger size="sm" className="w-40" aria-label="Khoảng thời gian">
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
            aria-label="Từ khoá tên campaign hoặc campaign_id"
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
      {/* ── CẤP AD & ADSET ────────────────────────────────────────────────────
          Campaign trộn chung nhiều ad chênh nhau hàng chục lần (số thật: cùng job,
          1 ad 45 lead→18 chốt = 40%, ad khác 15 lead→2 chốt = 13%). Đây mới là cấp
          bấm cắt/scale. Mở sẵn bảng AD (bảng adset thu gọn — xem khi cần soi nhóm). */}
      <BangCap
        tieuDe="Theo quảng cáo (ad)"
        moTa="rẻ nhất lên đầu"
        nhan="ad"
        rows={adRows}
        money={money}
        moneyCompact={moneyCompact}
        loading={loading}
        loi={data?.adsError}
        mo
      />
      <BangCap
        tieuDe="Theo nhóm quảng cáo (adset)"
        moTa="rẻ nhất lên đầu"
        nhan="adset"
        rows={adsetRows}
        money={money}
        moneyCompact={moneyCompact}
        loading={loading}
        loi={data?.adsError}
      />

      <p className="text-muted-foreground text-xs leading-relaxed">
        Lead pixel = Meta báo · Lead thật/Chốt/Doanh thu = từ DB CRM
        (source_meta.campaign_id / ad_id / adset_id) · CPL/CPA/tỉ lệ chốt/ROAS tính
        trên số CRM thật · cache 60s.{" "}
        <b className="text-foreground">Cách đọc bảng ad:</b> sắp theo CPL tăng dần —
        CPL{" "}
        <span className="text-status-chot">
          ≤ {formatMoneyCompact(CPL_MUC_TIEU)} xanh
        </span>{" "}
        (đạt mục tiêu, cân nhắc scale) ·{" "}
        <span className="text-accent-warm">
          {formatMoneyCompact(CPL_MUC_TIEU)}–{formatMoneyCompact(CPL_NGUONG_DO)} vàng
        </span>{" "}
        (theo dõi) ·{" "}
        <span className="text-destructive">
          &gt; {formatMoneyCompact(CPL_NGUONG_DO)} đỏ
        </span>{" "}
        (cân nhắc cắt). Dòng mờ + nhãn “mẫu nhỏ” = dưới {MAU_NHO_TOI_THIEU} lead,
        tỉ lệ chưa đáng tin — ĐỪNG quyết theo. Quyết định cuối nhìn 2 cột{" "}
        <b className="text-foreground">Tỉ lệ chốt</b> và{" "}
        <b className="text-foreground">CPA thật</b>: CPL rẻ mà tỉ lệ chốt thấp vẫn là
        ad lỗ.
      </p>
    </div>
  );
}
