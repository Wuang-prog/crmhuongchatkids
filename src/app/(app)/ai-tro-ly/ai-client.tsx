"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LoaderCircle, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  batDauPhanTich,
  luuGiongDieu,
  luuKeyAi,
  themVaoTinNhanh,
  uocTinh,
} from "./actions";

type KetQua = { ok: true; tinNhan?: string } | { ok: false; error: string };
const bao = (r: KetQua) => (r.ok ? toast.success(r.tinNhan ?? "Đã lưu") : toast.error(r.error));

/** Ô dán API key — không bao giờ hiện lại key đã lưu, chỉ 4 ký tự cuối. */
export function KeyForm({ duoiKey }: { duoiKey: string | null }) {
  const [key, setKey] = useState("");
  const [dang, batDau] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        batDau(async () => {
          const r = await luuKeyAi(key);
          bao(r);
          if (r.ok) setKey("");
        });
      }}
    >
      <KeyRound className="text-muted-foreground size-4" aria-hidden />
      <span className="text-sm">
        {duoiKey ? (
          <>
            Đang dùng key <b className="font-mono">…{duoiKey}</b>
          </>
        ) : (
          <b className="text-amber-600">Chưa có API key</b>
        )}
      </span>
      <input
        type="password"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder={duoiKey ? "Dán key mới để thay" : "sk-ant-…"}
        autoComplete="off"
        className="border-input bg-card min-w-0 flex-1 rounded-md border px-2 py-1.5 font-mono text-base md:text-sm"
      />
      <Button type="submit" size="sm" disabled={dang || key.trim().length < 20}>
        {dang && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        Kiểm tra & lưu
      </Button>
    </form>
  );
}

/** Ước tính chi phí rồi mới chạy — tiền thật, admin phải thấy số trước khi bấm. */
export function NutPhanTich({ projectId, coKey }: { projectId: number; coKey: boolean }) {
  const router = useRouter();
  const [uoc, setUoc] = useState<{ soHoiThoai: number; soYeuCau: number; chiPhiUsd: number } | null>(null);
  const [dang, batDau] = useTransition();
  if (!uoc) {
    return (
      <Button
        disabled={dang || !coKey}
        onClick={() => batDau(async () => setUoc(await uocTinh(projectId)))}
        title={coKey ? undefined : "Dán API key trước"}
      >
        {dang ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
        Phân tích 30 ngày gần nhất
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 p-2.5 text-sm dark:bg-violet-950/20">
      <span>
        Sẽ đọc <b>{uoc.soHoiThoai.toLocaleString("vi-VN")}</b> hội thoại có trao đổi hai chiều ({uoc.soYeuCau} lượt gửi AI) · chi phí ước tính{" "}
        <b>~{uoc.chiPhiUsd.toLocaleString("vi-VN")} USD</b> (tính vào tài khoản Anthropic).
      </span>
      <Button
        size="sm"
        disabled={dang || uoc.soHoiThoai === 0}
        onClick={() =>
          batDau(async () => {
            const r = await batDauPhanTich(projectId);
            bao(r);
            if (r.ok) {
              setUoc(null);
              router.refresh();
            }
          })
        }
      >
        {dang && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        Đồng ý, chạy
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setUoc(null)}>
        Huỷ
      </Button>
    </div>
  );
}

/** Giọng điệu mà gợi ý trả lời dùng — admin sửa tay, hoặc chép bản AI vừa rút ra. */
export function GiongDieuForm({ hienTai, banMoi }: { hienTai: string | null; banMoi: string | null }) {
  const [g, setG] = useState(hienTai ?? "");
  const [dang, batDau] = useTransition();
  return (
    <div className="space-y-2">
      <textarea
        value={g}
        onChange={(e) => setG(e.target.value)}
        rows={12}
        placeholder="Chưa có — chạy phân tích để AI rút giọng điệu từ các hội thoại bán được hàng, hoặc tự viết."
        className="border-input bg-card w-full rounded-md border p-2.5 text-base leading-relaxed md:text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={dang} onClick={() =>
            batDau(async () => {
              bao(await luuGiongDieu(g));
            })
          }>
          {dang && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Lưu giọng điệu
        </Button>
        {banMoi && banMoi !== g && (
          <Button size="sm" variant="outline" onClick={() => setG(banMoi)}>
            Dùng bản AI vừa rút ra (rồi bấm Lưu)
          </Button>
        )}
      </div>
    </div>
  );
}

export function NutThemTinNhanh({
  projectId,
  tieuDe,
  noiDung,
}: {
  projectId: number;
  tieuDe: string;
  noiDung: string;
}) {
  const [xong, setXong] = useState(false);
  const [dang, batDau] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={dang || xong}
      onClick={() =>
        batDau(async () => {
          const r = await themVaoTinNhanh({ projectId, tieuDe, noiDung });
          bao(r);
          if (r.ok) setXong(true);
        })
      }
    >
      {dang ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
      {xong ? "Đã thêm" : "Thêm vào tin nhắn nhanh"}
    </Button>
  );
}
