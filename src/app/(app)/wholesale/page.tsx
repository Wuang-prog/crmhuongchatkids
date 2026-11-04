import Link from "next/link";
import {
  Clock3,
  Lock,
  PackageOpen,
  Search,
  UsersRound,
  Wallet,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatDate,
  formatMoney,
  formatMoneyCompact,
  vnMonthStart,
} from "@/lib/format";
import { ShippingBadge, type ShippingStatusValue } from "@/lib/shipping-meta";
import { donGanDayKhachSi, layBangKhachSi } from "@/lib/khach-si-bang";
import { cn } from "@/lib/utils";
import {
  ThemKhachSiForm,
  KhachSiTable,
  type KhachSiRow,
} from "./wholesale-client";

export const metadata = { title: "Khách sỉ · Hương Chất Kids - CRM" };

/** Quá số ngày này chưa lấy đơn nào thì tô "lâu chưa mua". */
const LAU_CHUA_MUA_NGAY = 45;

const CACH_XEP = {
  doanh_so: "Mua nhiều nhất",
  gan_nhat: "Mua gần nhất",
  lau_chua_mua: "Lâu chưa mua",
  moi_them: "Mới thêm",
} as const;
type CachXep = keyof typeof CACH_XEP;

/**
 * QUẢN LÝ KHÁCH SỈ — chỉ admin (22/09/2026, sếp: "thêm 1 menu để quản lý khách sỉ").
 *
 * Khách sỉ = khách sếp/QL chăm trực tiếp, KHÔNG qua telesale/sale/CSKH. Số nằm trong danh
 * sách này bị ẩn khỏi mọi màn của người không phải admin (lib/wholesale.ts), kể cả khi
 * khách nhắn page, đơn Nhanh mới hay import. Màn này cho admin thấy họ đang mua thế nào.
 */
export default async function WholesalePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sx?: string }>;
}) {
  // requireAdmin tự đá về trang chủ nếu không phải admin — menu ẩn chỉ là lớp ngoài.
  await requireAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const sx: CachXep =
    sp.sx && sp.sx in CACH_XEP ? (sp.sx as CachXep) : "doanh_so";

  const thangTu = vnMonthStart();
  const [tatCa, donGanDay] = await Promise.all([
    layBangKhachSi(thangTu),
    donGanDayKhachSi(20),
  ]);

  const rows: KhachSiRow[] = tatCa
    .map((k) => ({
      id: k.id,
      phone: k.phone,
      tenGoi: k.tenGoi,
      tenLead: k.tenLead,
      note: k.note,
      leadId: k.leadId,
      soLead: k.soLead,
      soDon: k.soDon,
      soDonThang: k.soDonThang,
      doanhSo: k.doanhSo,
      dangXuLy: k.dangXuLy,
      donGanNhat: k.donGanNhat?.toISOString() ?? null,
      soNgayChuaMua: k.soNgayChuaMua,
      nguoiThem: k.nguoiThem,
      createdAt: k.createdAt.toISOString(),
    }))
    .filter(
      (k) =>
        !q ||
        k.phone.includes(q.replace(/\D/g, "") || "\u0000") ||
        (k.tenGoi ?? "").toLowerCase().includes(q) ||
        (k.tenLead ?? "").toLowerCase().includes(q) ||
        (k.note ?? "").toLowerCase().includes(q),
    );

  const thoiDiem = (s: string | null) => (s ? new Date(s).getTime() : 0);
  rows.sort((a, b) => {
    if (sx === "gan_nhat")
      return thoiDiem(b.donGanNhat) - thoiDiem(a.donGanNhat);
    if (sx === "lau_chua_mua") {
      // Chưa từng mua lên đầu, rồi đến người lâu nhất.
      return (b.soNgayChuaMua ?? 1e9) - (a.soNgayChuaMua ?? 1e9);
    }
    if (sx === "moi_them") return thoiDiem(b.createdAt) - thoiDiem(a.createdAt);
    return b.doanhSo - a.doanhSo;
  });

  // Ô tổng tính trên TOÀN danh sách, không theo ô tìm — tìm chỉ để lọc bảng.
  const doanhSoThang = tatCa.reduce((t, k) => t + k.doanhSoThang, 0);
  const soDonThang = tatCa.reduce((t, k) => t + k.soDonThang, 0);
  const dangXuLy = tatCa.reduce((t, k) => t + k.dangXuLy, 0);
  const tongLeadAn = tatCa.reduce((t, k) => t + k.soLead, 0);
  const lauChuaMua = tatCa.filter(
    (k) => k.soDon > 0 && (k.soNgayChuaMua ?? 0) > LAU_CHUA_MUA_NGAY,
  ).length;

  const linkXep = (k: CachXep) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (k !== "doanh_so") p.set("sx", k);
    const s = p.toString();
    return s ? `/wholesale?${s}` : "/wholesale";
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 xl:max-w-none">
      <PageHeader
        icon={Lock}
        title="Khách sỉ"
        description="Khách sếp/QL chăm riêng — chỉ admin thấy. Số ở đây bị ẩn khỏi telesale, sale, CSKH và quản lý."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={UsersRound}
          label="Khách sỉ"
          value={String(tatCa.length)}
          sub={`đang ẩn ${tongLeadAn} hồ sơ khỏi nhân viên`}
        />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Tiền đã giao tháng này"
          value={formatMoneyCompact(doanhSoThang)}
          sub={`${soDonThang} đơn lên trong tháng`}
        />
        <StatTile
          icon={PackageOpen}
          tone="primary"
          label="Đơn chưa giao xong"
          value={String(dangXuLy)}
          sub="chờ xác nhận / đang giao"
        />
        <StatTile
          icon={Clock3}
          tone={lauChuaMua > 0 ? "red" : "muted"}
          label={`Lâu chưa mua (>${LAU_CHUA_MUA_NGAY} ngày)`}
          value={String(lauChuaMua)}
          sub="đã từng mua, nay im"
        />
      </div>

      <ThemKhachSiForm moSan={tatCa.length === 0} />

      {tatCa.length === 0 ? (
        <EmptyState
          icon={Lock}
          title="Chưa có khách sỉ nào"
          description="Dán SĐT vào ô “Thêm khách sỉ” phía trên để ẩn khỏi nhân viên."
        />
      ) : (
        <section className="hc-panel overflow-hidden">
          <div className="border-border/70 flex flex-wrap items-center gap-2 border-b p-2.5">
            <form
              action="/wholesale"
              method="get"
              className="relative min-w-[14rem] flex-1"
            >
              {sx !== "doanh_so" && (
                <input type="hidden" name="sx" value={sx} />
              )}
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                aria-hidden
              />
              <input
                name="q"
                defaultValue={q}
                placeholder="Tìm tên, SĐT, ghi chú…"
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full max-w-sm rounded-lg border pr-3 pl-8 text-sm focus-visible:ring-2 focus-visible:outline-none"
              />
            </form>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(Object.keys(CACH_XEP) as CachXep[]).map((k) => (
                <Link
                  key={k}
                  href={linkXep(k)}
                  className={cn(
                    "hc-chip rounded-lg px-2 py-1 font-semibold",
                    sx === k &&
                      "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {CACH_XEP[k]}
                </Link>
              ))}
            </div>
          </div>
          {rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              Không có khách nào khớp “{q}”.
            </p>
          ) : (
            <KhachSiTable rows={rows} lauChuaMuaNgay={LAU_CHUA_MUA_NGAY} />
          )}
        </section>
      )}

      {donGanDay.length > 0 && (
        <section className="hc-panel overflow-hidden">
          <h2 className="font-heading border-border/70 border-b px-3 py-2.5 text-sm font-bold">
            Đơn gần đây của khách sỉ
          </h2>
          <div className="overflow-x-auto">
            <Table className="min-w-[36rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>Ngày lên đơn</TableHead>
                  <TableHead>Khách</TableHead>
                  <TableHead>Mã Nhanh</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">COD</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {donGanDay.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="tabular-nums">
                      {formatDate(d.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/lead/${d.leadId}`}
                        className="font-medium hover:underline"
                      >
                        {d.tenKhach || "—"}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {d.nhanhOrderId ?? "—"}
                    </TableCell>
                    <TableCell>
                      <ShippingBadge status={d.status as ShippingStatusValue} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(d.codAmount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
    </div>
  );
}
