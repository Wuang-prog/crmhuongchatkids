"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL } from "@/lib/format";
import { datQuyenZaloOA, datQuyenZaloOANhieu } from "./actions";

type Dong = { id: number; ten: string; role: string; xem: boolean };

export function QuyenZaloForm({ ds }: { ds: Dong[] }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const [xem, setXem] = useState<Map<number, boolean>>(() => new Map(ds.map((d) => [d.id, d.xem])));
  const soCo = [...xem.values()].filter(Boolean).length;

  const doi = (id: number, bat: boolean) => {
    setXem((m) => new Map(m).set(id, bat));
    start(async () => {
      const r = await datQuyenZaloOA({ userId: id, bat });
      if (!r.ok) {
        setXem((m) => new Map(m).set(id, !bat));
        return void toast.error(r.loi);
      }
      router.refresh();
    });
  };
  const tatCa = (bat: boolean) => {
    if (!window.confirm(bat ? `Cho cả ${ds.length} người xem Zalo OA?` : "Bỏ quyền xem Zalo OA của tất cả?")) return;
    start(async () => {
      const r = await datQuyenZaloOANhieu({ userIds: ds.map((d) => d.id), bat });
      if (!r.ok) return void toast.error(r.loi);
      setXem(new Map(ds.map((d) => [d.id, bat])));
      toast.success(bat ? "Đã cho tất cả xem Zalo OA." : "Đã bỏ quyền của tất cả.");
      router.refresh();
    });
  };

  return (
    <section className="hc-panel space-y-3 border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Đang được xem: {soCo}/{ds.length} người</span>
        <Button size="sm" variant="outline" className="h-8" disabled={dang} onClick={() => tatCa(true)}>
          Cho tất cả
        </Button>
        <Button size="sm" variant="ghost" className="h-8" disabled={dang} onClick={() => tatCa(false)}>
          Bỏ tất cả
        </Button>
      </div>
      {!ds.length && <p className="text-muted-foreground text-sm">Chưa có nhân viên nào.</p>}
      <ul className="grid gap-x-3 rounded-lg border p-1 sm:grid-cols-2 lg:grid-cols-3">
        {ds.map((d) => (
          <li key={d.id}>
            <label className="hover:bg-muted/40 flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm pointer-coarse:min-h-11">
              <input
                type="checkbox"
                className="size-4"
                checked={xem.get(d.id) ?? false}
                disabled={dang}
                onChange={(e) => doi(d.id, e.target.checked)}
              />
              <span className="min-w-0 flex-1 truncate">
                {d.ten} <span className="text-muted-foreground text-xs">· {ROLE_LABEL[d.role] ?? d.role}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        Người được tick thấy mục <b>Zalo OA</b> trên thanh bên, trả lời và giao hội thoại Zalo, nhận thông báo khi khách
        nhắn OA. Bỏ tick là mất quyền ngay.
      </p>
    </section>
  );
}
