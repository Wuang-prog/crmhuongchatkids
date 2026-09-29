"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plug, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { luuCuaHangRieng, ngatNhanhRieng, taiDanhMucNhanhRieng } from "./nhanh-actions";

/** Trạng thái cửa hàng Nhanh của một job (30/09/2026). */
export type CuaHangNhanhView =
  | { loai: "chung" }
  | { loai: "chua" }
  | {
      loai: "rieng";
      businessId: string;
      hetHan: string | null;
      /** Số ngày còn lại của token — tính ở máy chủ. */
      conNgay: number | null;
      depotId: number | null;
      sourceId: number | null;
      sourceName: string;
      staffId: number | null;
      staffName: string;
    };

type Muc = { id: number; ten: string };

const chonCls =
  "border-input bg-background h-9 w-full rounded-md border px-2 text-sm pointer-coarse:min-h-11";

/**
 * KẾT NỐI CỬA HÀNG NHANH RIÊNG — job như HC COS có tài khoản Nhanh riêng, không dùng
 * chung HCMAB. Nút kết nối đi qua OAuth (lib/nhanh-ket-noi.ts); sau đó chọn kho / nguồn /
 * NV mặc định từ danh sách thật của cửa hàng.
 */
export function NhanhRiengPanel({ projectId, ch }: { projectId: number; ch: CuaHangNhanhView }) {
  const router = useRouter();
  const [dm, setDm] = useState<{ kho: Muc[]; nguon: Muc[]; nhanVien: Muc[] } | null>(null);
  const [kho, setKho] = useState(ch.loai === "rieng" ? String(ch.depotId ?? "") : "");
  const [nguon, setNguon] = useState(ch.loai === "rieng" ? String(ch.sourceId ?? "") : "");
  const [nv, setNv] = useState(ch.loai === "rieng" ? String(ch.staffId ?? "") : "");
  const [dang, start] = useTransition();

  if (ch.loai === "chung") {
    return (
      <p className="border-border/70 bg-muted/30 text-muted-foreground rounded-lg border p-2.5 text-xs">
        Job này dùng <b>cửa hàng Nhanh chung</b> (HCMAB). Muốn tách cửa hàng riêng, báo kỹ
        thuật gỡ cờ dùng chung trước.
      </p>
    );
  }

  const ketNoi = (
    <a
      href={`/api/nhanh/ket-noi?project=${projectId}`}
      className="bg-primary text-primary-foreground inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium pointer-coarse:min-h-11"
    >
      <Plug className="size-4" aria-hidden />
      {ch.loai === "rieng" ? "Kết nối lại" : "Kết nối Nhanh riêng"}
    </a>
  );

  if (ch.loai === "chua") {
    return (
      <div className="border-border/70 space-y-2 rounded-lg border p-2.5">
        <p className="text-sm font-medium">Cửa hàng Nhanh riêng</p>
        <p className="text-muted-foreground text-xs">
          Job chưa cắm Nhanh — chưa lên đơn được. Bấm kết nối, đăng nhập bằng tài khoản{" "}
          <b>chủ cửa hàng Nhanh của job này</b> (KHÔNG dùng tài khoản HCMAB), chọn đủ quyền.
        </p>
        {ketNoi}
      </div>
    );
  }

  const hetHan = ch.hetHan ? new Date(ch.hetHan) : null;
  const conNgay = ch.conNgay;

  function tai() {
    start(async () => {
      const r = await taiDanhMucNhanhRieng(projectId);
      if (!r.ok) return void toast.error(r.error);
      setDm(r);
      if (r.loi) toast.warning(`Một phần danh sách lỗi: ${r.loi}`);
    });
  }
  function luu() {
    start(async () => {
      const n = dm?.nguon.find((x) => String(x.id) === nguon);
      const s = dm?.nhanVien.find((x) => String(x.id) === nv);
      const r = await luuCuaHangRieng({
        projectId,
        depotId: kho ? Number(kho) : null,
        sourceId: nguon ? Number(nguon) : null,
        sourceName: n?.ten ?? (ch.loai === "rieng" ? ch.sourceName : ""),
        staffId: nv ? Number(nv) : null,
        staffName: s?.ten ?? (ch.loai === "rieng" ? ch.staffName : ""),
      });
      if (r.ok) {
        toast.success("Đã lưu cửa hàng Nhanh riêng");
        router.refresh();
      } else toast.error(r.error);
    });
  }
  function ngat() {
    if (!confirm("Gỡ cửa hàng Nhanh riêng khỏi job này? Job sẽ không lên đơn được tới khi kết nối lại.")) return;
    start(async () => {
      const r = await ngatNhanhRieng(projectId);
      if (r.ok) {
        toast.success("Đã gỡ kết nối");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  const chon = (id: string, label: string, v: string, set: (v: string) => void, ds: Muc[] | undefined, hienTai: string) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {ds ? (
        <select id={id} value={v} onChange={(e) => set(e.target.value)} className={chonCls}>
          <option value="">— để trống —</option>
          {ds.map((x) => (
            <option key={x.id} value={x.id}>
              {x.ten} · {x.id}
            </option>
          ))}
        </select>
      ) : (
        <p className="text-sm">{hienTai || <span className="text-muted-foreground">chưa chọn</span>}</p>
      )}
    </div>
  );

  return (
    <div className="border-status-chot/40 space-y-2.5 rounded-lg border p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Cửa hàng Nhanh riêng</p>
        <span className="bg-status-chot/10 text-status-chot rounded px-1.5 py-0.5 font-mono text-[11px]">
          #{ch.businessId}
        </span>
        {hetHan && (
          <span className={`text-xs ${conNgay != null && conNgay < 30 ? "text-destructive font-medium" : "text-muted-foreground"}`}>
            token hết hạn {hetHan.toLocaleDateString("vi-VN")}
            {conNgay != null && conNgay < 30 ? ` — còn ${conNgay} ngày, kết nối lại` : ""}
          </span>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {chon(`nr-kho-${projectId}`, "Kho xuất", kho, setKho, dm?.kho, ch.depotId ? `Kho #${ch.depotId}` : "")}
        {chon(
          `nr-nguon-${projectId}`,
          "Nguồn đơn mặc định",
          nguon,
          setNguon,
          dm?.nguon,
          ch.sourceId ? `${ch.sourceName} · ${ch.sourceId}` : "",
        )}
        {chon(
          `nr-nv-${projectId}`,
          "NV bán mặc định",
          nv,
          setNv,
          dm?.nhanVien,
          ch.staffId ? `${ch.staffName} · ${ch.staffId}` : "",
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {dm ? (
          <Button size="sm" onClick={luu} disabled={dang} className="pointer-coarse:min-h-11">
            {dang && <LoaderCircle className="animate-spin" />}
            Lưu
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={tai} disabled={dang} className="pointer-coarse:min-h-11">
            {dang ? <LoaderCircle className="animate-spin" /> : <RefreshCw className="size-4" />}
            Chọn từ danh sách Nhanh
          </Button>
        )}
        {ketNoi}
        <Button size="sm" variant="ghost" onClick={ngat} disabled={dang} className="text-destructive pointer-coarse:min-h-11">
          Gỡ kết nối
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Đơn của job này lên đúng cửa hàng trên; danh mục sản phẩm + hãng vận chuyển lấy từ
        cửa hàng này (sản phẩm tự đồng bộ ngay sau khi kết nối và mỗi đêm).
      </p>
    </div>
  );
}
