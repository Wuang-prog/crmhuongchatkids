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
import { doDiaGioi } from "@/lib/do-dia-gioi";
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

/**
 * Lọc danh mục theo chữ sale gõ (khớp cả MÃ lẫn TÊN, không phân biệt hoa thường).
 * Danh mục có 274 mã — cuộn tay trên điện thoại là cực hình, mà đây là bước bắt buộc
 * của mỗi đơn. Bỏ dấu tiếng Việt để gõ "vang sua" cũng ra "váng sữa".
 */
function boDau(s: string): string {
  return s
    .normalize("NFD")
    // Dải dấu thanh/dấu phụ tổ hợp. Viết bằng mã \u để file không phụ thuộc vào việc
    // trình soạn thảo có giữ đúng byte của các ký tự vô hình này hay không.
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}
export function locSP(list: ProductPick[], tu: string): ProductPick[] {
  const q = boDau(tu.trim());
  if (!q) return list;
  const tokens = q.split(/\s+/);
  const khop = list.filter((x) => {
    const hay = boDau(`${x.code ?? ""} ${x.name}`);
    return tokens.every((t) => hay.includes(t));
  });
  // 11/08/2026 — KHÔNG khớp mã nào thì TRẢ LẠI TOÀN BỘ, đừng trả danh sách rỗng.
  // Bộ lọc mà giấu sạch mọi lựa chọn thì tệ hơn là không lọc: chị telesale gõ
  // "TẶNG 1 D3K2" (tên quà, không phải tên mã) → 0/284 khớp → ô chọn mã trống trơn →
  // không thể chọn mã cho dòng quà → nút "Đẩy đơn sang Nhanh.vn" khoá vĩnh viễn mà
  // không có cách nào thoát ra. Thà hiện đủ để còn chọn được.
  return khop.length > 0 ? khop : list;
}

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
  goiY,
  moSan = false,
  dongTaiMua = null,
}: {
  leadId: number;
  defaultName: string;
  defaultMobile: string;
  defaultAddress: string;
  defaultCod: number | null;
  productLabel: string;
  isMock: boolean;
  reship?: boolean;
  carriers: { id: number; name: string; services?: { id: number; name: string }[] }[];
  defaultSource: string;
  // Danh mục SP Nhanh (đã sync) — chọn mã thật + thấy tồn kho. Rỗng = chưa sync → giữ
  // hiển thị cũ (tên từ lead).
  products?: ProductPick[];
  // Cây địa giới Tỉnh→Quận→Phường (nhanh_locations) — chọn ra ID cho v3. Rỗng → ô chữ cũ.
  locations?: CityNode[];
  // Mã SP máy đoán sẵn cho dòng đầu + chữ điền sẵn ô tìm (tính ở server, xem
  // lib/goi-y-ma-sp.ts). Không có = mở dialog với dòng trống như trước.
  goiY?: { nhanhId: number | null; tuKhoa: string; lyDo: string };
  /** Mở sẵn ngay khi vào trang — dùng khi vừa ghi đơn tái mua xong. */
  moSan?: boolean;
  /** Dòng sản phẩm lấy từ đơn tái mua vừa ghi (đã dò sẵn mã SP ở server). */
  dongTaiMua?: { nhanhId: number | null; ten: string; sl: number; gia: number }[] | null;
}) {
  const router = useRouter();
  // `moSan` = vừa ghi đơn tái mua xong → mở luôn màn này, người bán chỉ soát địa chỉ
  // rồi gửi. Nối liền hai bước vì ghi đơn tái mua KHÔNG tạo đơn giao, mà cả đội lại
  // tưởng có (11/08/2026 — đơn 420.000đ nằm im không ai giao).
  const [open, setOpen] = useState(moSan);
  // 1 khóa idempotency / mỗi lần MỞ dialog: double-click/retry trong cùng lần mở → cùng
  // khóa → server dedup (không tạo 2 đơn). Mở lại để "lên đơn lại" = khóa mới = đơn mới.
  // Khóa chống trùng phải CÓ NGAY từ lần dựng đầu, không chỉ khi người dùng tự bấm mở.
  // Đường `moSan` (vừa ghi đơn tái mua → tự mở) không đi qua onOpenChange nên trước đó
  // khóa rỗng → server coi như không có → dedup TẮT → bấm 2 lần là 2 đơn Nhanh thật và
  // thu COD 2 lần của khách.
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(defaultName);
  const [mobile, setMobile] = useState(defaultMobile);
  // TỰ DÒ TỈNH/QUẬN/PHƯỜNG TỪ DÒNG ĐỊA CHỈ. Bảng địa giới 10.554 dòng — bắt telesale
  // mở 3 ô xổ và cuộn tìm cho MỖI đơn là chỗ tốn thời gian nhất của luồng lên đơn, và
  // cũng dễ chọn nhầm nhất (nhầm quận → hãng vận chuyển giao sai tuyến, đơn hoàn về).
  // Đo trên 400 địa chỉ thật: 48% dò đủ 3 cấp, 95% dò được ít nhất tỉnh.
  // Dò lại mỗi khi địa chỉ đổi, nên khách đọc địa chỉ qua điện thoại → telesale gõ một
  // dòng là 3 ô tự nhảy. Dò không ra thì để trống, KHÔNG đoán bừa.
  const [address, setAddress] = useState(defaultAddress);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [ward, setWard] = useState("");
  // Địa chỉ theo ID (v3): chọn Tỉnh→Quận→Phường từ nhanh_locations. "" = chưa chọn.
  const useAddr = locations.length > 0;
  const doLanDau = doDiaGioi(defaultAddress, locations);
  const [cityId, setCityId] = useState(doLanDau.cityId ? String(doLanDau.cityId) : "");
  const [districtId, setDistrictId] = useState(
    doLanDau.districtId ? String(doLanDau.districtId) : "",
  );
  const [wardId, setWardId] = useState(doLanDau.wardId ? String(doLanDau.wardId) : "");
  // Đã tự dò được gì chưa — để ghi rõ dưới ô địa chỉ cho telesale soát lại.
  const [tenDaDo, setTenDaDo] = useState<string[]>(
    [doLanDau.tenPhuong, doLanDau.tenQuan, doLanDau.tenTinh].filter(Boolean) as string[],
  );

  /** Gõ/sửa địa chỉ → dò lại và nhảy 3 ô. Dò không ra thì GIỮ NGUYÊN lựa chọn đang có. */
  function doiDiaChi(v: string) {
    setAddress(v);
    if (!useAddr) return;
    const r = doDiaGioi(v, locations);
    if (r.cityId) {
      setCityId(String(r.cityId));
      setDistrictId(r.districtId ? String(r.districtId) : "");
      setWardId(r.wardId ? String(r.wardId) : "");
      setTenDaDo([r.tenPhuong, r.tenQuan, r.tenTinh].filter(Boolean) as string[]);
    } else {
      setTenDaDo([]);
    }
  }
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
  /**
   * DỊCH VỤ VẬN CHUYỂN (carrier.serviceId).
   *
   * 11/08/2026 — Nhanh từ chối đơn: {"carrierServiceId":"carrier.serviceId không hợp lệ"}.
   * Sale điền đủ mọi ô, chọn JT Express, vẫn không gửi được — vì CRM chưa bao giờ gửi
   * mã dịch vụ. JT (id 24) có ĐÚNG 1 dịch vụ (id 68 "Tiêu chuẩn"), Viettel Post có 5,
   * còn GHTK/EMS/SuperShip không có dịch vụ nào và không cần gửi.
   * Hãng chỉ có 1 dịch vụ → chọn sẵn, sale không phải bấm thêm.
   */
  const [serviceId, setServiceId] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [internalNote, setInternalNote] = useState("");
  // NHIỀU dòng sản phẩm (khách mua combo). Có danh mục Nhanh → dùng editor nhiều dòng;
  // chưa sync danh mục → giữ ô "Tiền hàng" đơn như cũ. Mỗi dòng: mã SP + SL + đơn giá.
  const usePicker = products.length > 0;
  // Chữ đang gõ ở ô tìm mã SP (lọc chung cho mọi dòng sản phẩm trong đơn).
  // Điền sẵn chữ máy suy ra từ sản phẩm khách đặt → danh sách mở ra đã thu hẹp.
  const [timSP, setTimSP] = useState(goiY?.tuKhoa ?? "");
  type Line = { key: string; productId: string; qty: string; price: string };
  const [lines, setLines] = useState<Line[]>(
    // Đến từ đơn tái mua vừa ghi → dựng đúng từng dòng khách đã mua (canxi + D3…).
    dongTaiMua && dongTaiMua.length > 0
      ? dongTaiMua.map((d, i) => ({
          key: `tm${i}`,
          productId: d.nhanhId ? String(d.nhanhId) : "",
          qty: String(d.sl),
          price: String(d.gia),
        }))
      : [
          {
            key: "l0",
            // Chọn sẵn mã khi server chắc chắn (tên hoặc giá khớp DUY NHẤT). Sale vẫn đổi
            // được; mơ hồ thì để trống chứ không đoán bừa (chọn nhầm = giao nhầm hàng).
            productId: goiY?.nhanhId ? String(goiY.nhanhId) : "",
            qty: "1",
            price: defaultCod != null ? String(defaultCod) : "",
          },
        ],
  );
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
  const hangDangChon = carriers.find((c) => String(c.id) === carrierHieuDung);
  const dichVu = hangDangChon?.services ?? [];
  // Hãng có ĐÚNG 1 dịch vụ (JT Express, GHN, Best…) → chọn sẵn, sale khỏi bấm thêm.
  // Nhiều dịch vụ → lấy lựa chọn của sale, chưa chọn thì lấy cái đầu để không gửi rỗng.
  const serviceHieuDung =
    dichVu.length === 0
      ? ""
      : dichVu.length === 1
        ? String(dichVu[0].id)
        : serviceId || String(dichVu[0].id);

  // Số mã KHỚP THẬT với chữ đang gõ (locSP trả lại toàn bộ khi không khớp gì, nên
  // không đọc được từ độ dài kết quả).
  const soMaKhop =
    timSP.trim() === ""
      ? products.length
      : products.filter((x) =>
          boDau(timSP.trim())
            .split(/\s+/)
            .every((t) => boDau(`${x.code ?? ""} ${x.name}`).includes(t)),
        ).length;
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
        // Thiếu mã này là Nhanh từ chối thẳng đơn (carrier.serviceId không hợp lệ).
        carrierServiceId: serviceHieuDung ? Number(serviceHieuDung) : null,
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
              onChange={(e) => doiDiaChi(e.target.value)}
              placeholder="Gõ cả dòng khách đọc — Tỉnh/Quận/Phường tự nhảy"
            />
            {useAddr && tenDaDo.length > 0 && (
              <p className="text-muted-foreground text-xs">
                Tự nhận ra: <span className="text-foreground">{tenDaDo.join(" · ")}</span>{" "}
                — sai thì chọn lại ở 3 ô dưới.
              </p>
            )}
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
              {/* Ô TÌM MÃ — danh mục 274 mã, cuộn tay trên điện thoại rất lâu. Gõ vài
                  chữ (không cần dấu) là lọc cả mã lẫn tên cho mọi dòng bên dưới. */}
              <Input
                value={timSP}
                onChange={(e) => setTimSP(e.target.value)}
                placeholder="Tìm nhanh: gõ mã hoặc tên (vd: vang sua, d3k2, TPCN)"
                aria-label="Tìm mã sản phẩm"
                className="h-9"
              />
              {timSP.trim() !== "" &&
                (soMaKhop > 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {soMaKhop}/{products.length} mã khớp
                  </p>
                ) : (
                  <p className="text-accent-warm text-xs">
                    Không mã nào khớp “{timSP.trim()}” — đang hiện lại toàn bộ {products.length} mã
                    để bạn chọn.
                  </p>
                ))}
              {/* HÀNG TẶNG: phải là MỘT DÒNG có mã thật, đơn giá 0 — chốt với chị QL
                  11/08/2026. Ghi quà vào ô "Ghi chú nội bộ" thì Nhanh KHÔNG trừ tồn kho
                  và kế toán không kiểm soát được số hàng đã cho đi. */}
              <p className="text-muted-foreground text-xs">
                Hàng tặng: bấm <b>Thêm sản phẩm</b>, chọn mã như bình thường và để{" "}
                <b>đơn giá = 0</b> — có vậy Nhanh mới trừ đúng tồn kho.
              </p>
              {/* Nói thẳng là mã do máy đoán, để sale soát lại chứ không bấm gửi mù.
                  Tên trên Nhanh khác tên landing nên máy đoán chủ yếu bằng GIÁ. */}
              {goiY?.nhanhId && lines[0]?.productId === String(goiY.nhanhId) && (
                <p className="text-muted-foreground text-xs">
                  Mã dưới đây do hệ thống chọn sẵn theo{" "}
                  {goiY.lyDo === "gia-trung-khop" ? "giá tiền" : "tên sản phẩm"} — kiểm lại
                  giúp, sai thì chọn mã khác.
                </p>
              )}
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
                        {/* 05/08/2026 — MỘT DANH SÁCH PHẲNG, KHÔNG chia "còn/hết hàng".
                            Nhanh không dùng để quản kho nên cột tồn chỉ là ảnh chụp cũ:
                            256/274 mã hiện "hết" → sale tưởng không lên đơn được, bỏ
                            qua bước chọn mã, đơn sang kho không có mã SP phải dò sửa
                            tay. Lọc bằng ô tìm bên trên thay cho việc chia nhóm. */}
                        {locSP(products, timSP).map((x) => (
                          <option key={x.nhanhId} value={x.nhanhId}>
                            {/* Mã KHÔNG có code thường là mã Nhanh tự đẻ ra từ một đơn
                                cũ gửi tên chữ (vd "dk3 | 1 lọ 30ml × 2"): không mã,
                                khối lượng 0. Ghi rõ để sale đừng chọn nhầm lại. */}
                            {x.code ? `${x.code} · ` : "(chưa có mã) "}
                            {x.name}
                          </option>
                        ))}
                        {/* Mã đang chọn mà bị ô tìm lọc mất thì vẫn phải nằm trong
                            danh sách, nếu không trình duyệt tự nhảy về "chưa chọn". */}
                        {l.productId &&
                          !locSP(products, timSP).some(
                            (x) => String(x.nhanhId) === l.productId,
                          ) &&
                          p && (
                            <option value={l.productId}>
                              {p.code ? `${p.code} · ` : ""}
                              {p.name}
                            </option>
                          )}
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
                    {/* 05/08/2026 — BỎ cảnh báo "chỉ còn N trong kho": số tồn lấy từ
                        Nhanh mà Nhanh không quản kho, nên cảnh báo này nổ ở gần như
                        mọi mã và làm sale ngại lên đơn. Kho thật do bên vận hành nắm. */}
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
              {/* DỊCH VỤ — chỉ hỏi khi hãng có NHIỀU hơn 1. Hãng 1 dịch vụ (JT, GHN,
                  Best) đã chọn sẵn; hãng không có dịch vụ thì không gửi gì cả. */}
              {dichVu.length > 1 && (
                <select
                  value={serviceHieuDung}
                  onChange={(e) => setServiceId(e.target.value)}
                  aria-label="Dịch vụ vận chuyển"
                  className="border-input bg-background mt-1.5 h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm pointer-coarse:min-h-11"
                >
                  {dichVu.map((sv) => (
                    <option key={sv.id} value={sv.id}>
                      {sv.name}
                    </option>
                  ))}
                </select>
              )}
              {dichVu.length === 1 && (
                <p className="text-muted-foreground mt-1 text-xs">
                  Dịch vụ: {dichVu[0].name}
                </p>
              )}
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
