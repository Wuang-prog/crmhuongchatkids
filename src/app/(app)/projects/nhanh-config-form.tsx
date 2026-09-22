"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveNhanhConfig, saveNguonNhanSu } from "./nhanh-actions";

export type NguonNhanSuView = {
  userId: number;
  name: string;
  roleLabel: string;
  trafficSource: string;
  trafficSourceId: string;
  nhanhSaleId: string;
};

export type NhanhConfigView = {
  sourceDefault: string;
  /** Nguồn cho đơn lên TỪ HỘP THƯ (luồng sale) — rỗng = chung nguồn với telesale. */
  sourceInbox: string;
  sourceInboxId: string;
  /** Nguồn cho đơn do nhân sự CSKH lập (mặc định CSKH / id 9). */
  sourceCskh: string;
  sourceCskhId: string;
  staffName: string;
  staffId: string;
  configured: boolean; // đã cắm token thật (tắt mock) chưa
  /** Nhân sự của job + ghi đè nguồn/NV hiện có (21/09/2026). */
  nhanSu: NguonNhanSuView[];
};

/** ID nguồn trên Nhanh đã tra thật (20/09/2026) — gợi ý khi khai ghi đè. */
const NGUON_ID_GOI_Y: Record<string, string> = {
  TLsale: "31",
  CSKH: "9",
  Resale: "33",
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
  const [sourceInbox, setSourceInbox] = useState(initial.sourceInbox);
  const [sourceInboxId, setSourceInboxId] = useState(initial.sourceInboxId);
  const [sourceCskh, setSourceCskh] = useState(initial.sourceCskh);
  const [sourceCskhId, setSourceCskhId] = useState(initial.sourceCskhId);
  const [staffName, setStaffName] = useState(initial.staffName);
  const [staffId, setStaffId] = useState(initial.staffId);
  const [saving, startSave] = useTransition();

  function save() {
    startSave(async () => {
      const res = await saveNhanhConfig({
        projectId,
        sourceDefault: source,
        sourceInbox,
        sourceInboxId,
        sourceCskh,
        sourceCskhId,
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
            Đơn lên từ <b>trang khách</b> (luồng telesale/gọi điện) gắn nguồn này.
            Không ai sửa được lúc lên đơn.
          </p>
        </div>

        {/* LUỒNG THỨ HAI (21/09/2026) — đơn lên ngay trong khung chat. */}
        <div className="grid grid-cols-[minmax(0,1fr)_92px] gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-src-inbox-${projectId}`}>
              Nguồn đơn từ hộp thư
            </Label>
            <Input
              id={`nhanh-src-inbox-${projectId}`}
              list={listId}
              value={sourceInbox}
              onChange={(e) => {
                const v = e.target.value;
                setSourceInbox(v);
                const goiY = NGUON_ID_GOI_Y[v.trim()];
                if (goiY) setSourceInboxId(goiY);
              }}
              placeholder="bỏ trống = chung nguồn trên"
              autoCapitalize="none"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-src-inbox-id-${projectId}`}>ID nguồn</Label>
            <Input
              id={`nhanh-src-inbox-id-${projectId}`}
              value={sourceInboxId}
              onChange={(e) => setSourceInboxId(e.target.value)}
              placeholder="9"
              inputMode="numeric"
              className="font-mono tabular-nums pointer-coarse:min-h-11"
            />
          </div>
        </div>
        <p className="text-muted-foreground -mt-1 text-xs">
          Đơn lên từ <b>Hộp thư → tab Tạo đơn</b> (luồng sale/chat) gắn nguồn này —
          để đọc doanh số hai luồng tách bạch bên Nhanh. Khai tên thì phải kèm ID
          (CSKH = 9 · TLsale = 31 · Resale = 33).
        </p>

        {/* LUỒNG CSKH (21/09/2026) — đơn do nhân sự vai trò CSKH lập. */}
        <div className="grid grid-cols-[minmax(0,1fr)_92px] gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-src-cskh-${projectId}`}>Nguồn đơn CSKH</Label>
            <Input
              id={`nhanh-src-cskh-${projectId}`}
              list={listId}
              value={sourceCskh}
              onChange={(e) => {
                const v = e.target.value;
                setSourceCskh(v);
                const goiY = NGUON_ID_GOI_Y[v.trim()];
                if (goiY) setSourceCskhId(goiY);
              }}
              placeholder="CSKH"
              autoCapitalize="none"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`nhanh-src-cskh-id-${projectId}`}>ID nguồn</Label>
            <Input
              id={`nhanh-src-cskh-id-${projectId}`}
              value={sourceCskhId}
              onChange={(e) => setSourceCskhId(e.target.value)}
              placeholder="9"
              inputMode="numeric"
              className="font-mono tabular-nums pointer-coarse:min-h-11"
            />
          </div>
        </div>
        <p className="text-muted-foreground -mt-1 text-xs">
          Mọi đơn do nhân sự <b>CSKH</b> lập gắn nguồn này (telesale vẫn TLsale) — chủ
          chốt 21/09/2026.
        </p>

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

        {/* GHI ĐÈ THEO NGƯỜI (21/09/2026) — người có tài khoản Nhanh riêng (vd CSKH)
            thì đơn của họ đi đúng nguồn + mã NV của họ, khỏi phải vào Nhanh sửa tay. */}
        <div className="border-border/70 mt-1 border-t pt-3">
          <p className="mb-1 text-sm font-medium">Nguồn riêng theo người</p>
          <p className="text-muted-foreground mb-2 text-xs">
            Bỏ trống ô nguồn = người đó dùng nguồn chung ở trên. ID nguồn bắt buộc
            (CSKH = 9 · TLsale = 31 · Resale = 33) vì Nhanh định danh nguồn bằng ID.
          </p>
          <ul className="space-y-1.5">
            {initial.nhanSu.map((ns) => (
              <DongNhanSu key={ns.userId} projectId={projectId} ns={ns} />
            ))}
            {initial.nhanSu.length === 0 && (
              <li className="text-muted-foreground text-xs">
                Job chưa có nhân sự nào.
              </li>
            )}
          </ul>
        </div>
      </div>
    </details>
  );
}

function DongNhanSu({
  projectId,
  ns,
}: {
  projectId: number;
  ns: NguonNhanSuView;
}) {
  const router = useRouter();
  const [source, setSource] = useState(ns.trafficSource);
  const [sourceId, setSourceId] = useState(ns.trafficSourceId);
  const [saleId, setSaleId] = useState(ns.nhanhSaleId);
  const [saving, startSave] = useTransition();
  const doi =
    source !== ns.trafficSource ||
    sourceId !== ns.trafficSourceId ||
    saleId !== ns.nhanhSaleId;

  function luu() {
    startSave(async () => {
      const res = await saveNguonNhanSu({
        projectId,
        userId: ns.userId,
        trafficSource: source,
        trafficSourceId: sourceId,
        nhanhSaleId: saleId,
      });
      if (res.ok) {
        toast.success(
          source.trim()
            ? `${ns.name} → nguồn ${source.trim()}`
            : `${ns.name} về nguồn chung`,
        );
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <li className="border-border/60 bg-card/60 grid grid-cols-2 items-end gap-1.5 rounded-lg border p-2 md:grid-cols-[minmax(0,1fr)_88px_72px_96px_auto]">
      <span className="col-span-2 min-w-0 md:col-span-1">
        <span className="block truncate text-sm font-medium">{ns.name}</span>
        <span className="text-muted-foreground text-[10px] uppercase">
          {ns.roleLabel}
        </span>
      </span>
      <Input
        value={source}
        onChange={(e) => {
          const v = e.target.value;
          setSource(v);
          // Gõ đúng tên nguồn đã biết thì điền sẵn ID — khỏi phải nhớ.
          const goiY = NGUON_ID_GOI_Y[v.trim()];
          if (goiY) setSourceId(goiY);
        }}
        placeholder="nguồn"
        aria-label={`Nguồn riêng của ${ns.name}`}
        className="h-9 text-sm pointer-coarse:min-h-11"
      />
      <Input
        value={sourceId}
        onChange={(e) => setSourceId(e.target.value)}
        placeholder="ID"
        inputMode="numeric"
        aria-label={`ID nguồn của ${ns.name}`}
        className="h-9 font-mono text-sm tabular-nums pointer-coarse:min-h-11"
      />
      <Input
        value={saleId}
        onChange={(e) => setSaleId(e.target.value)}
        placeholder="mã NV"
        inputMode="numeric"
        aria-label={`Mã NV Nhanh của ${ns.name}`}
        className="h-9 font-mono text-sm tabular-nums pointer-coarse:min-h-11"
      />
      <Button
        onClick={luu}
        disabled={saving || !doi}
        size="sm"
        variant={doi ? "default" : "outline"}
        className="h-9 pointer-coarse:min-h-11"
      >
        {saving && <LoaderCircle className="animate-spin" />}
        Lưu
      </Button>
    </li>
  );
}
