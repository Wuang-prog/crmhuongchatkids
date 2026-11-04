"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LoaderCircle, Plug, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { luuAppNhanhRieng, luuCuaHangRieng, ngatNhanhRieng, taiDanhMucNhanhRieng } from "./nhanh-actions";

/** App Nhanh riêng của job (01/10/2026) — không bao giờ gửi khoá xuống trình duyệt, chỉ cờ "đã khai". */
export type AppRiengView = { appId: string; coSecret: boolean; coWebhook: boolean };

/** Trạng thái cửa hàng Nhanh của một job (30/09/2026). */
export type CuaHangNhanhView =
  | { loai: "chung" }
  | { loai: "chua"; app: AppRiengView }
  | {
      loai: "rieng";
      app: AppRiengView;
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
        Job này dùng <b>cửa hàng Nhanh chung</b> (HC Kids). Muốn tách cửa hàng riêng, báo kỹ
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
      <div className="border-border/70 space-y-3 rounded-lg border p-2.5">
        <p className="text-sm font-medium">Cửa hàng Nhanh riêng</p>
        <AppRiengForm projectId={projectId} app={ch.app} mo />
        <p className="text-muted-foreground text-xs">
          {ch.app.coSecret ? "Bước 2: " : ""}Bấm kết nối, đăng nhập bằng tài khoản{" "}
          <b>Giám đốc của cửa hàng Nhanh của job này</b> (KHÔNG dùng tài khoản HC Kids), chọn đủ quyền.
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
      <AppRiengForm projectId={projectId} app={ch.app} />
      <p className="text-muted-foreground text-xs">
        Đơn của job này lên đúng cửa hàng trên; danh mục sản phẩm + hãng vận chuyển lấy từ
        cửa hàng này (sản phẩm tự đồng bộ ngay sau khi kết nối và mỗi đêm).
      </p>
    </div>
  );
}

const WEBHOOK_URL = "https://crm.huongchatkids.com/api/webhook/nhanh/order";
const REDIRECT_URL = "https://crm.huongchatkids.com/api/nhanh/ket-noi/callback";

/**
 * KHAI APP NHANH RIÊNG (01/10/2026 — HC COS có tài khoản Nhanh riêng nên tạo app riêng ở
 * open.nhanh.vn). Khoá bí mật + token webhook: ô để trống = giữ giá trị đã lưu; không bao giờ
 * hiện lại khoá. Không khai = nối bằng app chung của công ty.
 */
function AppRiengForm({ projectId, app, mo }: { projectId: number; app: AppRiengView; mo?: boolean }) {
  const router = useRouter();
  const [appId, setAppId] = useState(app.appId);
  const [secret, setSecret] = useState("");
  const [webhook, setWebhook] = useState("");
  const [dang, start] = useTransition();
  const daKhai = !!app.appId && app.coSecret;
  return (
    <details className="bg-muted/30 rounded-md border" open={mo && !daKhai}>
      <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-2 text-xs font-medium">
        <KeyRound className="size-3.5" aria-hidden />
        App Nhanh riêng của job
        <span className={daKhai ? "text-status-chot" : "text-muted-foreground"}>
          · {daKhai ? `đã khai App ${app.appId}${app.coWebhook ? " + webhook" : ""}` : "chưa khai (đang dùng app chung)"}
        </span>
      </summary>
      <div className="space-y-2 border-t p-2.5">
        <p className="text-muted-foreground text-xs">
          Cửa hàng có tài khoản Nhanh riêng: vào <b>open.nhanh.vn</b> bằng tài khoản đó → Danh sách app → <b>Thêm mới</b>, rồi
          dán 2 địa chỉ dưới vào app. Xong chép <b>App ID</b>, <b>Secret key</b> và <b>mã xác thực webhook</b> của app vào đây.
        </p>
        <div className="space-y-1 text-xs">
          <p>
            Redirect URL: <code className="bg-background rounded border px-1 py-0.5 select-all">{REDIRECT_URL}</code>
          </p>
          <p>
            Webhook URL: <code className="bg-background rounded border px-1 py-0.5 select-all">{WEBHOOK_URL}</code>
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="space-y-1 text-xs font-medium">
            App ID
            <Input value={appId} onChange={(e) => setAppId(e.target.value)} inputMode="numeric" placeholder="vd 78123" className="h-9 pointer-coarse:h-11" />
          </label>
          <label className="space-y-1 text-xs font-medium">
            Secret key
            <Input
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={app.coSecret ? "đã lưu — để trống = giữ" : "dán Secret key"}
              className="h-9 pointer-coarse:h-11"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            Mã xác thực webhook
            <Input
              type="password"
              autoComplete="off"
              value={webhook}
              onChange={(e) => setWebhook(e.target.value)}
              placeholder={app.coWebhook ? "đã lưu — để trống = giữ" : "Webhooks verify token"}
              className="h-9 pointer-coarse:h-11"
            />
          </label>
        </div>
        <Button
          size="sm"
          disabled={dang || !appId.trim()}
          onClick={() =>
            start(async () => {
              const r = await luuAppNhanhRieng({ projectId, appId, secretKey: secret, webhookToken: webhook });
              if (!r.ok) return void toast.error(r.error);
              toast.success("Đã lưu app Nhanh riêng — giờ bấm Kết nối");
              setSecret("");
              setWebhook("");
              router.refresh();
            })
          }
          className="pointer-coarse:min-h-11"
        >
          {dang && <LoaderCircle className="animate-spin" />}
          Lưu app
        </Button>
      </div>
    </details>
  );
}
