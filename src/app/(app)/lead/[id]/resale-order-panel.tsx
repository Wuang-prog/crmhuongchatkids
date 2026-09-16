"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { formatDate, formatMoney, vnDateString } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ResaleOrderRow = {
  id: number;
  value: number;
  product: string | null;
  note: string | null;
  closedAt: string;
  capiSent: boolean;
  createdByName: string | null;
};

/**
 * Đổi mã lỗi của máy chủ sang câu tiếng Việt nói rõ PHẢI LÀM GÌ.
 *
 * 11/08/2026 — telesale bị chặn ghi đơn và chỉ thấy đúng dòng "Thất bại
 * (closedAt_out_of_range)". Không ai đoán được đó là lỗi gì nên phải nhắn hỏi, mất
 * cả buổi. Mã lỗi là để lập trình đọc, không phải để người bán hàng đọc.
 */
// Bảng dịch mã lỗi dùng chung: src/lib/loi-api.ts (14/09/2026 — gom từ bảng cục bộ ở đây).

function todayInput(): string {
  // Ngày HÔM NAY theo giờ VN (KHÔNG dùng toISOString/UTC — lúc rạng sáng VN sẽ ra ngày
  // hôm trước → đơn tái mua bị group nhầm sang tháng trước ở báo cáo doanh thu).
  return vnDateString();
}

export function ResaleOrderPanel({
  leadId,
  orders,
  canWrite,
  isAdmin,
  coQuyenXoa = false,
  productOptions,
  defaultProduct,
}: {
  leadId: number;
  orders: ResaleOrderRow[];
  canWrite: boolean; // resale chủ lead / ql / admin — tạo & sửa đơn CHƯA bắn CAPI
  isAdmin: boolean; // admin — sửa/xóa cả đơn ĐÃ bắn CAPI
  /** QL/admin — được XOÁ đơn tái mua. CSKH thì không (chị Mai 15/09/2026). */
  coQuyenXoa?: boolean;
  productOptions: string[]; // gợi ý sản phẩm đã có trong job (datalist)
  defaultProduct: string | null; // mặc định = sản phẩm đơn gốc của lead
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ResaleOrderRow | null>(null);
  const [delTarget, setDelTarget] = useState<ResaleOrderRow | null>(null);
  const [value, setValue] = useState("");
  const [product, setProduct] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayInput());
  // Các dòng sản phẩm của đơn MỚI (sửa đơn cũ vẫn dùng ô chữ đơn — xem chú thích ở form).
  type Dong = { key: string; ten: string; sl: string; gia: string };
  const dongMoi = (ten = ""): Dong => ({
    key: crypto.randomUUID().slice(0, 8),
    ten,
    sl: "1",
    gia: "",
  });
  const [dong, setDong] = useState<Dong[]>([dongMoi()]);
  const suaDong = (key: string, patch: Partial<Dong>) =>
    setDong((prev) =>
      prev.map((d) => (d.key === key ? { ...d, ...patch } : d)),
    );
  const themDong = () => setDong((prev) => [...prev, dongMoi()]);
  const xoaDong = (key: string) =>
    setDong((prev) =>
      prev.length > 1 ? prev.filter((d) => d.key !== key) : prev,
    );
  const tongDong = dong.reduce(
    (s, d) =>
      s +
      (Number(d.sl.replace(/\D/g, "")) || 0) *
        (Number(d.gia.replace(/\D/g, "")) || 0),
    0,
  );
  // 1 khóa idempotency / mỗi lần mở "Ghi đơn": double-click/retry → cùng khóa → server
  // chỉ tạo 1 đơn tái mua + bắn 1 Purchase CAPI (chống nhân đôi doanh thu).
  const [idemKey, setIdemKey] = useState("");

  const total = orders.reduce((s, o) => s + o.value, 0);

  function openEdit(o: ResaleOrderRow) {
    setEditing(o);
    setValue(String(o.value));
    setProduct(o.product ?? "");
    setNote(o.note ?? "");
    setDate(o.closedAt.slice(0, 10));
    setOpen(true);
  }

  function submit() {
    // Đơn MỚI: giá trị = tổng các dòng sản phẩm. Đơn SỬA: vẫn là ô "Giá trị đơn".
    const cacDong = dong
      .map((d) => ({
        ten: d.ten.trim(),
        sl: Number(d.sl.replace(/\D/g, "")) || 0,
        gia: Number(d.gia.replace(/\D/g, "")) || 0,
      }))
      .filter((d) => d.ten && d.sl > 0);
    const v = editing ? Number(value.replace(/\D/g, "")) : tongDong;
    if (!editing && cacDong.length === 0) {
      toast.error("Chọn ít nhất 1 sản phẩm khách mua.");
      return;
    }
    if (!Number.isInteger(v) || v <= 0) {
      toast.error(
        editing
          ? "Nhập giá trị đơn tái mua (> 0)."
          : "Nhập đơn giá cho sản phẩm — tổng đơn phải lớn hơn 0.",
      );
      return;
    }
    startTransition(async () => {
      const res = editing
        ? await fetch(`/api/resale-orders/${editing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ value: v, product, note }),
          })
        : await fetch(`/api/leads/${leadId}/resale-order`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              value: v,
              // Server tự dựng tên tóm tắt từ `products`; `product` chỉ để client cũ dùng.
              products: cacDong,
              product,
              note,
              closedAt: date
                ? new Date(`${date}T12:00:00+07:00`).toISOString()
                : undefined,
              idempotencyKey: idemKey,
            }),
          });
      if (res.ok) {
        setOpen(false);
        router.refresh();
        if (editing) {
          toast.success("Đã sửa đơn tái mua");
        } else {
          // GHI ĐƠN XONG LÀ SANG LUÔN MÀN LÊN ĐƠN NHANH, điền sẵn sản phẩm + tiền.
          // Ghi đơn tái mua chỉ ghi nhận doanh thu, KHÔNG tạo đơn giao — cả đội lại
          // tưởng ghi xong là hàng đi, nên đơn 420.000đ ngày 11/08 nằm im không ai giao.
          // Không đẩy ngầm sang Nhanh được: đơn giao bắt buộc có địa chỉ, hãng vận
          // chuyển và mã SP thật; đẩy thiếu là đẻ ra đúng loại đơn rác kẹt 2 tuần.
          // Nên mở sẵn màn đã có đủ ràng buộc đó, người bán chỉ soát rồi gửi.
          const d = await res.json().catch(() => null);
          toast.success(
            "Đã ghi doanh thu — kiểm địa chỉ rồi gửi đơn sang Nhanh",
          );
          router.replace(`/lead/${leadId}?lenDon=${d?.orderId ?? ""}`, {
            scroll: false,
          });
        }
      } else {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa ghi được đơn"));
      }
    });
  }

  function confirmDelete() {
    if (!delTarget) return;
    startTransition(async () => {
      const res = await fetch(`/api/resale-orders/${delTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Đã xóa đơn tái mua");
        setDelTarget(null);
        router.refresh();
      } else {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa xoá được"));
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
          <Repeat2 className="text-status-len-don size-4" aria-hidden />
          Đơn tái mua
          {orders.length > 0 && (
            <span className="text-muted-foreground font-normal">
              · {orders.length} đơn · {formatMoney(total)}
            </span>
          )}
        </CardTitle>
        {canWrite && (
          // 26/08/2026 — BẤM LÀ ĐẨY SANG NHANH. Trước đây nút này chỉ ghi doanh thu,
          // còn phải bấm tiếp một bước nữa mới ra vận đơn; hai lần đội vấp đúng chỗ đó
          // (13/08 ba đơn nằm im, 26/08 đơn 1.016.000đ của khách Vũ Mộng Huyền).
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              window.location.href = `/lead/${leadId}?lenDon=tm`;
            }}
          >
            <Plus />
            Ghi đơn
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {/* 11/08/2026 — NÓI THẲNG GIỚI HẠN CỦA MÀN NÀY.
            Sếp báo "đơn chưa thấy về Nhanh": ghi đơn tái mua CHỈ ghi nhận doanh thu
            trong CRM (tính thưởng + bắn Purchase về Meta), tuyệt đối KHÔNG tạo đơn giao
            bên Nhanh — trong route không có một dòng nào gọi sang Nhanh. Cả đội lại
            tưởng ghi xong là hàng sẽ đi, nên đơn khách nằm im không ai giao.
            Chưa nối thẳng sang Nhanh ở đây vì lên đơn giao cần địa chỉ, hãng vận
            chuyển, mã SP thật, chống trùng — màn "Lên đơn Nhanh" đã làm đủ những thứ
            đó rồi; làm lại một bản thứ hai là tự rước rủi ro giao nhầm/đơn đôi. */}
        <p className="border-border bg-muted/40 text-muted-foreground rounded-md border px-2.5 py-2 text-xs">
          Bấm <b>Ghi đơn</b> là mở thẳng màn lên đơn: điền xong thì đơn{" "}
          <b>vừa đi sang Nhanh.vn vừa được tính doanh thu tái mua</b> trong một
          lần bấm.
        </p>
        {orders.length === 0 && (
          <p className="text-muted-foreground py-2 text-center text-sm">
            Chưa có đơn tái mua. Khi up thêm được đơn, bấm “Ghi đơn”.
          </p>
        )}
        {orders.map((o) => {
          const editable = isAdmin || (canWrite && !o.capiSent);
          return (
            <div
              key={o.id}
              className="border-border rounded-md border p-2.5 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">
                  {formatMoney(o.value)}
                </span>
                <div className="flex items-center gap-1">
                  {o.capiSent ? (
                    <span className="bg-status-chot/10 text-status-chot inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium">
                      <BadgeCheck className="size-3" aria-hidden />
                      Đã gửi Meta
                    </span>
                  ) : (
                    <span className="text-muted-foreground bg-muted inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]">
                      <LoaderCircle className="size-3" aria-hidden />
                      Đang gửi CAPI…
                    </span>
                  )}
                  {editable ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => openEdit(o)}
                        aria-label="Sửa đơn"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      {/* Xoá: chỉ QL/admin (chị Mai 15/09 — CSKH chỉ tạo và sửa). */}
                      {coQuyenXoa && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive size-7"
                          onClick={() => setDelTarget(o)}
                          aria-label="Xóa đơn"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </>
                  ) : (
                    o.capiSent && (
                      <Lock
                        className="text-muted-foreground/50 size-3.5"
                        aria-label="Khóa sau khi bắn CAPI"
                      />
                    )
                  )}
                </div>
              </div>
              <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-xs">
                {o.product && (
                  <span className="text-foreground">{o.product}</span>
                )}
                <span>{formatDate(o.closedAt)}</span>
                {o.createdByName && <span>bởi {o.createdByName}</span>}
              </div>
              {o.note && (
                <p className="text-muted-foreground mt-1 text-xs italic">
                  {o.note}
                </p>
              )}
            </div>
          );
        })}
      </CardContent>

      {/* Dialog tạo/sửa */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {editing ? "Sửa đơn tái mua" : "Ghi đơn tái mua"}
            </DialogTitle>
            {!editing && (
              <DialogDescription className="text-accent-warm">
                Chỉ ghi nhận doanh thu — <b>không gửi đơn sang Nhanh</b>. Muốn
                giao hàng thì bấm “Lên đơn Nhanh.vn” sau khi ghi xong.
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="space-y-3">
            {/* NHIỀU SẢN PHẨM: khách mua canxi + D3 trong cùng một lần thì phải ghi
                được cả hai. Mỗi dòng có giá riêng nên báo cáo sản phẩm chia đúng doanh
                thu; tổng tự cộng vào "Giá trị đơn" để không phải nhẩm tay.
                Khi SỬA đơn cũ thì giữ nguyên ô chữ đơn như trước — đơn cũ không có
                chi tiết dòng, dựng lại sẽ đoán bừa giá. */}
            {editing ? (
              <div className="space-y-1.5">
                <Label htmlFor="ro-product">Sản phẩm</Label>
                <Input
                  id="ro-product"
                  list="ro-product-list"
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="Chọn hoặc gõ tên sản phẩm"
                />
                <datalist id="ro-product-list">
                  {productOptions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Sản phẩm khách mua</Label>
                {dong.map((d, i) => (
                  <div
                    key={d.key}
                    className="border-border space-y-1.5 rounded-md border p-2"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        list="ro-product-list"
                        value={d.ten}
                        onChange={(e) =>
                          suaDong(d.key, { ten: e.target.value })
                        }
                        placeholder="Chọn hoặc gõ tên sản phẩm"
                        className="min-w-0 flex-1"
                        aria-label={`Sản phẩm ${i + 1}`}
                      />
                      {dong.length > 1 && (
                        <button
                          type="button"
                          onClick={() => xoaDong(d.key)}
                          aria-label="Xóa sản phẩm này"
                          className="text-muted-foreground hover:text-destructive shrink-0 rounded-md p-1.5"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-muted-foreground text-[11px]">
                          Số lượng
                        </Label>
                        <Input
                          inputMode="numeric"
                          value={d.sl}
                          onChange={(e) =>
                            suaDong(d.key, { sl: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label className="text-muted-foreground text-[11px]">
                          Đơn giá (₫)
                        </Label>
                        <Input
                          inputMode="numeric"
                          value={d.gia}
                          onChange={(e) =>
                            suaDong(d.key, { gia: e.target.value })
                          }
                          placeholder="vd: 390000"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <datalist id="ro-product-list">
                  {productOptions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={themDong}
                >
                  <Plus />
                  Thêm sản phẩm
                </Button>
                <div className="bg-muted/50 flex items-center justify-between rounded-md px-2.5 py-2 text-sm">
                  <span className="text-muted-foreground">
                    Tổng giá trị đơn
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatMoney(tongDong)}
                  </span>
                </div>
              </div>
            )}
            {editing && (
              <div className="space-y-1.5">
                <Label htmlFor="ro-value">Giá trị đơn (₫)</Label>
                <Input
                  id="ro-value"
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="vd: 350000"
                />
              </div>
            )}
            {!editing && (
              <div className="space-y-1.5">
                <Label htmlFor="ro-date">Ngày chốt</Label>
                <DateField id="ro-date" value={date} onChange={setDate} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ro-note">Ghi chú</Label>
              <Textarea
                id="ro-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="vd: mua thêm hộp 2, khách hài lòng…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Hủy
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" />}
              {editing ? "Lưu" : "Ghi đơn"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm xóa */}
      <Dialog
        open={!!delTarget}
        onOpenChange={(o: boolean) => !o && setDelTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">Xóa đơn tái mua?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Xóa đơn <b>{delTarget && formatMoney(delTarget.value)}</b>.
            {delTarget?.capiSent &&
              " Đơn đã bắn CAPI — Meta vẫn giữ event đã gửi (không thu hồi được)."}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDelTarget(null)}
              disabled={pending}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={pending}
            >
              {pending && <LoaderCircle className="animate-spin" />}
              Xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
