"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { datMucTieuNguoi, doiTenTeam, ganTeam, taoTeam, xoaTeam } from "./actions";

type Team = { id: number; ten: string };
/** Một TÀI KHOẢN người dùng của job (id = users.id). `daNoi` = đã có dòng nhân sự nối tài khoản. */
type NguoiQL = { id: number; ten: string; vaiTro: string; teamId: number | null; mucTieu: number | null; daNoi: boolean };

/**
 * CÔNG CỤ CỦA ADMIN (01/10/2026): tạo / đổi tên / xoá team, chia từng người vào team, đặt
 * mục tiêu doanh thu tháng cho từng người (dashboard Sale page đọc mục tiêu này).
 */
export function QuanLyTeam({
  projectId,
  teams,
  nguoi,
  thang,
}: {
  projectId: number;
  teams: Team[];
  nguoi: NguoiQL[];
  thang: string;
}) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const [tenMoi, setTenMoi] = useState("");

  const chay = (f: () => Promise<{ ok: true } | { ok: false; loi: string }>, xong: string) =>
    start(async () => {
      const r = await f();
      if (!r.ok) return void toast.error(r.loi);
      toast.success(xong);
      router.refresh();
    });

  return (
    <details className="hc-panel" open={teams.length === 0}>
      <summary className="font-heading flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm">
        <Settings2 className="size-4" aria-hidden /> Chia team &amp; mục tiêu (admin)
        {dang && <LoaderCircle className="size-4 animate-spin" />}
      </summary>
      <div className="space-y-4 border-t p-3">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Team</h3>
          <ul className="flex flex-wrap gap-2">
            {teams.map((t) => (
              <li key={t.id} className="bg-muted/50 flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-3 text-sm">
                {t.ten}
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7 pointer-coarse:size-10"
                  aria-label={`Đổi tên ${t.ten}`}
                  onClick={() => {
                    const ten = prompt("Tên mới cho team", t.ten);
                    if (ten && ten.trim() !== t.ten) chay(() => doiTenTeam(projectId, t.id, ten), "Đã đổi tên");
                  }}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive size-7 pointer-coarse:size-10"
                  aria-label={`Xoá ${t.ten}`}
                  onClick={() => {
                    if (confirm(`Xoá team "${t.ten}"? Thành viên về "Chưa vào nhóm".`))
                      chay(() => xoaTeam(projectId, t.id), "Đã xoá team");
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              chay(() => taoTeam(projectId, tenMoi), "Đã tạo team");
              setTenMoi("");
            }}
          >
            <Input value={tenMoi} onChange={(e) => setTenMoi(e.target.value)} placeholder="Tên team mới, vd Team A" className="h-9 max-w-xs pointer-coarse:h-11" />
            <Button type="submit" size="sm" disabled={!tenMoi.trim() || dang} className="pointer-coarse:h-11">
              <Plus className="size-4" /> Tạo team
            </Button>
          </form>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            Chia người vào team · mục tiêu tháng {thang.slice(5)}/{thang.slice(0, 4)}
          </h3>
          <p className="text-muted-foreground text-xs">
            Danh sách = <b>tài khoản người dùng</b> của job. Xếp team / đặt mục tiêu là tự nối tài khoản với dòng nhân sự
            ở trang Sale &amp; CSKH (trùng tên thì nối vào dòng có sẵn, chưa có thì tạo mới) — số liệu tính đúng cho
            từng người. Mục tiêu nhập theo triệu đồng; để trống = xoá. Đổi tháng ở bộ lọc phía trên (chọn “Tháng”).
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">Người</th>
                  <th className="py-1.5 pr-2 font-medium">Team</th>
                  <th className="py-1.5 font-medium">Mục tiêu tháng (triệu)</th>
                </tr>
              </thead>
              <tbody>
                {nguoi.map((n) => (
                  <tr key={n.id} className="border-border/60 border-b last:border-0">
                    <td className="py-1.5 pr-2">
                      {n.ten} <span className="text-muted-foreground text-[10px] uppercase">{n.vaiTro}</span>
                      {!n.daNoi && <span className="ml-1 text-[10px] text-amber-600">· chưa nối số liệu</span>}
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={n.teamId ?? ""}
                        disabled={dang}
                        onChange={(e) =>
                          chay(() => ganTeam(projectId, n.id, e.target.value ? Number(e.target.value) : null), `Đã chuyển ${n.ten}`)
                        }
                        aria-label={`Team của ${n.ten}`}
                        className="border-input bg-background h-9 rounded-md border px-2 text-sm pointer-coarse:h-11"
                      >
                        <option value="">— Chưa vào nhóm —</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.ten}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5">
                      <MucTieuO
                        key={`${n.id}-${thang}-${n.mucTieu}`}
                        ban={n.mucTieu}
                        dang={dang}
                        onLuu={(v) => chay(() => datMucTieuNguoi(projectId, n.id, thang, v), `Đã lưu mục tiêu ${n.ten}`)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </details>
  );
}

function MucTieuO({ ban, dang, onLuu }: { ban: number | null; dang: boolean; onLuu: (v: number | null) => void }) {
  const [v, setV] = useState(ban ? String(ban / 1e6) : "");
  const doi = v !== (ban ? String(ban / 1e6) : "");
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const so = v.trim() ? Number(v.replace(",", ".")) : null;
        if (so != null && (!Number.isFinite(so) || so < 0)) return void toast.error("Nhập số triệu, vd 150");
        onLuu(so == null ? null : Math.round(so * 1e6));
      }}
    >
      <Input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" placeholder="vd 150" className="h-9 w-24 tabular-nums pointer-coarse:h-11" />
      <Button type="submit" size="sm" variant={doi ? "default" : "outline"} disabled={dang || !doi} className="pointer-coarse:h-11">
        Lưu
      </Button>
    </form>
  );
}
