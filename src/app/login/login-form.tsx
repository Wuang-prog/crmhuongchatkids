"use client";

import { useActionState, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  Heart,
  Inbox,
  LoaderCircle,
  LockKeyhole,
  Moon,
  Phone,
  PhoneCall,
  Quote,
  Sun,
  User,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, type LoginState } from "./actions";

const initialState: LoginState = {};

const FEATURES = [
  {
    Icon: Phone,
    iconClass: "bg-emerald-400",
    title: "Quản lý khách hàng",
    text: "Tập trung, khoa học",
  },
  {
    Icon: Inbox,
    iconClass: "bg-violet-500",
    title: "Nhắc lịch gọi",
    text: "Không bỏ sót",
  },
  {
    Icon: BarChart3,
    iconClass: "bg-amber-400",
    title: "Báo cáo realtime",
    text: "Theo dõi hiệu quả",
  },
  {
    Icon: UsersRound,
    iconClass: "bg-sky-400",
    title: "Làm việc nhóm",
    text: "Rõ ràng, minh bạch",
  },
];

// KHÔNG BỊA SỐ (15/09/2026 — sếp: "sửa giao diện cho hợp lý, đừng phá"). Bản trước ghi
// "10.000+ khách", "1.000+ cuộc gọi mỗi ngày", "99% ổn định" — không số nào đo từ hệ thống;
// đây là công cụ nội bộ, nhân viên biết số thật, chữ bịa làm mất tin. Chỉ nói việc làm được.
const STATS = [
  { Icon: UsersRound, value: "Một chỗ", label: "Khách · hộp thư · đơn hàng" },
  {
    Icon: PhoneCall,
    value: "Bấm là gọi",
    label: "Nhật ký tự ghi, hẹn tự nhắc",
  },
  { Icon: BarChart3, value: "Số thật", label: "Doanh số theo đơn Nhanh" },
  { Icon: Heart, value: "Đồng hành", label: "Cùng đội sales Hương Chất" },
];

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(login, initialState);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="grid h-dvh overflow-hidden bg-[#f5f9ff] lg:grid-cols-[63.15%_36.85%]">
      <section className="relative hidden h-dvh overflow-hidden bg-[linear-gradient(135deg,#062b83_0%,#0754ca_56%,#3b8cff_100%)] px-[3.15vw] py-[1.8vw] text-white lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_22%,rgba(112,198,255,.34),transparent_30%),radial-gradient(circle_at_10%_105%,rgba(91,160,255,.45),transparent_34%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] bg-[size:42px_42px] opacity-45" />
        <img
          src="/brand/hc-crm-login-poster.webp"
          alt=""
          className="absolute bottom-[6.2rem] right-[-2.4vw] h-[62vh] max-h-[600px] min-h-[360px] w-[45vw] max-w-[790px] object-contain object-right-bottom drop-shadow-[0_36px_44px_rgba(3,20,72,.46)]"
        />
        <div className="absolute inset-x-0 bottom-0 h-[10.7rem] bg-[linear-gradient(180deg,rgba(48,116,224,.18),rgba(70,132,228,.94))]" />

        <div className="relative z-10 flex items-start justify-between">
          <div className="flex items-center gap-4">
            <span className="hc-sheen flex size-[clamp(3.1rem,4vw,4.15rem)] items-center justify-center rounded-[1.05rem] bg-[#0a87ff] shadow-[inset_0_1px_0_rgba(255,255,255,.32),0_18px_42px_-24px_rgba(0,0,0,.55)] ring-1 ring-white/18">
              <Phone className="size-[clamp(1.5rem,1.9vw,2rem)]" aria-hidden />
            </span>
            <div>
              <p className="font-heading whitespace-nowrap text-[clamp(1.55rem,1.9vw,1.95rem)] font-black leading-none tracking-tight">
                Hương Chất Kids - CRM
              </p>
              <p className="mt-2 whitespace-nowrap text-[clamp(0.78rem,0.9vw,0.92rem)] font-medium text-white/74">
                Phần mềm quản lý khách hàng chuyên nghiệp
              </p>
            </div>
          </div>
          <div className="mr-[15vw] mt-2 hidden gap-[2.7vw] text-[clamp(0.82rem,0.95vw,1rem)] font-semibold text-white/86 min-[1700px]:flex">
            <span>Hiệu quả</span>
            <span>Đơn giản</span>
            <span>Tăng trưởng</span>
          </div>
        </div>

        <div className="relative z-10 pt-[clamp(3.2rem,4.2vw,4.65rem)]">
          <h1 className="font-heading max-w-[36vw] text-[clamp(2.15rem,3vw,3.45rem)] font-black leading-[1.06] tracking-tight">
            Biến mỗi cuộc gọi thành{" "}
            <span className="text-cyan-200">doanh thu</span>
          </h1>
          <p className="mt-[1.15vw] max-w-[35vw] text-[clamp(0.9rem,1.02vw,1.12rem)] leading-7 text-white/86 xl:leading-8">
            CRM chuyên biệt cho telesale: quản lý khách hàng, nhắc việc thông
            minh, theo dõi lịch sử, báo cáo realtime.
          </p>

          <div className="mt-[1.55vw] grid max-w-[36vw] grid-cols-2 gap-[0.85vw] xl:max-w-[29rem] xl:gap-4">
            {FEATURES.map(({ Icon, iconClass, title, text }) => (
              <div
                key={title}
                className="grid min-h-[clamp(4.25rem,5.15vw,5.85rem)] grid-cols-[clamp(2.35rem,2.75vw,3.1rem)_1fr] items-center gap-2.5 rounded-xl border border-white/12 bg-[#063a9d]/50 px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,.11)] backdrop-blur-sm xl:gap-3 xl:px-3.5 xl:py-3"
              >
                <span
                  className={`flex size-[clamp(2.2rem,2.35vw,2.5rem)] items-center justify-center rounded-xl text-white ${iconClass}`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="font-heading block text-[clamp(0.86rem,0.96vw,1rem)] font-bold leading-tight">
                    {title}
                  </span>
                  <span className="mt-1 block text-[clamp(0.72rem,0.84vw,0.875rem)] text-white/68">
                    {text}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="absolute right-[3.2vw] top-[5.1vw] rotate-[-8deg] text-right font-heading text-[clamp(0.92rem,1.12vw,1.18rem)] italic leading-7 text-white/80">
          <p>Mỗi cuộc gọi</p>
          <p>là một cơ hội!</p>
        </div>
        <div className="absolute right-[1.8vw] top-[13.2vw] rounded-2xl bg-white px-5 py-4 text-center font-heading text-[clamp(0.86rem,1.08vw,1.125rem)] font-black leading-6 text-[#0752c6] shadow-[0_22px_46px_-24px_rgba(2,24,76,.5)]">
          <p>Gọi đi!</p>
          <p>Khách đang chờ</p>
          <p>bạn đấy!</p>
        </div>
        <div className="absolute bottom-[10.7rem] right-[2.2vw] rounded-xl bg-white/92 px-4 py-3 text-[clamp(0.72rem,0.86vw,0.92rem)] font-semibold leading-7 text-[#15345f] shadow-[0_22px_46px_-25px_rgba(2,24,76,.45)]">
          {["Nhiều khách hơn", "Nhiều cuộc gọi hơn", "Nhiều đơn hơn"].map(
            (line) => (
              <p key={line} className="flex items-center gap-2">
                <span className="flex size-4 items-center justify-center rounded border border-emerald-500 text-emerald-600">
                  <Check className="size-3" aria-hidden />
                </span>
                {line}
              </p>
            ),
          )}
          <p>Cùng Hương Chất Kids - CRM!</p>
        </div>

        <div className="absolute bottom-[4.6rem] left-[3.15vw] right-[3.15vw] z-10 grid grid-cols-4 gap-[1vw]">
          {STATS.map(({ Icon, value, label }) => (
            <div
              key={label}
              className="grid min-w-0 grid-cols-[clamp(1.8rem,2.1vw,2.25rem)_1fr] items-center gap-2.5"
            >
              <span className="flex size-[clamp(1.8rem,2.1vw,2.25rem)] shrink-0 items-center justify-center rounded-xl bg-white/13">
                <Icon
                  className="size-[clamp(0.95rem,1.16vw,1.25rem)]"
                  aria-hidden
                />
              </span>
              <span className="min-w-0">
                <span className="font-heading block truncate text-[clamp(1rem,1.38vw,1.45rem)] font-black leading-tight">
                  {value}
                </span>
                <span className="mt-1 block max-w-[8.75rem] text-[clamp(0.66rem,0.72vw,0.75rem)] leading-snug text-white/70">
                  {label}
                </span>
              </span>
            </div>
          ))}
        </div>
        <p className="absolute bottom-[1.05rem] left-[4.05vw] z-10 max-w-[18rem] -rotate-3 font-heading text-[clamp(0.76rem,0.94vw,1rem)] italic leading-5 text-white/78">
          Tăng doanh thu bắt đầu từ cuộc gọi đầu tiên!
        </p>
      </section>

      <section className="relative flex h-dvh flex-col items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#f8fbff,#edf7ff)] px-[7.2%] py-6 text-[#071a44]">
        {/* Không vẽ nút đổi giao diện sáng/tối hay chọn ngôn ngữ: app chưa có hai tính năng
            đó, nút bấm không phản hồi làm người dùng tưởng hỏng. */}
        <div className="hc-reveal w-full max-w-[31rem]">
          <div className="mb-7 flex flex-col items-center text-center">
            <span className="flex size-[4.9rem] items-center justify-center rounded-[1.55rem] bg-[linear-gradient(135deg,#1e9bff,#0069f5)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.32),0_20px_48px_-24px_rgba(8,123,255,.68)]">
              <Phone className="size-8" aria-hidden />
            </span>
            <h2 className="font-heading mt-4 text-[2.25rem] font-black leading-none tracking-tight text-[#071a44]">
              Hương Chất Kids - CRM
            </h2>
            <p className="font-heading mt-4 text-[1.35rem] font-black tracking-tight text-[#071a44]">
              Đăng nhập vào hệ thống
            </p>
            <p className="mt-2 text-sm font-medium text-[#64748b]">
              Quản lý khách hàng · Tăng hiệu suất · Bứt phá doanh số
            </p>
          </div>

          <form action={formAction} className="space-y-5">
            <input type="hidden" name="next" value={next} />
            <div className="space-y-2">
              <Label htmlFor="username" className="text-[#071a44]">
                Tên đăng nhập
              </Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-[#5f6f86]" />
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoFocus
                  required
                  placeholder="Nhập tên đăng nhập"
                  className="h-[3.35rem] rounded-xl border-[#c5d4e7] bg-white pl-12 text-base text-[#071a44] shadow-[inset_0_1px_0_rgba(255,255,255,.95),0_1px_2px_rgba(15,37,75,.04)] placeholder:text-[#748399] focus-visible:border-[#087bff] focus-visible:ring-[#087bff]/22 pointer-coarse:h-[3.35rem]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-[#071a44]">
                Mật khẩu
              </Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-[#5f6f86]" />
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="Nhập mật khẩu"
                  className="h-[3.35rem] rounded-xl border-[#c5d4e7] bg-white pl-12 pr-11 text-base text-[#071a44] shadow-[inset_0_1px_0_rgba(255,255,255,.95),0_1px_2px_rgba(15,37,75,.04)] placeholder:text-[#748399] focus-visible:border-[#087bff] focus-visible:ring-[#087bff]/22 pointer-coarse:h-[3.35rem]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:text-[#071a44] focus-visible:ring-2 focus-visible:ring-[#087bff]/40 focus-visible:outline-none"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </button>
              </div>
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

            {/* Không có luồng tự đặt lại mật khẩu (không email/OTP) — QL đặt lại trong
                Người dùng. Nói thẳng thay vì vẽ link "Quên mật khẩu?" bấm không ra gì. */}
            <p className="text-sm text-[#64748b]">
              Quên mật khẩu? Nhờ quản lý đặt lại trong mục{" "}
              <span className="font-semibold text-[#071a44]">Người dùng</span>.
            </p>

            <Button
              type="submit"
              disabled={pending}
              className="hc-sheen mt-2 h-[3.65rem] w-full rounded-xl bg-[linear-gradient(135deg,#1b8fff,#006cf4)] text-base font-bold text-white shadow-[0_20px_42px_-24px_rgba(8,123,255,.82)] hover:bg-[#006ee8]"
            >
              {pending && <LoaderCircle className="animate-spin" />}
              {pending ? "Đang đăng nhập…" : "Đăng nhập"}
              {!pending && <ArrowRight className="size-4" aria-hidden />}
            </Button>
          </form>

          <div className="mt-7 grid grid-cols-[1fr_auto] items-center gap-4 rounded-3xl bg-[#e8f3ff] px-5 py-4 text-sm text-[#071a44] shadow-[inset_0_1px_0_rgba(255,255,255,.75)]">
            <div>
              <Quote className="mb-2 size-6 text-[#9cc8f5]" aria-hidden />
              <p className="font-medium">
                Kỷ luật trong từng cuộc gọi, thành công trong từng cơ hội.
              </p>
              <p className="mt-2 text-xs font-semibold text-[#64748b]">
                — Hương Chất Kids - CRM
              </p>
            </div>
            <img
              src="/brand/hc-crm-login-poster.webp"
              alt=""
              className="size-24 rounded-2xl object-cover object-[63%_26%] shadow-[0_18px_38px_-28px_rgba(8,123,255,.75)]"
            />
          </div>
        </div>
      </section>
    </main>
  );
}
