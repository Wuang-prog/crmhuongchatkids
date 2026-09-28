"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Cake, LoaderCircle, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lietKePagePancake, noiPagePancake } from "./pancake-actions";

type PageHien = {
  id: string;
  ten: string;
  nenTang: string;
  avatar: string | null;
  daNoi: "job_nay" | "job_khac" | null;
  hong?: boolean;
};

const TEN_NEN_TANG: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  zalo: "Zalo",
  personal_zalo: "Zalo cá nhân",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  shopee: "Shopee",
};

/**
 * Nối Pancake vào job — hai bước: dán token → chọn page.
 *
 * Token cá nhân KHÔNG rời khỏi lượt gọi (máy chủ dùng xong bỏ). Ô nhập là `password` để
 * không lộ trên màn hình khi chia sẻ.
 */
export function PancakeConnect({ projectId }: { projectId: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState("");
  const [pages, setPages] = useState<PageHien[] | null>(null);
  const [chon, setChon] = useState<Set<string>>(new Set());

  function lietKe() {
    startTransition(async () => {
      const r = await lietKePagePancake({ projectId, accessToken: token });
      if (r.ok === "khoa_page") {
        toast.success(
          `Đã nhận khoá page mới cho: ${r.ten.join(", ")} — tin nhắn sẽ về lại trong 1–2 phút.`,
        );
        setToken("");
        router.refresh();
        return;
      }
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setPages(r.pages);
      // Chọn sẵn page CHƯA nối ở đâu + page của job này đang HỎNG KHOÁ (cần làm mới).
      setChon(
        new Set(r.pages.filter((p) => p.daNoi === null || p.hong).map((p) => p.id)),
      );
    });
  }

  function noi() {
    if (!pages) return;
    const ds = pages
      .filter((p) => chon.has(p.id) && p.daNoi !== "job_khac")
      .map((p) => ({ id: p.id, ten: p.ten, nenTang: p.nenTang }));
    startTransition(async () => {
      const r = await noiPagePancake({ projectId, accessToken: token, pages: ds });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const phan: string[] = [];
      if (r.them) phan.push(`nối mới ${r.them}`);
      if (r.chuyen) phan.push(`chuyển ${r.chuyen} page sang Pancake`);
      toast.success(`Xong · ${phan.join(" · ") || "không có gì đổi"}`);
      for (const b of r.boQua) toast.warning(`Bỏ qua ${b.ten}: ${b.loi}`);
      setToken("");
      setPages(null);
      setChon(new Set());
      router.refresh();
    });
  }

  return (
    <div className="border-border bg-card space-y-3 rounded-lg border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="pk-token">Access token Pancake của bạn</Label>
        <div className="flex gap-2">
          <Input
            id="pk-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Dán token cá nhân (Account → Personal Settings) hoặc khoá page"
            autoComplete="off"
            className="font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={lietKe}
            disabled={pending || token.trim().length < 10}
            className="shrink-0 pointer-coarse:h-11"
          >
            {pending && !pages ? <LoaderCircle className="animate-spin" /> : <Cake />}
            Lấy danh sách page
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          Token này chỉ dùng để liệt kê page và sinh khoá riêng cho từng page — hệ thống{" "}
          <b>không lưu</b> token cá nhân của bạn.
        </p>
      </div>

      {pages && (
        <div className="space-y-2">
          <ul className="border-border divide-border/60 divide-y rounded-md border">
            {pages.map((p) => {
              const khoa = p.daNoi === "job_khac";
              return (
                <li key={p.id} className="flex items-center gap-2.5 p-2.5">
                  <Checkbox
                    checked={chon.has(p.id)}
                    disabled={khoa || pending}
                    onCheckedChange={(v: boolean | "indeterminate") =>
                      setChon((s) => {
                        const n = new Set(s);
                        if (v === true) n.add(p.id);
                        else n.delete(p.id);
                        return n;
                      })
                    }
                    aria-label={`Chọn ${p.ten}`}
                  />
                  {p.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.avatar} alt="" className="size-7 rounded-full" />
                  ) : (
                    <span className="bg-muted size-7 rounded-full" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.ten}</span>
                    <span className="text-muted-foreground block text-[11px]">
                      {TEN_NEN_TANG[p.nenTang] ?? p.nenTang} ·{" "}
                      <span className="font-mono">{p.id}</span>
                    </span>
                  </span>
                  {p.daNoi === "job_nay" &&
                    (p.hong ? (
                      <span className="text-destructive text-[11px] font-semibold">
                        khoá đang hỏng · đã tick để làm mới
                      </span>
                    ) : (
                      <span className="text-primary text-[11px] font-medium">
                        đã nối job này · tick để làm mới khoá
                      </span>
                    ))}
                  {khoa && (
                    <span className="text-muted-foreground text-[11px]">thuộc job khác</span>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            onClick={noi}
            disabled={pending || chon.size === 0}
            className="w-full pointer-coarse:h-11"
          >
            {pending ? <LoaderCircle className="animate-spin" /> : <Link2 />}
            Nối {chon.size} page vào job này
          </Button>
        </div>
      )}
    </div>
  );
}
