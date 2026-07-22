"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Phone, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LEAD_STATUSES,
  STATUS_META,
  type LeadStatusValue,
} from "@/lib/status-meta";
import { cn } from "@/lib/utils";

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function LeadActions({
  leadId,
  phone,
  status,
  henLaiAt,
  realValue,
  leadValue,
  isManager,
  assignedTo,
  telesales,
  leadName,
  leadAddress,
  afterStatus,
}: {
  leadId: number;
  phone: string;
  status: LeadStatusValue;
  henLaiAt: string | null;
  realValue: number | null;
  leadValue: number | null;
  isManager: boolean;
  assignedTo: number | null;
  telesales: { id: number; displayName: string }[];
  leadName: string;
  leadAddress: string;
  // Chèn NGAY SAU lưới trạng thái (vd CTA "Lên đơn" cho lead đã chốt → sale thấy
  // ngay, không phải cuộn qua form sửa tên/địa chỉ/giá trị).
  afterStatus?: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [targetStatus, setTargetStatus] = useState<LeadStatusValue>(status);
  const [henLai, setHenLai] = useState(toLocalInput(henLaiAt));
  // Prefill "Giá trị thật" = real_value nếu có, else value gốc (khách chốt ở giá
  // đã báo) → sale chỉ sửa khi khác; tránh chốt bỏ trống làm doanh thu về 0.
  const defaultRealValue =
    realValue !== null
      ? String(realValue)
      : leadValue != null
        ? String(leadValue)
        : "";
  const [value, setValue] = useState(defaultRealValue);
  const [note, setNote] = useState("");
  // B2: sửa tên/địa chỉ giao khi chốt (khách đổi lúc gọi)
  const [name, setName] = useState(leadName);
  const [address, setAddress] = useState(leadAddress);

  const showHenLai = targetStatus === "hen_lai";
  const showValue = targetStatus === "chot" || targetStatus === "len_don";
  // A.2: chốt BẮT BUỘC giá trị thật > 0 (không cho doanh thu/CAPI về 0₫).
  const valueNum = value.trim() === "" ? NaN : Number(value);
  const valueOk = !showValue || valueNum > 0;
  const changed =
    targetStatus !== status ||
    note.trim() !== "" ||
    (showHenLai && henLai !== toLocalInput(henLaiAt)) ||
    (showValue &&
      (value !== defaultRealValue ||
        name.trim() !== leadName ||
        address.trim() !== leadAddress));

  function logCall() {
    // fire-and-forget — không chặn tel: link (nhưng log lỗi, không nuốt im lặng)
    fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch((e) =>
      console.error("logCall failed:", e),
    );
  }

  function save() {
    startTransition(async () => {
      const body: Record<string, unknown> = { status: targetStatus };
      if (showHenLai && henLai) body.henLaiAt = new Date(henLai).toISOString();
      if (showValue) {
        body.realValue = value.trim() === "" ? null : Number(value);
        if (name.trim() && name.trim() !== leadName) body.name = name.trim();
        if (address.trim() !== leadAddress) body.address = address.trim();
      }
      if (note.trim()) body.note = note.trim();

      const res = await fetch(`/api/leads/${leadId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        toast.success(`Đã lưu · ${STATUS_META[targetStatus].label}`);
        setNote("");
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(`Lưu thất bại (${data?.error ?? res.status})`);
      }
    });
  }

  function assign(telesaleId: string) {
    startTransition(async () => {
      const res = await fetch("/api/leads/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], telesaleId: Number(telesaleId) }),
      });
      if (res.ok) {
        toast.success("Đã gán lead");
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(`Gán thất bại (${data?.error ?? res.status})`);
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading text-sm">Xử lý lead</CardTitle>
        {isManager && telesales.length > 0 && (
          <Select
            value={assignedTo ? String(assignedTo) : undefined}
            onValueChange={assign}
          >
            <SelectTrigger size="sm" className="w-40" aria-label="Gán cho sale">
              <UserRoundPlus className="size-3.5" />
              <SelectValue placeholder="Gán sale" />
            </SelectTrigger>
            <SelectContent>
              {telesales.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <Button asChild size="lg" className="h-11 w-full text-base">
          <a href={`tel:${phone}`} onClick={logCall}>
            <Phone />
            Gọi {phone}
          </a>
        </Button>

        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">Trạng thái</p>
          <div className="grid grid-cols-3 gap-1.5">
            {LEAD_STATUSES.filter((s) => s !== "cho_chia").map((s) => {
              const meta = STATUS_META[s];
              const active = targetStatus === s;
              // "Lên đơn" KHÔNG bấm tay được — hệ thống tự set khi đẩy đơn sang Nhanh
              // thành công. Bấm tay = lead báo đã lên đơn mà không có vận đơn nào.
              const locked = s === "len_don" && status !== "len_don";
              return (
                <button
                  key={s}
                  type="button"
                  disabled={locked}
                  title={
                    locked
                      ? "Tự động chuyển khi đẩy đơn sang Nhanh.vn thành công"
                      : undefined
                  }
                  onClick={() => setTargetStatus(s)}
                  className={cn(
                    "flex min-h-10 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-11",
                    "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border",
                    active
                      ? "border-transparent"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40",
                  )}
                  style={
                    active
                      ? {
                          color: `var(${meta.cssVar})`,
                          backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 12%, transparent)`,
                          boxShadow: `inset 0 0 0 1.5px var(${meta.cssVar})`,
                        }
                      : undefined
                  }
                  aria-pressed={active}
                >
                  <meta.Icon className="size-4" aria-hidden />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {afterStatus}

        {showHenLai && (
          <div className="space-y-1.5">
            <Label htmlFor="hen-lai">Hẹn gọi lại lúc</Label>
            <DateField
              id="hen-lai"
              type="datetime-local"
              value={henLai}
              onChange={setHenLai}
            />
          </div>
        )}

        {showValue && (
          <div className="space-y-1.5">
            <Label htmlFor="ship-name-close">Tên người nhận</Label>
            <Input
              id="ship-name-close"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Label htmlFor="ship-addr-close" className="pt-1">
              Địa chỉ giao
            </Label>
            <Textarea
              id="ship-addr-close"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh…"
            />
          </div>
        )}

        {showValue && (
          <div className="space-y-1.5">
            <Label htmlFor="real-value">
              Giá trị thật khi chốt (₫) <span className="text-destructive">*</span>
            </Label>
            <Input
              id="real-value"
              type="number"
              inputMode="numeric"
              min={1}
              step={1000}
              required
              placeholder="vd 550000"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!valueOk}
              className={cn(!valueOk && "border-destructive")}
            />
            {!valueOk && (
              <p className="text-destructive text-xs">
                Bắt buộc nhập giá trị thật &gt; 0 khi chốt (doanh thu &amp; CAPI không
                nhận 0₫).
              </p>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="note">Ghi chú nhanh</Label>
          <Textarea
            id="note"
            rows={2}
            placeholder="vd: khách hẹn chiều gọi lại…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <Button
          onClick={save}
          disabled={pending || !changed || !valueOk}
          className="h-11 w-full"
        >
          {pending && <LoaderCircle className="animate-spin" />}
          Lưu thay đổi
        </Button>
      </CardContent>
    </Card>
  );
}
