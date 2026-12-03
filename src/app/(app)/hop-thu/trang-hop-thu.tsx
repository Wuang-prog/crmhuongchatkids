import { and, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { ChevronLeft, ExternalLink, MessageCircle, MessagesSquare, Pin, Search, ShieldCheck, StickyNote } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import {
  channelAccounts,
  conversationMessages,
  conversationNotes,
  conversations,
  hoiThoaiGhim,
  leads,
  nhanhSettings,
  shippingOrders,
  tinNhanNhanh,
  users,
} from "@/db/schema";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { bangChuTatPage, bangMauPage, nenNhat } from "@/lib/mau-page";
import { xemHopThu } from "@/lib/pham-vi-don";
import { DUONG_ZALO, laHoiThoaiZalo, xemZaloOA } from "@/lib/quyen-zalo-oa";
import { getProjectRole, getSelectedProject, homePathForRole } from "@/lib/scope";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ReplyBox } from "./reply-box";
import { linkHopThuFacebook } from "@/lib/lien-ket-hoi-thoai";
import { NutMessenger } from "@/components/nut-messenger";
import { CustomerPanel, type DonTrongChat } from "./customer-panel";
import { ThanhSale } from "./thanh-sale";
import { ThanhTheSale, type SaleTheo } from "./thanh-the-sale";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { layDsThePancake, layMauThePancake } from "@/lib/hop-thu-pancake";
import { khoaThe, kieuThe } from "@/lib/mau-the";
import { dieuKienDonCuaToi, xemTienLead } from "@/lib/pham-vi-don";
import { TuDongMoi } from "./tu-dong-moi";
import { KhoiLoc, KhungHopThu, NutMoLoc } from "./khung-gon";
import { DangMo } from "./dang-mo";
import { NganKhachDienThoai, NutNganDienThoai } from "./ngan-khach";
import { UserAvatar } from "@/components/user-avatar";
import { getNhanhCarriers, isNhanhMock } from "@/lib/nhanh";
import { getNhanhProductPicks } from "@/lib/nhanh-catalog";
import { goiYMaSP } from "@/lib/goi-y-ma-sp";
import { giaLanTruocCuaKhach } from "@/lib/gia-lan-truoc";
import { docDinhKem } from "@/lib/media-tin";
import { keoTinCuaHoiThoai } from "@/lib/hop-thu-meta";
import { getProjectTeam, vaiTroDat } from "@/lib/scope";
import { GiaoInline } from "./giao-inline";
import { TheHoiThoai } from "./the-hoi-thoai";
import { MenuHoiThoai } from "./menu-hoi-thoai";
import { NoProject } from "@/components/no-project";
import { goiYLeadTheoTen } from "@/lib/goi-y-ghep-lead";
import { docNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { nguonHopThuCuaKhach } from "@/lib/nguon-page-db";
import { cuaSoNhan } from "@/lib/inbox-tiem-nang-thuan";


/** Số tin nhắn MỚI NHẤT nạp cho một hội thoại. Đủ cho ngữ cảnh trả lời, không kéo cả
 *  lịch sử vài trăm tin của khách quen xuống điện thoại. */
const SO_TIN_HIEN = 60;

/**
 * Số hội thoại nạp mỗi lượt, và trần tuyệt đối cho một lần mở trang.
 *
 * 04/09/2026 — trước đây danh sách bị CHẶN CỨNG 150 hội thoại: không nói với ai, không
 * có cách xem tiếp. Hộp thư page có hàng chục nghìn hội thoại mà màn hình chỉ hiện 150
 * rồi hết. Nay có tìm kiếm + lọc + "xem thêm", và tiêu đề nói rõ đang hiện bao nhiêu
 * trên tổng bao nhiêu. Vẫn giữ trần vì mỗi hội thoại là một khối HTML kết xuất sẵn —
 * nhồi cả chục nghìn xuống trình duyệt là treo máy sale.
 */
// 28/09/2026: 100 → 60 — danh sách gửi lại TRỌN mỗi lần bấm sang hội thoại khác (~1KB/dòng),
// 60 dòng đủ kín màn hình; cần xa hơn thì "Xem thêm" / tìm kiếm.
const MOI_LUOT = 60;
const TRAN_MOT_LAN = 600;

// HỘP THƯ FACEBOOK — đọc và trả lời tin khách ngay trong CRM (master–detail qua ?c=).
// Server-render cho chắc: danh sách trái + thread phải; bấm hội thoại đổi ?c=, trả lời
// xong router.refresh() nạp lại.
/** Kiểu hộp: "page" = Hộp thư page (Facebook/Instagram/Pancake), "zalo" = mục Zalo OA riêng (02/12/2026,
 *  lib/quyen-zalo-oa.ts). Cùng một giao diện, chỉ khác kênh, đường dẫn gốc và quyền vào. */
export type CheHopThu = "page" | "zalo";

export async function TrangHopThu({
  searchParams,
  che,
}: {
  che: CheHopThu;
  searchParams: Promise<{
    c?: string;
    q?: string;
    chuaDoc?: string;
    n?: string;
    nv?: string;
    /** Lọc theo PAGE (id kênh) — rỗng = gộp mọi page của job. */
    page?: string;
  }>;
}) {
  const user = await requireUser();
  // Đội TLsale (Telesale + resale) không vào hộp thư page (28/09/2026, lib/pham-vi-don.ts).
  const laZalo = che === "zalo";
  const GOC = laZalo ? DUONG_ZALO : "/hop-thu";
  if (!(await (laZalo ? xemZaloOA(user) : xemHopThu(user)))) redirect(homePathForRole(user.role));
  const sp = await searchParams;
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }
  const vaiTro = await getProjectRole(user, project.id);

  const q = (sp.q ?? "").trim().slice(0, 60);
  const chiDangCho = sp.chuaDoc === "1";
  /**
   * LỌC THEO NGƯỜI PHỤ TRÁCH — "me" của tôi, "chua" chưa giao ai, rỗng = tất cả.
   *
   * 08/09/2026 — cột `conversations.assigned_to` có sẵn từ đầu nhưng chưa màn hình nào
   * ghi vào, nên 69.347 hội thoại đều vô chủ: ai cũng thấy mọi thứ, nên không ai thấy
   * việc của riêng mình và khách chờ thì cả đội cùng tưởng người khác đã trả lời.
   */
  const loc = sp.nv ?? "";
  /**
   * GỘP HAY TÁCH THEO PAGE (sếp 15/09/2026: "cần cơ chế gộp tin nhắn hoặc tách riêng nếu
   * user muốn"). Mặc định GỘP — một job nhiều page vẫn là một hộp thư; bấm chip tên page
   * để chỉ xem page đó. Lựa chọn nằm trên URL nên đánh dấu trang / gửi link giữ nguyên.
   */
  const pageChon = Number(sp.page) || 0;
  const soHien = Math.min(
    TRAN_MOT_LAN,
    Math.max(MOI_LUOT, Number(sp.n) || MOI_LUOT),
  );

  /** Giữ nguyên bộ lọc đang xem khi bấm sang hội thoại khác / xem thêm. */
  function duongDan(doi: Record<string, string | undefined>): string {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (chiDangCho) p.set("chuaDoc", "1");
    if (loc) p.set("nv", loc);
    if (pageChon) p.set("page", String(pageChon));
    if (soHien !== MOI_LUOT) p.set("n", String(soHien));
    for (const [k, v] of Object.entries(doi)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `${GOC}?${s}` : GOC;
  }

  /**
   * ĐẾM MỘT LẦN, GOM THEO PAGE (16/09/2026). Bản trước chạy HAI truy vấn quét cả 300.238
   * hội thoại của job: một đếm tổng (67ms) và một LEFT JOIN channel_accounts đếm theo page
   * (267ms) — cộng lại 334ms trong ~485ms của MỖI lần bấm sang hội thoại khác (đo bằng
   * log_min_duration_statement). Nay quét MỘT lần, gom theo channel_account_id, rồi cộng
   * tổng bằng JS; danh sách page (kể cả page 0 hội thoại) lấy riêng từ channel_accounts
   * (2 dòng, <1ms).
   */
  const [dsPage, demTheoPage] = await Promise.all([
    db
      .select({
        id: channelAccounts.id,
        ten: channelAccounts.ten,
        kenh: channelAccounts.kenh,
      })
      .from(channelAccounts)
      .where(
        and(
          eq(channelAccounts.projectId, project.id),
          eq(channelAccounts.active, true),
          laZalo ? eq(channelAccounts.kenh, "zalo_oa") : ne(channelAccounts.kenh, "zalo_oa"),
        ),
      )
      .orderBy(channelAccounts.ten),
    db
      .select({
        channelId: conversations.channelAccountId,
        tong: count(),
        /**
         * KHÁCH ĐANG CHỜ = tin cuối cùng là của khách.
         *
         * 08/09/2026 — bản đầu đếm bằng `so_tin_chua_doc > 0` lấy thẳng từ Facebook và
         * gắn nhãn "chưa trả lời". Sai to: `unread_count` chỉ nói page chưa bấm ĐÃ ĐỌC
         * trong Business Suite. Đo trên 260 hội thoại đã có nội dung thì 249 cái (96%)
         * có nhãn chưa đọc mà TIN CUỐI LÀ CỦA SHOP — đã trả lời xong. Màn hình vì thế
         * báo 59.470 "chưa trả lời", ai nhìn cũng tưởng gần 60 nghìn khách bị bỏ rơi.
         * Nay đếm đúng thứ cần biết: còn bao nhiêu người shop chưa nói câu cuối.
         */
        dangCho:
          sql<number>`count(*) filter (where ${conversations.tinCuoiTuKhach})`.mapWith(
            Number,
          ),
        cuaToi:
          sql<number>`count(*) filter (where ${conversations.assignedTo} = ${user.id})`.mapWith(
            Number,
          ),
        chuaGiao:
          sql<number>`count(*) filter (where ${conversations.assignedTo} is null)`.mapWith(
            Number,
          ),
        /** Chưa kéo được tin nào nên chưa biết ai nói câu cuối — nói thật thay vì đoán. */
        chuaRo:
          sql<number>`count(*) filter (where ${conversations.tinCuoiTuKhach} is null)`.mapWith(
            Number,
          ),
      })
      .from(conversations)
      .where(eq(conversations.projectId, project.id))
      .groupBy(conversations.channelAccountId),
  ]);
  // Tổng THẬT của cả job — để tiêu đề không nói dối về số hội thoại đang có.
  // Chỉ đếm kênh của hộp này (page hoặc Zalo OA).
  const idKenh = dsPage.map((p) => p.id);
  const tongHop = demTheoPage.filter((r) => idKenh.includes(r.channelId)).reduce(
    (t, r) => ({
      tong: t.tong + Number(r.tong),
      dangCho: t.dangCho + r.dangCho,
      cuaToi: t.cuaToi + r.cuaToi,
      chuaGiao: t.chuaGiao + r.chuaGiao,
      chuaRo: t.chuaRo + r.chuaRo,
    }),
    { tong: 0, dangCho: 0, cuaToi: 0, chuaGiao: 0, chuaRo: 0 },
  );
  // Số hội thoại từng page đang hoạt động — dựng chip gộp/tách.
  // MÀU TỪNG PAGE (28/09/2026 — chủ: "gộp page không biết ib từ page nào"): mỗi page một
  // màu cố định theo thứ tự trong job; hiện ở nút lọc, vạch trái + nhãn trên từng hội
  // thoại, chấm góc ảnh đại diện và đầu khung chat.
  const mauPage = bangMauPage(dsPage);
  const chuTat = bangChuTatPage(dsPage);
  const nhieuPage = dsPage.length > 1;
  const theoPage = dsPage.map((p) => {
    const d = demTheoPage.find((r) => r.channelId === p.id);
    return { ...p, n: Number(d?.tong ?? 0), cho: d?.dangCho ?? 0 };
  });
  const pageHopLe = theoPage.some((p) => p.id === pageChon) ? pageChon : 0;

  const dieuKien = and(
    eq(conversations.projectId, project.id),
    inArray(conversations.channelAccountId, idKenh.length ? idKenh : [-1]),
    pageHopLe ? eq(conversations.channelAccountId, pageHopLe) : undefined,
    q
      ? or(
          ilike(conversations.khachTen, `%${q}%`),
          ilike(conversations.tinCuoi, `%${q}%`),
        )
      : undefined,
    chiDangCho ? eq(conversations.tinCuoiTuKhach, true) : undefined,
    loc === "me"
      ? eq(conversations.assignedTo, user.id)
      : loc === "chua"
        ? isNull(conversations.assignedTo)
        : undefined,
  );

  const cotDs = {
      id: conversations.id,
      khachTen: conversations.khachTen,
      khachAvatar: conversations.khachAvatar,
      tinCuoi: conversations.tinCuoi,
      tinCuoiAt: conversations.tinCuoiAt,
      soTinChuaDoc: conversations.soTinChuaDoc,
      leadId: conversations.leadId,
      khachExternalId: conversations.khachExternalId,
      nhan: conversations.nhan,
      danhGia: conversations.danhGia,
      assignedTo: conversations.assignedTo,
      page: channelAccounts.ten,
      kenh: channelAccounts.kenh,
      pageExternalId: channelAccounts.externalId,
      channelId: conversations.channelAccountId,
  };
  // Lấy DƯ 1 dòng để biết còn nữa hay không mà không phải đếm lại lần hai.
  const [duLieu, dsGhim] = await Promise.all([
    db
      .select(cotDs)
      .from(conversations)
      .leftJoin(
        channelAccounts,
        eq(channelAccounts.id, conversations.channelAccountId),
      )
      .where(dieuKien)
      .orderBy(desc(conversations.tinCuoiAt))
      .limit(soHien + 1),
    // HỘI THOẠI TÔI ĐÃ GHIM (28/09/2026) — luôn nằm đầu danh sách (vẫn theo bộ lọc đang
    // bật). Truy vấn riêng, không ORDER BY "có ghim" trên cả 300 nghìn hội thoại.
    db
      .select(cotDs)
      .from(hoiThoaiGhim)
      .innerJoin(conversations, eq(conversations.id, hoiThoaiGhim.conversationId))
      .leftJoin(
        channelAccounts,
        eq(channelAccounts.id, conversations.channelAccountId),
      )
      .where(and(eq(hoiThoaiGhim.userId, user.id), dieuKien))
      .orderBy(desc(hoiThoaiGhim.createdAt))
      .limit(50),
  ]);
  const idGhim = new Set(dsGhim.map((c) => c.id));
  const [nhanSuJob, nhanSuBan, mauThe] = await Promise.all([
    getProjectTeam(project.id),
    docNhanSuBanHang(project.id),
    // Màu thẻ thật trên Pancake (cache 1 giờ) — tên sale cùng màu như đội quen nhìn.
    layMauThePancake(project.id),
  ]);
  // Thanh SALE theo THẺ PANCAKE (25/09/2026): đội Sale chat đang làm, có khai thẻ tên.
  const saleTheo: SaleTheo[] = nhanSuBan
    .filter((d) => d.nhom === "sale" && d.dangLam && d.thePancake.length > 0)
    .map((d) => ({ id: d.id, nhan: d.thePancake[0], cacThe: d.thePancake, ten: d.ten }));
  const laQuanLy = vaiTroDat(vaiTro, ["project_admin", "ql"]);
  const tenNhanSu = new Map(nhanSuJob.map((u) => [u.id, u.displayName]));
  const conNua = duLieu.length > soHien;
  const ds = [
    ...dsGhim,
    ...(conNua ? duLieu.slice(0, soHien) : duLieu).filter((c) => !idGhim.has(c.id)),
  ];
  // MỞ ĐÚNG HỘI THOẠI ĐƯỢC CHỈ (28/09/2026). Link /hop-thu?c=… (Hàng chờ "Nhắn tin", Việc
  // hôm nay, hồ sơ khách, menu ≡) trỏ tới hội thoại có thể KHÔNG nằm trong 60 hội thoại mới
  // nhất đang tải — trước đây lặng lẽ rơi về hội thoại đầu danh sách (khách khác!). Nạp
  // riêng hội thoại đó (đúng job) và đặt lên đầu.
  const idCanMo = Number(sp.c);
  // Link ?c= trỏ sang hội thoại của hộp kia (Zalo ↔ page) → chuyển đúng hộp (hộp kia tự kiểm quyền).
  if (Number.isInteger(idCanMo) && idCanMo > 0 && !ds.some((c) => c.id === idCanMo)) {
    const zalo = await laHoiThoaiZalo(idCanMo);
    if (zalo !== null && zalo !== laZalo) redirect(`${zalo ? DUONG_ZALO : "/hop-thu"}?c=${idCanMo}`);
  }
  if (Number.isInteger(idCanMo) && idCanMo > 0 && !ds.some((c) => c.id === idCanMo)) {
    const [them] = await db
      .select(cotDs)
      .from(conversations)
      .leftJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
      .where(and(eq(conversations.id, idCanMo), eq(conversations.projectId, project.id)))
      .limit(1);
    if (them) ds.unshift(them);
  }

  // THANH CÔNG CỤ MỎNG (25/09/2026 — chủ: "các thanh ở trên cần ẩn hiện hợp lý hơn, chiếm
  // diện tích quá nhiều, cần nổi bật đoạn chat"). Gộp tiêu đề + tìm + lọc + chọn page +
  // (phải) trạng thái tự làm mới và link phễu vào MỘT khối, nút nhỏ lại — trước đây tiêu
  // đề to + khối lọc 2 hàng ăn ~160px đầu màn iPad, khung chat còn 2 tin.
  const boLoc = (phai?: React.ReactNode) => (
    <div className="hc-panel flex flex-wrap items-center gap-1.5 p-1.5">
      <h1 className="font-heading flex shrink-0 items-center gap-1.5 pr-1 pl-1 text-sm font-bold">
        {laZalo ? (
          <MessageCircle className="text-primary size-4" aria-hidden />
        ) : (
          <MessagesSquare className="text-primary size-4" aria-hidden />
        )}
        {laZalo ? "Zalo OA" : "Hộp thư"}
      </h1>
      {laZalo && user.role === "admin" && (
        <Link
          href={`${DUONG_ZALO}/quyen`}
          className="hc-chip inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold"
          title="Chọn nhân viên được xem Zalo OA"
        >
          <ShieldCheck className="size-3.5" aria-hidden />
          Quyền xem
        </Link>
      )}
      {/* Biểu mẫu GET thuần: không cần mã trình duyệt, Enter là tìm, bấm Back là quay
          lại đúng kết quả cũ. */}
      <form
        action={GOC}
        method="get"
        className="flex max-w-sm min-w-[11rem] flex-1 items-center"
      >
        {chiDangCho && <input type="hidden" name="chuaDoc" value="1" />}
        {loc && <input type="hidden" name="nv" value={loc} />}
        {pageHopLe ? (
          <input type="hidden" name="page" value={String(pageHopLe)} />
        ) : null}
        <div className="relative w-full max-w-md">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden
          />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Tìm tên khách hoặc nội dung tin…"
            aria-label="Tìm hội thoại"
            className="border-input bg-card h-8 w-full rounded-lg border pr-2 pl-8 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] pointer-coarse:min-h-9"
          />
        </div>
      </form>
      <Link
        href={duongDan({
          chuaDoc: chiDangCho ? undefined : "1",
          c: undefined,
          n: undefined,
        })}
        title="Hội thoại mà người nói câu cuối là khách — shop chưa trả lời"
        className={cn(
          "hc-chip rounded-lg px-2 py-1 text-xs font-semibold",
          chiDangCho ? "border-primary bg-primary text-primary-foreground" : "",
        )}
      >
        Khách đang chờ ({tongHop?.dangCho ?? 0})
      </Link>
      {/* AI LÀM VIỆC NÀY — hai nút dưới biến hộp thư chung thành việc có chủ. */}
      <Link
        href={duongDan({
          nv: loc === "me" ? undefined : "me",
          c: undefined,
          n: undefined,
        })}
        className={cn(
          "hc-chip rounded-lg px-2 py-1 text-xs font-semibold",
          loc === "me"
            ? "border-primary bg-primary text-primary-foreground"
            : "",
        )}
      >
        Của tôi ({tongHop?.cuaToi ?? 0})
      </Link>
      <Link
        href={duongDan({
          nv: loc === "chua" ? undefined : "chua",
          c: undefined,
          n: undefined,
        })}
        className={cn(
          "hc-chip rounded-lg px-2 py-1 text-xs font-semibold",
          loc === "chua"
            ? "border-primary bg-primary text-primary-foreground"
            : "",
        )}
      >
        Chưa giao ({tongHop?.chuaGiao ?? 0})
      </Link>
      {Boolean(q || chiDangCho || loc || pageHopLe) && (
        <Link
          href={GOC}
          className="text-muted-foreground rounded-lg px-2 py-1 text-xs font-semibold hover:bg-muted hover:text-foreground"
        >
          Xoá lọc
        </Link>
      )}
      {/* GỘP / TÁCH THEO PAGE — chỉ hiện khi job có từ 2 page. */}
      {theoPage.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-muted-foreground pl-1 font-semibold">Page</span>
          <Link
            href={duongDan({ page: undefined, c: undefined, n: undefined })}
            className={cn(
              "hc-chip rounded-lg px-2 py-1 font-semibold",
              !pageHopLe
                ? "border-primary bg-primary text-primary-foreground"
                : "",
            )}
          >
            Gộp tất cả (
            {theoPage.reduce((t, p) => t + p.n, 0).toLocaleString("vi-VN")})
          </Link>
          {theoPage.map((p) => (
            <Link
              key={p.id}
              href={duongDan({
                page: String(p.id),
                c: undefined,
                n: undefined,
              })}
              title={`${p.ten} — ${p.cho} khách đang chờ`}
              className={cn(
                "hc-chip inline-flex max-w-[15rem] items-center gap-1 truncate rounded-lg px-2 py-1 font-semibold transition-colors",
                pageHopLe === p.id && "text-white",
              )}
              style={
                pageHopLe === p.id
                  ? { background: mauPage.get(p.id), borderColor: mauPage.get(p.id) }
                  : { borderColor: nenNhat(mauPage.get(p.id) ?? "#888", 45) }
              }
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full ring-1 ring-white/70"
                style={{ background: mauPage.get(p.id) }}
              />
              {p.ten} ({p.n.toLocaleString("vi-VN")}
              {p.cho ? ` · ${p.cho} chờ` : ""})
            </Link>
          ))}
        </div>
      )}
      {phai && <div className="ml-auto flex items-center gap-1.5">{phai}</div>}
    </div>
  );

  if ((tongHop?.tong ?? 0) === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          icon={laZalo ? MessageCircle : MessagesSquare}
          title={laZalo ? "Zalo OA" : "Hộp thư"}
          description={`${project.name} · ${laZalo ? "tin nhắn Zalo OA" : "tin nhắn Facebook"}`}
        />
        {laZalo && user.role === "admin" && (
          <Link href={`${DUONG_ZALO}/quyen`} className="text-primary text-sm font-semibold underline">
            Chọn nhân viên được xem Zalo OA
          </Link>
        )}
        <p className="text-muted-foreground text-sm">
          Chưa có hội thoại nào{laZalo ? " ở job này" : ""}. Nối {laZalo ? "Zalo OA" : "page"} ở <b>Kênh chat</b> rồi chờ hệ thống
          kéo về (mỗi phút một lần).
        </p>
      </div>
    );
  }

  const moTa =
    `${project.name} · ${ds.length}/${tongHop.tong} hội thoại` +
    (tongHop.dangCho > 0 ? ` · ${tongHop.dangCho} khách đang chờ` : "") +
    // Nói rõ phần CHƯA BIẾT thay vì lặng lẽ gộp vào "đã xong": hội thoại lịch sử
    // chưa kéo tin thì chưa xác định được ai nói câu cuối.
    (tongHop.chuaRo > 0 ? ` · ${tongHop.chuaRo} chưa rõ` : "");

  if (ds.length === 0) {
    return (
      <div className="space-y-3">
        {boLoc(<span className="text-muted-foreground text-[11px]">{moTa}</span>)}
        <p className="text-muted-foreground text-sm">
          Không có hội thoại nào khớp bộ lọc.
        </p>
      </div>
    );
  }

  const chonId = Number(sp.c) || ds[0].id;
  const chon = ds.find((c) => c.id === chonId) ?? ds[0];
  // Thẻ Pancake của ĐÚNG page hội thoại này (mỗi page một bộ thẻ) cho bảng "Gắn thẻ".
  const dsThe = await layDsThePancake(project.id, chon.pageExternalId);
  // Sale đang giữ khách (theo thẻ tên Pancake) — hiện dưới tên khách ở đầu khung chat;
  // điện thoại không còn thanh SALE riêng (chủ 28/09: ô soạn tin chỉ một dòng).
  const theChon = new Set((chon.nhan ?? []).map(khoaThe));
  const saleCuaChon = saleTheo
    .filter((s) => s.cacThe.some((t) => theChon.has(khoaThe(t))))
    .map((s) => s.nhan)
    .join(", ");
  // Người dùng CÓ CHỦ Ý mở một hội thoại (khác với mặc định chọn cái đầu danh sách).
  // Trên điện thoại đây là cờ quyết định hiện danh sách hay hiện tin nhắn.
  const daChon = Boolean(sp.c);

  const docTin = (id: number) =>
    db
      .select({
        id: conversationMessages.id,
        tuKhach: conversationMessages.tuKhach,
        noiDung: conversationMessages.noiDung,
        dinhKem: conversationMessages.dinhKem,
        guiLuc: conversationMessages.guiLuc,
        // Tên nhân viên đã trả lời (chỉ tin gửi QUA CRM mới có gui_boi; trả lời ngoài
        // Business Suite thì Facebook không cho biết ai gửi → hiện "Shop").
        nhanVien: users.displayName,
      })
      .from(conversationMessages)
      .leftJoin(users, eq(users.id, conversationMessages.guiBoi))
      .where(eq(conversationMessages.conversationId, id))
      // 03/09/2026 — CHẶN SỐ TIN. Trước đây không có limit: khách quen nhắn nhiều tháng
      // có hàng trăm–hàng nghìn tin, mở đúng hội thoại đó là server đọc hết bảng rồi
      // nhồi hết xuống điện thoại, dù người dùng chỉ cần vài tin cuối. Lấy 60 tin MỚI
      // NHẤT (order giảm dần + limit) rồi để CSS đảo chiều lo phần hiển thị.
      .orderBy(desc(conversationMessages.guiLuc))
      .limit(SO_TIN_HIEN);

  let tin = await docTin(chon.id);
  // Hội thoại kéo về theo diện LỊCH SỬ chỉ có phần vỏ (tên khách, mốc thời gian) — nội
  // dung tin nạp NGAY LÚC MỞ, một lần, rồi nằm luôn trong CSDL. Nhờ vậy CRM giữ được
  // toàn bộ hộp thư mà không phải tải hàng trăm nghìn tin về trước.
  if (tin.length === 0) {
    try {
      await keoTinCuaHoiThoai(chon.id);
      tin = await docTin(chon.id);
    } catch {
      // Facebook lỗi / token hết hạn: vẫn hiện khung hội thoại, không làm sập trang.
    }
  }
  // Khung còn nhắn lại được (03/12/2026): 24 giờ tự do → 7 ngày chỉ nhân viên trả lời 1-1 → hết.
  const tinKhachCuoi = tin.find((m) => m.tuKhach)?.guiLuc;
  const cuaSoChon = tinKhachCuoi ? cuaSoNhan(new Date(tinKhachCuoi)) : null;
  // Nút mở đúng cuộc trò chuyện trên Hộp thư Facebook (Meta Business Suite) — 03/12/2026.
  // Hỏi Facebook mã cuộc trò chuyện lúc bấm (lib/mo-facebook.ts) — PSID thẳng chỉ mở hộp thư chung.
  const linkFbChon = linkHopThuFacebook(chon.kenh, chon.pageExternalId, chon.khachExternalId)
    ? `/api/hop-thu/mo-facebook?c=${chon.id}`
    : null;
  // KHÔNG đảo mảng ở đây: giữ thứ tự MỚI→CŨ rồi để CSS flex-col-reverse lo phần hiển
  // thị (xem khung tin nhắn bên dưới) — nhờ vậy trình duyệt TỰ NEO thanh cuộn ở tin mới
  // nhất, không cần thêm dòng mã client nào.

  /**
   * DỮ LIỆU LÊN ĐƠN NGAY TRONG CHAT (21/09/2026 — chủ: "ở phần chat chưa có phần tạo
   * đơn"). Chỉ nạp khi hội thoại ĐÃ nối khách: danh mục 295 mã SP + hãng vận chuyển là
   * khối nặng, không kéo về cho mọi lượt mở hộp thư.
   */
  const leadChat = chon.leadId
    ? await db.query.leads.findFirst({ where: eq(leads.id, chon.leadId) })
    : null;
  let donTrongChat: DonTrongChat | null = null;
  if (leadChat && vaiTro) {
    // Cửa hàng Nhanh CỦA JOB (30/09/2026): hãng VC + danh mục SP của đúng cửa hàng.
    const cuaHangJob = await layCauHinhNhanh(leadChat.projectId);
    const rieng = cuaHangJob && !cuaHangJob.dungChung ? cuaHangJob : undefined;
    const [carriers, products, nSet, nguonRieng, soDon, nguonPage, giaLanTruoc] = await Promise.all([
      getNhanhCarriers(rieng),
      getNhanhProductPicks(rieng ? rieng.businessId : ""),
      db.query.nhanhSettings.findFirst({
        where: eq(nhanhSettings.projectId, leadChat.projectId),
      }),
      docNguonNhanSu(leadChat.projectId, user.id),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(shippingOrders)
        // Chỉ đếm đơn GHI NHẬN CHO NGƯỜI XEM (28/09/2026, lib/pham-vi-don.ts).
        .where(
          and(
            eq(shippingOrders.leadId, leadChat.id),
            await dieuKienDonCuaToi(user, "shipping_orders"),
          ),
        ),
      // NGUỒN THEO PAGE (29/09/2026): "KT ads mới"… — cùng hàm máy chủ dùng lúc lên đơn.
      cuaHangJob ? nguonHopThuCuaKhach(leadChat.id, cuaHangJob).catch(() => null) : null,
      // Giá khách này mua lần trước theo mã (17/11/2026) — gợi ý 1 chạm dưới ô đơn giá.
      giaLanTruocCuaKhach(leadChat.projectId, leadChat.id, leadChat.phone),
    ]);
    // Tiền trên khách chỉ người chốt / admin thấy — người khác tự nhập COD khi lên đơn.
    const cod = xemTienLead(user, leadChat)
      ? (leadChat.realValue ?? leadChat.value ?? null)
      : null;
    donTrongChat = {
      leadId: leadChat.id,
      tongMua: leadChat.tongMua,
      hangTvGhiDe: leadChat.hangTvGhiDe,
      ten: leadChat.name,
      sdt: leadChat.phone,
      diaChi: leadChat.address ?? "",
      cod,
      soLuong: leadChat.qty,
      nhanSanPham: `${leadChat.product ?? "Sản phẩm"}${leadChat.qty ? ` × ${leadChat.qty}` : ""}`,
      // Nguồn HIỆN = nguồn SẼ GỬI, đúng thứ tự ship-actions (tab này gửi tuHopThu):
      // ghi đè theo người → CSKH page → nguồn hộp thư của job, không khai thì CSKH (chủ
      // 28/09/2026: mọi người trong hộp thư đều đi nguồn CSKH).
      // CSKH page luôn đi nguồn CSKH (01/10/2026) — không hiện chọn nguồn theo page.
      nguonPage:
        nguonPage && user.role !== "cskh" && !nguonRieng?.trafficSource?.trim()
          ? { chonId: nguonPage.chon.id, bienThe: nguonPage.bienThe }
          : null,
      nguonDon:
        (user.role !== "cskh" && !nguonRieng?.trafficSource?.trim() ? nguonPage?.chon.ten : null) ||
        nguonRieng?.trafficSource?.trim() ||
        (user.role === "cskh" ? nSet?.sourceCskh?.trim() || "CSKH" : null) ||
        nSet?.sourceInbox?.trim() ||
        nSet?.sourceCskh?.trim() ||
        "CSKH",
      laThu: isNhanhMock(),
      daCoDon: Number(soDon[0]?.n ?? 0),
      carriers,
      products,
      // Dò mã SP bằng GIÁ GỐC như trang khách (đo 88% đúng) — xem lib/goi-y-ma-sp.ts.
      giaLanTruoc,
      goiY: goiYMaSP(
        leadChat.product,
        leadChat.value ?? leadChat.realValue,
        leadChat.qty,
        products,
      ),
    };
  }

  // Gợi ý hồ sơ TRÙNG TÊN khi hội thoại chưa nối ai (18/09/2026) — người trả lời bấm
  // xác nhận, KHÔNG tự nối. Xem lib/goi-y-ghep-lead.ts.
  const [ghiChu, goiYLead, mauNhanh] = await Promise.all([
    db
      .select({
        id: conversationNotes.id,
        noiDung: conversationNotes.noiDung,
        tacGia: users.displayName,
        createdAt: conversationNotes.createdAt,
      })
      .from(conversationNotes)
      .leftJoin(users, eq(users.id, conversationNotes.userId))
      .where(eq(conversationNotes.conversationId, chon.id))
      .orderBy(desc(conversationNotes.createdAt)),
    chon.leadId || !vaiTro
      ? Promise.resolve([])
      : goiYLeadTheoTen(project.id, chon.khachTen, user),
    // TIN NHẮN NHANH của job — câu hay dùng nổi lên đầu. Chỉ người trả lời được mới
    // cần; người ngoài job chỉ xem nên không nạp.
    vaiTro
      ? db
          .select({
            id: tinNhanNhanh.id,
            tieuDe: tinNhanNhanh.tieuDe,
            noiDung: tinNhanNhanh.noiDung,
            chuDe: tinNhanNhanh.chuDe,
            anh: tinNhanNhanh.anh,
            nguoiTao: tinNhanNhanh.nguoiTao,
            tacGia: users.displayName,
          })
          .from(tinNhanNhanh)
          .leftJoin(users, eq(users.id, tinNhanNhanh.nguoiTao))
          .where(eq(tinNhanNhanh.projectId, project.id))
          .orderBy(desc(tinNhanNhanh.soLanDung), desc(tinNhanNhanh.updatedAt))
          .limit(200)
      : Promise.resolve([]),
  ]);

  // Bảng Thông tin | Tạo đơn — dùng 2 chỗ: cột/ô dưới trên màn lớn, ngăn "Lên đơn / Hẹn gọi" trên điện thoại.
  const banPanel = (lop?: string) => (
    <CustomerPanel
      key={chon.id}
      className={lop}
      conversationId={chon.id}
      leadId={chon.leadId}
      nhan={chon.nhan}
      danhGia={chon.danhGia}
      coQuyen={Boolean(vaiTro)}
      goiY={goiYLead.map((g) => ({
        id: g.id,
        name: g.name,
        phone: g.phone,
        nguon: g.nguon,
        soDonGiao: g.soDonGiao,
        tongTien: g.tongTien,
        hang: g.hang?.hang ?? null,
      }))}
      don={donTrongChat}
      notes={ghiChu.map((g) => ({
        id: g.id,
        noiDung: g.noiDung,
        tacGia: g.tacGia,
        luc: formatDateTime(g.createdAt),
      }))}
    />
  );
  const thanhSale = !vaiTro ? null : saleTheo.length > 0 ? (
    <ThanhTheSale
      key={`sale-${chon.id}`}
      conversationId={chon.id}
      nhan={chon.nhan}
      ds={saleTheo}
      mauThe={mauThe}
    />
  ) : (
    <ThanhSale
      conversationId={chon.id}
      assignedTo={chon.assignedTo}
      staff={nhanSuJob}
      laQuanLy={laQuanLy}
      toiLaAi={user.id}
    />
  );
  return (
    // Từ md: cả màn cao ĐÚNG bằng vùng nội dung (100dvh − topbar 64px − lề trên/dưới
    // 20px, xl 24px) rồi để lưới ăn phần còn lại bằng flex-1. Trước đây lưới đặt cứng
    // `100dvh − 14rem` = đoán chiều cao đầu trang; khối lọc có thêm hàng "Page" khi job
    // có 2 page nên đoán hụt → cả trang cuộn, đầu trang bị khuất (ảnh chủ gửi 25/09).
    <KhungHopThu
      khoa={sp.c ?? ""}
      // Điện thoại, màn danh sách: <main> chừa pb-24 (96px) cho thanh tab dưới nhưng thanh
      // tab chỉ cao 48px — khung danh sách cao hết màn sẽ làm trang cuộn thừa 48px (chủ
      // 28/09 thấy "tự nhiên có khoảng trống"). Kéo đáy lên đúng phần thừa đó.
      className={cn(!daChon && "max-md:-mb-12", "space-y-3 md:flex md:h-[calc(100dvh-6.5rem)] md:flex-col md:gap-3 md:space-y-0 xl:h-[calc(100dvh-7rem)]")}>
      {/* Tiêu đề to + mô tả nay gộp vào thanh công cụ mỏng (xem boLoc) — số liệu tóm
          tắt để ở tooltip + chữ nhỏ màn rộng, nhường chỗ cho khung chat. */}
      <KhoiLoc className={cn(daChon && "hidden md:block")}>
        {boLoc(
          <>
            <span
              className="text-muted-foreground hidden text-[11px] 2xl:inline"
              title={moTa}
            >
              {ds.length}/{tongHop.tong} hội thoại
            </span>
            {/* Tin mới tự hiện, không phải F5 (21/09/2026). Chỉ hiện chữ khi MẤT kết
                nối — lúc bình thường không thêm nhiễu lên màn hình. */}
            <TuDongMoi conversationId={chon.id} />
            {laQuanLy ? (
              <Link
                href="/reports/tin-nhan"
                className="text-primary rounded-lg px-2 py-1 text-xs font-semibold underline-offset-2 hover:bg-primary/10 hover:underline"
              >
                Phễu tin nhắn
              </Link>
            ) : null}
          </>,
        )}
      </KhoiLoc>
      {/* BA CỘT CHỈ KHI THẬT SỰ VỪA (04/09/2026).
          Trước đây bố cục bật 3 cột ngay từ md (768px) với hai cột hai bên KHOÁ CỨNG
          288px + 256px. Cửa sổ hẹp hơn ~1.150px là khung tin nhắn bị bóp còn vài chục
          pixel — chữ rơi xuống mỗi dòng MỘT KÝ TỰ, đọc không nổi (đo thật: 72px ở cửa
          sổ 929px). Nay dùng lưới: md hai cột (danh sách + tin nhắn, thông tin khách nằm
          dưới), từ lg tách cột thứ ba, bề rộng nới dần theo màn hình.

          25/09/2026 — 3 cột từ LG (1024px), không còn đợi XL: thanh bên dưới 1280px đã co
          thành dải 72px (app-nav.tsx) nên có thêm 184px. Trước đó iPad ngang 1194px rơi
          vào 2 cột, panel khách bị kẹp 208px ở đáy → khung chat còn ~190px cao = 2 tin.
          Bề rộng nội dung = màn − thanh bên − lề (md/lg: 72+40, xl+: 256+48). Mỗi mốc
          đã cộng cột trái + cột giữa TỐI THIỂU + cột phải + 2 khe 12px cho vừa:
            lg  1024 → 912:  224 + 288 + 240 + 24 = 776
            xl  1280 → 976:  256 + 352 + 272 + 24 = 904  (bản cũ 984 → tràn 8px)
            2xl 1536 → 1232: 304 + 512 + 304 + 24 = 1144 */}
      <div
        className={cn(
          "grid gap-3",
          // Sàn 24rem: màn quá thấp (điện thoại xoay ngang ≥768px, cao ~390px) thì thà
          // để trang cuộn còn hơn bóp khung chat còn vài chục pixel.
          "md:min-h-[24rem] md:flex-1",
          "md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)_auto]",
          "lg:grid-cols-[14rem_minmax(18rem,1fr)_15rem] lg:grid-rows-[minmax(0,1fr)]",
          "xl:grid-cols-[16rem_minmax(22rem,1fr)_17rem]",
          "2xl:grid-cols-[19rem_minmax(32rem,1fr)_19rem]",
        )}
      >
        {/* Danh sách hội thoại */}
        <div
          className={cn(
            "hc-panel max-h-[calc(100dvh-4.125rem-env(safe-area-inset-bottom))] min-w-0 overflow-y-auto md:row-span-2 md:max-h-none lg:row-span-1",
            daChon && "hidden md:block",
          )}
        >
          <NutMoLoc soLoc={[q, chiDangCho, loc, pageHopLe].filter(Boolean).length} />
          {ds.map((c) => (
            <Link
              key={c.id}
              href={duongDan({ c: String(c.id) })}
              style={
                nhieuPage && c.channelId && mauPage.has(c.channelId)
                  ? { boxShadow: `inset 3px 0 0 ${mauPage.get(c.channelId)}` }
                  : undefined
              }
              className={cn(
                "relative block border-b border-border/60 p-2.5 transition-colors last:border-b-0",
                // Điện thoại chưa chọn gì: KHÔNG tô dòng đầu (tô mà không thấy tin →
                // tưởng bấm rồi). Máy tính luôn tô vì cột tin nhắn đang hiện nó.
                c.id === chon.id
                  ? daChon
                    ? "bg-primary/[0.09] before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary"
                    : "md:bg-primary/[0.09] hover:bg-muted/55 md:before:absolute md:before:inset-y-2 md:before:left-0 md:before:w-1 md:before:rounded-r-full md:before:bg-primary"
                  : "hover:bg-muted/55",
              )}
            >
              <DangMo />
              {/* ẢNH ĐẠI DIỆN khách (21/09/2026) — bám bố cục Pancake: ảnh bên trái,
                  nội dung bên phải. Pancake không trả ảnh thật qua API nên dùng ảnh chữ
                  cái (màu theo tên, ổn định) — vẫn giúp lướt danh sách bằng mắt nhanh
                  hơn hẳn một khối chữ đặc. */}
              <div className="flex gap-2">
                <div className="relative mt-0.5 size-9 shrink-0">
                  <UserAvatar name={c.khachTen ?? "Khách"} src={c.khachAvatar} className="size-9 text-[11px]" />
                  {nhieuPage && c.channelId && mauPage.has(c.channelId) && (
                    <span
                      aria-hidden
                      title={c.page ?? undefined}
                      className="ring-card absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full text-[7px] font-bold text-white ring-2"
                      style={{ background: mauPage.get(c.channelId) }}
                    >
                      {chuTat.get(c.channelId)}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-foreground flex-1 truncate text-sm font-semibold">
                  {c.khachTen ?? "Khách"}
                </span>
                {idGhim.has(c.id) && (
                  <Pin
                    className="size-3.5 shrink-0 fill-amber-400 text-amber-500"
                    aria-label="Đã ghim"
                  />
                )}
                {c.soTinChuaDoc > 0 && (
                  <span className="bg-primary text-primary-foreground inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold">
                    {c.soTinChuaDoc}
                  </span>
                )}
              </div>
              <p className="text-muted-foreground truncate text-xs">
                {c.tinCuoi ?? "…"}
              </p>
              <p className="text-muted-foreground truncate text-[11px]">
                {/* HUY HIEU KENH — mot hop thu chung cho Facebook va Zalo thi phai nhin
                    ra ngay dang tra loi ai qua duong nao, ke ca khi ten page giong nhau. */}
                <span className="bg-muted text-foreground mr-1 rounded px-1 py-px text-[9px] font-semibold">
                  {c.kenh === "zalo_oa"
                    ? "Zalo"
                    : c.kenh === "instagram"
                      ? "IG"
                      : "FB"}
                </span>
                {nhieuPage && c.channelId && mauPage.has(c.channelId) ? (
                  <span
                    className="rounded px-1 py-px text-[10px] font-semibold"
                    style={{
                      color: mauPage.get(c.channelId),
                      background: nenNhat(mauPage.get(c.channelId)!),
                    }}
                  >
                    {c.page}
                  </span>
                ) : (
                  c.page
                )}
                {c.tinCuoiAt ? ` · ${formatDateTime(c.tinCuoiAt)}` : ""}
              </p>
              {/* THẺ SALE (sếp 15/09): ai đang phụ trách phải nhìn ra ngay trên danh sách —
                  trước chỉ là cái tên mờ sau dấu chấm. */}
              {c.assignedTo && (
                <span className="bg-accent-warm/15 text-accent-warm mt-1 inline-block rounded px-1.5 py-px text-[9px] font-semibold">
                  Sale: {tenNhanSu.get(c.assignedTo) ?? "đã giao"}
                </span>
              )}
              {c.nhan && c.nhan.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.nhan.slice(0, 3).map((l) => (
                    <span
                      key={l}
                      style={kieuThe(mauThe[khoaThe(l)], true)}
                      className="bg-primary/10 text-primary rounded-full px-1.5 py-px text-[9px] font-semibold"
                    >
                      {l}
                    </span>
                  ))}
                </div>
              )}
                </div>
              </div>
            </Link>
          ))}
          {conNua &&
            (soHien < TRAN_MOT_LAN ? (
              <Link
                href={duongDan({
                  n: String(Math.min(TRAN_MOT_LAN, soHien + MOI_LUOT)),
                  c: String(chon.id),
                })}
                className="text-primary hover:bg-muted/50 border-border/60 block border-t p-2.5 text-center text-xs font-medium"
              >
                Xem thêm {MOI_LUOT} hội thoại
              </Link>
            ) : (
              <p className="text-muted-foreground border-border/60 border-t p-2.5 text-center text-[11px]">
                Đang xem {TRAN_MOT_LAN} hội thoại gần nhất — dùng ô tìm kiếm để
                lọc tiếp.
              </p>
            ))}
        </div>

        {/* Thread + trả lời */}
        <div
          className={cn(
            // Điện thoại: khoá chiều cao = cả màn trừ lề + thanh tab dưới (thanh trên cùng đã ẩn
            // ở chế độ gọn, xem khung-gon.tsx) để TIN NHẮN cuộn bên trong và ô trả lời
            // luôn nằm trong tầm mắt — để cao tự do thì tin dài đẩy ô trả lời xuống tận
            // cuối trang, sale phải cuộn cả trang mới nhắn được.
            // 02/12/2026: đang mở hội thoại trên điện thoại thì thanh tab dưới ẩn (data-chat-mo) → khung chat cao trọn màn.
            "hc-panel relative flex h-[calc(100dvh-1.25rem-env(safe-area-inset-bottom))] min-h-[22rem] min-w-0 flex-col md:col-start-2 md:row-start-1 md:h-auto",
            !daChon && "hidden md:flex",
          )}
          data-chat-mo={daChon ? "" : undefined}
        >
          {/* ĐẦU KHUNG CHAT KIỂU PANCAKE (28/09/2026 — chủ gửi ảnh Pancake):
              [<] ảnh · tên + page  ……  [thẻ] [ghi chú] [≡]. Điện thoại gọn MỘT dòng: chip
              thẻ, nút Lên đơn và ô giao sale dời vào ≡ (Lên đơn còn ở tab "Tạo đơn" bên
              dưới); từ md hiện lại đủ trên cùng hàng như trước. */}
          <div className="border-border/75 bg-card/85 relative flex items-center gap-2 border-b px-2.5 py-1.5">
            {/* Quay lại danh sách — chỉ cần trên điện thoại (máy tính thấy cả 2 cột). */}
            <Link
              href={duongDan({ c: undefined })}
              aria-label="Quay lại danh sách hội thoại"
              className="text-muted-foreground hover:text-foreground -ml-1 shrink-0 p-1 md:hidden"
            >
              <ChevronLeft className="size-6" aria-hidden />
            </Link>
            <UserAvatar
              name={chon.khachTen ?? "Khách"}
              src={chon.khachAvatar}
              className="size-9 shrink-0 text-[11px] md:size-8"
            />
            <div className="min-w-0 max-md:flex-1">
              <p className="text-foreground truncate leading-tight font-bold max-md:text-[17px]">
                {chon.khachTen ?? "Khách"}
              </p>
              <p className="text-muted-foreground truncate text-[11px] leading-tight md:hidden">
                <span
                  className="font-semibold"
                  style={chon.channelId ? { color: mauPage.get(chon.channelId) } : undefined}
                >
                  {chon.page}
                </span>
                {saleCuaChon
                  ? ` · ${saleCuaChon}`
                  : chon.assignedTo
                    ? ` · ${tenNhanSu.get(chon.assignedTo) ?? "đã giao"}`
                    : ""}
              </p>
            </div>
            {chon.leadId ? (
              <Link
                href={`/lead/${chon.leadId}?lenDon=1`}
                className="bg-primary text-primary-foreground shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold max-md:hidden"
                title="Mở hồ sơ khách và màn lên đơn Nhanh"
              >
                Lên đơn
              </Link>
            ) : (
              <a
                href="#ho-so-khach"
                className="text-primary shrink-0 rounded-md border border-dashed px-2.5 py-1 text-xs font-medium max-md:hidden"
                title="Nhập SĐT khách ở bảng thông tin để tạo hồ sơ rồi lên đơn"
              >
                Lên đơn
              </a>
            )}
            {/* Gắn thẻ ngay đầu khung chat (chị QL 15/09). Chip thẻ tên sale bỏ ở đây vì
                đã có ở thanh SALE dưới khung chat (chủ 28/09). */}
            <TheHoiThoai
              key={`the-${chon.id}`}
              conversationId={chon.id}
              nhan={chon.nhan}
              coQuyen={Boolean(vaiTro)}
              mauThe={mauThe}
              dsThe={dsThe}
              anThe={saleTheo.length > 0 && vaiTro ? saleTheo.flatMap((s) => s.cacThe.map(khoaThe)) : []}
              lopThe="max-md:hidden md:overflow-hidden"
            />
            {linkFbChon && (
              <a
                href={linkFbChon}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:bg-accent inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium"
                title="Mở cuộc trò chuyện này trên Hộp thư Facebook (Meta Business Suite)"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                <span className="max-md:hidden">Mở trên Facebook</span>
                <span className="md:hidden">FB</span>
              </a>
            )}
            {linkFbChon && <NutMessenger ten={chon.khachTen ?? "Khách"} page={chon.page} gon />}
            {/* Điện thoại: Lên đơn + ghi chú mở ngăn "Lên đơn / Hẹn gọi" (ngan-khach.tsx). */}
            <NutNganDienThoai coLead={Boolean(chon.leadId)} />
            {/* 19/10/2026 — laptop 1366px: nhóm này không co nên đẩy nút ≡ (Menu hội thoại) chui
                dưới cột "Thông tin", bấm không được. Cho co + chip page chỉ hiện từ 2xl. */}
            <span className="ml-auto flex min-w-0 shrink items-center gap-2 max-md:hidden">
              <span className="text-muted-foreground hidden text-xs 2xl:inline">
                Sale:
              </span>
              <GiaoInline
                key={chon.id}
                conversationId={chon.id}
                assignedTo={chon.assignedTo}
                staff={nhanSuJob}
                laQuanLy={laQuanLy}
                toiLaAi={user.id}
              />
              {chon.page && (
                <span
                  className="hidden max-w-[11rem] truncate rounded-md px-1.5 py-0.5 text-xs font-semibold 2xl:inline-block"
                  style={
                    chon.channelId && mauPage.has(chon.channelId)
                      ? {
                          color: mauPage.get(chon.channelId),
                          background: nenNhat(mauPage.get(chon.channelId)!),
                        }
                      : undefined
                  }
                >
                  {chon.page}
                </span>
              )}
            </span>
            <MenuHoiThoai
              key={`menu-${chon.id}`}
              conversationId={chon.id}
              khachTen={chon.khachTen ?? "Khách"}
              khachAvatar={chon.khachAvatar}
              khachId={chon.khachExternalId}
              page={chon.page}
              leadId={chon.leadId}
              daGhim={idGhim.has(chon.id)}
              anh={tin.flatMap((m) =>
                docDinhKem(m.dinhKem).flatMap((k) =>
                  k.kieu === "anh" ? [{ url: k.url, video: k.video }] : [],
                ),
              )}
            >
              <GiaoInline
                key={`giao-${chon.id}`}
                conversationId={chon.id}
                assignedTo={chon.assignedTo}
                staff={nhanSuJob}
                laQuanLy={laQuanLy}
                toiLaAi={user.id}
              />
            </MenuHoiThoai>
          </div>

          {/* flex-col-reverse + mảng tin theo thứ tự MỚI→CŨ: trình duyệt tự neo thanh
              cuộn ở đáy (tin mới nhất) và GIỮ nguyên đáy khi có tin mới về. Trước đây
              mảng được đảo sẵn thành cũ→mới nên mở hội thoại ra là đứng ở TIN CŨ NHẤT —
              sale phải cuộn qua cả trăm tin mới thấy tin khách vừa nhắn. */}
          <div className="flex flex-1 flex-col-reverse gap-2 overflow-y-auto bg-muted/25 p-3">
            {tin.length === 0 && (
              <p className="text-muted-foreground self-center text-xs">
                Chưa nạp được nội dung tin của hội thoại này.
              </p>
            )}
            {tin.map((m) => (
              <div
                key={m.id}
                id={`tin-${m.id}`}
                className={cn(
                  // Điện thoại chữ 15px (chủ 28/09: "font chữ to ra, dễ nhìn").
                  "max-w-[88%] scroll-my-2 rounded-lg data-[tin-khop]:ring-2 data-[tin-khop]:ring-amber-400 px-3 py-2 text-[15px] leading-relaxed break-words whitespace-pre-wrap transition-shadow md:max-w-[78%] md:text-sm xl:max-w-[72%]",
                  m.tuKhach
                    ? "self-start border border-border bg-card text-foreground shadow-[0_10px_24px_-22px_oklch(0.23_0.02_252/0.42)]"
                    : "bg-primary text-primary-foreground self-end shadow-[0_12px_26px_-18px_color-mix(in_oklab,var(--primary)_90%,black)]",
                )}
              >
                {m.noiDung && (
                  <span className="block break-words whitespace-pre-wrap">
                    {m.noiDung}
                  </span>
                )}
                {/* ĐÍNH KÈM — ảnh, thẻ bài viết/quảng cáo, trích tin trả lời.
                    Trước đây mọi thứ không phải ảnh đều hiện "[bài viết]" trống trơn;
                    riêng ad_click là 107 nghìn tin bị vứt cả ảnh lẫn nội dung quảng
                    cáo mà khách vừa bấm vào. Xem lib/media-tin.ts. */}
                {docDinhKem(m.dinhKem).map((k, i) => {
                  if (k.kieu === "anh" && k.phat) {
                    // Video Zalo OA: phát ngay trong khung chat (chỉ tải khi bấm phát).
                    return (
                      <video
                        key={i}
                        src={k.phat}
                        poster={k.url}
                        controls
                        preload="none"
                        playsInline
                        className="mt-1 block max-h-72 max-w-[16rem] rounded-md bg-black"
                      />
                    );
                  }
                  if (k.kieu === "anh") {
                    return (
                      <a
                        key={i}
                        href={k.url}
                        target="_blank"
                        rel="noreferrer"
                        className="relative mt-1 block w-fit"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={k.url}
                          alt="ảnh đính kèm"
                          loading="lazy"
                          className="max-h-52 max-w-[13rem] rounded-md object-cover"
                        />
                        {k.video && (
                          <span className="absolute inset-0 flex items-center justify-center rounded-md bg-black/25 text-2xl text-white">
                            ▶
                          </span>
                        )}
                      </a>
                    );
                  }
                  if (k.kieu === "trich") {
                    return (
                      <span
                        key={i}
                        className={cn(
                          "mt-1 block rounded-md border-l-2 py-0.5 pl-2 text-xs italic",
                          m.tuKhach
                            ? "border-border bg-muted/60 text-muted-foreground"
                            : "border-white/40 bg-white/10 text-primary-foreground/85",
                        )}
                      >
                        {k.ai && <b className="not-italic">{k.ai}: </b>}
                        {k.noiDung}
                      </span>
                    );
                  }
                  if (k.kieu === "chu") {
                    return (
                      <span key={i} className="mt-0.5 block text-xs italic opacity-75">
                        {k.noiDung}
                      </span>
                    );
                  }
                  // Thẻ xem trước: bài quảng cáo khách bấm, bài viết, thiệp CTKM.
                  const noiDungThe = (
                    <span className="flex gap-2">
                      {k.anh && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={k.anh}
                          alt=""
                          loading="lazy"
                          className="size-14 shrink-0 rounded object-cover"
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] font-semibold tracking-wide uppercase opacity-70">
                          {k.nhan}
                        </span>
                        {k.tieuDe && (
                          <span className="block truncate text-xs font-semibold">
                            {k.tieuDe}
                          </span>
                        )}
                        {k.mo && (
                          <span className="line-clamp-3 block text-xs opacity-85">
                            {k.mo}
                          </span>
                        )}
                      </span>
                    </span>
                  );
                  return (
                    <span
                      key={i}
                      className={cn(
                        "mt-1 block rounded-md border p-1.5",
                        m.tuKhach
                          ? "border-border bg-muted/50"
                          : "border-white/25 bg-white/10",
                      )}
                    >
                      {k.url ? (
                        <a
                          href={k.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block hover:underline"
                        >
                          {noiDungThe}
                        </a>
                      ) : (
                        noiDungThe
                      )}
                    </span>
                  );
                })}
                <span
                  className={cn(
                    "mt-0.5 block text-[10px]",
                    m.tuKhach
                      ? "text-muted-foreground"
                      : "text-primary-foreground/70",
                  )}
                >
                  {/* AI GỬI TIN — khách thì tên khách, shop thì tên nhân viên trả lời
                      (hoặc "Shop" nếu trả ngoài CRM). Trước đây chỉ có giờ nên không
                      biết ai nhắn. */}
                  <b className="font-medium">
                    {m.tuKhach
                      ? (chon.khachTen ?? "Khách")
                      : (m.nhanVien ?? "Shop")}
                  </b>{" "}
                  · {formatDateTime(m.guiLuc)}
                </span>
              </div>
            ))}
          </div>

          {!vaiTro ? (
            <p className="border-border text-muted-foreground border-t p-3 text-xs">
              Bạn không thuộc job này nên chỉ xem, không trả lời được.
            </p>
          ) : chon.khachExternalId ? (
            <ReplyBox
              conversationId={chon.id}
              projectId={project.id}
              mauNhanh={mauNhanh}
              bien={{
                ten: chon.khachTen,
                sdt: leadChat?.phone ?? null,
                sale: user.displayName,
              }}
              toiLaAi={user.id}
              laQuanLy={laQuanLy}
              cuaSo={cuaSoChon}
              linkFacebook={linkFbChon}
            />
          ) : (
            <p className="border-border text-muted-foreground border-t p-3 text-xs">
              Không xác định được người nhận — hội thoại này không trả lời được.
            </p>
          )}

          {/* THANH SALE — tên THEO THẺ PANCAKE (đội Sale chat không có tài khoản CRM),
              bấm là gắn/gỡ thẻ. Job chưa khai đội Sale ở trang Sale & CSKH thì giữ thanh
              cũ (giao cho tài khoản CRM). */}
          {/* Điện thoại: thanh SALE nằm trong ngăn "Lên đơn / Hẹn gọi" (nhường chỗ cho tin nhắn). */}
          {thanhSale && <div className="max-md:hidden">{thanhSale}</div>}
        </div>

        {/* Thông tin khách: nhãn, đánh giá, ghi chú, lên đơn */}
        {banPanel(
          cn(
            // md (máy tính bảng dọc): nằm dưới khung chat, cao tối đa 288px. lg+: thành cột phải.
            // Điện thoại: KHÔNG xếp dưới khung chat nữa (02/12/2026) — nằm trong ngăn "Lên đơn / Hẹn gọi".
            "max-md:hidden md:col-start-2 md:row-start-2 md:max-h-72 lg:col-start-3 lg:row-start-1 lg:max-h-none",
          ),
        )}
        {daChon && (
          <NganKhachDienThoai key={`ngan-${chon.id}`} leadId={chon.leadId} thanh={thanhSale}>
            {banPanel("border-0 shadow-none")}
          </NganKhachDienThoai>
        )}
      </div>
    </KhungHopThu>
  );
}
