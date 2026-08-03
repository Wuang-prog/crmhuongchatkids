"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/format";
import { customerTag } from "@/lib/customer-tag";
import { createShippingOrder } from "./ship-actions";

export type ProductPick = {
  nhanhId: number;
  code: string | null;
  name: string;
  price: number | null;
  remain: number | null;
  /** KL 1 đơn vị (gram) — hãng VC tính phí ship theo cân nặng. */
  weight: number | null;
};

export type CityNode = {
  cityId: number;
  city: string;
  districts: {
    districtId: number;
    district: string;
    wards: { wardId: number; ward: string }[];
  }[];
};

export function ShipOrderDialog({
  leadId,
  defaultName,
  defaultMobile,
  defaultAddress,
  defaultCod,
  productLabel,
  isMock,
  reship,
  carriers,
  defaultSource,
  products = [],
  locations = [],
}: {
  leadId: number;
  defaultName: string;
  defaultMobile: string;
  defaultAddress: string;
  defaultCod: number | null;
  productLabel: string;
  isMock: boolean;
  reship?: boolean;
  carriers: { id: number; name: string }[];
  defaultSource: string;
  // Danh mục SP Nhanh (đã sync) — chọn mã thật + thấy tồn kho. Rỗng = chưa sync → giữ
  // hiển thị cũ (tên từ lead).
  products?: ProductPick[];
  // Cây địa giới Tỉnh→Quận→Phường (nhanh_locations) — chọn ra ID cho v3. Rỗng → ô chữ cũ.
  locations?: CityNode[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // 1 khóa idempotency / mỗi lần MỞ dialog: double-click/retry trong cùng lần mở → cùng
  // khóa → server dedup (không tạo 2 đơn). Mở lại để "lên đơn lại" = khóa mới = đơn mới.
  const [idemKey, setIdemKey] = useState("");
  const [name, setName] = useState(defaultName);
  const [mobile, setMobile] = useState(defaultMobile);
  const [address, setAddress] = useState(defaultAddress);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [ward, setWard] = useState("");
  // Địa chỉ theo ID (v3): chọn Tỉnh→Quận→Phường từ nhanh_locations. "" = chưa chọn.
  const useAddr = locations.length > 0;
  const [cityId, setCityId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [wardId, setWardId] = useState("");
  const cityNode = locations.find((c) => String(c.cityId) === cityId) ?? null;
  const distNode =
    cityNode?.districts.find((d) => String(d.districtId) === districtId) ?? null;
  const [goods, setGoods] = useState(defaultCod != null ? String(defaultCod) : "");
  const [shipFee, setShipFee] = useState("");
  const [deposit, setDeposit] = useState("");
  const [source, setSource] = useState(defaultSource);
  const [carrierId, setCarrierId] = useState(
    carriers.length ? String(carriers[0].id) : "",
  );
  const [customerNote, setCustomerNote] = useState("");
  const [internalNote, setInternalNote] = useState("");
  // NHIỀU dòng sản phẩm (khách mua combo). Có danh mục Nhanh → dùng editor nhiều dòng;
  // chưa sync danh mục → giữ ô "Tiền hàng" đơn như cũ. Mỗi dòng: mã SP + SL + đơn giá.
  const usePicker = products.length > 0;
  type Line = { key: string; productId: string; qty: string; price: string };
  const [lines, setLines] = useState<Line[]>([
    { key: "l0", productId: "", qty: "1", price: defaultCod != null ? String(defaultCod) : "" },
  ]);
  const [pending, startTransition] = useTransition();

  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  // Tổng tiền hàng = Σ(giá × SL) qua các dòng (khi dùng picker) hoặc ô Tiền hàng (cũ).
  const lineTotal = lines.reduce(
    (s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0),
    0,
  );
  // Tổng KL (gram) = Σ(KL đơn vị × SL) — chỉ tính dòng đã chọn mã SP thật.
  const lineWeight = lines.reduce((s, l) => {
    const p = products.find((x) => String(x.nhanhId) === l.productId);
    return s + (p?.weight ?? 0) * (Number(l.qty) || 0);
  }, 0);
  // NHÃN KHÁCH: Hà Nội = "Khách nội", tỉnh khác = "Khách tỉnh" (chốt 03/08/2026).
  // Sale nhìn thấy ngay để chọn đúng hãng vận chuyển; nhãn cũng được đẩy sang Nhanh.
  const tag = customerTag(cityId ? Number(cityId) : null, city);

  // CHẶN TRƯỚC KHI GỬI — audit 03/08/2026 phát hiện đơn thật thiếu 2 thứ khiến kho
  // phải sửa tay: (a) không chọn mã SP → Nhanh ĐẺ SP MỚI mỗi đơn, không trừ tồn kho;
  // (b) thiếu Phường/Xã → hãng vận chuyển không nhận tuyến.
  // GỢI Ý HÃNG THEO NHÃN (kho khỏi phải sửa tay từng đơn):
  //   Khách tỉnh → hãng ngoài (ưu tiên J&T);  Khách nội → Tự vận chuyển (12).
  // Tính TRỰC TIẾP khi render (không setState trong effect): giá trị hiệu dụng =
  // lựa chọn của sale nếu họ đã tự chọn, ngược lại là gợi ý theo nhãn.
  const [tuChonHang, setTuChonHang] = useState(false);
  const hangGoiY = (() => {
    if (!tag || carriers.length === 0) return "";
    if (tag === "Khách nội") {
      return String(carriers.find((c) => c.id === 12)?.id ?? carriers[0].id);
    }
    const jt = carriers.find((c) => /j&?t/i.test(c.name));
    const ngoai = jt ?? carriers.find((c) => c.id !== 12) ?? carriers[0];
    return String(ngoai.id);
  })();
  const carrierHieuDung = tuChonHang || !hangGoiY ? carrierId : hangGoiY;

  const thieuMaSP = usePicker && lines.some((l) => !l.productId);
  const thieuDiaGioi = useAddr && (!cityId || !districtId || !wardId);
  const thieuDiaChi = !address.trim();

  const goodsNum = usePicker ? lineTotal : Number(goods) || 0;
  // COD khách trả khi nhận = tổng tiền hàng + phí ship − đã cọc (số Nhanh thu hộ).
  const codPreview = Math.max(
    0,
    goodsNum + (Number(shipFee) || 0) - (Number(deposit) || 0),
  );

  const setLine = (key: string, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = () =>
    setLines((prev) => [
      ...prev,
      { key: `l${crypto.randomUUID().slice(0, 8)}`, productId: "", qty: "1", price: "" },
    ]);
  const removeLine = (key: string) =>
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));

  function submit() {
    startTransition(async () => {
      const res = await createShippingOrder({
        leadId,
        customerName: name,
        customerMobile: mobile,
        customerAddress: address,
        cityName: city,
        districtName: district,
        wardName: ward,
        cityId: cityId ? Number(cityId) : null,
        districtId: districtId ? Number(districtId) : null,
        wardId: wardId ? Number(wardId) : null,
        goodsAmount: usePicker ? null : num(goods),
        shipFee: num(shipFee),
        moneyDeposit: num(deposit),
        carrierId: carrierHieuDung ? Number(carrierHieuDung) : null,
        source,
        customerNote,
        internalNote,
        idempotencyKey: idemKey,
        // NHIỀU dòng SP (khi có danh mục): mỗi dòng mã + SL + giá. Chưa chọn mã → tên
        // free-text từ lead. Server tự cộng Σ(giá×SL) = goods (không tin client).
        items: usePicker
          ? lines.map((l) => {
              const p = products.find((x) => String(x.nhanhId) === l.productId);
              return {
                nhanhProductId: p ? p.nhanhId : null,
                name: p ? p.name : productLabel,
                quantity: Number(l.qty) || 1,
                price: Number(l.price) || 0,
              };
            })
          : undefined,
      });
      if (res.ok) {
        toast.success(
          `Đã lên đơn ${res.nhanhOrderId}${res.isMock ? " (chế độ thử)" : ""}`,
        );
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        if (o) setIdemKey(crypto.randomUUID());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={reship ? "outline" : "default"} className="h-11 w-full">
          <Truck />
          {reship ? "Lên đơn lại" : "Lên đơn Nhanh.vn"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] max-w-md overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <Truck className="size-4" aria-hidden />
            Lên đơn giao hàng
          </DialogTitle>
          <DialogDescription>
            Kiểm tra thông tin rồi đẩy sang Nhanh.vn.
            {isMock && (
              <span className="text-accent-warm font-medium">
                {" "}
                Đang CHẾ ĐỘ THỬ (chưa cắm API thật) — đơn không đẩy ra Nhanh.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ship-source">Nguồn đơn</Label>
            <Input
              id="ship-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              Tự điền từ nguồn lead — sửa lại nếu cần.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-name">Tên người nhận</Label>
            <Input id="ship-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-mobile">Số điện thoại</Label>
            <Input
              id="ship-mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              inputMode="tel"
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-address">Địa chỉ giao</Label>
            <Textarea
              id="ship-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường…"
            />
          </div>
          {useAddr ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Tỉnh/TP</Label>
                <select
                  value={cityId}
                  onChange={(e) => {
                    const c = locations.find((x) => String(x.cityId) === e.target.value);
                    setCityId(e.target.value);
                    setCity(c?.city ?? "");
                    setDistrictId("");
                    setDistrict("");
                    setWardId("");
                    setWard("");
                  }}
                  className="border-input bg-background h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm pointer-coarse:min-h-11"
                  aria-label="Tỉnh/TP"
                >
                  <option value="">— chọn —</option>
                  {locations.map((c) => (
                    <option key={c.cityId} value={c.cityId}>{c.city}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Quận/Huyện</Label>
                <select
                  value={districtId}
                  disabled={!cityNode}
                  onChange={(e) => {
                    const d = cityNode?.districts.find((x) => String(x.districtId) === e.target.value);
                    setDistrictId(e.target.value);
                    setDistrict(d?.district ?? "");
                    setWardId("");
                    setWard("");
                  }}
                  className="border-input bg-background h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm disabled:opacity-50 pointer-coarse:min-h-11"
                  aria-label="Quận/Huyện"
                >
                  <option value="">— chọn —</option>
                  {cityNode?.districts.map((d) => (
                    <option key={d.districtId} value={d.districtId}>{d.district}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Phường/Xã</Label>
                <select
                  value={wardId}
                  disabled={!distNode}
                  onChange={(e) => {
                    const w = distNode?.wards.find((x) => String(x.wardId) === e.target.value);
                    setWardId(e.target.value);
                    setWard(w?.ward ?? "");
                  }}
                  className="border-input bg-background h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm disabled:opacity-50 pointer-coarse:min-h-11"
                  aria-label="Phường/Xã"
                >
                  <option value="">— chọn —</option>
                  {distNode?.wards.map((w) => (
                    <option key={w.wardId} value={w.wardId}>{w.ward}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="ship-city" className="text-xs">Tỉnh/TP</Label>
                <Input id="ship-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Hà Nội" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ship-district" className="text-xs">Quận/Huyện</Label>
                <Input id="ship-district" value={district} onChange={(e) => setDistrict(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ship-ward" className="text-xs">Phường/Xã</Label>
                <Input id="ship-ward" value={ward} onChange={(e) => setWard(e.target.value)} />
              </div>
            </div>
          )}
          {usePicker ? (
            <div className="space-y-2">
              <Label>Sản phẩm (khách mua nhiều mã thì bấm “Thêm sản phẩm”)</Label>
              {lines.map((l) => {
                const p = products.find((x) => String(x.nhanhId) === l.productId);
                return (
                  <div key={l.key} className="border-border min-w-0 space-y-1.5 rounded-md border p-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <select
                        value={l.productId}
                        onChange={(e) => {
                          // CHỈ đổi mã, KHÔNG auto-điền giá: giá kho là giá BÁN LẺ,
                          // thường KHÁC giá chốt thật (combo/upsell) → auto-điền dễ làm
                          // sale gửi nhầm COD thu thiếu. Sale tự nhập giá bán thật.
                          setLine(l.key, { productId: e.target.value });
                        }}
                        className="border-input bg-background h-9 w-full min-w-0 flex-1 truncate rounded-md border px-2 text-sm pointer-coarse:min-h-11"
                        aria-label="Mã sản phẩm"
                      >
                        <option value="">— chọn mã sản phẩm —</option>
                        <optgroup label="Còn hàng">
                          {products
                            .filter((x) => (x.remain ?? 0) > 0)
                            .map((x) => (
                              <option key={x.nhanhId} value={x.nhanhId}>
                                {x.code ? `${x.code} · ` : ""}
                                {x.name} — còn {x.remain}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="Hết hàng">
                          {products
                            .filter((x) => (x.remain ?? 0) <= 0)
                            .map((x) => (
                              <option key={x.nhanhId} value={x.nhanhId}>
                                {x.code ? `${x.code} · ` : ""}
                                {x.name} — hết
                              </option>
                            ))}
                        </optgroup>
                      </select>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(l.key)}
                          aria-label="Xóa dòng"
                          className="text-muted-foreground hover:text-destructive shrink-0 rounded-md p-1.5"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-muted-foreground text-[11px]">Số lượng</Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={l.qty}
                          onChange={(e) => setLine(l.key, { qty: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-muted-foreground text-[11px]">Đơn giá (₫)</Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1000}
                          value={l.price}
                          onChange={(e) => setLine(l.key, { price: e.target.value })}
                        />
                      </div>
                    </div>
                    {p && (p.remain ?? 0) <= 5 && (
                      <p className="text-accent-warm text-xs">
                        ⚠ {p.name} chỉ còn {p.remain ?? 0} trong kho.
                      </p>
                    )}
                    {/* KL quyết định phí ship — SP thiếu KL trên Nhanh phải báo cho sale
                        biết, kẻo hãng vận chuyển tính sai cước. */}
                    {p && !p.weight && (
                      <p className="text-accent-warm text-xs">
                        ⚠ {p.name} chưa có khối lượng trên Nhanh → phí ship có thể sai.
                      </p>
                    )}
                  </div>
                );
              })}
              <div className="flex items-center justify-between">
                <Button type="button" variant="outline" size="sm" onClick={addLine}>
                  <Plus className="size-4" /> Thêm sản phẩm
                </Button>
                <span className="text-sm">
                  {/* Tổng KL: hãng vận chuyển tính cước theo cân nặng — sale đối chiếu
                      được ngay tại đây thay vì phát hiện sai sau khi đơn đã đi. */}
                  {lineWeight > 0 && (
                    <span className="text-muted-foreground mr-3 text-xs tabular-nums">
                      KL {(lineWeight / 1000).toFixed(2)} kg
                    </span>
                  )}
                  Tổng tiền hàng{" "}
                  <span className="font-heading font-semibold tabular-nums">
                    {formatMoney(lineTotal)}
                  </span>
                </span>
              </div>
              {/* Cảnh báo tổng LỆCH giá chốt — bắt lỗi nhập giá lẻ/thiếu dòng (COD sai). */}
              {defaultCod != null && lineTotal !== defaultCod && (
                <p className="text-accent-warm text-xs">
                  ⚠ Tổng {formatMoney(lineTotal)} khác giá chốt{" "}
                  {formatMoney(defaultCod)} — kiểm tra lại đơn giá từng dòng.
                </p>
              )}
            </div>
          ) : (
            <div className="bg-muted text-muted-foreground rounded-md px-2.5 py-2 text-sm">
              Sản phẩm: <span className="text-foreground">{productLabel}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {!usePicker && (
              <div className="space-y-1.5">
                <Label htmlFor="ship-goods">Tiền hàng (₫)</Label>
                <Input id="ship-goods" type="number" inputMode="numeric" min={0} step={1000} value={goods} onChange={(e) => setGoods(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ship-fee">Phí ship báo khách (₫)</Label>
              <Input id="ship-fee" type="number" inputMode="numeric" min={0} step={1000} value={shipFee} onChange={(e) => setShipFee(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ship-deposit">Đã cọc/CK (₫)</Label>
              <Input id="ship-deposit" type="number" inputMode="numeric" min={0} step={1000} value={deposit} onChange={(e) => setDeposit(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ship-carrier">
                Hãng vận chuyển
                {tag && (
                  <span
                    className={
                      tag === "Khách nội"
                        ? "bg-primary/15 text-primary ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        : "bg-accent-warm/15 text-accent-warm ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    }
                  >
                    {tag}
                  </span>
                )}
              </Label>
              <select
                id="ship-carrier"
                value={carrierHieuDung}
                onChange={(e) => {
                  setTuChonHang(true); // sale đã tự quyết → thôi gợi ý
                  setCarrierId(e.target.value);
                }}
                className="border-input bg-background h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm pointer-coarse:min-h-11"
              >
                {carriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="bg-status-chot/10 border-status-chot/30 flex items-center justify-between rounded-md border px-3 py-2">
            <span className="text-sm font-medium">COD khách trả khi nhận</span>
            <span className="text-status-chot font-heading text-base font-semibold tabular-nums">
              {formatMoney(codPreview)}
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            = tổng tiền hàng ({formatMoney(goodsNum)}) + phí ship − đã cọc. Đây là số
            Nhanh thu hộ{usePicker ? " (tổng cộng từ các dòng sản phẩm)" : ""}.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="ship-cnote">Ghi chú khách (in trên đơn)</Label>
            <Textarea id="ship-cnote" rows={2} value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} placeholder="vd: giao giờ hành chính, gọi trước…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ship-inote">Ghi chú nội bộ</Label>
            <Textarea id="ship-inote" rows={2} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} placeholder="Nội bộ CSKH…" />
          </div>
          {/* Nêu RÕ còn thiếu gì thay vì để nút mờ không rõ lý do. */}
          {(thieuMaSP || thieuDiaGioi || thieuDiaChi) && (
            <ul className="text-accent-warm space-y-0.5 text-xs">
              {thieuMaSP && <li>• Chọn mã sản phẩm (để Nhanh trừ đúng kho + tính phí ship theo khối lượng).</li>}
              {thieuDiaGioi && <li>• Chọn đủ Tỉnh/TP · Quận/Huyện · Phường/Xã (hãng vận chuyển bắt buộc).</li>}
              {thieuDiaChi && <li>• Nhập địa chỉ chi tiết (số nhà, thôn/xóm).</li>}
            </ul>
          )}
          <Button
            onClick={submit}
            disabled={
              pending ||
              !mobile.trim() ||
              goodsNum <= 0 ||
              thieuMaSP ||
              thieuDiaGioi ||
              thieuDiaChi
            }
            className="h-11 w-full"
          >
            {pending && <LoaderCircle className="animate-spin" />}
            {isMock ? "Tạo đơn thử" : "Đẩy đơn sang Nhanh.vn"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
