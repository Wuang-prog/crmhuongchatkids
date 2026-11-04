import Link from "next/link";
import { BadgeDollarSign, ClipboardList, Download, Globe, Headset, MessagesSquare, Percent, PhoneCall, ShoppingBag, Shuffle, Store, UsersRound, type LucideIcon } from "lucide-react";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { soLieuKyNhanh } from "@/lib/bao-cao-tong-the";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { doanhThuTheoNguon } from "@/lib/doanh-thu-nguon";
import { gomNhomNguon, type DongNhom, type NhomNguon } from "@/lib/nhom-nguon-don";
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
  // 04/11/2026 — chủ: đơn thành công, % huỷ/hoàn, lead tính theo TẤT CẢ nguồn (gồm Shopee), khớp thẻ Tổng doanh số.
  const huyTong = s.soDonHuyHoan + (s.san?.nay.huyHoan ?? 0);
  const lenTong = s.tongDonLen + (s.san ? s.san.nay.soDon + s.san.nay.huyHoan : 0);
  const huy = tiLe(huyTong, lenTong);
  const q =`ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`;
  const dsNguon = await doanhThuTheoNguon(projectId, ky, s.kyTruoc, user);
  const nhom = gomNhomNguon(
    dsNguon,
    s.san ? { soDon: s.san.nay.soDon, doanhThu: s.san.nay.doanhThu, doanhThuTruoc: s.san.truoc.doanhThu } : null,
  );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TheSo
          Icon={BadgeDollarSign}
          nhan={`Tổng doanh số · ${ky.nhan}`}
          giaTri={formatMoneyCompact(nhom.tong)}
          mau="text-primary"
          phu={
            <span className="flex flex-col gap-0.5">
              <span className="tabular-nums">
                {formatMoney(nhom.tong)} · {nhom.tongDon.toLocaleString("vi-VN")} đơn
              </span>
              <SoKyTruoc nay={nhom.tong} truoc={nhom.tongTruoc} nhan={s.kyTruoc.nhan} />
            </span>
          }
        />
        <TheSo
          Icon={ShoppingBag}
          nhan="Đơn thành công (tất cả nguồn)"
          giaTri={nhom.tongDon.toLocaleString("vi-VN")}
          phu={`TB ${formatMoneyCompact(nhom.tongDon ? Math.round(nhom.tong / nhom.tongDon) : 0)}/đơn`}
        />
        <TheSo
          Icon={Percent}
          nhan="Huỷ / hoàn (tất cả nguồn)"
          giaTri={pct(huy)}
          mau={huy != null && huy >= 15 ? "text-rose-600" : undefined}
          phu={`${huyTong}/${lenTong} đơn lên`}
        />
        <TheSo
          Icon={UsersRound}
          nhan="Lead mới (tất cả)"
          giaTri={s.lead.tatCa.toLocaleString("vi-VN")}
          phu={`đã mua ${s.lead.tatCaMua.toLocaleString("vi-VN")} · chốt ${pct(s.lead.tiLeChotTatCa)} · landing ${s.lead.landing.toLocaleString("vi-VN")} · hộp thư ${s.lead.hopThu.toLocaleString("vi-VN")}`}
        />
      </div>
      {/* DOANH SỐ THEO NGUỒN (04/11/2026 — chủ: tách Website, Resale, CSKH, Sale Page, Shopee + tổng; thay hàng
          "Shopee / tổng 2 nguồn / tỷ trọng" cũ). Gom từ nguồn Nhanh: lib/nhom-nguon-don.ts. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {nhom.dong.map((d) => {
          const the = (
            <TheNhom
              d={d}
              tong={nhom.tong}
              nhanKyTruoc={s.kyTruoc.nhan}
              them={d.nhom === "shopee" && s.san ? `thực nhận ${formatMoneyCompact(s.san.nay.thucNhan)} · huỷ/hoàn ${s.san.nay.huyHoan}` : undefined}
            />
          );
          return d.nhom === "shopee" ? (
            <Link key={d.nhom} href={`/doanh-thu-shopee?${q}`} className="block [&>div]:h-full">
              {the}
            </Link>
          ) : (
            <div key={d.nhom} className="[&>div]:h-full">
              {the}
            </div>
          );
        })}
      </div>
      {/* 14/10/2026 — doanh thu chia theo NGUỒN ĐƠN Nhanh (lib/doanh-thu-nguon.ts). */}
      <BangNguonDon projectId={projectId} ky={ky} kyTruoc={s.kyTruoc} nhanKy={ky.nhan} nhanKyTruoc={s.kyTruoc.nhan} user={user} duLieu={dsNguon} san={s.san} />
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

const ICON_NHOM: Record<NhomNguon, LucideIcon> = {
  web: Globe,
  resale: PhoneCall,
  cskh: Headset,
  sale_page: MessagesSquare,
  shopee: Store,
  khac: Shuffle,
};

function TheNhom({ d, tong, nhanKyTruoc, them }: { d: DongNhom; tong: number; nhanKyTruoc: string; them?: string }) {
  return (
    <TheSo
      Icon={ICON_NHOM[d.nhom]}
      nhan={`Doanh số ${d.ten}`}
      giaTri={formatMoneyCompact(d.doanhThu)}
      mau={d.nhom === "shopee" ? "text-orange-600 dark:text-orange-400" : undefined}
      phu={
        <span className="flex flex-col gap-0.5">
          <span className="tabular-nums">
            {formatMoney(d.doanhThu)} · {d.soDon.toLocaleString("vi-VN")} đơn · {pct(tiLe(d.doanhThu, tong))}
          </span>
          <SoKyTruoc nay={d.doanhThu} truoc={d.doanhThuTruoc} nhan={nhanKyTruoc} />
          {them && <span>{them}</span>}
          {d.nhom === "khac" && d.gom.length > 0 && <span>gồm: {d.gom.join(", ")}</span>}
        </span>
      }
    />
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
