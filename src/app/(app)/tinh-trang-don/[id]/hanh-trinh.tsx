import { Route, Truck } from "lucide-react";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { hanhTrinhDon } from "@/lib/nhanh-hanh-trinh";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Hành trình đơn đọc thẳng từ Nhanh (lib/nhanh-hanh-trinh.ts): lịch trình hãng VC + thao tác trên Nhanh. */
export async function HanhTrinhDonNhanh({ projectId, maNhanh }: { projectId: number; maNhanh: string }) {
  const cred = await layCauHinhNhanh(projectId);
  if (!cred) return null;
  const h = await hanhTrinhDon(maNhanh, cred);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="hc-panel p-3 text-sm">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 font-semibold">
          <Truck className="size-4" aria-hidden /> Hành trình vận chuyển{h.hang ? ` · ${h.hang}` : ""}
        </h2>
        {!h.ok && <p className="text-muted-foreground text-xs">{h.loi}</p>}
        {h.ok && h.vanChuyen.length === 0 && <p className="text-muted-foreground text-xs">Hãng vận chuyển chưa có lịch trình (đơn chưa gửi hãng hoặc hãng chưa cập nhật).</p>}
        <ol className="relative space-y-3 border-l pl-4">
          {h.vanChuyen.map((m, i) => (
            <li key={i} className="relative">
              <span className={cn("absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-white dark:border-zinc-900", i === 0 ? "bg-primary" : "bg-muted-foreground/40")} />
              <p className={cn("font-medium", i === 0 && "text-primary")}>{m.buoc}</p>
              <p>{m.noiDung}</p>
              <p className="text-muted-foreground text-xs tabular-nums">{formatDateTime(m.luc)}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="hc-panel p-3 text-sm">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 font-semibold">
          <Route className="size-4" aria-hidden /> Lịch sử thao tác trên Nhanh
        </h2>
        {!h.ok && <p className="text-muted-foreground text-xs">{h.loi}</p>}
        {h.ok && h.thaoTac.length === 0 && <p className="text-muted-foreground text-xs">Chưa có thao tác nào.</p>}
        <ul className="divide-y">
          {h.thaoTac.map((t, i) => (
            <li key={i} className="flex gap-3 py-1.5">
              <span className="text-muted-foreground w-28 shrink-0 text-xs tabular-nums">{formatDateTime(t.luc)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{t.buoc}</span>
                {(t.tu || t.den) && (
                  <span className="text-muted-foreground">
                    {" "}· {t.tu ?? "—"} → <b className="text-foreground">{t.den ?? "—"}</b>
                  </span>
                )}
                {t.boi && <span className="text-muted-foreground block text-xs">bởi {t.boi}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
