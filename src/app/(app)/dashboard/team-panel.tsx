import { Crown, TriangleAlert } from "lucide-react";
import { UserAvatar } from "@/components/user-avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

export type TeamRow = {
  id: number;
  name: string;
  role: string;
  dangGoi: number; // moi + dang_goi (assigned)
  henLai: number; // hen_lai (assigned)
  dangCham: number; // resale_user_id (chot/len_don)
  tong: number; // tổng data đang giữ
  goiHomNay: number; // số cuộc gọi hôm nay (giờ VN)
  chotHomNay: number; // số đơn chốt hôm nay
  boQuen: number; // lead đã chia >24h mà người này chưa chạm lần nào
};

function Cell({
  n,
  cls,
  bold,
  muted,
}: {
  n: number;
  cls?: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        "block text-right text-sm tabular-nums",
        bold ? "font-semibold" : "font-medium",
        muted && n === 0 && "text-muted-foreground/45",
        cls,
      )}
    >
      {n}
    </span>
  );
}

export function TeamPanel({ rows }: { rows: TeamRow[] }) {
  const totalStaff = rows.length;
  const totalData = rows.reduce((s, r) => s + r.tong, 0);

  return (
    <Card className="min-h-[8.75rem] overflow-hidden">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <CardTitle className="font-heading flex items-center gap-1.5 text-base">
          <Crown className="size-4.5 text-amber-400" aria-hidden />
          Top nhân viên
        </CardTitle>
        <span className="text-muted-foreground text-xs tabular-nums">
          {totalStaff} người · {totalData} lead
        </span>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 && (
          <p className="text-muted-foreground py-3 text-center text-sm">
            Chưa có nhân viên nào trong job này.
          </p>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22.5rem] text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr className="[&>th]:px-2.5 [&>th]:py-1.5 [&>th]:text-right [&>th]:text-[11px] [&>th]:font-semibold">
                  <th>#</th>
                  <th className="text-left">Nhân sự</th>
                  <th title="Cuộc gọi hôm nay">Gọi</th>
                  <th>Chốt</th>
                  <th>Tổng</th>
                  <th>Quên</th>
                </tr>
              </thead>
              <tbody className="divide-border/70 divide-y">
                {rows.slice(0, 3).map((r, index) => (
                  <tr
                    key={r.id}
                    className="hover:bg-muted/35 transition-colors"
                  >
                    <td className="px-2.5 py-1.5 text-right text-xs font-bold text-muted-foreground">
                      {index + 1}
                    </td>
                    <td className="w-full max-w-0 px-2.5 py-1.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <UserAvatar name={r.name} className="size-7 shrink-0" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {r.name}
                          </span>
                          <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.04em] uppercase">
                            {ROLE_LABEL[r.role] ?? r.role}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <Cell n={r.goiHomNay} cls="text-primary" muted />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <Cell n={r.chotHomNay} cls="text-status-chot" muted />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <Cell n={r.tong} bold muted />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      {r.boQuen > 0 ? (
                        <span
                          className="bg-status-bo/12 text-status-bo inline-flex items-center gap-1 rounded-md px-1.5 py-0.5"
                          title={`${r.boQuen} lead đã chia >24h mà chưa gọi/ghi chú lần nào`}
                        >
                          <TriangleAlert className="size-3" aria-hidden />
                          <span className="text-xs font-semibold tabular-nums">
                            {r.boQuen}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground/40">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
