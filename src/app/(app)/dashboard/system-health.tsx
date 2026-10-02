import fs from "node:fs/promises";
import path from "node:path";
import { Activity } from "lucide-react";
import { docNhipCron } from "@/lib/cron-heartbeat";
import { cn } from "@/lib/utils";

// SỨC KHỎE HỆ THỐNG — admin nhìn phát biết cron nào chết, backup có tươi không.
// "Hệ thống lớn không âm thầm hỏng" cần cái này. Chỉ đọc, không tự sửa gì.

const CRONS: { name: string; label: string; maxPhut: number }[] = [
  { name: "keo-hoi-thoai", label: "Kéo hội thoại Facebook", maxPhut: 20 },
  { name: "sync-order-status", label: "Đồng bộ trạng thái đơn", maxPhut: 180 },
  { name: "import-nhanh-success", label: "Nhập đơn giao thành công (Nhanh)", maxPhut: 26 * 60 },
  { name: "webhook-nhanh", label: "Webhook đơn Nhanh (tức thì)", maxPhut: 12 * 60 },
  { name: "nhap-don-nhanh-moi", label: "Nhập đơn lên thẳng trên Nhanh", maxPhut: 60 },
  { name: "sync-nhanh-products", label: "Đồng bộ sản phẩm Nhanh", maxPhut: 26 * 60 },
  { name: "sinh-viec-cham", label: "Sinh việc chăm sóc", maxPhut: 26 * 60 },
  { name: "cleanup-page-views", label: "Dọn pageview cũ", maxPhut: 26 * 60 },
  { name: "tinh-hang-khach", label: "Tính hạng khách", maxPhut: 26 * 60 },
];

const BACKUP_MAX_PHUT = 30 * 60; // backup dump 3h sáng → quá 30h là có vấn đề

function truoc(luc: Date | null, now: number): string {
  if (!luc) return "chưa chạy lần nào";
  const phut = Math.round((now - luc.getTime()) / 60000);
  if (phut < 1) return "vừa xong";
  if (phut < 60) return `${phut} phút trước`;
  const gio = Math.round(phut / 60);
  if (gio < 48) return `${gio} giờ trước`;
  return `${Math.round(gio / 24)} ngày trước`;
}

async function tuoiBackup(): Promise<Date | null> {
  try {
    const dir = "/srv/backup";
    const files = (await fs.readdir(dir)).filter(
      (f) => f.startsWith("hc_crm-") && f.endsWith(".dump"),
    );
    let moiNhat = 0;
    for (const f of files) {
      const st = await fs.stat(path.join(dir, f));
      if (st.mtimeMs > moiNhat) moiNhat = st.mtimeMs;
    }
    return moiNhat ? new Date(moiNhat) : null;
  } catch {
    return null; // máy build (Windows) không có /srv/backup — bỏ qua êm
  }
}

function Dong({
  label,
  luc,
  maxPhut,
  ok,
  now,
}: {
  label: string;
  luc: Date | null;
  maxPhut: number;
  ok: boolean;
  now: number;
}) {
  const tre = !luc || now - luc.getTime() > maxPhut * 60000;
  const do_ = tre || !ok;
  return (
    <div className="flex items-center gap-2 py-1 text-sm">
      <span
        className={cn(
          "size-2 shrink-0 rounded-full",
          do_ ? "bg-destructive" : "bg-emerald-500",
        )}
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn("shrink-0 text-xs tabular-nums", do_ ? "text-destructive font-medium" : "text-muted-foreground")}>
        {do_ && luc ? "TRỄ · " : ""}
        {truoc(luc, now)}
      </span>
    </div>
  );
}

export async function SystemHealth() {
  const [nhip, backup] = await Promise.all([docNhipCron(), tuoiBackup()]);
  // Server component chạy mỗi request — lấy giờ hiện tại tại đây là chủ đích.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  const coVanDe =
    CRONS.some((c) => {
      const h = nhip.get(c.name);
      return !h?.ranAt || now - h.ranAt.getTime() > c.maxPhut * 60000 || !h.ok;
    }) ||
    !backup ||
    now - backup.getTime() > BACKUP_MAX_PHUT * 60000;

  return (
    <details className="border-border rounded-xl border" open={coVanDe}>
      <summary className="flex cursor-pointer items-center gap-2 p-3 text-sm font-medium">
        <Activity className="size-4" aria-hidden />
        Sức khỏe hệ thống
        <span
          className={cn(
            "ml-auto rounded-full px-2 py-0.5 text-xs font-semibold",
            coVanDe
              ? "bg-destructive/15 text-destructive"
              : "bg-emerald-500/15 text-emerald-600",
          )}
        >
          {coVanDe ? "Cần xem" : "Bình thường"}
        </span>
      </summary>
      <div className="border-border/60 border-t px-3 pb-2">
        {CRONS.map((c) => {
          const h = nhip.get(c.name);
          return (
            <Dong
              key={c.name}
              label={c.label}
              luc={h?.ranAt ?? null}
              maxPhut={c.maxPhut}
              ok={h?.ok ?? true}
              now={now}
            />
          );
        })}
        <Dong
          label="Sao lưu CSDL (dump gần nhất)"
          luc={backup}
          maxPhut={BACKUP_MAX_PHUT}
          ok={true}
          now={now}
        />
      </div>
    </details>
  );
}
