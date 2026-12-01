"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellOff, LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROLE_LABEL } from "@/lib/format";
import type { NguoiNhanTb } from "@/lib/thong-bao-admin";
import { guiThongBaoNhanVien } from "./actions";
import { NOI_DUNG_TOI_DA, PHUT_HIEN_MAC_DINH, TIEU_DE_TOI_DA, VAI_TRO_SALE } from "@/lib/thong-bao-admin-thuan";

const laSale = (r: string) => (VAI_TRO_SALE as readonly string[]).includes(r);

export function GuiThongBaoForm({ nguoi }: { nguoi: NguoiNhanTb[] }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const [tieuDe, setTieuDe] = useState("");
  const [noiDung, setNoiDung] = useState("");
  const [phut, setPhut] = useState(String(PHUT_HIEN_MAC_DINH));
  const [chon, setChon] = useState<Set<number>>(() => new Set(nguoi.filter((n) => laSale(n.role)).map((n) => n.id)));
  const [job, setJob] = useState("");
  const jobs = useMemo(() => [...new Set(nguoi.flatMap((n) => n.jobs))].sort(), [nguoi]);
  const vaiTro = useMemo(() => [...new Set(nguoi.map((n) => n.role))], [nguoi]);
  const hien = nguoi.filter((n) => !job || n.jobs.includes(job));

  const bat = (id: number) =>
    setChon((s) => {
      const m = new Set(s);
      if (m.has(id)) m.delete(id);
      else m.add(id);
      return m;
    });
  const chonNhom = (ds: NguoiNhanTb[], co: boolean) =>
    setChon((s) => {
      const m = new Set(s);
      for (const n of ds) if (co) m.add(n.id);
      else m.delete(n.id);
      return m;
    });

  const gui = () => {
    if (!tieuDe.trim() || !noiDung.trim()) return void toast.error("Nhập tiêu đề và nội dung.");
    if (!chon.size) return void toast.error("Chọn người nhận.");
    if (!window.confirm(`Gửi thông báo "${tieuDe.trim()}" cho ${chon.size} người?`)) return;
    start(async () => {
      const r = await guiThongBaoNhanVien({ tieuDe, noiDung, phut: Number(phut), userIds: [...chon] });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(r.tinNhan);
      setTieuDe("");
      setNoiDung("");
      router.refresh();
    });
  };

  return (
    <section className="hc-panel space-y-3 border p-3">
      <div className="space-y-1">
        <label htmlFor="tb-tieu-de" className="text-sm font-medium">
          Tiêu đề
        </label>
        <Input id="tb-tieu-de" value={tieuDe} maxLength={TIEU_DE_TOI_DA} onChange={(e) => setTieuDe(e.target.value)} placeholder="VD: Họp đội 14h hôm nay" />
      </div>
      <div className="space-y-1">
        <label htmlFor="tb-noi-dung" className="text-sm font-medium">
          Nội dung
        </label>
        <Textarea id="tb-noi-dung" rows={4} value={noiDung} maxLength={NOI_DUNG_TOI_DA} onChange={(e) => setNoiDung(e.target.value)} />
        <p className="text-muted-foreground text-right text-xs tabular-nums">
          {noiDung.length}/{NOI_DUNG_TOI_DA}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="tb-phut">Hiện trên đầu CRM trong</label>
        <Input id="tb-phut" type="number" min={1} max={120} value={phut} onChange={(e) => setPhut(e.target.value)} className="w-20" />
        <span>phút (tính từ lúc người nhận mở CRM)</span>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Người nhận ({chon.size})</span>
          {jobs.length > 1 && (
            <select value={job} onChange={(e) => setJob(e.target.value)} className="border-input bg-background h-8 rounded-md border px-2 text-sm" aria-label="Lọc theo job">
              <option value="">Mọi job</option>
              {jobs.map((j) => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" variant="outline" className="h-8" onClick={() => chonNhom(hien.filter((n) => laSale(n.role)), true)}>
            + Đội bán
          </Button>
          {vaiTro.map((r) => (
            <Button key={r} size="sm" variant="ghost" className="h-8" onClick={() => chonNhom(hien.filter((n) => n.role === r), true)}>
              + {ROLE_LABEL[r] ?? r}
            </Button>
          ))}
          <Button size="sm" variant="ghost" className="h-8" onClick={() => chonNhom(nguoi, false)}>
            Bỏ chọn hết
          </Button>
        </div>
        <ul className="grid max-h-80 gap-x-3 overflow-y-auto rounded-lg border p-1 sm:grid-cols-2 lg:grid-cols-3">
          {hien.map((n) => (
            <li key={n.id}>
              <label className="hover:bg-muted/40 flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm pointer-coarse:min-h-11">
                <input type="checkbox" className="size-4" checked={chon.has(n.id)} onChange={() => bat(n.id)} />
                <span className="min-w-0 flex-1 truncate">
                  {n.ten} <span className="text-muted-foreground text-xs">· {ROLE_LABEL[n.role] ?? n.role}</span>
                </span>
                {!n.coMay && <BellOff className="text-muted-foreground size-3.5 shrink-0" aria-label="Chưa bật thông báo trên máy" />}
              </label>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground flex items-center gap-1 text-xs">
          <BellOff className="size-3.5" aria-hidden /> = chưa bật thông báo trên điện thoại: chỉ thấy khi mở CRM.
        </p>
      </div>

      <Button onClick={gui} disabled={dang}>
        {dang ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
        Gửi thông báo
      </Button>
    </section>
  );
}
