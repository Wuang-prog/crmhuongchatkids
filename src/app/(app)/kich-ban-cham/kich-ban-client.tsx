"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MOC_KICH_BAN, type NoiDungMoc } from "@/lib/kich-ban-cham";
import { luuKichBan, xoaKichBan } from "./actions";

export type KichBanHien = {
  id: number;
  ten: string;
  tuKhoa: string[];
  macDinh: boolean;
  thuTu: number;
  daDuyet: boolean;
  theoMoc: Record<string, NoiDungMoc>;
};

function Form({ projectId, k, laAdmin, xong }: { projectId: number; k: KichBanHien | null; laAdmin: boolean; xong?: () => void }) {
  const [ten, setTen] = useState(k?.ten ?? "");
  const [tuKhoa, setTuKhoa] = useState((k?.tuKhoa ?? []).join(", "));
  const [thuTu, setThuTu] = useState(String(k?.thuTu ?? 100));
  const [duyet, setDuyet] = useState(k?.daDuyet ?? false);
  const [moc, setMoc] = useState<Record<string, { cauHoi: string; tinNhan: string }>>(
    Object.fromEntries(
      MOC_KICH_BAN.map((m) => [
        String(m),
        { cauHoi: (k?.theoMoc[String(m)]?.cauHoi ?? []).join("\n"), tinNhan: k?.theoMoc[String(m)]?.tinNhan ?? "" },
      ]),
    ),
  );
  const [dang, batDau] = useTransition();

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem]">
        <label className="text-xs font-semibold">
          Nhóm sản phẩm
          <input value={ten} onChange={(e) => setTen(e.target.value)} className="border-input bg-card mt-0.5 w-full rounded-md border px-2 py-1.5 text-base font-normal md:text-sm" />
        </label>
        <label className="text-xs font-semibold">
          Từ khoá khớp tên sản phẩm (phẩy ngăn cách)
          <input
            value={tuKhoa}
            onChange={(e) => setTuKhoa(e.target.value)}
            disabled={k?.macDinh}
            placeholder={k?.macDinh ? "Mặc định: dùng khi không khớp nhóm nào" : "canxi, calci, chiều cao"}
            className="border-input bg-card mt-0.5 w-full rounded-md border px-2 py-1.5 text-base font-normal md:text-sm"
          />
        </label>
        <label className="text-xs font-semibold">
          Thứ tự
          <input value={thuTu} onChange={(e) => setThuTu(e.target.value)} inputMode="numeric" className="border-input bg-card mt-0.5 w-full rounded-md border px-2 py-1.5 text-base font-normal md:text-sm" />
        </label>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {MOC_KICH_BAN.map((m) => (
          <div key={m} className="border-border/70 rounded-lg border p-2.5">
            <p className="text-xs font-semibold">Sau {m} ngày</p>
            <label className="text-muted-foreground mt-1 block text-[11px]">
              Câu hỏi (mỗi dòng một câu)
              <textarea
                value={moc[String(m)].cauHoi}
                onChange={(e) => setMoc({ ...moc, [String(m)]: { ...moc[String(m)], cauHoi: e.target.value } })}
                rows={3}
                className="border-input bg-card text-foreground mt-0.5 w-full rounded-md border p-2 text-base md:text-sm"
              />
            </label>
            <label className="text-muted-foreground mt-1 block text-[11px]">
              Tin nhắn gợi ý ({"{ten}"} = tên khách)
              <textarea
                value={moc[String(m)].tinNhan}
                onChange={(e) => setMoc({ ...moc, [String(m)]: { ...moc[String(m)], tinNhan: e.target.value } })}
                rows={3}
                className="border-input bg-card text-foreground mt-0.5 w-full rounded-md border p-2 text-base md:text-sm"
              />
            </label>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {laAdmin ? (
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={duyet} onChange={(e) => setDuyet(e.target.checked)} />
            Đã duyệt — nội dung đúng hướng dẫn sử dụng, cho nhân viên dùng
          </label>
        ) : (
          <span className="text-muted-foreground text-xs">Lưu xong sẽ chờ admin duyệt mới hiện cho nhân viên.</span>
        )}
        <Button
          size="sm"
          disabled={dang}
          onClick={() =>
            batDau(async () => {
              const r = await luuKichBan({
                id: k?.id,
                projectId,
                ten,
                tuKhoa,
                thuTu: Number(thuTu),
                duyet,
                theoMoc: Object.fromEntries(
                  Object.entries(moc).map(([mm, x]) => [mm, { cauHoi: x.cauHoi.split("\n"), tinNhan: x.tinNhan }]),
                ),
              });
              if (r.ok) {
                toast.success("Đã lưu kịch bản");
                xong?.();
              } else toast.error(r.error);
            })
          }
        >
          {dang && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Lưu
        </Button>
        {k && !k.macDinh && (
          <Button
            size="sm"
            variant="ghost"
            disabled={dang}
            onClick={() =>
              batDau(async () => {
                if (!confirm(`Xoá kịch bản "${k.ten}"?`)) return;
                const r = await xoaKichBan(projectId, k.id);
                if (r.ok) toast.success("Đã xoá");
                else toast.error(r.error);
              })
            }
          >
            <Trash2 className="size-4" aria-hidden /> Xoá
          </Button>
        )}
      </div>
    </div>
  );
}

export function KichBanClient({ projectId, ds, laAdmin }: { projectId: number; ds: KichBanHien[]; laAdmin: boolean }) {
  const [them, setThem] = useState(false);
  return (
    <div className="space-y-4">
      {ds.map((k) => (
        <details key={k.id} className="hc-panel p-4" open={ds.length <= 2}>
          <summary className="cursor-pointer text-sm font-semibold">
            {k.ten}{" "}
            <span className={k.daDuyet ? "text-emerald-600" : "text-amber-600"}>
              · {k.daDuyet ? "Đã duyệt" : "Chờ admin duyệt"}
            </span>
            {k.macDinh && <span className="text-muted-foreground"> · mặc định</span>}
            {!k.macDinh && k.tuKhoa.length > 0 && (
              <span className="text-muted-foreground font-normal"> · khớp: {k.tuKhoa.join(", ")}</span>
            )}
          </summary>
          <div className="mt-3">
            <Form projectId={projectId} k={k} laAdmin={laAdmin} />
          </div>
        </details>
      ))}
      {them ? (
        <div className="hc-panel p-4">
          <p className="mb-2 text-sm font-semibold">Kịch bản mới</p>
          <Form projectId={projectId} k={null} laAdmin={laAdmin} xong={() => setThem(false)} />
        </div>
      ) : (
        <Button variant="outline" onClick={() => setThem(true)}>
          <Plus className="size-4" aria-hidden /> Thêm nhóm sản phẩm
        </Button>
      )}
    </div>
  );
}
