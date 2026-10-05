"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Inbox,
  LoaderCircle,
  MessageCircle,
  ShoppingBag,
  UserRoundCheck,
  UserRoundPlus,
} from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate, formatMoney } from "@/lib/format";
import { LeadQualityBadges } from "@/components/lead-quality-badges";
import { LeadAge } from "@/components/lead-age";
import { CallButton } from "@/components/call-button";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import {
  STATUS_META,
  StatusBadge,
  type LeadStatusValue,
} from "@/lib/status-meta";
import type { DupSuspect } from "@/lib/lead-quality";
import type { TomTatMua } from "@/lib/lich-su-mua";

type QueueLead = {
  id: number;
  name: string;
  phone: string;
  product: string | null;
  qty: number | null;
  value: number | null;
  createdAt: string;
  returning: boolean;
  /** Thẻ khách — hàng chờ cần thấy "Từ page: X" (số Pancake bắt từ hội thoại, 15/09). */
  nhan?: string[];
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
  /**
   * Chỉ nhóm "lead không có người phụ trách" mới truyền — lead ở đó KHÔNG phải
   * `cho_chia` (nó là `moi`/`dang_goi`/`hen_lai` bị mất chủ) nên phải hiện rõ trạng
   * thái thật, không thì QL tưởng là lead mới về.
   */
  status?: LeadStatusValue;
  /** Hội thoại page mới nhất của khách (nếu khách đã nhắn page) — cho nút nhắn tin. */
  hoiThoaiId?: number | null;
  /** Tóm tắt lịch sử mua theo SĐT (chỉ người được xem đơn) — null = chưa từng có đơn. */
  mua?: TomTatMua | null;
};

/** Dòng lịch sử mua trên thẻ hàng chờ (05/10/2026). */
function DongLichSuMua({ mua }: { mua: TomTatMua }) {
  const phan: string[] = [];
  if (mua.soDonGiao > 0) phan.push(`Đã mua ${mua.soDonGiao} đơn · ${formatMoney(mua.daMua)}`);
  if (mua.dangXuLy > 0) phan.push(`${mua.dangXuLy} đơn đang xử lý`);
  if (mua.huyHoan > 0) phan.push(`${mua.huyHoan} huỷ/hoàn`);
  if (mua.donCuoi) phan.push(`gần nhất ${formatDate(mua.donCuoi)}`);
  return (
    <p
      className="mt-1 flex items-start gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
      title="Lịch sử mua theo SĐT (mọi hồ sơ cùng số trong job) — bấm tên khách để xem chi tiết"
    >
      <ShoppingBag className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>{phan.join(" · ")}</span>
    </p>
  );
}

/**
 * NHẮN TIN CHO KHÁCH từ hàng chờ (25/09/2026 — chủ: "thêm lựa chọn nhắn tin cho khách").
 *   · Khách đã nhắn page → mở ĐÚNG hội thoại đó trong Hộp thư CRM (trả lời qua page,
 *     cùng lịch sử tin, không phải tìm lại tên khách).
 *   · Khách chưa từng nhắn page (lead quảng cáo/landing) → mở Zalo theo SĐT — kênh nhắn
 *     duy nhất có được từ một số điện thoại. SĐT sai định dạng thì không hiện nút.
 * `stopPropagation`: thẻ nằm trong <label> của ô chọn — không chặn thì bấm là tick ô.
 */
function NutNhanTin({
  hoiThoaiId,
  phone,
  coSo,
}: {
  hoiThoaiId: number | null;
  phone: string;
  coSo: boolean;
}) {
  const lop =
    "flex size-12 items-center justify-center rounded-full border shadow-sm transition-colors";
  if (hoiThoaiId) {
    return (
      <Link
        href={`/hop-thu?c=${hoiThoaiId}`}
        onClick={(e) => e.stopPropagation()}
        title="Nhắn tin — mở hội thoại page của khách trong Hộp thư"
        aria-label="Nhắn tin cho khách qua page"
        className={cn(lop, "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15")}
      >
        <MessageCircle className="size-5" aria-hidden />
      </Link>
    );
  }
  if (!coSo) return null;
  const so = phone.replace(/\D/g, "");
  return (
    <a
      href={`https://zalo.me/${so}`}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Nhắn Zalo ${phone} — khách chưa từng nhắn page`}
      aria-label={`Nhắn Zalo cho ${phone}`}
      className={cn(lop, "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15")}
    >
      <span className="text-[11px] font-bold tracking-tight">Zalo</span>
    </a>
  );
}

export function ReturningBadge() {
  return (
    <span className="bg-status-hen-lai/10 text-status-hen-lai border-status-hen-lai/30 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.05em] uppercase">
      Khách cũ
    </span>
  );
}

export function QueueClient({
  leads,
  telesales,
  currentUser,
}: {
  leads: QueueLead[];
  telesales: { id: number; displayName: string }[];
  // QL/admin đang xem — để "Nhận về tôi" (vừa quản vừa gọi)
  currentUser: { id: number; displayName: string };
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [telesaleId, setTelesaleId] = useState<string>("");
  const [pending, startTransition] = useTransition();

  const allChecked = leads.length > 0 && selected.size === leads.length;

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // targetId = id sale (chia) hoặc id chính mình (nhận về tôi)
  function assignTo(targetId: number, label: string, self: boolean) {
    if (selected.size === 0) return;
    startTransition(async () => {
      const res = await fetch("/api/leads/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [...selected], telesaleId: targetId }),
      });
      if (res.ok) {
        const data = await res.json();
        toast.success(
          self
            ? `Đã nhận ${data.assigned} lead về bạn`
            : `Đã chia ${data.assigned} lead cho ${label}`,
        );
        setSelected(new Set());
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(loiTiengViet(data?.error, res.status));
      }
    });
  }

  function assign() {
    const target = telesales.find((t) => t.id === Number(telesaleId));
    if (!target) return;
    assignTo(target.id, target.displayName, false);
  }

  if (leads.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="Hàng chờ trống"
        description={
          <>
            Lead mới từ landing sẽ tự xuất hiện ở đây. Kiểm tra URL webhook
            trong mục{" "}
            <Link
              href="/projects"
              className="text-primary focus-visible:ring-ring/40 rounded-sm underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
            >
              Project &amp; webhook
            </Link>{" "}
            nếu chưa thấy lead về.
          </>
        }
      />
    );
  }

  return (
    <div>
      <div className="hc-panel sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-2 p-2">
        <label className="flex items-center gap-2 px-2 py-1 text-sm">
          <Checkbox
            checked={allChecked}
            onCheckedChange={() =>
              setSelected(
                allChecked ? new Set() : new Set(leads.map((l) => l.id)),
              )
            }
            aria-label="Chọn tất cả"
          />
          <span className="text-muted-foreground">
            Đã chọn{" "}
            <span className="text-foreground font-semibold">
              {selected.size}
            </span>
          </span>
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="pointer-coarse:h-11"
            onClick={() =>
              assignTo(currentUser.id, currentUser.displayName, true)
            }
            disabled={pending || selected.size === 0}
            title="Gán lead đã chọn cho chính bạn để tự gọi"
          >
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <UserRoundCheck />
            )}
            Nhận về tôi
          </Button>
          <Select value={telesaleId} onValueChange={setTelesaleId}>
            <SelectTrigger
              size="sm"
              className="min-w-36 pointer-coarse:h-11"
              aria-label="Chọn sale"
            >
              <SelectValue placeholder="Chọn sale" />
            </SelectTrigger>
            <SelectContent>
              {telesales.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="pointer-coarse:h-11"
            onClick={assign}
            disabled={pending || selected.size === 0 || !telesaleId}
          >
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <UserRoundPlus />
            )}
            Chia {selected.size > 0 ? selected.size : ""} lead
          </Button>
        </div>
      </div>

      <ul className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
        {leads.map((l) => (
          // Nút gọi đứng NGOÀI <label> — trong <label> thì bấm gọi cũng tick luôn ô chọn.
          <li key={l.id} className="flex items-stretch gap-2">
            <label
              className="hc-panel hc-lift hover:border-primary/40 focus-within:ring-ring/35 flex h-full min-w-0 flex-1 cursor-pointer items-start gap-3 p-3 transition-colors focus-within:ring-3"
              style={{
                borderLeftColor: `var(${STATUS_META[l.status ?? "cho_chia"].cssVar})`,
                borderLeftWidth: 3,
              }}
            >
              <Checkbox
                checked={selected.has(l.id)}
                onCheckedChange={() => toggle(l.id)}
                className="mt-0.5"
                aria-label={`Chọn ${l.name}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  {l.status && <StatusBadge status={l.status} />}
                  {l.returning && <ReturningBadge />}
                </div>
                <PhoneChip leadId={l.id} phone={l.phone} className="mt-0.5" />
                <LeadQualityBadges
                  invalidPhone={l.invalidPhone}
                  dupOf={l.dupOf}
                  className="mt-0.5"
                />
                <p className="text-muted-foreground mt-0.5 truncate text-sm">
                  {l.product ?? "Chưa ghi sản phẩm"}
                  {l.qty ? ` × ${l.qty}` : ""}
                </p>
                {l.nhan && l.nhan.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {l.nhan.slice(0, 3).map((t) => (
                      <span
                        key={t}
                        className="bg-primary/10 text-primary rounded px-1.5 py-px text-[10px] font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {l.mua && <DongLichSuMua mua={l.mua} />}
                {/* ĐỒNG HỒ SLA — lead về bao lâu rồi. Ở hàng chờ đây là con số đắt
                    nhất: lead nằm đây càng lâu, tỉ lệ chốt càng rơi. */}
                <LeadAge
                  className="mt-1"
                  at={l.createdAt}
                  status={l.status ?? "cho_chia"}
                />
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(l.value)}
                </p>
              </div>
            </label>
            <div className="flex shrink-0 flex-col gap-2 self-start">
              <CallButton
                leadId={l.id}
                phone={l.phone}
                size="icon"
                className="size-12 rounded-full"
              />
              <NutNhanTin hoiThoaiId={l.hoiThoaiId ?? null} phone={l.phone} coSo={!l.invalidPhone} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
