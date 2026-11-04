import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpenText,
  HeartHandshake,
  MessagesSquare,
  PhoneCall,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { MIN_MONEY_VND } from "@/lib/money";
import { NHAN_SAN } from "@/lib/nhan-khach";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Hướng dẫn sử dụng · Hương Chất Kids - CRM" };

/**
 * HƯỚNG DẪN SỬ DỤNG — theo vai trò, viết cho người mới vào job đọc trong 5 phút.
 *
 * 14/09/2026 — soi tận mắt bằng tài khoản sale/CSKH: mỗi màn đều có chú thích nhỏ,
 * nhưng không có chỗ nào kể MỘT NGÀY LÀM VIỆC trọn vẹn ("mở gì trước, bấm gì, cái gì tự
 * lưu, cái gì phải bấm Lưu"). Mục tiêu 100 job = 100 lần onboarding; trang này thay
 * cho việc quản lý ngồi cạnh chỉ từng nút. Chỉ nói việc người dùng LÀM, không nói cơ chế.
 *
 * Nội dung tĩnh, đọc luật từ code (sàn tiền, bộ thẻ) để không lệch khi đổi cấu hình.
 */

type Buoc = { tieuDe: string; noiDung: React.ReactNode };
type Muc = {
  id: string;
  Icon: LucideIcon;
  tieuDe: string;
  moTa: string;
  buoc: Buoc[];
};

function mucSale(): Muc[] {
  return [
    {
      id: "goi",
      Icon: PhoneCall,
      tieuDe: "Một ngày gọi khách",
      moTa: "Mở Việc → tab Cần gọi. Khách mới nhất ở trên, bấm Gọi ngay trên thẻ.",
      buoc: [
        {
          tieuDe: "1. Bấm Gọi",
          noiDung: (
            <>
              Nút <b>Gọi 09xx…</b> mở điện thoại và tự ghi một cuộc gọi vào nhật
              ký. Không cần ghi tay “đã gọi”.
            </>
          ),
        },
        {
          tieuDe: "2. Chọn trạng thái",
          noiDung: (
            <>
              <b>Mới / Đang gọi / Bỏ</b> lưu ngay khi bấm. <b>Hẹn lại</b> và{" "}
              <b>Chốt</b> cần điền thêm rồi bấm <b>Lưu thay đổi</b> — chưa bấm
              Lưu là chưa lưu, ô sẽ báo màu cam.
            </>
          ),
        },
        {
          tieuDe: "3. Hẹn lại",
          noiDung: (
            <>
              Phải có giờ hẹn (máy gợi ý +2 giờ). Tới giờ, khách tự nhảy lên đầu
              danh sách Cần gọi. Bỏ trống giờ hẹn thì không lưu được — để khách
              không bị quên.
            </>
          ),
        },
        {
          tieuDe: "4. Chốt",
          noiDung: (
            <>
              Nhập <b>giá trị thật</b> khách đồng ý (tối thiểu{" "}
              {formatMoney(MIN_MONEY_VND)}), sửa tên/địa chỉ nếu khách đổi.
              Doanh số của bạn tính theo số này.
            </>
          ),
        },
        {
          tieuDe: "5. Lên đơn",
          noiDung: (
            <>
              Sau khi chốt, bấm <b>Lên đơn Nhanh.vn</b>: chọn mã sản phẩm, số
              lượng, phường/xã rồi <b>Đẩy đơn</b>. Ô <b>Lên đơn</b> trong lưới
              trạng thái tự sáng khi đơn đã sang Nhanh — không bấm tay. Phí
              ship, chiết khấu, cọc nằm trong <b>Thêm tuỳ chọn</b>, đơn thường
              không cần mở.
            </>
          ),
        },
        {
          tieuDe: "6. Khách gọi thẳng cho bạn",
          noiDung: (
            <>
              Bấm <b>Thêm số</b> ở đầu trang Việc, nhập tên + số. Khách vào
              thẳng danh sách của bạn, không qua hàng chờ.
            </>
          ),
        },
      ],
    },
    {
      id: "hop-thu",
      Icon: MessagesSquare,
      tieuDe: "Hộp thư",
      moTa: "Tin nhắn Facebook/Zalo của page trong job, trả lời ngay trong CRM.",
      buoc: [
        {
          tieuDe: "Khách đang chờ",
          noiDung: (
            <>
              Lọc <b>Khách đang chờ</b> = khách nhắn câu cuối mà shop chưa trả
              lời. Đây là việc cần làm trước, không phải “chưa đọc”.
            </>
          ),
        },
        {
          tieuDe: "Nhận hội thoại",
          noiDung: (
            <>
              Bấm <b>Tôi nhận</b> để đồng nghiệp biết bạn đang trả lời khách
              này. Lọc <b>Của tôi</b> để chỉ thấy khách mình giữ.
            </>
          ),
        },
        {
          tieuDe: "Lên đơn từ tin nhắn",
          noiDung: (
            <>
              Có số điện thoại trong tin thì bảng bên phải hiện khách tương ứng
              — bấm sang trang khách để chốt và lên đơn như bình thường.
            </>
          ),
        },
      ],
    },
  ];
}

function mucCskh(): Muc[] {
  return [
    {
      id: "cham-soc",
      Icon: HeartHandshake,
      tieuDe: "Chăm sóc sau bán",
      moTa: "Mở Chăm sóc: danh sách khách đã chốt được giao cho bạn, theo tháng nhận.",
      buoc: [
        {
          tieuDe: "1. Gọi và ghi",
          noiDung: (
            <>
              Trên trang khách, nút <b>Gọi</b> ở trên cùng. Gọi xong ghi vào{" "}
              <b>Ghi chú chăm sóc</b>, đặt <b>Hẹn chăm sóc tiếp</b> để khách tự
              lên lịch. Bấm <b>Lưu chăm sóc</b>.
            </>
          ),
        },
        {
          tieuDe: "2. Ngày giao hàng",
          noiDung: (
            <>
              Điền khi khách báo đã nhận — báo cáo “tháng nhận” và DS nhận của
              bạn tính theo ngày này.
            </>
          ),
        },
        {
          tieuDe: "3. Khách mua lại",
          noiDung: (
            <>
              Bấm <b>Ghi đơn</b> trong khối <b>Đơn tái mua</b>: mở thẳng màn lên
              đơn, đẩy xong thì đơn vừa sang Nhanh vừa tính doanh thu tái mua
              cho bạn. Chỉ một lần bấm, không ghi tay hai nơi.
            </>
          ),
        },
        {
          tieuDe: "4. Khách mới gọi cho bạn",
          noiDung: (
            <>
              <b>Thêm số</b> ở đầu trang Chăm sóc → khách vào thẳng danh sách
              của bạn với trạng thái đã chốt để chăm ngay.
            </>
          ),
        },
      ],
    },
    {
      id: "the",
      Icon: ShieldCheck,
      tieuDe: "Thẻ khách",
      moTa: "Dán thẻ để lọc nhanh, dùng chung với Hộp thư.",
      buoc: [
        {
          tieuDe: "Bộ thẻ có sẵn",
          noiDung: (
            <>
              {NHAN_SAN.join(" · ")}. Bấm thẻ là dán, bấm lại là gỡ. Lọc theo
              thẻ ở trang Lead.
            </>
          ),
        },
      ],
    },
  ];
}

function mucQl(): Muc[] {
  return [
    {
      id: "dieu-phoi",
      Icon: Truck,
      tieuDe: "Điều phối trong ngày",
      moTa: "Dashboard → Hàng chờ → Kanban. Số khách chờ chia hiện ngay trên menu.",
      buoc: [
        {
          tieuDe: "Chia khách",
          noiDung: (
            <>
              <b>Hàng chờ</b>: tick khách → chọn sale → Chia. Sale nghỉ hoặc ôm
              khách không gọi: <b>Thu hồi</b> gom khách treo (Mới / Đang gọi /
              Hẹn lại) của người đó để chuyển cho người khác hoặc trả về hàng
              chờ.
            </>
          ),
        },
        {
          tieuDe: "Giao chăm sóc",
          noiDung: (
            <>
              <b>Chăm sóc</b> → chia khách đã chốt cho CSKH theo tháng. Khách
              chưa chốt muốn giao tay: tìm ở ô tìm kiếm, bấm{" "}
              <b>Giao chăm sóc</b> — nhật ký ghi rõ “mở tay”.
            </>
          ),
        },
        {
          tieuDe: "Doanh số theo người",
          noiDung: (
            <>
              <b>Bán hàng</b>: lọc ngày/tháng/năm, bảng từng nhân viên. Đơn về
              từ Nhanh gán theo tên nhân viên bên Nhanh — thiếu tên thì gán một
              lần ở cuối trang.
            </>
          ),
        },
        {
          tieuDe: "Đơn và COD",
          noiDung: (
            <>
              <b>COD</b>: lọc theo ngày tạo / xác nhận / nhận, trạng thái từng
              đơn. Nguồn đơn cố định theo cấu hình job (TLsale) — không sửa từng
              đơn.
            </>
          ),
        },
      ],
    },
    {
      id: "kenh",
      Icon: MessagesSquare,
      tieuDe: "Nối page chat vào job",
      moTa: "Kênh chat → Nối qua Pancake. Mỗi job tự nối page của mình.",
      buoc: [
        {
          tieuDe: "Cách nối",
          noiDung: (
            <>
              Lấy <b>token cá nhân</b> trong Pancake (Cài đặt cá nhân) → dán →{" "}
              <b>Lấy danh sách page</b> → tick page → <b>Nối</b>. CRM chỉ lưu
              khoá của page, không lưu token cá nhân.
            </>
          ),
        },
        {
          tieuDe: "Khi page đỏ",
          noiDung: (
            <>
              Kênh chat báo đỏ khi quá 15 phút không kéo được tin — thường do
              khoá hết hạn: nối lại page là xong. <b>Phễu tin nhắn</b> (từ Hộp
              thư) cho biết bao nhiêu hội thoại thành khách, thành đơn, theo
              từng quảng cáo.
            </>
          ),
        },
      ],
    },
  ];
}

export default async function HuongDanPage() {
  const user = await requireUser();
  const laQl = user.role === "admin" || user.role === "ql";
  const nhom: { tieuDe: string; ds: Muc[] }[] = laQl
    ? [
        { tieuDe: "Quản lý job", ds: mucQl() },
        { tieuDe: "Sale (để hướng dẫn nhân viên)", ds: mucSale() },
        { tieuDe: "Chăm sóc sau bán", ds: mucCskh() },
      ]
    : user.role === "resale"
      ? [{ tieuDe: "Chăm sóc sau bán", ds: mucCskh() }]
      : [{ tieuDe: "Sale", ds: mucSale() }];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={BookOpenText}
        title="Hướng dẫn sử dụng"
        description="Đọc 5 phút là làm được. Mọi thứ khác đều có chú thích ngay dưới ô nhập."
      />

      <nav className="flex flex-wrap gap-1.5 text-xs">
        {nhom
          .flatMap((n) => n.ds)
          .map((m) => (
            <a
              key={m.id}
              href={`#${m.id}`}
              className="bg-muted hover:bg-muted/70 rounded-md px-2.5 py-1 font-medium"
            >
              {m.tieuDe}
            </a>
          ))}
      </nav>

      {nhom.map((n) => (
        <section key={n.tieuDe} className="space-y-3">
          {nhom.length > 1 && (
            <h2 className="text-muted-foreground text-[11px] font-semibold tracking-[0.05em] uppercase">
              {n.tieuDe}
            </h2>
          )}
          {n.ds.map((m) => (
            <Card key={m.id} id={m.id} className="scroll-mt-20">
              <CardHeader>
                <CardTitle className="font-heading flex items-center gap-2 text-base">
                  <m.Icon className="text-primary size-4" aria-hidden />
                  {m.tieuDe}
                </CardTitle>
                <p className="text-muted-foreground text-sm">{m.moTa}</p>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3 sm:grid-cols-2">
                  {m.buoc.map((b) => (
                    <div key={b.tieuDe} className="space-y-0.5">
                      <dt className="text-sm font-medium">{b.tieuDe}</dt>
                      <dd className="text-muted-foreground text-sm leading-relaxed">
                        {b.noiDung}
                      </dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          ))}
        </section>
      ))}

      <p className="text-muted-foreground text-xs">
        Gặp lỗi: chụp màn hình kèm câu báo lỗi (CRM luôn báo bằng tiếng Việt,
        kèm mã trong ngoặc nếu có) gửi quản lý. Quay lại{" "}
        <Link
          href={laQl ? "/dashboard" : "/my"}
          className="text-primary underline"
        >
          màn hình chính
        </Link>
        .
      </p>
    </div>
  );
}
