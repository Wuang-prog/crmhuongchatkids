"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveNhanhConfig } from "./nhanh-actions";

export type NhanhConfigView = {
  sourceDefault: string;
  staffName: string;
  staffId: string;
  configured: boolean; // đã cắm token thật (tắt mock) chưa
};

// Nhãn nguồn THẬT bên Nhanh (gợi ý) — công ty chốt đơn CRM dùng riêng "TLsale".
const SOURCE_SUGGESTIONS = [
  "TLsale",
  "KOL",
  "Shopee Simi",
  "web",
  "Khách lẻ",
  "Khách tỉnh",
  "Khách nội",
  "Shopee Kid",
  "Tiktok",
  "Shopee Mom",
];

export function NhanhConfigForm({
  projectId,
  initial,
}: {
  projectId: number;
  initial: NhanhConfigView;
}) {
  const router = useRouter();
  const [source, setSource] = useState(initial.sourceDefault);
  const [staffName, setStaffName] = useState(initial.staffName);
  const [staffId, setStaffId] = useState(initial.staffId);
  const [saving, startSave] = useTransition();

  function save() {
    startSave(async () => {
      const res = await saveNhanhConfig({
        projectId,
        sourceDefault: source,
        staffName,
        staffId,
      });
      if (res.ok) {
        toast.success("Đã lưu cấu hình Nhanh");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  const listId = `nhanh-src-${projectId}`;

  return (
    <details className="border-border rounded-lg border">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
        <Truck className="text-muted-foreground size-4" aria-hidden />
        Giao hàng Nhanh.vn
        {initial.configured ? (
          <span className="bg-status-chot/10 text-status-chot rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
            Đã kết nối
          </span>
        ) : (
          <span className="text-accent-warm bg-accent-warm/10 rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
            Chế độ thử
          </span>
        )}
      </summary>

      <div className="space-y-3 px-3 pt-1 pb-3">
        {!initial.configured && (
          <p className="text-muted-foreground text-xs">
            Chưa cắm API thật — đơn chỉ tạo thử, không đẩy ra Nhanh. Cấu hình dưới
            đây vẫn lưu để dùng khi kết nối.
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`nhanh-src-input-${projectId}`}>Nguồn đơn Nhanh</Label>
          <Input
            id={`nhanh-src-input-${projectId}`}
            list={listId}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="TLsale"
            autoCapitalize="none"
            className="pointer-coarse:min-h-11"
          />
          <datalist id={listId}>
            {SOURCE_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <p className="text-muted-foreground text-xs">
            Mọi đơn CRM gắn nguồn này (mặc định “TLsale”). Sale sửa được từng đơn
            khi lên đơn.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-staff-${projectId}`}>Mã NV (tên)</Label>
            <Input
              id={`nhanh-staff-${projectId}`}
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="TLsale"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-staffid-${projectId}`}>Mã NV (id Nhanh)</Label>
            <Input
              id={`nhanh-staffid-${projectId}`}
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              placeholder="3666391"
              inputMode="numeric"
              className="font-mono tabular-nums pointer-coarse:min-h-11"
            />
          </div>
        </div>
        <p className="text-muted-foreground text-xs">
          Kho + hãng vận chuyển đặt mặc định trong lúc lên đơn (kho Hương Chất
          Kids). Đơn chốt bắn về đúng NV “TLsale” theo id ở trên.
        </p>
        <Button
          onClick={save}
          disabled={saving}
          size="sm"
          className="pointer-coarse:min-h-11"
        >
          {saving && <LoaderCircle className="animate-spin" />}
          Lưu
        </Button>
      </div>
    </details>
  );
}
