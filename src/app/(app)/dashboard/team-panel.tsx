import { PhoneCall, TriangleAlert } from "lucide-react";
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

function Metric({
  label,
  n,
  cls,
  bold,
}: {
  label: string;
  n: number;
  cls?: string;
  bold?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-muted-foreground text-[11px]">{label}</span>
      <span
        className={cn(
          "tabular-nums",
          bold ? "font-semibold" : "font-medium",
          cls,
        )}
      >
        {n}
      </span>
    </span>
  );
}

export function TeamPanel({
  projectName,
  rows,
}: {
  projectName: string;
  rows: TeamRow[];
}) {
  const totalStaff = rows.length;
  const totalData = rows.reduce((s, r) => s + r.tong, 0);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
          <PhoneCall className="text-primary size-4" aria-hidden />
          Đội ngũ · {projectName}
        </CardTitle>
        <span className="text-muted-foreground text-xs tabular-nums">
          {totalStaff} người · {totalData} lead đang giữ
        </span>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {rows.length === 0 && (
          <p className="text-muted-foreground py-3 text-center text-sm">
            Chưa có nhân viên nào trong job này.
          </p>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            className="border-border/60 hover:bg-muted/40 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg border px-2.5 py-2 transition-colors"
          >
            <span className="flex min-w-0 items-center gap-2">
              <UserAvatar name={r.name} className="size-7 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {r.name}
                </span>
                <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.04em] uppercase">
                  {ROLE_LABEL[r.role] ?? r.role}
                </span>
              </span>
            </span>
            {/* KHÔNG `shrink-0`: Card bọc ngoài có `overflow-hidden` (cần cho bo góc),
                nên hàng số liệu cứng đầu là bị CẮT — trên điện thoại nuốt mất cột "Nay
                chốt". Cho phép co + xuống dòng thì mọi cột luôn đọc được. */}
            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {/* Đang giữ */}
              <Metric label="Gọi" n={r.dangGoi} cls="text-primary" />
              <Metric label="Hẹn" n={r.henLai} cls="text-status-hen-lai" />
              <Metric label="Chăm" n={r.dangCham} cls="text-status-len-don" />
              <Metric label="Tổng" n={r.tong} bold />
              {/* Năng suất HÔM NAY — tách bằng vạch để không lẫn với data đang giữ */}
              <span className="border-border/70 flex flex-wrap items-center gap-x-3 gap-y-1 border-l pl-3">
                <Metric label="Nay gọi" n={r.goiHomNay} cls="text-primary" />
                <Metric label="Nay chốt" n={r.chotHomNay} cls="text-status-chot" />
                {/* Lead ôm >24h chưa chạm — chỉ hiện khi CÓ, và hiện ĐỎ: đây là tiền
                    quảng cáo đang nằm chết trong tay người này. */}
                {r.boQuen > 0 && (
                  <span
                    className="bg-status-bo/12 text-status-bo inline-flex items-center gap-1 rounded-md px-1.5 py-0.5"
                    title={`${r.boQuen} lead đã chia >24h mà chưa gọi/ghi chú lần nào`}
                  >
                    <TriangleAlert className="size-3" aria-hidden />
                    <span className="text-[11px]">Bỏ quên</span>
                    <span className="text-xs font-semibold tabular-nums">
                      {r.boQuen}
                    </span>
                  </span>
                )}
              </span>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
