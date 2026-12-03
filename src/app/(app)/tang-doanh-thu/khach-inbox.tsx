import Link from "next/link";
import {
  ExternalLink,
  Flame,
  MessageCircleMore,
  MessagesSquare,
} from "lucide-react";
import type { User } from "@/db/schema";
import {
  bangInboxTheoNguoi,
  dsKhachInbox,
  type KhachInbox,
} from "@/lib/ai/inbox-tiem-nang";
import {
  chuConLai,
  NGUONG_CAO,
  NHAN_TINH_TRANG,
  type TinhTrang,
} from "@/lib/inbox-tiem-nang-thuan";
import { EmptyState } from "@/components/empty-state";
import { CallButton } from "@/components/call-button";
import { NutZalo } from "@/components/nut-zalo";
import { NutMessenger } from "@/components/nut-messenger";
import { CopyMoLoi } from "./copy-mo-loi";
import { NutXuLyInbox } from "./nut-inbox";
import { cn } from "@/lib/utils";

/**
 * KHÁCH INBOX CÓ KHẢ NĂNG RA ĐƠN (03/12/2026, lib/ai/inbox-tiem-nang.ts) — khối trong /tang-doanh-thu.
 * SIMI đọc hội thoại page / Zalo chưa ra đơn, chấm khả năng mua + soạn câu nhắn lại.
 */
export async function KhachInbox({
  projectId,
  user,
  nguoi,
}: {
  projectId: number;
  user: Pick<User, "id" | "role">;
  nguoi?: number | "chua";
}) {
  const quanLy = user.role === "admin" || user.role === "ql";
  const [{ ds, thongKe }, bang] = await Promise.all([
    dsKhachInbox(projectId, user, nguoi),
    quanLy ? bangInboxTheoNguoi(projectId) : Promise.resolve([]),
  ]);
  const tenLoc =
    nguoi === "chua"
      ? "Chưa ai nhận"
      : nguoi != null
        ? bang.find((b) => b.uid === nguoi)?.ten
        : null;

  return (
    <section id="inbox" className="scroll-mt-20 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading flex items-center gap-1.5 text-sm font-semibold">
          <MessagesSquare className="size-4" aria-hidden />
          Khách inbox có khả năng ra đơn — cần chăm lại
          {tenLoc && (
            <span className="text-muted-foreground font-normal">
              · {tenLoc}
            </span>
          )}
        </h2>
        <p className="text-muted-foreground text-xs">
          Chờ chăm {thongKe.cho} · đã chăm {thongKe.daCham} ·{" "}
          <span className="text-emerald-600 dark:text-emerald-300">
            ra đơn {thongKe.raDon}
          </span>
        </p>
      </div>
      <p className="text-muted-foreground text-xs">
        SIMI đọc các hội thoại page / Zalo 30 ngày gần đây chưa có đơn, chọn
        khách có khả năng mua. Nhắn / gọi lại rồi bấm “Đã chăm” (trả lời trong
        hộp thư thì tự ghi nhận). Có đơn thì khách tự chuyển sang “ra đơn”.
      </p>

      {quanLy && bang.length > 0 && (
        <div className="hc-panel overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr>
                <th className="p-2 font-medium">Người phụ trách</th>
                <th className="p-2 text-right font-medium">Chờ chăm</th>
                <th className="p-2 text-right font-medium">Khả năng cao</th>
                <th className="p-2 text-right font-medium">Đã chăm</th>
                <th className="p-2 text-right font-medium">Ra đơn</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {bang.map((b) => {
                const khoa = b.uid == null ? "chua" : String(b.uid);
                const dangChon = nguoi != null && String(nguoi) === khoa;
                return (
                  <tr
                    key={khoa}
                    className={cn(
                      "border-border/60 border-t",
                      dangChon && "bg-primary/8",
                    )}
                  >
                    <td className="p-2">
                      <Link
                        href={
                          dangChon
                            ? "/tang-doanh-thu#inbox"
                            : `/tang-doanh-thu?inbox=${khoa}#inbox`
                        }
                        className={cn(
                          "hover:underline",
                          b.uid == null
                            ? "font-medium text-amber-600 dark:text-amber-300"
                            : "text-primary",
                        )}
                      >
                        {b.ten}
                      </Link>
                    </td>
                    <td
                      className={cn(
                        "p-2 text-right",
                        b.cho > 0 && "font-semibold",
                      )}
                    >
                      {b.cho}
                    </td>
                    <td className="p-2 text-right">{b.cao}</td>
                    <td className="p-2 text-right">{b.daCham}</td>
                    <td className="p-2 text-right text-emerald-600 dark:text-emerald-300">
                      {b.raDon}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ds.length === 0 ? (
        <EmptyState
          icon={MessageCircleMore}
          title="Chưa có khách inbox cần chăm lại"
          description="SIMI rà hộp thư mỗi 5 phút; khách có khả năng mua sẽ hiện ở đây."
        />
      ) : (
        <ol className="grid gap-2 lg:grid-cols-2">
          {ds.map((k) => (
            <TheKhachInbox key={k.id} k={k} hienNguoi={quanLy} />
          ))}
        </ol>
      )}
    </section>
  );
}

function TheKhachInbox({
  k,
  hienNguoi,
}: {
  k: KhachInbox;
  hienNguoi: boolean;
}) {
  const soNgay = k.soNgay;
  const cs = k.cuaSo;
  const link = `${k.kenh === "zalo_oa" ? "/zalo-oa" : "/hop-thu"}?c=${k.id}`;
  const cao = k.diem >= NGUONG_CAO;
  return (
    <li className="hc-panel flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={link}
            className="text-primary font-medium hover:underline"
          >
            {k.khach}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                cao
                  ? "bg-rose-500/12 text-rose-600 dark:text-rose-300"
                  : "bg-amber-500/12 text-amber-700 dark:text-amber-300",
              )}
            >
              <Flame className="size-3" aria-hidden />{" "}
              {cao ? "Khả năng cao" : "Khả năng khá"} · {k.diem}
            </span>
            <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-medium">
              {NHAN_TINH_TRANG[k.tinhTrang as TinhTrang] ?? k.tinhTrang}
            </span>
            {k.page && (
              <span className="text-muted-foreground">
                {k.kenh === "zalo_oa" ? "Zalo OA" : k.page}
              </span>
            )}
            {hienNguoi && (
              <span
                className={
                  k.chuTen
                    ? "text-muted-foreground"
                    : "font-medium text-amber-600 dark:text-amber-300"
                }
              >
                · {k.chuTen ?? "Chưa ai nhận"}
              </span>
            )}
          </div>
        </div>
        {k.leadId != null && k.sdt && (
          <div className="flex shrink-0 gap-1.5">
            <CallButton
              leadId={k.leadId}
              phone={k.sdt}
              size="sm"
              variant="outline"
            />
            <NutZalo phone={k.sdt} />
          </div>
        )}
      </div>
      {k.sanPham && (
        <p className="text-xs">
          Quan tâm: <b>{k.sanPham}</b>
        </p>
      )}
      {k.lyDo && <p className="text-sm">{k.lyDo}</p>}
      <p className="text-muted-foreground text-xs">
        Khách nhắn lần cuối {soNgay === 0 ? "hôm nay" : `${soNgay} ngày trước`}
        {k.tinCuoi && <> · tin cuối: “{k.tinCuoi}”</>}
      </p>
      <p
        className={cn(
          "text-xs",
          cs.loai === "tu_do"
            ? "text-emerald-600 dark:text-emerald-300"
            : cs.loai === "nhan_vien"
              ? "text-amber-700 dark:text-amber-300"
              : "text-muted-foreground",
        )}
      >
        {cs.loai === "tu_do"
          ? `Nhắn lại được: ${chuConLai(cs.gioCon!)} nhắn tự do.`
          : cs.loai === "nhan_vien"
            ? `Nhắn lại được (${chuConLai(cs.gioCon!)}): chỉ nhân viên trả lời 1-1 nối tiếp câu khách hỏi — không gửi tin quảng cáo.`
            : k.sdt || k.coSdt
              ? k.linkFacebook
                ? "Quá 7 ngày — CRM không nhắn được nữa: mở trên Facebook, hoặc gọi / Zalo theo SĐT."
                : "Quá 7 ngày — page không nhắn được nữa, gọi / Zalo theo SĐT khách."
              : k.linkFacebook
                ? "Quá 7 ngày — CRM không nhắn được nữa: mở trên Facebook để nhắn."
                : "Quá 7 ngày — page không nhắn được nữa, chờ khách nhắn lại."}
      </p>
      {k.linkFacebook && cs.loai !== "tu_do" && (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={k.linkFacebook}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex w-fit items-center gap-1 text-xs font-medium hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden /> Mở trên Facebook
            để nhắn
          </a>
          <NutMessenger ten={k.khach} page={k.page} />
        </div>
      )}
      {k.tinGoiY && (
        <div className="bg-muted/40 space-y-2 rounded-lg p-2.5">
          <p className="text-sm italic">“{k.tinGoiY}”</p>
          <div className="flex flex-wrap gap-1.5">
            <CopyMoLoi text={k.tinGoiY} />
            <Link
              href={link}
              className="border-input hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm pointer-coarse:h-11"
            >
              <MessageCircleMore className="size-4" aria-hidden /> Mở hội thoại
            </Link>
            <NutXuLyInbox id={k.id} />
          </div>
        </div>
      )}
      {!k.tinGoiY && (
        <div className="flex flex-wrap gap-1.5">
          <Link
            href={link}
            className="border-input hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm pointer-coarse:h-11"
          >
            <MessageCircleMore className="size-4" aria-hidden /> Mở hội thoại
          </Link>
          <NutXuLyInbox id={k.id} />
        </div>
      )}
    </li>
  );
}
