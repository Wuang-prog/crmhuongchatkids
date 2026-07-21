"use client";

import { useActionState } from "react";
import {
  ChartColumn,
  CircleAlert,
  Inbox,
  LoaderCircle,
  Phone,
  PhoneCall,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/theme-toggle";
import { login, type LoginState } from "./actions";

const initialState: LoginState = {};

const FEATURES = [
  { Icon: Inbox, text: "Hàng chờ tập trung, chia lead tận tay cho từng sale" },
  { Icon: PhoneCall, text: "Theo dõi gọi – hẹn – chốt, ghi log mọi thao tác" },
  { Icon: ChartColumn, text: "Báo cáo hồi quy theo tháng cho từng job" },
];

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(login, initialState);

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle />
      </div>

      {/* Panel thương hiệu — chỉ desktop. Gradient cobalt (token-derived) + radial glow +
          hạt grain rất mờ = chiều sâu luxury, không phẳng. */}
      <aside
        className="text-primary-foreground relative hidden flex-col justify-between overflow-hidden p-10 lg:flex xl:p-14"
        style={{
          backgroundImage:
            "radial-gradient(115% 90% at 12% -10%, color-mix(in oklab, var(--primary) 78%, white) 0%, transparent 52%), linear-gradient(155deg, var(--primary) 0%, color-mix(in oklab, var(--primary) 62%, black) 100%)",
        }}
      >
        {/* Vân lưới rất mờ tạo texture (không dùng ảnh) */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(color-mix(in oklab, white 100%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in oklab, white 100%, transparent) 1px, transparent 1px)",
            backgroundSize: "42px 42px",
          }}
          aria-hidden
        />
        <div className="relative flex items-center gap-2.5">
          <span className="bg-primary-foreground/15 ring-primary-foreground/10 flex size-9 items-center justify-center rounded-md ring-1">
            <Phone className="size-5" aria-hidden />
          </span>
          <span className="font-heading text-lg font-semibold">HC CRM</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="font-heading text-4xl leading-[1.15] font-semibold tracking-tight text-balance">
            Điều phối telesale gọn trong một màn hình.
          </h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(({ Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="bg-primary-foreground/15 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-primary-foreground/90 text-sm leading-relaxed">
                  {text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-primary-foreground/60 relative font-mono text-[11px] tracking-[0.06em] uppercase">
          Hệ thống nội bộ · dùng tài khoản được cấp
        </p>
      </aside>

      {/* Panel đăng nhập */}
      <div className="flex items-center justify-center px-4 py-12 sm:px-6">
        <div className="hc-reveal w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-md">
              <Phone className="size-4" aria-hidden />
            </span>
            <div>
              <p className="font-heading text-base leading-none font-semibold">
                HC CRM
              </p>
              <p className="text-muted-foreground font-mono mt-1 text-[11px] tracking-[0.06em] uppercase">
                Quản lý lead telesale
              </p>
            </div>
          </div>

          <div className="mb-6">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Đăng nhập
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Dùng tài khoản được cấp để vào hệ thống.
            </p>
          </div>

          <form action={formAction} className="space-y-4">
            <input type="hidden" name="next" value={next} />
            <div className="space-y-2">
              <Label htmlFor="username">Tên đăng nhập</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoFocus
                required
                className="pointer-coarse:h-11"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mật khẩu</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="pointer-coarse:h-11"
              />
            </div>

            {state.error && (
              <p
                role="alert"
                className="text-destructive flex items-start gap-2 text-sm"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {state.error}
              </p>
            )}

            <Button type="submit" disabled={pending} className="h-11 w-full">
              {pending && <LoaderCircle className="animate-spin" />}
              {pending ? "Đang đăng nhập…" : "Đăng nhập"}
            </Button>
          </form>

          <p className="text-muted-foreground mt-6 text-xs">
            Quên mật khẩu? Liên hệ quản trị viên.
          </p>
        </div>
      </div>
    </main>
  );
}
