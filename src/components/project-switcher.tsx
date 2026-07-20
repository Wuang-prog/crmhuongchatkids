"use client";

import { useTransition } from "react";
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
    >
      <SelectTrigger
        className={`${className ?? ""} pointer-coarse:h-11`}
        size="sm"
        aria-label="Chọn project"
      >
        <SelectValue placeholder="Chọn project" />
      </SelectTrigger>
      <SelectContent>
        {projects.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            <span className="flex items-center gap-2">
              <ProjectDot seed={String(p.id)} />
              {p.name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
