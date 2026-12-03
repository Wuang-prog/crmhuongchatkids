"use client";

import { useTransition } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { capNhatKhachInbox } from "./inbox-actions";

/** "Đã chăm" / "Bỏ qua" cho một khách inbox tiềm năng. */
export function NutXuLyInbox({ id }: { id: number }) {
  const [dang, bat] = useTransition();
  const lam = (tt: "da_cham" | "bo_qua") =>
    bat(async () => {
      const r = await capNhatKhachInbox(id, tt);
      if (r.ok) toast.success(tt === "da_cham" ? "Đã ghi nhận chăm khách này" : "Đã bỏ qua khách này");
      else toast.error(r.error);
    });
  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={dang} onClick={() => lam("da_cham")} className="pointer-coarse:h-11">
        <Check /> Đã chăm
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={dang}
        onClick={() => lam("bo_qua")}
        className="text-muted-foreground pointer-coarse:h-11"
        title="Khách không có nhu cầu — ẩn khỏi danh sách (khách nhắn lại sẽ hiện lại)"
      >
        <X /> Bỏ qua
      </Button>
    </>
  );
}
