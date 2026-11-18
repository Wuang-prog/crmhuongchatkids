"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { ANH_NV_BYTE_TOI_DA, CANH_ANH_NV } from "@/lib/anh-dai-dien-nv";

/** Cắt VUÔNG ở giữa + thu nhỏ CANH_ANH_NV px JPEG ngay trên máy (ảnh điện thoại vài MB → ~20–40KB). */
async function catVuong(tep: File): Promise<Blob> {
  const url = URL.createObjectURL(tep);
  try {
    const img = new Image();
    await new Promise((ok, loi) => {
      img.onload = ok;
      img.onerror = loi;
      img.src = url;
    });
    const canh = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = CANH_ANH_NV;
    canvas.height = CANH_ANH_NV;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, CANH_ANH_NV, CANH_ANH_NV);
    ctx.drawImage(img, (img.naturalWidth - canh) / 2, (img.naturalHeight - canh) / 2, canh, canh, 0, 0, CANH_ANH_NV, CANH_ANH_NV);
    for (const q of [0.88, 0.75, 0.6]) {
      const b = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", q));
      if (b && b.size <= ANH_NV_BYTE_TOI_DA) return b;
    }
    throw new Error("qua_lon");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Khối đổi ảnh đại diện trong Hồ sơ cá nhân (18/11/2026). Đổi / gỡ xong làm mới trang để thanh bên, menu cập nhật. */
export function DoiAnhDaiDien({ ten, anh: anhDau }: { ten: string; anh: string | null }) {
  const router = useRouter();
  const chon = useRef<HTMLInputElement>(null);
  const [anh, setAnh] = useState(anhDau);
  const [dang, setDang] = useState(false);

  async function taiLen(tep: File | undefined) {
    if (!tep) return;
    if (!tep.type.startsWith("image/")) return void toast.error("Hãy chọn một tệp ảnh.");
    setDang(true);
    try {
      const blob = await catVuong(tep).catch(() => {
        throw new Error("Không đọc được ảnh này, hãy thử ảnh JPG hoặc PNG khác.");
      });
      const r = await fetch("/api/account/anh-dai-dien", { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error(j?.message ?? "Tải ảnh lên không được, thử lại sau.");
      setAnh(j.url);
      toast.success("Đã đổi ảnh đại diện");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Tải ảnh lên không được.");
    } finally {
      setDang(false);
      if (chon.current) chon.current.value = "";
    }
  }

  async function go() {
    setDang(true);
    try {
      const r = await fetch("/api/account/anh-dai-dien", { method: "DELETE" });
      if (!r.ok) throw new Error();
      setAnh(null);
      toast.success("Đã gỡ ảnh đại diện");
      router.refresh();
    } catch {
      toast.error("Gỡ ảnh không được, thử lại sau.");
    } finally {
      setDang(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <UserAvatar key={anh ?? "chu"} name={ten} src={anh} className="size-16 text-lg" />
      <div className="flex flex-wrap gap-2">
        <input ref={chon} type="file" accept="image/*" className="hidden" onChange={(e) => taiLen(e.target.files?.[0])} />
        <Button type="button" size="sm" variant="outline" disabled={dang} onClick={() => chon.current?.click()}>
          {dang ? <LoaderCircle className="animate-spin" /> : <Camera />}
          {anh ? "Đổi ảnh đại diện" : "Thêm ảnh đại diện"}
        </Button>
        {anh && (
          <Button type="button" size="sm" variant="ghost" disabled={dang} onClick={go}>
            <Trash2 /> Gỡ ảnh
          </Button>
        )}
      </div>
    </div>
  );
}
