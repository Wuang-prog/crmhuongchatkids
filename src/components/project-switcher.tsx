"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { selectProject } from "@/app/(app)/actions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProjectDot } from "@/components/project-badge";

export type SwitcherProject = { id: number; name: string };

/**
 * Từ số job này trở lên thì danh sách sổ xuống phải có ô tìm.
 *
 * 08/09/2026 — công ty đặt mục tiêu 100 job. Danh sách phẳng 100 dòng buộc người dùng
 * cuộn để tìm đúng job mình cần, mỗi lần đổi job; trên điện thoại còn tệ hơn. Dưới ngưỡng
 * này thì ô tìm chỉ tổ vướng, nên chỉ hiện khi thật sự cần.
 */
const NGUONG_HIEN_O_TIM = 8;

/** Bỏ dấu để gõ "hcmab" hay "kjm" đều ra, không phải gõ đúng dấu tiếng Việt. */
function khongDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function ProjectSwitcher({
  projects,
  selectedProjectId,
  className,
}: {
  projects: SwitcherProject[];
  selectedProjectId: number | null;
  className?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tim, setTim] = useState("");

  const coOTim = projects.length >= NGUONG_HIEN_O_TIM;
  const hienThi = useMemo(() => {
    const q = khongDau(tim.trim());
    if (!q) return projects;
    return projects.filter((p) => khongDau(p.name).includes(q));
  }, [projects, tim]);

  if (projects.length === 0) return null;

  return (
    <Select
      value={selectedProjectId ? String(selectedProjectId) : undefined}
      onValueChange={(v: string) =>
        startTransition(async () => {
          await selectProject(Number(v));
          router.refresh();
        })
      }
      // Mở lại là danh sách sạch, không dính từ khoá lần trước.
      onOpenChange={(mo: boolean) => {
        if (!mo) setTim("");
      }}
    >
      <SelectTrigger
        className={`${className ?? ""} pointer-coarse:h-11`}
        size="sm"
        aria-label="Chọn job"
      >
        <SelectValue placeholder="Chọn job" />
      </SelectTrigger>
      <SelectContent>
        {coOTim && (
          <div className="bg-popover sticky top-0 z-10 p-1.5">
            <input
              value={tim}
              onChange={(e) => setTim(e.target.value)}
              placeholder={`Tìm trong ${projects.length} job…`}
              aria-label="Tìm job"
              // Radix Select bắt phím để nhảy tới mục theo chữ cái; không chặn thì gõ
              // vào ô tìm là con trỏ nhảy lung tung trong danh sách bên dưới.
              onKeyDown={(e) => e.stopPropagation()}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-8 w-full rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none focus-visible:ring-3"
            />
          </div>
        )}
        {hienThi.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            <span className="flex items-center gap-2">
              <ProjectDot seed={String(p.id)} />
              {p.name}
            </span>
          </SelectItem>
        ))}
        {hienThi.length === 0 && (
          <p className="text-muted-foreground px-2 py-3 text-center text-sm">
            Không có job nào khớp “{tim}”.
          </p>
        )}
      </SelectContent>
    </Select>
  );
}
