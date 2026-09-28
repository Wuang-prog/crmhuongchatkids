"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MOC_KICH_BAN, type NoiDungMoc } from "@/lib/kich-ban-cham";
import { aiDeXuatNhom, aiSoan, luuKichBan, xoaKichBan } from "./actions";
import type { NhomSanPham } from "@/lib/ai/kich-ban-ai";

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

/**
 * AI SOẠN KỊCH BẢN (28/09/2026 — chủ: "bảo AI đọc phân tích và đưa ra câu hỏi"). Bước 1: AI
 * gom sản phẩm bán chạy thành nhóm. Bước 2: mỗi nhóm bấm "AI soạn" — AI đọc tin nhắn nhanh,
 * cách nhân viên hướng dẫn, tin khách nhắn sau khi nhận hàng (+ hướng dẫn admin dán) → lưu
 * kịch bản CHƯA DUYỆT. Admin đọc, sửa, tick duyệt. Xem lib/ai/kich-ban-ai.ts.
 */
function AiSoan({ projectId }: { projectId: number }) {
  const router = useRouter();
  const [nhom, setNhom] = useState<NhomSanPham[] | null>(null);
  const [huongDan, setHuongDan] = useState<Record<string, string>>({});
  const [xong, setXong] = useState<Record<string, string[]>>({});
  const [dangNhom, batDauNhom] = useTransition();
  const [dangSoan, setDangSoan] = useState<string | null>(null);

  return (
    <section className="hc-panel space-y-3 border-violet-200 p-4 dark:border-violet-900">
      <div className="flex flex-wrap items-center gap-3">
        <Sparkles className="size-5 text-violet-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">AI soạn kịch bản từ dữ liệu thật</p>
          <p className="text-muted-foreground text-xs">
            AI đọc sản phẩm bán chạy 90 ngày, tin nhắn nhanh, cách nhân viên đã hướng dẫn khách, và những gì khách nhắn sau khi nhận hàng — rồi soạn câu hỏi cho 4 mốc. Kết quả lưu ở trạng thái <b>chờ duyệt</b>: bạn đọc, sửa, tick duyệt mới tới tay nhân viên.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={dangNhom}
          onClick={() =>
            batDauNhom(async () => {
              const r = await aiDeXuatNhom(projectId);
              if (r.ok) setNhom(r.nhom);
              else toast.error(r.error);
            })
          }
        >
          {dangNhom ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {nhom ? "Đề xuất lại nhóm" : "AI đề xuất nhóm sản phẩm"}
        </Button>
      </div>
      {nhom && nhom.length === 0 && (
        <p className="text-muted-foreground text-sm">Không còn nhóm sản phẩm nào chưa có kịch bản.</p>
      )}
      {nhom?.map((n) => (
        <div key={n.ten} className="border-border/70 space-y-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <b>{n.ten}</b>
            <span className="text-muted-foreground text-xs">
              {n.soDon} đơn · khớp: {n.tuKhoa.join(", ")}
            </span>
          </div>
          <p className="text-muted-foreground text-xs">{n.sanPham.join(" · ")}</p>
          <textarea
            value={huongDan[n.ten] ?? ""}
            onChange={(e) => setHuongDan({ ...huongDan, [n.ten]: e.target.value })}
            rows={2}
            placeholder="(Nên có) Dán hướng dẫn sử dụng / thông tin sản phẩm đã duyệt — AI ưu tiên nguồn này, không có thì để trống chỗ liều dùng."
            className="border-input bg-card w-full rounded-md border p-2 text-base md:text-xs"
          />
          {xong[n.ten] ? (
            <div className="rounded-md bg-emerald-50 p-2 text-xs dark:bg-emerald-950/30">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">Đã soạn — xem kịch bản &quot;{n.ten} (AI soạn)&quot; bên dưới, sửa rồi tick duyệt.</p>
              {xong[n.ten].length > 0 && (
                <>
                  <p className="mt-1 font-semibold">Cần kiểm tra trước khi duyệt:</p>
                  <ul className="list-disc pl-5">
                    {xong[n.ten].map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : (
            <Button
              size="sm"
              disabled={dangSoan !== null}
              onClick={async () => {
                setDangSoan(n.ten);
                const r = await aiSoan({ projectId, ten: n.ten, tuKhoa: n.tuKhoa, sanPham: n.sanPham, huongDan: huongDan[n.ten] ?? "" });
                setDangSoan(null);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                setXong({ ...xong, [n.ten]: r.canDuyet });
                toast.success(`AI đã soạn kịch bản "${n.ten}" — chờ bạn duyệt`);
                router.refresh();
              }}
            >
              {dangSoan === n.ten ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              {dangSoan === n.ten ? "AI đang đọc & soạn (~1 phút)…" : "AI soạn kịch bản"}
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

export function KichBanClient({ projectId, ds, laAdmin }: { projectId: number; ds: KichBanHien[]; laAdmin: boolean }) {
  const [them, setThem] = useState(false);
  return (
    <div className="space-y-4">
      {laAdmin && <AiSoan projectId={projectId} />}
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
