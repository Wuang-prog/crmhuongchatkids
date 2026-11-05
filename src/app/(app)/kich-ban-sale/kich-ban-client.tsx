"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { luuKichBan, taoDotKichBan } from "./actions";

export type MucKb = { id: number; loai: string; tieuDe: string; noiDung: string; soHt: number; soCoDon: number; trangThai: string; nguoiDuyet: string | null };

const NHAN_LOAI: Record<string, string> = { tinh_huong: "Tình huống khách", san_pham: "Sản phẩm", do_tuoi: "Theo độ tuổi" };
const NHAN_TT: Record<string, string> = { nhap: "Chưa duyệt", da_duyet: "Đã duyệt", an: "Đã ẩn" };

export function NutChay({ projectId, dangChay, laAdmin }: { projectId: number; dangChay: boolean; laAdmin: boolean }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const chay = (pv: "thu" | "tat_ca", cau: string) => {
    if (!window.confirm(cau)) return;
    start(async () => {
      const r = await taoDotKichBan(projectId, pv);
      if (!r.ok) return void toast.error(r.loi);
      toast.success("Đã xếp hàng. Máy sẽ chạy ngầm, bắt đầu trong vòng 5 phút.");
      router.refresh();
    });
  };
  if (!laAdmin) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={dang || dangChay} onClick={() => chay("thu", "Chạy thử 1.000 hội thoại mới nhất? Tin nhắn đã che thông tin sẽ được gửi sang Anthropic.")}>
        <Play className="size-4" /> Chạy thử 1.000 hội thoại
      </Button>
      <Button size="sm" disabled={dang || dangChay} onClick={() => chay("tat_ca", "Đọc toàn bộ hội thoại còn lại? Tin nhắn đã che thông tin sẽ được gửi sang Anthropic. Tự dừng khi chạm hạn mức.")}>
        <Play className="size-4" /> Đọc toàn bộ
      </Button>
    </div>
  );
}

function DongKb({ projectId, m }: { projectId: number; m: MucKb }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [nd, setNd] = useState(m.noiDung);
  const [dang, start] = useTransition();
  const luu = (tt: string, bao: string) =>
    start(async () => {
      const r = await luuKichBan(projectId, m.id, nd, tt);
      if (!r.ok) return void toast.error(r.loi);
      toast.success(bao);
      router.refresh();
    });
  const pt = m.soHt ? Math.round((m.soCoDon / m.soHt) * 100) : 0;
  return (
    <li className="border-b last:border-0">
      <button type="button" onClick={() => setMo(!mo)} aria-expanded={mo} className="hover:bg-muted/50 flex w-full flex-wrap items-center justify-between gap-2 px-1 py-2 text-left text-sm">
        <span className="min-w-0 font-medium">{m.tieuDe}</span>
        <span className="flex shrink-0 items-center gap-2 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {m.soHt.toLocaleString("vi-VN")} hội thoại · {m.soCoDon.toLocaleString("vi-VN")} có đơn ({pt}%)
          </span>
          <span className={cn("rounded px-1.5 py-0.5", m.trangThai === "da_duyet" ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground")}>{NHAN_TT[m.trangThai] ?? m.trangThai}</span>
        </span>
      </button>
      {mo && (
        <div className="space-y-2 pb-3">
          <Textarea value={nd} onChange={(e) => setNd(e.target.value)} rows={16} aria-label={`Nội dung ${m.tieuDe}`} className="text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={dang} onClick={() => luu("da_duyet", `Đã duyệt: ${m.tieuDe}`)}>
              {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />} Đã đọc và duyệt
            </Button>
            <Button size="sm" variant="outline" disabled={dang} onClick={() => luu("nhap", "Đã lưu, chưa duyệt")}>Lưu nháp</Button>
            <Button size="sm" variant="ghost" disabled={dang} onClick={() => luu("an", "Đã ẩn khỏi SIMI AI")}>Ẩn</Button>
            {m.nguoiDuyet && <span className="text-muted-foreground text-xs">Duyệt: {m.nguoiDuyet}</span>}
          </div>
        </div>
      )}
    </li>
  );
}

export function DanhSachKb({ projectId, ds }: { projectId: number; ds: MucKb[] }) {
  const [loai, setLoai] = useState("tinh_huong");
  const hien = useMemo(() => ds.filter((d) => d.loai === loai).sort((a, b) => b.soHt - a.soHt), [ds, loai]);
  return (
    <section className="hc-panel space-y-2 p-3">
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(NHAN_LOAI).map(([k, n]) => (
          <button key={k} type="button" onClick={() => setLoai(k)} aria-pressed={loai === k} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", loai === k ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}>
            {n} ({ds.filter((d) => d.loai === k).length})
          </button>
        ))}
      </div>
      {hien.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">Chưa có kịch bản. Bấm Chạy thử để AI đọc hội thoại.</p>
      ) : (
        <ul>
          {hien.map((m) => (
            <DongKb key={`${m.id}:${m.noiDung.length}`} projectId={projectId} m={m} />
          ))}
        </ul>
      )}
    </section>
  );
}
