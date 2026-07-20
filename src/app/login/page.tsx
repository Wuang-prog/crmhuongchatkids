"use client";

import { useActionState } from "react";
import { CircleAlert, LoaderCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { login, type LoginState } from "./actions";

const initialState: LoginState = {};

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, initialState);

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-md">
            <Phone className="size-4" />
          </div>
          <div>
            <p className="font-heading text-base leading-none font-semibold">
              HC CRM
            </p>
            <p className="text-muted-foreground font-mono mt-1 text-[11px] tracking-[0.06em] uppercase">
              Quản lý lead telesale
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="font-heading">Đăng nhập</CardTitle>
            <CardDescription>
              Dùng tài khoản được cấp để vào hệ thống.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={formAction} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username">Tên đăng nhập</Label>
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoFocus
                  required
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

              <Button type="submit" disabled={pending} className="w-full">
                {pending && <LoaderCircle className="animate-spin" />}
                {pending ? "Đang đăng nhập…" : "Đăng nhập"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-muted-foreground mt-4 text-center text-xs">
          Quên mật khẩu? Liên hệ quản trị viên.
        </p>
      </div>
    </main>
  );
}
