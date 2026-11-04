"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BellOff,
  BellRing,
  LoaderCircle,
  Send,
  Share,
  Smartphone,
  SquarePlus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { LoaiThongBao } from "@/lib/thong-bao/noi-dung";
import { datLoaiThongBao, goMay } from "./actions";

type TrangThai =
  | "dang_kiem"
  | "khong_ho_tro"
  | "iphone_chua_cai" // iPhone mở trong Safari — phải thêm vào Màn hình chính trước
  | "bi_chan" // người dùng đã bấm "Không cho phép"
  | "chua_bat"
  | "da_bat";

function base64ToUint8(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function laIphone() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function laAppManHinhChinh() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
function tenThietBi() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Máy tính Windows";
  if (/Mac/.test(ua)) return "Máy Mac";
  return "Thiết bị";
}

export function ThongBaoClient({
  khoaCongKhai,
  loai,
  bat,
  dsMay,
}: {
  khoaCongKhai: string;
  loai: { khoa: LoaiThongBao; ten: string; moTa: string }[];
  bat: Record<LoaiThongBao, boolean>;
  dsMay: { id: number; thietBi: string; luc: string }[];
}) {
  const router = useRouter();
  const [tt, setTt] = useState<TrangThai>("dang_kiem");
  const [dangLam, startTransition] = useTransition();
  const [batLoai, setBatLoai] = useState(bat);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setTt(laIphone() && !laAppManHinhChinh() ? "iphone_chua_cai" : "khong_ho_tro");
        return;
      }
      if (laIphone() && !laAppManHinhChinh()) return setTt("iphone_chua_cai");
      if (Notification.permission === "denied") return setTt("bi_chan");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setTt(sub && Notification.permission === "granted" ? "da_bat" : "chua_bat");
    })().catch(() => setTt("khong_ho_tro"));
  }, []);

  function batThongBao() {
    startTransition(async () => {
      try {
        if (!khoaCongKhai) {
          toast.error("Máy chủ chưa cấu hình thông báo — báo quản trị.");
          return;
        }
        // PHẢI hỏi quyền ngay trong cú bấm (iPhone chặn nếu hỏi sau một await dài).
        const quyen = await Notification.requestPermission();
        if (quyen !== "granted") {
          setTt(quyen === "denied" ? "bi_chan" : "chua_bat");
          return;
        }
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64ToUint8(khoaCongKhai),
          }));
        const r = await fetch("/api/thong-bao/dang-ky", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sub.toJSON(), thietBi: tenThietBi() }),
        });
        if (!r.ok) throw new Error("dang_ky");
        setTt("da_bat");
        toast.success("Đã bật thông báo trên máy này");
        router.refresh();
      } catch {
        toast.error("Không bật được thông báo trên máy này.");
      }
    });
  }

  function tatThongBao() {
    startTransition(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/thong-bao/dang-ky", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => null);
        await sub.unsubscribe().catch(() => null);
      }
      setTt("chua_bat");
      toast.success("Đã tắt thông báo trên máy này");
      router.refresh();
    });
  }

  function guiThu() {
    startTransition(async () => {
      const r = await fetch("/api/thong-bao/thu", { method: "POST" });
      const j = (await r.json().catch(() => null)) as { soMay?: number } | null;
      if (!r.ok) toast.error("Máy chủ chưa cấu hình thông báo.");
      else if (!j?.soMay) toast.error("Chưa có máy nào nhận được — bật thông báo trước.");
      else toast.success(`Đã gửi tới ${j.soMay} máy — xem thông báo trên máy nhé.`);
    });
  }

  function doiLoai(k: LoaiThongBao, v: boolean) {
    setBatLoai((s) => ({ ...s, [k]: v }));
    startTransition(async () => {
      const r = await datLoaiThongBao(k, v);
      if (!r.ok) {
        setBatLoai((s) => ({ ...s, [k]: !v }));
        toast.error("Không lưu được.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <section className="hc-panel p-4">
        <h2 className="font-heading mb-2 flex items-center gap-2 text-base">
          <Smartphone className="size-4.5" aria-hidden /> Máy này
        </h2>

        {tt === "dang_kiem" && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <LoaderCircle className="size-4 animate-spin" /> Đang kiểm tra…
          </p>
        )}

        {tt === "iphone_chua_cai" && (
          <div className="space-y-2 text-sm">
            <p className="font-semibold">
              iPhone chỉ nhận thông báo khi mở CRM từ biểu tượng trên Màn hình chính.
            </p>
            <ol className="text-muted-foreground list-decimal space-y-1.5 pl-5">
              <li>
                Mở CRM bằng <b className="text-foreground">Safari</b>, bấm nút{" "}
                <Share className="inline size-4 align-text-bottom" aria-label="Chia sẻ" />{" "}
                <b className="text-foreground">Chia sẻ</b>.
              </li>
              <li>
                Chọn <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />{" "}
                <b className="text-foreground">Thêm vào Màn hình chính</b> → <b className="text-foreground">Thêm</b>.
              </li>
              <li>
                Mở CRM từ biểu tượng <b className="text-foreground">Hương Chất Kids - CRM</b> vừa thêm, vào lại trang
                này (menu tài khoản → Thông báo) và bấm <b className="text-foreground">Bật thông báo</b>.
              </li>
            </ol>
            <p className="text-muted-foreground text-xs">Cần iOS 16.4 trở lên.</p>
          </div>
        )}

        {tt === "khong_ho_tro" && (
          <p className="text-muted-foreground text-sm">
            Trình duyệt này không hỗ trợ thông báo. Dùng Chrome / Edge / Safari bản mới.
          </p>
        )}

        {tt === "bi_chan" && (
          <p className="text-sm">
            <BellOff className="mr-1 inline size-4 text-rose-600" aria-hidden />
            Máy này đang <b>chặn</b> thông báo của CRM. Mở <b>Cài đặt</b> điện thoại →{" "}
            <b>Thông báo</b> → <b>Hương Chất Kids - CRM</b> → bật <b>Cho phép thông báo</b> (máy tính: bấm biểu
            tượng ổ khoá cạnh địa chỉ web → Thông báo → Cho phép), rồi tải lại trang.
          </p>
        )}

        {tt === "chua_bat" && (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Máy này chưa nhận thông báo.</p>
            <Button onClick={batThongBao} disabled={dangLam} className="pointer-coarse:min-h-11">
              {dangLam ? <LoaderCircle className="animate-spin" /> : <BellRing />}
              Bật thông báo
            </Button>
          </div>
        )}

        {tt === "da_bat" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2 py-1 text-sm font-semibold text-emerald-700">
              <BellRing className="size-4" aria-hidden /> Đang nhận thông báo
            </span>
            <Button variant="outline" size="sm" onClick={guiThu} disabled={dangLam}>
              <Send /> Gửi thử
            </Button>
            <Button variant="ghost" size="sm" onClick={tatThongBao} disabled={dangLam}>
              <BellOff /> Tắt trên máy này
            </Button>
          </div>
        )}
      </section>

      <section className="hc-panel p-4">
        <h2 className="font-heading mb-1 text-base">Nhận những thông báo nào</h2>
        <p className="text-muted-foreground mb-3 text-xs">Áp cho mọi máy của bạn.</p>
        <ul className="divide-border/60 divide-y">
          {loai.map((l) => (
            <li key={l.khoa} className="flex items-center justify-between gap-3 py-2.5">
              <label htmlFor={`tb-${l.khoa}`} className="min-w-0">
                <p className="text-sm font-semibold">{l.ten}</p>
                <p className="text-muted-foreground text-xs">{l.moTa}</p>
              </label>
              <Switch
                id={`tb-${l.khoa}`}
                checked={batLoai[l.khoa]}
                onCheckedChange={(v: boolean) => doiLoai(l.khoa, v)}
              />
            </li>
          ))}
        </ul>
      </section>

      {dsMay.length > 0 && (
        <section className="hc-panel p-4">
          <h2 className="font-heading mb-2 text-base">Các máy đang nhận ({dsMay.length})</h2>
          <ul className="divide-border/60 divide-y text-sm">
            {dsMay.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {m.thietBi}
                  <span className="text-muted-foreground ml-2 text-xs">
                    từ {new Date(m.luc).toLocaleDateString("vi-VN")}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={dangLam}
                  onClick={() =>
                    startTransition(async () => {
                      await goMay(m.id);
                      router.refresh();
                    })
                  }
                >
                  <Trash2 /> Gỡ
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
