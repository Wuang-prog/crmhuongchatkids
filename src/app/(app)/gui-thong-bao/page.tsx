import { Megaphone } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { lichSuThongBaoAdmin, nguoiNhanCoThe } from "@/lib/thong-bao-admin";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { GuiThongBaoForm } from "./gui-client";

export const metadata = { title: "Gửi thông báo · Hương Chất Kids - CRM" };

/**
 * GỬI THÔNG BÁO CHO NHÂN VIÊN (01/12/2026, lib/thong-bao-admin.ts) — chỉ admin. Đẩy về máy người đã bật thông báo +
 * dải ghim đầu CRM khi người nhận mở CRM (mặc định 5 phút). Lịch sử: bao nhiêu người đã thấy.
 */
export default async function GuiThongBaoPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const [nguoi, lichSu] = await Promise.all([nguoiNhanCoThe(), lichSuThongBaoAdmin()]);
  return (
    <div className="space-y-4">
      <PageHeader
        icon={Megaphone}
        title="Gửi thông báo"
        description="Viết thông báo cho nhân viên: hiện trên điện thoại (ai đã bật thông báo) và ghim trên đầu CRM khi họ mở CRM."
      />
      <GuiThongBaoForm nguoi={nguoi} />
      <section className="hc-panel space-y-2 border p-3">
        <h2 className="font-semibold">Đã gửi</h2>
        {!lichSu.length && <p className="text-muted-foreground text-sm">Chưa gửi thông báo nào.</p>}
        <ul className="divide-y">
          {lichSu.map((x) => (
            <li key={x.id} className="space-y-0.5 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b>{x.tieuDe}</b>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {formatDateTime(new Date(x.taoLuc))} · {x.nguoiGui}
                </span>
              </div>
              <p className="whitespace-pre-wrap">{x.noiDung}</p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {x.soXem}/{x.soNhan} người đã thấy trên CRM · {x.soMay} máy nhận thông báo đẩy · hiện {x.phut} phút
                {x.chuaXem.length > 0 && ` · chưa thấy: ${x.chuaXem.join(", ")}${x.soNhan - x.soXem > x.chuaXem.length ? "…" : ""}`}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
