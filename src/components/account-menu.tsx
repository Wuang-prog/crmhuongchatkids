"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, ChevronDown, Download, IdCard, KeyRound, LogOut, Palette } from "lucide-react";
import { logout } from "@/app/login/actions";
import { ChangePasswordDialog } from "@/components/change-password-dialog";
import { HoSoCaNhanDialog } from "@/components/ho-so-ca-nhan-dialog";
import { GiaoDienDialog } from "@/components/giao-dien-dialog";
import { UserAvatar } from "@/components/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABEL } from "@/lib/format";
import { ChucDanhBadge } from "@/components/chuc-danh-badge";
import { CHUC_DANH, tenChucDanh } from "@/lib/chuc-danh-thuan";

export function AccountMenu({
  displayName,
  role,
  chucDanh = null,
  anh = null,
}: {
  displayName: string;
  role: string;
  /** Chức danh NS / PS / LS tháng này (18/11/2026). */
  chucDanh?: { ma: string; doanhThu: number } | null;
  /** Ảnh đại diện (18/11/2026). */
  anh?: string | null;
}) {
  // Bậc kế tiếp: tháng NÀY đạt mốc đó thì THÁNG SAU lên bậc (chức danh tính theo doanh thu tháng trước).
  const lenBac = chucDanh ? (CHUC_DANH[CHUC_DANH.findIndex((c) => c.ma === chucDanh.ma) + 1] ?? null) : null;
  const [pwOpen, setPwOpen] = useState(false);
  const [hsOpen, setHsOpen] = useState(false);
  const [gdOpen, setGdOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="hover:bg-accent flex items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 text-sm transition-colors"
            aria-label="Tài khoản"
          >
            <UserAvatar name={displayName} src={anh} className="size-7" />
            <span className="text-foreground hidden max-w-32 truncate font-semibold sm:inline">
              {displayName}
            </span>
            {chucDanh && <ChucDanhBadge ma={chucDanh.ma} />}
            <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate">{displayName}</span>
            <span className="text-muted-foreground font-mono text-[10px] font-normal tracking-[0.06em] uppercase">
              {ROLE_LABEL[role] ?? role}
            </span>
            {chucDanh && (
              <span className="mt-1 flex flex-col gap-0.5 text-xs font-normal">
                <span className="flex items-center gap-1.5">
                  <ChucDanhBadge ma={chucDanh.ma} /> {tenChucDanh(chucDanh.ma)}
                </span>
                <span className="text-muted-foreground">
                  Doanh thu tháng trước: {Math.round(chucDanh.doanhThu).toLocaleString("vi-VN")}₫
                </span>
                {lenBac && (
                  <span className="text-muted-foreground">
                    Tháng này đạt {(lenBac.tu / 1e6).toLocaleString("vi-VN")} triệu → tháng sau lên {lenBac.ma}
                  </span>
                )}
              </span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {/* Thông báo đẩy (28/09/2026) — bật trên từng máy + chọn loại. */}
          <DropdownMenuItem asChild>
            <Link href="/thong-bao">
              <BellRing />
              Thông báo trên điện thoại
            </Link>
          </DropdownMenuItem>
          {/* Cài CRM thành app (02/12/2026) — trang /cai-app: nút cài + hướng dẫn iPhone + mã QR. */}
          <DropdownMenuItem asChild>
            <Link href="/cai-app">
              <Download />
              Cài app CRM
            </Link>
          </DropdownMenuItem>
          {/* Hồ sơ cá nhân (23/10/2026) — ngày sinh, địa chỉ, CCCD; chỉ mình + admin xem. */}
          <DropdownMenuItem
            onSelect={(e: Event) => {
              e.preventDefault();
              setHsOpen(true);
            }}
          >
            <IdCard />
            Hồ sơ cá nhân
          </DropdownMenuItem>
          {/* Giao diện cá nhân (05/11/2026) — chủ đề thiên nhiên, lưu theo tài khoản. */}
          <DropdownMenuItem
            onSelect={(e: Event) => {
              e.preventDefault();
              setGdOpen(true);
            }}
          >
            <Palette />
            Đổi giao diện
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={(e: Event) => {
              e.preventDefault();
              setPwOpen(true);
            }}
          >
            <KeyRound />
            Đổi mật khẩu
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              void logout();
            }}
          >
            <LogOut />
            Đăng xuất
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} hideTrigger />
      <HoSoCaNhanDialog open={hsOpen} onOpenChange={setHsOpen} />
      <GiaoDienDialog open={gdOpen} onOpenChange={setGdOpen} />
    </>
  );
}
