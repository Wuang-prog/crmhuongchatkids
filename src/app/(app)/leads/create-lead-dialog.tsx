"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { taoLeadThuCong, type NguonThuCong } from "./create-lead-action";

const NGUON: { v: NguonThuCong; nhan: string }[] = [
  { v: "gioi_thieu", nhan: "Khách giới thiệu" },
  { v: "goi_den", nhan: "Khách gọi đến" },
  { v: "khac", nhan: "Khác" },
];

/**
 * Thêm một số bằng tay — dành cho khách giới thiệu hoặc khách gọi thẳng.
 * Trước đây lead chỉ vào được qua landing / nhập CSV / đồng bộ Nhanh, nên loại khách
 * này không có chỗ nhập và thường bị mất.
 */
export function CreateLeadDialog({
  projectId,
  staff = [],
  canAssign = false,
}: {
  projectId: number;
  staff?: { id: number; displayName: string }[];
  /** QL/quản trị job mới được chọn người nhận; sale thêm thì số về tay chính họ. */
  canAssign?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [product, setProduct] = useState("");
  const [value, setValue] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [nguon, setNguon] = useState<NguonThuCong>("gioi_thieu");
  const [assignedTo, setAssignedTo] = useState("");

  function reset() {
    setName("");
    setPhone("");
    setProduct("");
    setValue("");
    setAddress("");
    setNote("");
    setNguon("gioi_thieu");
    setAssignedTo("");
  }

  function submit() {
    const tien = value.replace(/[^\d]/g, "");
    startTransition(async () => {
      const r = await taoLeadThuCong({
        projectId,
        name,
        phone,
        product,
        value: tien ? Number(tien) : null,
        address,
        note,
        nguon,
        assignedTo: assignedTo ? Number(assignedTo) : null,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setOpen(false);
      reset();
      router.refresh();
      if (r.trung) {
        // Không chặn trùng — khách cũ mua lại là chuyện thường — nhưng phải nói ra
        // để nhân viên mở lead cũ xem lịch sử trước khi gọi.
        toast.warning(
          `Đã thêm số. Lưu ý: số này đã có ở lead #${r.trung.id} (${r.trung.ten}) — mở ra xem lịch sử trước khi gọi.`,
          { duration: 8000 },
        );
      } else {
        toast.success("Đã thêm số");
      }
      router.push(`/lead/${r.leadId}`);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
          <UserPlus />
          Thêm số
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Thêm số bằng tay</DialogTitle>
        </DialogHeader>

        {/* 03/09/2026 — BỌC <form> ĐỂ BẤM ENTER LÀ LƯU. Khách gọi đến / khách giới thiệu
            là lúc nhân viên đang cầm điện thoại nghe máy, gõ tên + số rồi theo phản xạ
            bấm Enter — trước đây không có gì xảy ra vì các ô không nằm trong form, phải
            rời bàn phím dò xuống cuối tìm nút. */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3"
        >
          <label className="block space-y-1">
            <span className="text-muted-foreground text-xs">Tên khách *</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="vd: Chị Lan"
              autoFocus
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground text-xs">Số điện thoại *</span>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="09xxxxxxxx"
            />
          </label>

          <div className="space-y-1">
            <span className="text-muted-foreground text-xs">Nguồn</span>
            <div className="flex flex-wrap gap-1.5">
              {NGUON.map((n) => (
                <Button
                  key={n.v}
                  type="button"
                  size="sm"
                  variant={nguon === n.v ? "default" : "outline"}
                  className="h-8 text-xs"
                  onClick={() => setNguon(n.v)}
                >
                  {n.nhan}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-muted-foreground text-xs">Sản phẩm</span>
              <Input
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder="vd: Canxi × 2"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground text-xs">Giá trị (đ)</span>
              <Input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                inputMode="numeric"
                placeholder="990000"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-muted-foreground text-xs">Địa chỉ</span>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, xã/phường, huyện, tỉnh"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-muted-foreground text-xs">Ghi chú</span>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="vd: chị Hoa ở Nam Định giới thiệu"
            />
          </label>

          {canAssign && staff.length > 0 && (
            <label className="block space-y-1">
              <span className="text-muted-foreground text-xs">Giao cho</span>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
              >
                <option value="">— Để vào hàng chờ chia —</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}

          <p className="text-muted-foreground text-[11px]">
            Số nhập tay không tính vào chi phí quảng cáo — báo cáo CPL và phễu sẽ tự bỏ
            qua, nên không làm lệch số liệu quảng cáo.{" "}
            <Link href="/leads" className="underline">
              Xem danh sách
            </Link>
          </p>
        <DialogFooter>
          <Button
            type="submit"
            disabled={pending || !name.trim() || !phone.trim()}
          >
            {pending ? "Đang lưu…" : "Thêm số"}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
