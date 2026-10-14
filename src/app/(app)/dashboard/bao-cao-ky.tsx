import Link from "next/link";
import { BadgeDollarSign, ClipboardList, Download, Layers, Percent, ShoppingBag, Store, UsersRound } from "lucide-react";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { soLieuKyNhanh } from "@/lib/bao-cao-tong-the";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatMoneyCompact } from "@/lib/format";
import { pct, TheSo } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";
import { BangNguonDon } from "@/components/bang-nguon-don";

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
          nhan={s.san ? `Doanh thu đội bán · ${ky.nhan}` : `Doanh thu ${ky.nhan}`}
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
      {/* DOANH THU THEO NGUỒN (05/10/2026): Shopee đứng riêng + tổng hai nguồn. Thẻ trên
          vẫn là doanh thu đội bán (đơn CRM/Nhanh) — Shopee không gắn khách/nhân viên. */}
      {s.san && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link href={`/doanh-thu-shopee?${q}`} className="block">
            <TheSo
              Icon={Store}
              nhan={`Doanh thu Shopee · ${ky.nhan}`}
              giaTri={formatMoneyCompact(s.san.nay.doanhThu)}
              mau="text-orange-600 dark:text-orange-400"
              phu={<SoKyTruoc nay={s.san.nay.doanhThu} truoc={s.san.truoc.doanhThu} nhan={s.kyTruoc.nhan} />}
            />
          </Link>
          <TheSo
            Icon={ShoppingBag}
            nhan="Đơn Shopee"
            giaTri={s.san.nay.soDon.toLocaleString("vi-VN")}
            phu={`thực nhận ${formatMoneyCompact(s.san.nay.thucNhan)} · huỷ/hoàn ${s.san.nay.huyHoan}`}
          />
          <TheSo
            Icon={Layers}
            nhan="Tổng doanh thu (2 nguồn)"
            giaTri={formatMoneyCompact(s.doanhThu.doanhThu + s.san.nay.doanhThu)}
            phu={
              <SoKyTruoc
                nay={s.doanhThu.doanhThu + s.san.nay.doanhThu}
                truoc={s.doanhThuTruoc.doanhThu + s.san.truoc.doanhThu}
                nhan={s.kyTruoc.nhan}
              />
            }
          />
          <TheSo
            Icon={Percent}
            nhan="Tỷ trọng nguồn"
            giaTri={pct(tiLe(s.san.nay.doanhThu, s.doanhThu.doanhThu + s.san.nay.doanhThu))}
            phu={`Shopee · đội bán ${pct(tiLe(s.doanhThu.doanhThu, s.doanhThu.doanhThu + s.san.nay.doanhThu))}`}
          />
        </div>
      )}
      {/* 14/10/2026 — doanh thu chia theo NGUỒN ĐƠN Nhanh (lib/doanh-thu-nguon.ts). */}
      <BangNguonDon projectId={projectId} ky={ky} kyTruoc={s.kyTruoc} nhanKy={ky.nhan} nhanKyTruoc={s.kyTruoc.nhan} user={user} />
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
