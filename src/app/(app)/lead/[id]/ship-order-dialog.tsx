"use client";

import { useEffect, useState, useTransition } from "react";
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
import { cn } from "@/lib/utils";
import { customerTag } from "@/lib/customer-tag";
import { doDiaGioi } from "@/lib/do-dia-gioi";
import { goiYTheoDiaChiMoi, timXa, type KetQuaTimXa } from "@/lib/tim-xa";
import { tinhCkTungDong } from "@/lib/chiet-khau";
import { chenhChuaDanhDau, tinhTienUpsale } from "@/lib/upsale-thuan";
import { createShippingOrder } from "./ship-actions";
import { suaDonHang } from "./sua-don-action";
// SỬA ĐƠN ĐÃ LÊN NHANH (chị QL 15/09/2026): cùng một hộp thoại, điền sẵn từ đơn đã gửi
// (lib/bat-dau-sua-don.ts). Chỉ mở cho đơn còn "Mới" (trang khách quyết định), server
// kiểm lại lần nữa với Nhanh.
import type { BatDauSuaDon } from "@/lib/bat-dau-sua-don";
import { ChonSanPham } from "./chon-san-pham";
import { ChonTaiKhoanNhan } from "./chon-tai-khoan-nhan";
import { ChonDiaChi2Cap, taiCayV2 } from "./dia-chi-2-cap";
import { doDiaGioiV2, type TinhV2 } from "@/lib/do-dia-gioi-v2";
import { hangHieuLuc } from "@/lib/hang-thanh-vien";
import { useDsHangTv } from "@/components/hang-tv-context";
import { dienGiaLanTruoc, type GiaLanTruoc } from "@/lib/gia-lan-truoc-thuan";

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
  return (
    s
      .normalize("NFD")
      // Dải dấu thanh/dấu phụ tổ hợp. Viết bằng mã \u để file không phụ thuộc vào việc
      // trình soạn thảo có giữ đúng byte của các ký tự vô hình này hay không.
      .replace(/[̀-ͯ]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
  );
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
    // moi/tinhMoi: tên sau sáp nhập 01/07/2025 (lib/tim-xa.ts, migration 0048).
    wards: { wardId: number; ward: string; moi?: string; tinhMoi?: string }[];
  }[];
};

/**
 * Tải cây địa giới MỘT LẦN cho cả phiên làm việc.
 *
 * Cache ở cấp module (ngoài React) nên: mở hộp thoại lên đơn cho khách thứ hai, thứ ba…
 * là có ngay, không gọi lại mạng; và hai hộp thoại mở cùng lúc cũng chỉ tạo MỘT request
 * (dùng chung promise đang bay). Response còn kèm Cache-Control 1 giờ nên tải lại trang
 * cũng lấy từ cache trình duyệt.
 */
let cayDiaGioi: CityNode[] | null = null;
let dangBay: Promise<CityNode[]> | null = null;
function taiCayDiaGioi(): Promise<CityNode[]> {
  const daCo = cayDiaGioi;
  if (daCo) return Promise.resolve(daCo);
  if (!dangBay) {
    dangBay = fetch("/api/nhanh/locations")
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
      )
      .then((d: { locations?: CityNode[] }) => {
        const cay = Array.isArray(d.locations) ? d.locations : [];
        cayDiaGioi = cay;
        return cay;
      })
      .catch((e) => {
        dangBay = null; // cho phép thử lại ở lần mở sau
        throw e;
      });
  }
  return dangBay;
}

export function ShipOrderDialog({
  leadId,
  defaultName,
  defaultMobile,
  defaultAddress,
  defaultCod,
  defaultQty = null,
  productLabel,
  isMock,
  reship,
  carriers,
  defaultSource,
  products = [],
  locations = [],
  goiY,
  giaLanTruoc,
  moSan = false,
  taiMua = false,
  tuHopThu = false,
  dongTaiMua = null,
  suaDon = null,
  tongMua = 0,
  hangTvGhiDe = null,
  nguonPageId = null,
  donWeb = null,
}: {
  /**
   * ĐƠN WEB CÒN HIỆU LỰC của khách (16/11/2026, lib/upsale.ts) — có thì mỗi dòng có nút "Hàng web / Upsale" để tách nguồn tính lương
   * (vẫn MỘT đơn Nhanh). null = không phải khách đặt web → không hiện.
   */
  donWeb?: {
    /** Đơn web còn mở của khách, cũ trước (lib/upsale.ts dsDonWebMo). Từ 2 đơn → ô tích "Gộp vào đơn này" (16/11/2026). */
    ds: { leadId: number; ma: string; luc: string; tienHang: number | null; sanPham: { ten: string; sl: number; gia: number }[]; donDaLen: string | null }[];
  } | null;
  /** Đơn từ hộp thư: biến thể nguồn page nhân viên chọn (máy chủ kiểm lại). */
  nguonPageId?: number | null;
  /** Tổng đã mua của khách (cùng SĐT) — HẠNG THÀNH VIÊN tự điền chiết khấu (29/09/2026). */
  tongMua?: number;
  /** Hạng admin nâng tay — % giảm tự điền theo hạng hiệu lực. */
  hangTvGhiDe?: string | null;
  leadId: number;
  /** Đang SỬA đơn Nhanh đã lên (còn Mới) — điền sẵn và gửi /order/edit thay vì tạo. */
  suaDon?: {
    orderId: number;
    nhanhOrderId: string;
    batDau: BatDauSuaDon;
  } | null;
  defaultName: string;
  defaultMobile: string;
  defaultAddress: string;
  defaultCod: number | null;
  /** Số lượng khách đặt trên lead (form landing/sale ghi) — điền sẵn dòng đầu. */
  defaultQty?: number | null;
  productLabel: string;
  isMock: boolean;
  reship?: boolean;
  carriers: {
    id: number;
    name: string;
    services?: { id: number; name: string }[];
  }[];
  defaultSource: string;
  // Danh mục SP Nhanh (đã sync) — chọn mã thật + thấy tồn kho. Rỗng = chưa sync → giữ
  // hiển thị cũ (tên từ lead).
  products?: ProductPick[];
  // Cây địa giới Tỉnh→Quận→Phường (nhanh_locations) — chọn ra ID cho v3. Rỗng → ô chữ cũ.
  locations?: CityNode[];
  // Mã SP máy đoán sẵn cho dòng đầu + chữ điền sẵn ô tìm (tính ở server, xem
  // lib/goi-y-ma-sp.ts). Không có = mở dialog với dòng trống như trước.
  goiY?: { nhanhId: number | null; tuKhoa: string; lyDo: string };
  /** Giá KHÁCH NÀY mua lần trước theo mã SP Nhanh (17/11/2026, lib/gia-lan-truoc.ts) — chạm để dùng lại. */
  giaLanTruoc?: Record<string, GiaLanTruoc>;
  /** Mở sẵn ngay khi vào trang — dùng khi vừa ghi đơn tái mua xong. */
  moSan?: boolean;
  /** Đây là đơn TÁI MUA — ghi doanh thu tái mua cùng lúc với vận đơn. */
  taiMua?: boolean;
  /**
   * Đơn lên TỪ HỘP THƯ (chat) chứ không phải trang khách (gọi điện) — máy chủ dùng nó
   * để chọn nguồn đơn của luồng "sale" thay vì luồng "telesale" (21/09/2026).
   */
  tuHopThu?: boolean;
  /** Dòng sản phẩm lấy từ đơn tái mua vừa ghi (đã dò sẵn mã SP ở server). */
  dongTaiMua?:
    { nhanhId: number | null; ten: string; sl: number; gia: number }[] | null;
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
  const bd = suaDon?.batDau ?? null;
  const [name, setName] = useState(bd?.name ?? defaultName);
  const [mobile, setMobile] = useState(bd?.mobile ?? defaultMobile);
  // TỰ DÒ TỈNH/QUẬN/PHƯỜNG TỪ DÒNG ĐỊA CHỈ. Bảng địa giới 10.554 dòng — bắt telesale
  // mở 3 ô xổ và cuộn tìm cho MỖI đơn là chỗ tốn thời gian nhất của luồng lên đơn, và
  // cũng dễ chọn nhầm nhất (nhầm quận → hãng vận chuyển giao sai tuyến, đơn hoàn về).
  // Đo trên 400 địa chỉ thật: 48% dò đủ 3 cấp, 95% dò được ít nhất tỉnh.
  // Dò lại mỗi khi địa chỉ đổi, nên khách đọc địa chỉ qua điện thoại → telesale gõ một
  // dòng là 3 ô tự nhảy. Dò không ra thì để trống, KHÔNG đoán bừa.
  const [address, setAddress] = useState(bd?.address ?? defaultAddress);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [ward, setWard] = useState("");
  // ── CÂY ĐỊA GIỚI: TẢI KHI MỞ HỘP THOẠI, KHÔNG NHÚNG SẴN VÀO TRANG ──────────────
  // Đo 03/09/2026: nhúng sẵn làm trang chi tiết khách nặng 707 KB / 1.204 ms (wardId
  // xuất hiện 10.554 lần), trong khi /my chỉ 79 KB / 110 ms. CSKH mở trang khách hàng
  // trăm lượt mỗi ngày bằng 4G mà phần lớn không đụng tới hộp thoại lên đơn.
  // `locations` (prop) nay thường rỗng; cây thật lấy qua /api/nhanh/locations lúc mở.
  const [locs, setLocs] = useState<CityNode[]>(locations);
  // DẪN XUẤT, không phải state: mở hộp thoại mà chưa có cây tức là đang tải.
  const dangTaiDiaGioi = open && locs.length === 0;
  // Địa chỉ theo ID (v3): chọn Tỉnh→Quận→Phường từ nhanh_locations. "" = chưa chọn.
  const useAddr = locs.length > 0;
  const doLanDau = doDiaGioi(defaultAddress, locations);
  // Sửa đơn: lấy đúng ID đã gửi Nhanh, KHÔNG dò lại từ chữ (dò có thể ra quận khác).
  // Đơn cũ gửi bằng mã 2 cấp (v2): mã đó không dùng được cho 3 cấp → dò lại từ địa chỉ.
  const bdV1 = bd?.locationVersion === "v2" ? null : bd;
  const [cityId, setCityId] = useState(
    bdV1?.cityId || (doLanDau.cityId ? String(doLanDau.cityId) : ""),
  );
  const [districtId, setDistrictId] = useState(
    bdV1?.districtId || (doLanDau.districtId ? String(doLanDau.districtId) : ""),
  );
  const [wardId, setWardId] = useState(
    bdV1?.wardId || (doLanDau.wardId ? String(doLanDau.wardId) : ""),
  );
  // CHỈ ĐỊA CHỈ 3 CẤP (02/12/2026 — chủ: "lên đơn trên CRM dùng địa chỉ 3 cấp, không dùng 2 cấp").
  // Bỏ công tắc 2 cấp (02/10/2026); phần dưới giữ để khỏi xé lớn, la2Cap luôn false.
  const la2Cap = false as boolean;
  const [cay2, setCay2] = useState<TinhV2[]>([]);
  const [city2Id, setCity2Id] = useState(bd?.locationVersion === "v2" ? bd.cityId : "");
  const [ward2Id, setWard2Id] = useState(bd?.locationVersion === "v2" ? bd.wardId : "");
  const dangTaiCay2 = open && la2Cap && cay2.length === 0;
  useEffect(() => {
    if (!open || !la2Cap || cay2.length > 0) return;
    let huy = false;
    taiCayV2()
      .then((cay) => {
        if (huy || cay.length === 0) return;
        setCay2(cay);
        if (bd?.locationVersion === "v2") return; // sửa đơn: giữ mã đã gửi
        const r = doDiaGioiV2(address, cay);
        if (r.cityId) {
          setCity2Id(String(r.cityId));
          setWard2Id(r.wardId ? String(r.wardId) : "");
        }
      })
      .catch(() => {
        if (!huy) toast.error("Không tải được danh mục địa chỉ 2 cấp — thử lại hoặc gạt về 3 cấp.");
      });
    return () => {
      huy = true;
    };
  }, [open, la2Cap, cay2.length, address, bd?.locationVersion]);
  const tinh2 = cay2.find((t) => String(t.cityId) === city2Id) ?? null;
  const xa2 = tinh2?.wards.find((w) => String(w.wardId) === ward2Id) ?? null;

  // Đã tự dò được gì chưa — để ghi rõ dưới ô địa chỉ cho telesale soát lại.
  const [tenDaDo, setTenDaDo] = useState<string[]>(
    [doLanDau.tenPhuong, doLanDau.tenQuan, doLanDau.tenTinh].filter(
      Boolean,
    ) as string[],
  );

  // Cây địa giới về tới nơi → lưu lại RỒI dò địa chỉ hiện có một lần, đúng như trước đây
  // dò lúc dựng component. Mọi setState nằm trong callback bất đồng bộ (không phải thân
  // effect) nên không tạo chuỗi render nối tiếp.
  useEffect(() => {
    if (!open || locs.length > 0) return;
    let huy = false;
    taiCayDiaGioi()
      .then((cay) => {
        if (huy || cay.length === 0) return;
        setLocs(cay);
        if (bdV1?.wardId) return; // sửa đơn: giữ ID đã gửi Nhanh
        const r = doDiaGioi(address, cay);
        if (r.cityId) {
          setCityId(String(r.cityId));
          setDistrictId(r.districtId ? String(r.districtId) : "");
          setWardId(r.wardId ? String(r.wardId) : "");
          setTenDaDo(
            [r.tenPhuong, r.tenQuan, r.tenTinh].filter(Boolean) as string[],
          );
        }
      })
      .catch(() => {
        if (!huy)
          toast.error("Không tải được danh mục Tỉnh/Quận/Phường — thử mở lại.");
      });
    return () => {
      huy = true;
    };
  }, [open, locs.length, address]);

  /** Gõ/sửa địa chỉ → dò lại và nhảy 3 ô. Dò không ra thì GIỮ NGUYÊN lựa chọn đang có. */
  function doiDiaChi(v: string) {
    setAddress(v);
    if (la2Cap && cay2.length > 0) {
      const r2 = doDiaGioiV2(v, cay2);
      if (r2.cityId) {
        setCity2Id(String(r2.cityId));
        setWard2Id(r2.wardId ? String(r2.wardId) : "");
      }
    }
    if (!useAddr) return;
    const r = doDiaGioi(v, locs);
    if (r.cityId) {
      setCityId(String(r.cityId));
      setDistrictId(r.districtId ? String(r.districtId) : "");
      setWardId(r.wardId ? String(r.wardId) : "");
      setTenDaDo(
        [r.tenPhuong, r.tenQuan, r.tenTinh].filter(Boolean) as string[],
      );
    } else {
      setTenDaDo([]);
    }
  }
  const cityNode = locs.find((c) => String(c.cityId) === cityId) ?? null;
  const distNode =
    cityNode?.districts.find((d) => String(d.districtId) === districtId) ??
    null;
  // Tên địa giới ĐANG CHỌN THẬT — đọc thẳng từ 3 ô select nên đổi ô là dòng hiển thị đổi
  // theo ngay. Xếp Phường · Quận · Tỉnh cho khớp cách người Việt đọc địa chỉ.
  const diaGioiDangChon = [
    distNode?.wards.find((w) => String(w.wardId) === wardId)?.ward,
    distNode?.district,
    cityNode?.city,
  ].filter(Boolean) as string[];
  // TÌM XÃ THEO TÊN MỚI (22/09/2026 — "phần mềm thiếu nhiều huyện xã"): khách đọc địa chỉ
  // sau sáp nhập (không có huyện, xã đã gộp) còn Nhanh vẫn nhận mã 3 cấp CŨ. Gõ tên mới →
  // ra các xã cũ đã gộp vào để chọn. Xem lib/tim-xa.ts.
  const [timXaQ, setTimXaQ] = useState("");
  const ketQuaTimXa =
    useAddr && timXaQ.trim().length >= 2 ? timXa(timXaQ, locs, 10) : [];
  const goiYMoi =
    useAddr && !wardId && address.trim()
      ? goiYTheoDiaChiMoi(address, locs)
      : null;
  function chonXa(r: KetQuaTimXa) {
    setCityId(String(r.cityId));
    setCity(r.city);
    setDistrictId(String(r.districtId));
    setDistrict(r.district);
    setWardId(String(r.wardId));
    setWard(r.ward);
    setTimXaQ("");
    setTenDaDo([]);
  }
  const [goods, setGoods] = useState(
    defaultCod != null ? String(defaultCod) : "",
  );
  const [shipFee, setShipFee] = useState(bd?.shipFee ?? "");
  const [deposit, setDeposit] = useState(bd?.deposit ?? "");
  // Tiền trả trước: chuyển khoản hay đặt cọc + TÀI KHOẢN NHẬN (02/10/2026 — Nhanh bắt buộc).
  const [hinhThucTraTruoc, setHinhThucTraTruoc] = useState<"ck" | "coc">(bd?.hinhThucTraTruoc ?? "ck");
  const [taiKhoanNhan, setTaiKhoanNhan] = useState(bd?.taiKhoanNhanId ?? "");
  // HẠNG THÀNH VIÊN: đơn MỚI của khách có hạng tự điền % giảm theo hạng (admin chỉnh ở
  // /settings/hang-thanh-vien) — nhân viên sửa/xoá được. Đang SỬA đơn thì giữ CK của đơn.
  const dsHangTv = useDsHangTv();
  const hangTv = hangHieuLuc(tongMua, hangTvGhiDe, dsHangTv);
  const [chietKhau, setChietKhau] = useState(
    bd?.ckPct ?? (hangTv && !suaDon ? String(hangTv.giam) : ""),
  ); // CK % cả đơn
  // CK bằng TIỀN cho cả đơn (chị QL 03/09/2026 — "thêm 1 phần ck tiền nữa").
  const [chietKhauTien, setChietKhauTien] = useState("");

  const [carrierId, setCarrierId] = useState(
    bd?.carrierId || (carriers.length ? String(carriers[0].id) : ""),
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
  const [serviceId, setServiceId] = useState(bd?.serviceId ?? "");
  const [customerNote, setCustomerNote] = useState(bd?.customerNote ?? "");
  const [internalNote, setInternalNote] = useState("");
  /**
   * PHẦN ÍT DÙNG GẤP LẠI (14/09/2026 — soi tận mắt bằng tài khoản sale).
   *
   * Dialog cao 1.583px trên màn 768px: sale cuộn hơn hai màn mới tới nút đẩy, cho một
   * đơn thường chỉ cần mã SP + số lượng + phường/xã. Cọc (chị QL đã chốt mặc định 0),
   * chiết khấu dòng, chiết khấu đơn, phí ship, ghi chú nội bộ — đứng ngang hàng với
   * thứ luôn dùng. Gấp chúng vào một nút; đơn có chiết khấu hay cọc thì bấm mở.
   */
  const [moTuyChon, setMoTuyChon] = useState(false);
  // NHIỀU dòng sản phẩm (khách mua combo). Có danh mục Nhanh → dùng editor nhiều dòng;
  // chưa sync danh mục → giữ ô "Tiền hàng" đơn như cũ. Mỗi dòng: mã SP + SL + đơn giá.
  const usePicker = products.length > 0;
  // Chữ đang gõ ở ô tìm mã SP (lọc chung cho mọi dòng sản phẩm trong đơn).
  // Điền sẵn chữ máy suy ra từ sản phẩm khách đặt → danh sách mở ra đã thu hẹp.
  // ckPct / ckTien: CHIẾT KHẤU RIÊNG của dòng (chị QL 03/09/2026 — trước chỉ có CK
  // cả đơn). Để chuỗi rỗng = dòng ăn theo CK % của cả đơn.
  type Line = {
    key: string;
    productId: string;
    qty: string;
    price: string;
    ckPct: string;
    ckTien: string;
    /** Đơn giá đang là GIÁ KHO tự điền (01/10/2026) — đổi mã SP thì được điền lại. Người
     *  gõ tay / giá chốt từ lead / đơn đang sửa → false, không bao giờ bị ghi đè. */
    giaKho?: boolean;
    /** Đơn giá đang là GIÁ CHỐT CỦA LEAD (17/11/2026 — chủ: lead chốt combo Canxi+D3 2.726.500, sale đổi
     *  sang mã nghệ 1.290.000 mà giá vẫn 2.726.500). Đổi sang mã KHÁC mã lead gợi ý → điền giá bán đã cài. */
    giaLead?: boolean;
    /** Giá chốt lead vừa bị thay bằng giá bán (giữ lại để sale bấm "Dùng lại" nếu đó là giá thoả thuận). */
    giaLeadCu?: string;
    /** Dòng UPSALE trên đơn web (16/11/2026). */
    upsale?: boolean;
  };
  // Giá bán trong danh mục Nhanh của một mã SP ("" = danh mục không có giá).
  const giaKhoCua = (id: string): string => {
    const p = products.find((x) => String(x.nhanhId) === id);
    return p?.price != null && p.price > 0 ? String(p.price) : "";
  };
  const [lines, setLines] = useState<Line[]>(
    // SỬA ĐƠN: dòng lấy từ request đã gửi Nhanh (mã, SL, nguyên giá, CK tiền cả dòng).
    bd && bd.lines.length > 0
      ? bd.lines.map((d, i) => ({
          key: `sd${i}`,
          productId: d.productId,
          ckPct: "",
          ckTien: d.ckTien,
          qty: d.qty,
          price: d.price,
          upsale: Boolean(d.upsale),
        }))
      : // Đến từ đơn tái mua vừa ghi → dựng đúng từng dòng khách đã mua (canxi + D3…).
        dongTaiMua && dongTaiMua.length > 0
        ? dongTaiMua.map((d, i) => ({
            key: `tm${i}`,
            productId: d.nhanhId ? String(d.nhanhId) : "",
            ckPct: "",
            ckTien: "",
            qty: String(d.sl),
            price: String(d.gia),
          }))
        : [
            {
              key: "l0",
              // Chọn sẵn mã khi server chắc chắn (tên hoặc giá khớp DUY NHẤT). Sale vẫn đổi
              // được; mơ hồ thì để trống chứ không đoán bừa (chọn nhầm = giao nhầm hàng).
              productId: goiY?.nhanhId ? String(goiY.nhanhId) : "",
              ckPct: "",
              ckTien: "",
              // SỐ LƯỢNG THEO LEAD (soi 14/09/2026): lead ghi "Canxi × 2 · 990.000 ₫" mà
              // dòng đầu mặc định SL 1 × 990.000 → sale quên sửa là Nhanh trừ kho 1 hộp,
              // khách nhận 1 hộp trả tiền 2 hộp. Giá chốt là TỔNG đơn nên đơn giá = tổng / SL.
              qty: String(defaultQty && defaultQty >= 1 ? defaultQty : 1),
              price:
                defaultCod != null
                  ? String(
                      defaultQty && defaultQty > 1
                        ? Math.round(defaultCod / defaultQty)
                        : defaultCod,
                    )
                  : goiY?.nhanhId
                    ? giaKhoCua(String(goiY.nhanhId))
                    : "",
              // Lead chưa có giá chốt mà đã chọn sẵn mã → giá lấy từ kho, đổi mã thì đổi theo.
              giaKho: defaultCod == null && !!goiY?.nhanhId,
              giaLead: defaultCod != null,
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
  // Nhãn theo TỈNH — chỉ dùng để GỢI Ý hãng; nhãn thật đi theo hãng đã chọn (tagHienThi).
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
  // NHÃN THẬT (30/09/2026): theo HÃNG đang chọn — J&T = Khách tỉnh, Tự vận chuyển = Khách nội.
  const tagHienThi = customerTag(
    cityId ? Number(cityId) : null,
    city,
    carrierHieuDung ? Number(carrierHieuDung) : null,
  );
  const dichVu = hangDangChon?.services ?? [];
  // Hãng có ĐÚNG 1 dịch vụ (JT Express, GHN, Best…) → chọn sẵn, sale khỏi bấm thêm.
  // Nhiều dịch vụ → lấy lựa chọn của sale, chưa chọn thì lấy cái đầu để không gửi rỗng.
  const serviceHieuDung =
    dichVu.length === 0
      ? ""
      : dichVu.length === 1
        ? String(dichVu[0].id)
        : serviceId || String(dichVu[0].id);

  const thieuMaSP = usePicker && lines.some((l) => !l.productId);
  // CHẶN GỬI KHI CÂY ĐỊA GIỚI CHƯA VỀ. `useAddr` còn false thì `thieuDiaGioi` cũng false
  // → nút mở khoá, mà lúc đó form đang ở nhánh Ô CHỮ nên gửi đi KHÔNG CÓ cityId/districtId/
  // wardId → Nhanh từ chối đơn (v3 bắt buộc 3 ID). Chỉ hở đúng vài trăm mili giây lúc mở
  // hộp thoại, nhưng telesale bấm nhanh là trúng ngay.
  const thieuDiaGioi = la2Cap
    ? dangTaiCay2 || !city2Id || !ward2Id
    : dangTaiDiaGioi || (useAddr && (!cityId || !districtId || !wardId));
  const thieuDiaChi = !address.trim();
  // Có cọc/CK mà chưa chọn tài khoản nhận → Nhanh từ chối cả đơn (02/10/2026).
  const thieuTaiKhoan = (Number(deposit) || 0) > 0 && !taiKhoanNhan;
  /**
   * SỐ LƯỢNG PHẢI ≥ 1 Ở MỌI DÒNG — nếu không, COD xem trước và COD Nhanh thu LỆCH NHAU.
   * Ô số lượng để rỗng: `Number("") || 0` = 0 nên `lineTotal` (COD hiện trên màn) bỏ qua
   * dòng đó, trong khi server lại gửi dòng ấy sang Nhanh với số lượng đã chuẩn hoá → Nhanh
   * thu của khách một số khác với số telesale vừa đọc cho khách nghe. Chặn ngay ở nút.
   */
  const soLuongSai = usePicker && lines.some((l) => !(Number(l.qty) >= 1));

  const goodsNum = usePicker ? lineTotal : Number(goods) || 0;
  // Chiết khấu %: tính ra tiền từ tổng hàng (kẹp 0–90%).
  const ckPhanTram = Math.min(
    90,
    Math.max(0, Math.round(Number(chietKhau) || 0)),
  );
  // CK tính THEO TỪNG DÒNG y hệt server (ship-actions gửi Nhanh mỗi dòng một `discount`),
  // để số COD xem trước khớp tuyệt đối số thu thật — cộng gộp rồi mới nhân % sẽ lệch làm
  // tròn vài đồng khi đơn nhiều dòng.
  // CK TIỀN của cả đơn (ô riêng, cộng thêm lên trên CK %).
  const ckTienDon = Math.max(0, Math.round(Number(chietKhauTien) || 0));
  // Dùng ĐÚNG hàm thuần mà server dùng (lib/chiet-khau.ts) → COD xem trước ở đây và
  // COD Nhanh thu KHÔNG THỂ lệch nhau, kể cả khi có CK riêng từng dòng.
  const ckTungDongXem = tinhCkTungDong(
    usePicker
      ? lines.map((l) => ({
          gia: Number(l.price) || 0,
          sl: Number(l.qty) || 0,
          ckPhanTram: l.ckPct === "" ? null : Number(l.ckPct) || 0,
          ckTien: l.ckTien === "" ? null : Number(l.ckTien) || 0,
        }))
      : [{ gia: goodsNum, sl: 1 }],
    ckPhanTram,
    ckTienDon,
  );
  const ckTien = ckTungDongXem.reduce((s, v) => s + v, 0);
  // UPSALE (16/11/2026): tách phần hàng web / phần upsale theo dòng — cùng hàm máy chủ dùng.
  const coUpsaleUi = Boolean(donWeb) && usePicker;
  // Đơn web gộp vào đơn này: mặc định các đơn chưa có đơn Nhanh; tất cả đều đã có thì lấy đơn mới nhất.
  const dsWeb = donWeb?.ds ?? [];
  const [chonWeb, setChonWeb] = useState<number[]>(() => {
    const chua = dsWeb.filter((w) => !w.donDaLen).map((w) => w.leadId);
    return chua.length ? chua : dsWeb.slice(-1).map((w) => w.leadId);
  });
  const webDaChon = dsWeb.filter((w) => chonWeb.includes(w.leadId));
  const tienHangWebChon = webDaChon.length && webDaChon.every((w) => w.tienHang != null) ? webDaChon.reduce((t, w) => t + (w.tienHang ?? 0), 0) : null;
  const tienUpsaleXem = coUpsaleUi
    ? tinhTienUpsale(lines.map((l) => ({ upsale: l.upsale, price: Number(l.price) || 0, quantity: Number(l.qty) || 0 })), ckTungDongXem)
    : 0;
  const tienHangSauCk = lineTotal - ckTien;
  const chenhQuen = coUpsaleUi
    ? chenhChuaDanhDau({ tienHangDon: tienHangSauCk, tienUpsale: tienUpsaleXem, tienHangWeb: tienHangWebChon })
    : 0;
  // COD khách trả khi nhận = tổng tiền hàng + phí ship − đã cọc − chiết khấu (Nhanh thu hộ).
  const codPreview = Math.max(
    0,
    goodsNum + (Number(shipFee) || 0) - (Number(deposit) || 0) - ckTien,
  );

  const setLine = (key: string, patch: Partial<Line>) =>
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  /**
   * CHỌN MÃ SP → TỰ ĐIỀN ĐƠN GIÁ theo giá bán trên Nhanh (01/10/2026 — chủ: "khi chọn sản
   * phẩm thì đơn giá chưa tự hiện, vẫn phải nhập tay"). Chỉ điền khi ô giá đang TRỐNG hoặc
   * đang là giá kho tự điền; giá sale gõ tay / giá chốt từ lead giữ nguyên (combo, giá
   * thoả thuận). Sale vẫn sửa được sau khi điền.
   */
  const chonSanPham = (key: string, id: string) =>
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const gia = giaKhoCua(id);
        const duocDien =
          l.price.trim() === "" || l.giaKho || (l.giaLead && id !== String(goiY?.nhanhId ?? ""));
        return duocDien && gia
          ? { ...l, productId: id, price: gia, giaKho: true, giaLead: false, giaLeadCu: l.giaLead ? l.price : l.giaLeadCu }
          : { ...l, productId: id };
      }),
    );
  const addLine = () =>
    setLines((prev) => [
      ...prev,
      {
        key: `l${crypto.randomUUID().slice(0, 8)}`,
        productId: "",
        qty: "1",
        price: "",
        ckPct: "",
        ckTien: "",
      },
    ]);
  const removeLine = (key: string) =>
    setLines((prev) =>
      prev.length > 1 ? prev.filter((l) => l.key !== key) : prev,
    );

  function submit() {
    startTransition(async () => {
      const duLieu = {
        leadId,
        customerName: name,
        customerMobile: mobile,
        customerAddress: address,
        ...(la2Cap
          ? {
              // ĐỊA CHỈ 2 CẤP: bộ mã "v2", không có Quận/Huyện.
              locationVersion: "v2" as const,
              cityName: tinh2?.city ?? "",
              districtName: "",
              wardName: xa2?.ward ?? "",
              cityId: city2Id ? Number(city2Id) : null,
              districtId: null,
              wardId: ward2Id ? Number(ward2Id) : null,
            }
          : {
              locationVersion: "v1" as const,
              cityName: city,
              districtName: district,
              wardName: ward,
              cityId: cityId ? Number(cityId) : null,
              districtId: districtId ? Number(districtId) : null,
              wardId: wardId ? Number(wardId) : null,
            }),
        goodsAmount: usePicker ? null : num(goods),
        shipFee: num(shipFee),
        moneyDeposit: num(deposit),
        hinhThucTraTruoc,
        taiKhoanNhanId: taiKhoanNhan ? Number(taiKhoanNhan) : null,
        chietKhauPhanTram: ckPhanTram || null,
        chietKhauTien: ckTienDon || null,
        carrierId: carrierHieuDung ? Number(carrierHieuDung) : null,
        // Thiếu mã này là Nhanh từ chối thẳng đơn (carrier.serviceId không hợp lệ).
        carrierServiceId: serviceHieuDung ? Number(serviceHieuDung) : null,
        customerNote,
        internalNote,
        idempotencyKey: idemKey,
        // LUỒNG ĐƠN (21/09/2026 — chủ: "2 luồng gửi lên Nhanh, telesale và sale tách
        // bạch"). Đây là NƠI người bán bấm lên đơn: hộp thư (chat) hay trang khách
        // (gọi điện). Máy chủ đổi nó thành nguồn đơn theo cấu hình job; ai đã khai
        // nguồn riêng thì nguồn của người đó thắng. Xem ship-actions.ts.
        tuHopThu,
        nguonPageId: tuHopThu ? nguonPageId : null,
        // Đơn tái mua: ghi doanh thu NGAY trong lần lên đơn này, không có bước hai.
        taiMua,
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
                // CK RIÊNG của dòng — rỗng thì để null để dòng ăn theo CK % cả đơn.
                ckPhanTram: l.ckPct === "" ? null : Number(l.ckPct) || 0,
                ckTien: l.ckTien === "" ? null : Number(l.ckTien) || 0,
                upsale: coUpsaleUi && Boolean(l.upsale),
              };
            })
          : undefined,
        webLeadIds: coUpsaleUi && !suaDon ? chonWeb : undefined,
      };
      if (suaDon) {
        const r = await suaDonHang({ ...duLieu, orderId: suaDon.orderId });
        if (r.ok) {
          if (r.canhBao.length) {
            toast.warning(
              `Đã sửa đơn ${r.nhanhOrderId}, nhưng Nhanh CHƯA nhận: ${r.canhBao.join("; ")}. Kiểm lại trên Nhanh.`,
              { duration: 12000 },
            );
          } else {
            toast.success(`Đã sửa đơn ${r.nhanhOrderId} — Nhanh đã nhận đủ.`);
          }
          setOpen(false);
          router.refresh();
        } else {
          toast.error(r.error, { duration: 8000 });
        }
        return;
      }
      // Đơn web cao hơn giá khách đặt mà chưa dòng nào đánh dấu Upsale → hỏi lại một lần (không chặn).
      if (
        chenhQuen > 0 &&
        !window.confirm(
          `Đơn cao hơn đơn web ${webDaChon.map((w) => w.ma).join(" + ")} khoảng ${formatMoney(chenhQuen)} nhưng chưa dòng nào đánh dấu "Upsale".\n\nNếu khách lấy thêm sản phẩm, bấm Huỷ rồi gạt dòng đó sang Upsale. Vẫn lên đơn (tính hết là hàng web)?`,
        )
      )
        return;
      let res = await createShippingOrder(duLieu);
      // 13/10/2026 — khách vừa có đơn trong 20 phút (hay lần bấm lỗi trước thực ra đã lên Nhanh):
      // máy chủ trả NGHI_TRUNG → hỏi lại, đồng ý mới tạo thêm.
      if (!res.ok && res.error.startsWith("NGHI_TRUNG|")) {
        const loi = res.error.slice("NGHI_TRUNG|".length);
        if (!window.confirm(`${loi}\n\nVẫn lên THÊM một đơn mới cho khách?`)) {
          toast.info(loi, { duration: 10000 });
          setOpen(false);
          router.refresh();
          return;
        }
        res = await createShippingOrder({ ...duLieu, xacNhanTrung: true });
      }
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
        {suaDon ? (
          <Button variant="outline" size="sm" className="h-7 text-xs">
            Sửa đơn
          </Button>
        ) : (
          <Button
            variant={reship ? "outline" : "default"}
            className="h-11 w-full"
          >
            <Truck />
            {reship ? "Lên đơn lại" : "Lên đơn Nhanh.vn"}
          </Button>
        )}
      </DialogTrigger>
      {/* GIAO DIỆN ĐIỆN THOẠI (02/10/2026 — chủ: "lên đơn chưa tương thích bản mobile"):
          điện thoại = TOÀN MÀN HÌNH; khung 3 phần: đầu (tiêu đề) · thân cuộn · CHÂN CỐ ĐỊNH
          (COD + còn thiếu gì + nút gửi) — trước đây nút gửi và COD nằm cuối form dài ~2 màn,
          phải cuộn hết mới thấy. Không tự focus ô tên: bàn phím bật lên che nửa form. */}
      <DialogContent
        onOpenAutoFocus={(e: Event) => e.preventDefault()}
        className="flex max-h-[92dvh] max-w-md flex-col sm:max-w-lg gap-0 overflow-hidden p-0 max-sm:top-0 max-sm:left-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0"
      >
        <DialogHeader className="border-border/70 shrink-0 border-b px-4 pt-3.5 pb-3 pr-12">
          <DialogTitle className="font-heading flex items-center gap-2">
            <Truck className="size-4" aria-hidden />
            {suaDon
              ? `Sửa đơn Nhanh ${suaDon.nhanhOrderId}`
              : "Lên đơn giao hàng"}
          </DialogTitle>
          <DialogDescription>
            {suaDon
              ? "Chỉ sửa được khi đơn còn Mới trên Nhanh. Sửa xong CRM đọc lại đơn để chắc Nhanh đã nhận."
              : "Kiểm tra thông tin rồi đẩy sang Nhanh.vn."}
            {isMock && (
              <span className="text-accent-warm font-medium">
                {" "}
                Đang CHẾ ĐỘ THỬ (chưa cắm API thật) — đơn không đẩy ra Nhanh.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-3">
          {/* NGUỒN ĐƠN — CHỈ ĐỌC (12/09/2026).
              Trước đây là ô gõ tự do kèm dòng "sửa lại nếu cần", nên người chăm sóc
              sửa thành "Resale" cho khớp việc mình làm. Đo được 12/76 đơn đã gửi sang
              Nhanh mang nguồn Resale — mà chị QL theo dõi doanh số THEO NGUỒN TLsale,
              nên 12 đơn đó biến khỏi báo cáo của chị mà không ai hay. */}
          <p className="text-muted-foreground -mt-1 text-xs">
            Nguồn đơn: <b className="text-foreground">{defaultSource}</b> (cố
            định)
          </p>
          <TieuDeMuc so={1} ten="Người nhận" />
          <div className="space-y-1.5">
            <Label htmlFor="ship-name">Tên người nhận</Label>
            <Input
              id="ship-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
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
            {/* 03/09/2026 — DÒNG NÀY TÍNH LẠI TỪ Ô ĐANG CHỌN, không dùng state `tenDaDo`
                nữa. `tenDaDo` chỉ được set trong doiDiaChi() (lúc GÕ địa chỉ), nên khi
                sale tự chọn lại Phường/Xã ở ô dưới thì nó vẫn trưng tên phường CŨ và vẫn
                giục "sai thì chọn lại" — hai chỗ nói hai đằng, không còn cách nào biết
                đơn sẽ đi về đâu. Sai địa giới = giao sai/trả về = tiền thật. */}
            {la2Cap && tinh2 && (
              <p className="text-muted-foreground text-xs">
                Đang chọn: <span className="text-foreground">{[xa2?.ward, tinh2.city].filter(Boolean).join(" · ")}</span>
              </p>
            )}
            {!la2Cap && useAddr && diaGioiDangChon.length > 0 && (
              <p className="text-muted-foreground text-xs">
                Đang chọn:{" "}
                <span className="text-foreground">
                  {diaGioiDangChon.join(" · ")}
                </span>
                {tenDaDo.length > 0 &&
                  " (máy tự nhận ra từ địa chỉ — sai thì chọn lại ở 3 ô dưới)"}
              </p>
            )}
          </div>
          {!la2Cap && goiYMoi && (
            <div className="border-primary/25 bg-primary/5 space-y-1.5 rounded-lg border p-2 text-xs">
              <p>
                Địa chỉ mới <b>“{goiYMoi.tenMoi}”</b> gộp từ các xã cũ dưới đây.
                Hỏi khách trước đây thuộc xã nào (xem tên trên giấy tờ cũ, hoặc
                hỏi tên thôn/xóm)
                {goiYMoi.ds.some((r) => r.cungTen) ? (
                  <>
                    ; không rõ thì chọn dòng <b>cùng tên</b>
                  </>
                ) : null}
                .
              </p>
              <div className="flex flex-wrap gap-1.5">
                {goiYMoi.ds.map((r) => (
                  <button
                    key={r.wardId}
                    type="button"
                    onClick={() => chonXa(r)}
                    className="hc-chip rounded-lg px-2 py-1 text-left font-medium pointer-coarse:min-h-11"
                  >
                    {r.ward} · {r.district}
                    {r.cungTen ? " · cùng tên" : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!la2Cap && useAddr && (
            <div className="space-y-1">
              <Label htmlFor="tim-xa" className="text-xs">
                Tìm xã/phường — gõ tên MỚI (sau sáp nhập) hoặc tên cũ
              </Label>
              <Input
                id="tim-xa"
                value={timXaQ}
                onChange={(e) => setTimXaQ(e.target.value)}
                // Ô này nằm TRONG form lên đơn: Enter mặc định = gửi đơn sang Nhanh.
                // Chặn lại, Enter chỉ chọn kết quả đầu.
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (ketQuaTimXa[0]) chonXa(ketQuaTimXa[0]);
                  }
                }}
                placeholder="VD: Phúc Thịnh, Hà Nội"
                autoComplete="off"
              />
              {timXaQ.trim().length >= 2 && (
                <ul className="bg-popover border-border max-h-64 overflow-y-auto rounded-lg border shadow-sm">
                  {ketQuaTimXa.length === 0 ? (
                    <li className="text-muted-foreground px-3 py-2 text-xs">
                      Không thấy xã nào khớp — thử gõ ngắn hơn, hoặc thêm tỉnh
                      sau dấu phẩy.
                    </li>
                  ) : (
                    ketQuaTimXa.map((r) => (
                      <li key={r.wardId}>
                        <button
                          type="button"
                          onClick={() => chonXa(r)}
                          className="hover:bg-muted w-full px-3 py-1.5 text-left pointer-coarse:py-2.5"
                        >
                          <span className="block text-sm">
                            {r.ward} · {r.district} · {r.city}
                          </span>
                          {r.moi && (
                            <span className="text-muted-foreground block text-xs">
                              nay thuộc {r.moi}
                              {r.tinhMoi ? `, ${r.tinhMoi}` : ""}
                              {r.cungTen ? " · cùng tên" : ""}
                            </span>
                          )}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          )}
          {la2Cap ? (
            <ChonDiaChi2Cap
              cay={cay2}
              dangTaiCay={dangTaiCay2}
              cityId={city2Id}
              wardId={ward2Id}
              onCity={(v) => {
                setCity2Id(v);
                setWard2Id("");
              }}
              onWard={setWard2Id}
            />
          ) : useAddr ? (
            // Điện thoại: 3 ô xếp DỌC. Ép 3 cột trên màn 390px thì mỗi ô còn ~87px chữ,
            // "Thành phố Hồ Chí Minh" / "Phường Nguyễn Thái Bình" bị truncate cắt mất
            // phần nhận dạng — sale không đọc được mình đang chọn đúng hay sai.
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Tỉnh/TP</Label>
                <select
                  value={cityId}
                  onChange={(e) => {
                    const c = locs.find(
                      (x) => String(x.cityId) === e.target.value,
                    );
                    setCityId(e.target.value);
                    setCity(c?.city ?? "");
                    setDistrictId("");
                    setDistrict("");
                    setWardId("");
                    setWard("");
                  }}
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
                  aria-label="Tỉnh/TP"
                >
                  <option value="">— chọn —</option>
                  {locs.map((c) => (
                    <option key={c.cityId} value={c.cityId}>
                      {c.city}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Quận/Huyện</Label>
                <select
                  value={districtId}
                  disabled={!cityNode}
                  onChange={(e) => {
                    const d = cityNode?.districts.find(
                      (x) => String(x.districtId) === e.target.value,
                    );
                    setDistrictId(e.target.value);
                    setDistrict(d?.district ?? "");
                    setWardId("");
                    setWard("");
                  }}
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 disabled:opacity-50 pointer-coarse:min-h-11"
                  aria-label="Quận/Huyện"
                >
                  <option value="">— chọn —</option>
                  {cityNode?.districts.map((d) => (
                    <option key={d.districtId} value={d.districtId}>
                      {d.district}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="text-xs">Phường/Xã</Label>
                <select
                  value={wardId}
                  disabled={!distNode}
                  onChange={(e) => {
                    const w = distNode?.wards.find(
                      (x) => String(x.wardId) === e.target.value,
                    );
                    setWardId(e.target.value);
                    setWard(w?.ward ?? "");
                  }}
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 disabled:opacity-50 pointer-coarse:min-h-11"
                  aria-label="Phường/Xã"
                >
                  <option value="">— chọn —</option>
                  {distNode?.wards.map((w) => (
                    <option key={w.wardId} value={w.wardId}>
                      {w.ward}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            // Nhánh nhập tay: cũng xếp dọc trên điện thoại như nhánh chọn ở trên.
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="ship-city" className="text-xs">
                  Tỉnh/TP
                </Label>
                <Input
                  id="ship-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Hà Nội"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ship-district" className="text-xs">
                  Quận/Huyện
                </Label>
                <Input
                  id="ship-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ship-ward" className="text-xs">
                  Phường/Xã
                </Label>
                <Input
                  id="ship-ward"
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                />
              </div>
            </div>
          )}
          {usePicker ? (
            <div className="space-y-2">
              <TieuDeMuc so={2} ten="Sản phẩm" />
              {/* 29/09/2026 — TÌM THEO TÊN ngay trong ô chọn của từng dòng (ChonSanPham);
                  bỏ ô tìm chung phía trên (chủ: "sửa thành tìm kiếm theo tên sản phẩm"). */}
              {/* HÀNG TẶNG: phải là MỘT DÒNG có mã thật, đơn giá 0 — chốt với chị QL
                  11/08/2026. Ghi quà vào ô "Ghi chú nội bộ" thì Nhanh KHÔNG trừ tồn kho
                  và kế toán không kiểm soát được số hàng đã cho đi. */}
              <p className="text-muted-foreground text-xs">
                Quà tặng: thêm 1 dòng, chọn mã, <b>đơn giá 0</b> (để Nhanh trừ kho).
              </p>
              {/* Nói thẳng là mã do máy đoán, để sale soát lại chứ không bấm gửi mù.
                  Tên trên Nhanh khác tên landing nên máy đoán chủ yếu bằng GIÁ. */}
              {goiY?.nhanhId &&
                lines[0]?.productId === String(goiY.nhanhId) && (
                  <p className="text-muted-foreground text-xs">
                    Mã dưới đây do hệ thống chọn sẵn theo{" "}
                    {goiY.lyDo === "gia-trung-khop"
                      ? "giá tiền"
                      : "tên sản phẩm"}{" "}
                    — kiểm lại giúp, sai thì chọn mã khác.
                  </p>
                )}
              {lines.map((l, iDong) => {
                const p = products.find(
                  (x) => String(x.nhanhId) === l.productId,
                );
                return (
                  <div
                    key={l.key}
                    className="border-border min-w-0 space-y-1.5 rounded-md border p-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {/* Chọn mã → tự điền đơn giá Nhanh nếu ô giá trống / đang là giá kho
                          (chonSanPham). Giá gõ tay hoặc giá chốt từ lead không bị ghi đè. */}
                      <ChonSanPham
                        ds={products}
                        value={l.productId}
                        onChange={(id) => chonSanPham(l.key, id)}
                        goiY={iDong === 0 ? (goiY?.tuKhoa ?? "") : ""}
                      />
                      {coUpsaleUi && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(l.upsale)}
                          onClick={() => setLine(l.key, { upsale: !l.upsale })}
                          title="Dòng khách đặt trên web hay sale upsale thêm — tách nguồn để tính lương"
                          className={cn(
                            "shrink-0 rounded-md border px-2 py-1 text-[11px] font-semibold whitespace-nowrap pointer-coarse:py-2",
                            l.upsale
                              ? "border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                              : "text-muted-foreground hover:bg-muted",
                          )}
                        >
                          {l.upsale ? "Upsale" : "Hàng web"}
                        </button>
                      )}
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
                        <Label className="text-muted-foreground text-[11px]">
                          Số lượng
                        </Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={l.qty}
                          onChange={(e) =>
                            setLine(l.key, { qty: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label className="text-muted-foreground text-[11px]">
                          Đơn giá (₫)
                        </Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1000}
                          value={l.price}
                          onChange={(e) =>
                            setLine(l.key, { price: e.target.value, giaKho: false, giaLead: false })
                          }
                        />
                      </div>
                    </div>
                    {/* Số tiền có dấu chấm (02/10/2026): ô số không có dấu phân cách — "2480000"
                        dễ gõ thiếu/thừa một số 0 trên điện thoại. */}
                    {/* GIÁ KHÁCH NÀY MUA LẦN TRƯỚC (17/11/2026 — chủ chọn): mặc định vẫn là giá bán đã cài,
                        đây chỉ là gợi ý 1 chạm điền lại nguyên giá + chiết khấu dòng khách quen đã hưởng. */}
                    {(() => {
                      const g = l.productId ? giaLanTruoc?.[l.productId] : undefined;
                      if (!g) return null;
                      const dien = dienGiaLanTruoc(g, Number(l.qty) || 1);
                      const dangDung =
                        Number(l.price) === Number(dien.price) &&
                        (l.ckPct.trim() || "") === dien.ckPct &&
                        (l.ckTien.trim() || "") === dien.ckTien;
                      const ngay = new Date(g.ngay).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
                      return (
                        <p className="text-xs text-sky-700 dark:text-sky-400">
                          Khách mua lần trước ({ngay}):{" "}
                          <b className="tabular-nums">{formatMoney(g.gia - g.ckMotSp)}</b>
                          {g.ckMotSp > 0 && (
                            <span className="tabular-nums">
                              {" "}
                              (giá {formatMoney(g.gia)} − CK {formatMoney(g.ckMotSp)})
                            </span>
                          )}{" "}
                          ·{" "}
                          {dangDung ? (
                            <span className="font-medium">đang dùng</span>
                          ) : (
                            <button
                              type="button"
                              className="font-medium underline underline-offset-2"
                              onClick={() => setLine(l.key, { ...dien, giaKho: false, giaLead: false })}
                            >
                              Dùng giá này
                            </button>
                          )}
                        </p>
                      );
                    })()}
                    {/* Đơn giá lệch GIÁ BÁN đã cài trên Nhanh (17/11/2026) → nhắc + 1 chạm dùng giá bán.
                        Không tự ghi đè: combo / giá thoả thuận vẫn là quyền của sale. */}
                    {(() => {
                      const cu = l.giaLeadCu;
                      if (cu && Number(cu) > 0 && Number(cu) !== Number(l.price))
                        return (
                          <p className="text-xs text-amber-700 dark:text-amber-400">
                            Đã điền giá bán đã cài. Giá chốt trên lead:{" "}
                            <b className="tabular-nums">{formatMoney(Number(cu))}</b> ·{" "}
                            <button
                              type="button"
                              className="font-medium underline underline-offset-2"
                              onClick={() => setLine(l.key, { price: cu, giaKho: false, giaLead: false })}
                            >
                              Dùng lại giá chốt
                            </button>
                          </p>
                        );
                      const gk = l.productId ? giaKhoCua(l.productId) : "";
                      if (!gk || Number(gk) === Number(l.price)) return null;
                      return (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          Giá bán đã cài: <b className="tabular-nums">{formatMoney(Number(gk))}</b>
                          {Number(l.price) > 0 ? " — đơn giá đang khác" : ""} ·{" "}
                          <button
                            type="button"
                            className="font-medium underline underline-offset-2"
                            onClick={() => setLine(l.key, { price: gk, giaKho: true, giaLead: false })}
                          >
                            Dùng giá bán
                          </button>
                        </p>
                      );
                    })()}
                    {Number(l.price) > 0 && (
                      <p className="text-muted-foreground text-xs tabular-nums">
                        {Number(l.qty) || 0} × {formatMoney(Number(l.price))} ={" "}
                        <b className="text-foreground">
                          {formatMoney((Number(l.qty) || 0) * Number(l.price))}
                        </b>
                      </p>
                    )}
                    {/* CHIẾT KHẤU RIÊNG CỦA DÒNG (chị QL 03/09/2026). Để trống thì dòng
                        ăn theo CK % của cả đơn ở dưới. Nhập TIỀN thì tiền thắng %.
                        Chỉ hiện khi mở "Thêm tuỳ chọn" — đơn thường không cần. */}
                    {(moTuyChon || l.ckPct || l.ckTien) && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-muted-foreground text-[11px]">
                            CK dòng (%)
                          </Label>
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={90}
                            placeholder="theo đơn"
                            value={l.ckPct}
                            onChange={(e) =>
                              setLine(l.key, { ckPct: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-muted-foreground text-[11px]">
                            CK dòng (₫)
                          </Label>
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1000}
                            placeholder="0"
                            value={l.ckTien}
                            onChange={(e) =>
                              setLine(l.key, { ckTien: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    )}
                    {/* Hiện TIỀN GIẢM THẬT của dòng này (đã gồm cả phần CK tiền cả đơn
                        rải xuống) để sale soát ngay, không phải nhẩm. */}
                    {(ckTungDongXem[iDong] ?? 0) > 0 && (
                      <p className="text-accent-warm text-xs tabular-nums">
                        Giảm {formatMoney(ckTungDongXem[iDong])} · còn{" "}
                        {formatMoney(
                          (Number(l.price) || 0) * (Number(l.qty) || 0) -
                            (ckTungDongXem[iDong] ?? 0),
                        )}
                      </p>
                    )}
                    {/* 05/08/2026 — BỎ cảnh báo "chỉ còn N trong kho": số tồn lấy từ
                        Nhanh mà Nhanh không quản kho, nên cảnh báo này nổ ở gần như
                        mọi mã và làm sale ngại lên đơn. Kho thật do bên vận hành nắm. */}
                    {/* KL quyết định phí ship — SP thiếu KL trên Nhanh phải báo cho sale
                        biết, kẻo hãng vận chuyển tính sai cước. */}
                    {p && !p.weight && (
                      <p className="text-accent-warm text-xs">
                        ⚠ {p.name} chưa có khối lượng trên Nhanh → phí ship có
                        thể sai.
                      </p>
                    )}
                  </div>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLine}
                className="w-full border-dashed pointer-coarse:h-11"
              >
                <Plus className="size-4" /> Thêm sản phẩm / quà tặng
              </Button>
              {/* Tổng KL: hãng vận chuyển tính cước theo cân nặng — sale đối chiếu được ngay
                  tại đây. 02/10/2026: tách thành một hàng riêng (trước nằm chung hàng với
                  nút "Thêm sản phẩm", trên điện thoại chữ đè nhau). */}
              <div className="bg-muted/50 flex items-baseline justify-between gap-2 rounded-md px-3 py-2">
                <span className="text-sm">
                  Tổng tiền hàng
                  {lineWeight > 0 && (
                    <span className="text-muted-foreground ml-2 text-xs tabular-nums">
                      · KL {(lineWeight / 1000).toFixed(2)} kg
                    </span>
                  )}
                </span>
                <span className="font-heading font-semibold tabular-nums">
                  {formatMoney(lineTotal)}
                </span>
              </div>
              {coUpsaleUi && (
                <div className="rounded-md border border-violet-500/30 bg-violet-500/5 px-3 py-2 text-xs">
                  {dsWeb.length > 1 && !suaDon && (
                    <p className="font-medium text-sky-700 dark:text-sky-300">Khách có {dsWeb.length} đơn web — tích các đơn gộp vào đơn Nhanh này:</p>
                  )}
                  {dsWeb.map((w) => (
                    <div key={w.leadId} className={dsWeb.length > 1 && !suaDon ? "flex items-start gap-2 py-0.5" : ""}>
                      {dsWeb.length > 1 && !suaDon && (
                        <input
                          type="checkbox"
                          aria-label={`Gộp đơn web ${w.ma}`}
                          className="mt-0.5 size-4 shrink-0"
                          checked={chonWeb.includes(w.leadId)}
                          onChange={(e) => setChonWeb((c) => (e.target.checked ? [...c, w.leadId] : c.filter((x) => x !== w.leadId)))}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium">
                          Đơn web {w.ma}
                          {w.tienHang != null ? ` · khách đặt ${formatMoney(w.tienHang)} tiền hàng` : ""}
                          {w.donDaLen && <span className="font-normal text-amber-700 dark:text-amber-300"> · đã có đơn Nhanh #{w.donDaLen}</span>}
                        </p>
                        {w.sanPham.length > 0 && <p className="text-muted-foreground">{w.sanPham.map((x) => `${x.ten} × ${x.sl}`).join(" · ")}</p>}
                      </div>
                    </div>
                  ))}
                  {dsWeb.length > 1 && !suaDon && webDaChon.some((w) => w.donDaLen) && (
                    <p className="text-accent-warm">⚠ Có đơn web đã lên đơn Nhanh rồi — gộp vào đây thì nhớ HUỶ đơn Nhanh cũ trên Nhanh, tránh giao trùng.</p>
                  )}
                  <p className="mt-1 tabular-nums">
                    Hàng web <b>{formatMoney(tienHangSauCk - tienUpsaleXem)}</b> · Upsale{" "}
                    <b className="text-violet-700 dark:text-violet-300">{formatMoney(tienUpsaleXem)}</b>
                    <span className="text-muted-foreground"> (sau chiết khấu)</span>
                  </p>
                  <p className="text-muted-foreground">
                    Sản phẩm sale bán thêm khi gọi xác minh: gạt dòng đó sang <b>Upsale</b>. Vẫn một đơn Nhanh, CRM tách nguồn Web / Upsale để tính lương.
                  </p>
                  {chenhQuen > 0 && (
                    <p className="text-accent-warm mt-0.5">⚠ Đơn cao hơn đơn web {formatMoney(chenhQuen)} mà chưa dòng nào là Upsale.</p>
                  )}
                </div>
              )}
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
          <TieuDeMuc so={3} ten="Vận chuyển & thanh toán" />
          {/* NÚT MỞ PHẦN ÍT DÙNG — tự mở nếu đã có giá trị (đơn lên lại có cọc/CK). */}
          <button
            type="button"
            onClick={() => setMoTuyChon((v) => !v)}
            aria-expanded={moTuyChon}
            className="text-primary flex w-full items-center gap-1.5 rounded-md border border-dashed px-3 py-2 text-left text-xs font-medium hover:bg-muted/40"
          >
            <span aria-hidden>{moTuyChon ? "▾" : "▸"}</span>
            {moTuyChon
              ? "Ẩn tuỳ chọn thêm"
              : "Thêm tuỳ chọn: phí ship · chiết khấu · ghi chú nội bộ"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            {!usePicker && (
              <div className="space-y-1.5">
                <Label htmlFor="ship-goods">Tiền hàng (₫)</Label>
                <Input
                  id="ship-goods"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  value={goods}
                  onChange={(e) => setGoods(e.target.value)}
                />
              </div>
            )}
            {(moTuyChon || shipFee) && (
              <div className="space-y-1.5">
                <Label htmlFor="ship-fee">Phí ship báo khách (₫)</Label>
                <Input
                  id="ship-fee"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  value={shipFee}
                  onChange={(e) => setShipFee(e.target.value)}
                />
              </div>
            )}
          </div>
          {/* CHIẾT KHẤU CẢ ĐƠN — % và/hoặc TIỀN (chị QL 03/09/2026 xin thêm ô tiền).
              Áp cho những dòng KHÔNG có CK riêng; dòng nào đã nhập CK riêng thì giữ
              CK của dòng đó. Ô tiền cộng thêm lên trên phần %, rải xuống từng dòng. */}
          {(moTuyChon || chietKhau || chietKhauTien) && (
            <div className="space-y-1.5">
              <Label htmlFor="ship-ck">Chiết khấu cả đơn</Label>
              {hangTv && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Khách hạng {hangTv.ten} — được giảm {hangTv.giam}%
                  {!suaDon && String(hangTv.giam) === String(chietKhau) ? " (đã tự điền, sửa được)" : ""}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="ship-ck"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={90}
                  step={1}
                  placeholder="% — vd: 5"
                  aria-label="Chiết khấu cả đơn theo phần trăm"
                  value={chietKhau}
                  onChange={(e) => setChietKhau(e.target.value)}
                />
                <Input
                  id="ship-ck-tien"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  placeholder="₫ — vd: 50000"
                  aria-label="Chiết khấu cả đơn theo số tiền"
                  value={chietKhauTien}
                  onChange={(e) => setChietKhauTien(e.target.value)}
                />
              </div>
              {ckTien > 0 && (
                <p className="text-accent-warm text-xs tabular-nums">
                  Tổng giảm {formatMoney(ckTien)} (trừ vào COD)
                  {lines.length > 1 && usePicker
                    ? " — xem chi tiết giảm ở từng dòng sản phẩm phía trên"
                    : ""}
                </p>
              )}
              <p className="text-muted-foreground text-[11px]">
                Dòng nào đã nhập CK riêng thì giữ CK của dòng đó; ô ở đây áp cho
                các dòng còn lại. Trên Nhanh vẫn hiện NGUYÊN GIÁ + dòng chiết
                khấu.
              </p>
            </div>
          )}
          {/* 02/10/2026 — Ô CỌC/CK LUÔN HIỆN (chủ: "chỗ chuyển khoản cọc cần chọn TK ngân
              hàng thì sale mới lưu được đơn"). Trước đây nằm trong "Thêm tuỳ chọn" nên sale
              không thấy, khách đã chuyển khoản mà đơn vẫn thu COD đủ. */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ship-deposit">Đã cọc / chuyển khoản (₫)</Label>
              <Input
                id="ship-deposit"
                type="number"
                inputMode="numeric"
                min={0}
                step={1000}
                value={deposit}
                placeholder="0"
                onChange={(e) => setDeposit(e.target.value)}
              />
              {!((Number(deposit) || 0) > 0) && (
                <p className="text-muted-foreground text-[11px] leading-snug">
                  Khách đã CK/cọc thì nhập số tiền — bắt buộc chọn tài khoản nhận.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ship-carrier">
                Hãng vận chuyển
                {tagHienThi && (
                  <span
                    className={
                      tagHienThi === "Khách nội"
                        ? "bg-primary/15 text-primary ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        : "bg-accent-warm/15 text-accent-warm ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    }
                  >
                    {tagHienThi}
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
                className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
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
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 mt-1.5 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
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
          {(Number(deposit) || 0) > 0 && (
            <ChonTaiKhoanNhan
              leadId={leadId}
              hinhThuc={hinhThucTraTruoc}
              onHinhThuc={setHinhThucTraTruoc}
              taiKhoanId={taiKhoanNhan}
              onTaiKhoan={setTaiKhoanNhan}
            />
          )}
          {/* Ô COD to đã chuyển xuống CHÂN CỐ ĐỊNH (02/10/2026) — ở đây chỉ còn cách tính. */}
          <p className="text-muted-foreground text-xs">
            COD = tổng tiền hàng ({formatMoney(goodsNum)}) + phí ship − đã cọc
            {ckTien > 0 && ` − chiết khấu ${formatMoney(ckTien)}`}. Đây là số
            Nhanh thu hộ{usePicker ? " (tổng cộng từ các dòng sản phẩm)" : ""}.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="ship-cnote">Ghi chú khách (in trên đơn)</Label>
            <Textarea
              id="ship-cnote"
              rows={2}
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="vd: giao giờ hành chính, gọi trước…"
            />
          </div>
          {(moTuyChon || internalNote) && (
            <div className="space-y-1.5">
              <Label htmlFor="ship-inote">
                Ghi chú nội bộ (kho đọc, khách không thấy)
              </Label>
              <Textarea
                id="ship-inote"
                rows={2}
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value)}
                placeholder="vd: quà tặng 1 gói rong biển"
              />
            </div>
          )}
          {/* Nêu RÕ còn thiếu gì thay vì để nút mờ không rõ lý do.
              03/09/2026 — BỔ SUNG 2 lý do còn sót: nút cũng bị khoá khi thiếu SĐT hoặc
              tổng tiền hàng = 0 (lead chốt chưa có giá, hoặc đơn đổi/bảo hành để đơn giá
              0 đúng như hướng dẫn ngay trên), nhưng danh sách lại không nhắc → sale điền
              đủ mọi ô nhìn thấy mà nút vẫn mờ, tưởng phần mềm hỏng. */}
          {(thieuMaSP ||
            thieuDiaGioi ||
            thieuDiaChi ||
            !mobile.trim() ||
            goodsNum <= 0 ||
            soLuongSai) && (
            <ul className="text-accent-warm space-y-0.5 text-xs">
              {!mobile.trim() && (
                <li>
                  • Nhập số điện thoại người nhận (hãng vận chuyển bắt buộc).
                </li>
              )}
              {goodsNum <= 0 && (
                <li>
                  • Nhập đơn giá cho ít nhất 1 dòng — tổng tiền hàng đang là 0đ
                  nên chưa gửi được.
                </li>
              )}
              {thieuMaSP && (
                <li>
                  • Chọn mã sản phẩm (để Nhanh trừ đúng kho + tính phí ship theo
                  khối lượng).
                </li>
              )}
              {dangTaiDiaGioi && (
                <li>• Đang tải danh mục Tỉnh/Quận/Phường — chờ một giây.</li>
              )}
              {!dangTaiDiaGioi && thieuDiaGioi && (
                <li>
                  • Chọn đủ {la2Cap ? "Tỉnh/TP · Phường/Xã" : "Tỉnh/TP · Quận/Huyện · Phường/Xã"} (hãng vận chuyển
                  bắt buộc).
                </li>
              )}
              {thieuDiaChi && (
                <li>• Nhập địa chỉ chi tiết (số nhà, thôn/xóm).</li>
              )}
              {soLuongSai && (
                <li>
                  • Nhập số lượng ≥ 1 cho mọi dòng — dòng để trống làm COD hiển
                  thị lệch với số Nhanh thu.
                </li>
              )}
            </ul>
          )}
        </div>
        {/* CHÂN CỐ ĐỊNH (02/10/2026): luôn thấy COD + còn thiếu gì + nút gửi, không phải cuộn. */}
        <div className="border-border/70 bg-popover shrink-0 space-y-2 border-t px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground text-xs">COD khách trả khi nhận</span>
            <span className="text-status-chot font-heading text-lg font-bold tabular-nums">
              {formatMoney(codPreview)}
            </span>
          </div>
          {(() => {
            const thieu = [
              !mobile.trim() && "SĐT",
              goodsNum <= 0 && "đơn giá",
              soLuongSai && "số lượng",
              thieuMaSP && "mã sản phẩm",
              !dangTaiDiaGioi && thieuDiaGioi && (la2Cap ? "Tỉnh/Phường (2 cấp)" : "Tỉnh/Quận/Phường"),
              thieuDiaChi && "địa chỉ chi tiết",
              thieuTaiKhoan && "tài khoản nhận tiền",
            ].filter(Boolean) as string[];
            return thieu.length > 0 ? (
              <p className="text-accent-warm text-xs leading-snug">
                Còn thiếu: <b>{thieu.join(" · ")}</b>
              </p>
            ) : null;
          })()}
          <Button
            onClick={submit}
            disabled={
              pending ||
              !mobile.trim() ||
              goodsNum <= 0 ||
              soLuongSai ||
              thieuMaSP ||
              thieuDiaGioi ||
              thieuDiaChi ||
              thieuTaiKhoan
            }
            className="h-11 w-full"
          >
            {pending && <LoaderCircle className="animate-spin" />}
            {suaDon
              ? "Lưu sửa đơn lên Nhanh.vn"
              : isMock
                ? "Tạo đơn thử"
                : "Đẩy đơn sang Nhanh.vn"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Tiêu đề mục đánh số trong form lên đơn (02/10/2026) — chia form dài thành 3 phần dễ dò. */
function TieuDeMuc({ so, ten }: { so: number; ten: string }) {
  return (
    <h3 className="text-foreground flex items-center gap-2 pt-1 text-sm font-semibold">
      <span className="bg-primary text-primary-foreground inline-flex size-5 items-center justify-center rounded-full text-[11px] font-bold">
        {so}
      </span>
      {ten}
    </h3>
  );
}
