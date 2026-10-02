import Link from "next/link";
import { BadgeDollarSign, ClipboardList, Download, Percent, ShoppingBag, UsersRound } from "lucide-react";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { soLieuKyNhanh } from "@/lib/bao-cao-tong-the";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatMoneyCompact } from "@/lib/format";
import { pct, TheSo } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";

/**
 * BÁO CÁO THEO KỲ trên Dashboard (02/10/2026 — chủ: "phần dashboard thêm lọc báo cáo theo
 * ngày"). Lọc ngày / tháng / năm (`?ky=&v=`, mặc định HÔM NAY), so với kỳ liền trước, nút
 * mở báo cáo tổng thể + tải Excel. Các thẻ "hôm nay / tháng này" bên dưới giữ nguyên —
 * đó là số vận hành hằng ngày.
 */
export async function BaoCaoKy({ projectId, ky, user }: { projectId: number; ky: Ky; user: Pick<User, "role"> }) {
  const s = await soLieuKyNhanh(projectId, ky, user);
  const huy = tiLe(s.soDonHuyHoan, s.tongDonLen);
  const q = `ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TheSo
          Icon={BadgeDollarSign}
          nhan={`Doanh thu ${ky.nhan}`}
          giaTri={formatMoneyCompact(s.doanhThu.doanhThu)}
          phu={<SoKyTruoc nay={s.doanhThu.doanhThu} truoc={s.doanhThuTruoc.doanhThu} nhan={s.kyTruoc.nhan} />}
        />
        <TheSo
          Icon={ShoppingBag}
          nhan="Đơn thành công"
          giaTri={s.doanhThu.soDon.toLocaleString("vi-VN")}
          phu={`TB ${formatMoneyCompact(s.doanhThu.giaTriTb)}/đơn`}
        />
        <TheSo
          Icon={Percent}
          nhan="Huỷ / hoàn"
          giaTri={pct(huy)}
          mau={huy != null && huy >= 15 ? "text-rose-600" : undefined}
          phu={`${s.soDonHuyHoan}/${s.tongDonLen} đơn lên`}
        />
        <TheSo
          Icon={UsersRound}
          nhan="Lead landing mới"
          giaTri={s.lead.landing.toLocaleString("vi-VN")}
          phu={`đã mua ${s.lead.daMua} · chốt ${pct(s.lead.tiLeChot)}`}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/bao-cao-tong-the?${q}`}
          className="border-input bg-card hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium pointer-coarse:h-11"
        >
          <ClipboardList className="size-4" aria-hidden /> Xem báo cáo tổng thể
        </Link>
        <a
          href={`/api/export/bao-cao-tong-the?project=${projectId}&${q}`}
          className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium pointer-coarse:h-11"
        >
          <Download className="size-4" aria-hidden /> Tải Excel chi tiết
        </a>
      </div>
    </div>
  );
}

function SoKyTruoc({ nay, truoc, nhan }: { nay: number; truoc: number; nhan: string }) {
  const td = thayDoi(nay, truoc);
  if (td == null) return <>{nhan}: chưa có</>;
  return (
    <span>
      <span className={cn("font-medium tabular-nums", td >= 0 ? "text-emerald-600" : "text-rose-600")}>
        {td > 0 ? "+" : ""}
        {pct(td)}
      </span>{" "}
      so với {nhan}
    </span>
  );
}

export function BaoCaoKyCho() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="hc-panel h-[88px] animate-pulse" />
      ))}
    </div>
  );
}
