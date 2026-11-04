"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, ChevronDown, IdCard, KeyRound, LogOut, Palette } from "lucide-react";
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

export function AccountMenu({
  displayName,
  role,
}: {
  displayName: string;
  role: string;
}) {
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
            <UserAvatar name={displayName} className="size-7" />
            <span className="text-foreground hidden max-w-32 truncate font-semibold sm:inline">
              {displayName}
            </span>
            <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate">{displayName}</span>
            <span className="text-muted-foreground font-mono text-[10px] font-normal tracking-[0.06em] uppercase">
              {ROLE_LABEL[role] ?? role}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {/* Thông báo đẩy (28/09/2026) — bật trên từng máy + chọn loại. */}
          <DropdownMenuItem asChild>
            <Link href="/thong-bao">
              <BellRing />
              Thông báo trên điện thoại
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
