import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { needCallCond } from "@/lib/call-queue";
import { AppSidebar } from "@/components/app-sidebar";
import { Topbar } from "@/components/topbar";
import { MobileTabbar } from "@/components/mobile-tabbar";
import { HuyHieuApp } from "@/components/huy-hieu-app";
import { MoiBatThongBao } from "@/components/moi-bat-thong-bao";
import { MoiCaiApp } from "@/components/cai-app";
import { ThongBaoAdminDai } from "@/components/thong-bao-admin-dai";
import { PageTransition } from "@/components/page-transition";
import { requireUser } from "@/lib/auth";
import { cssGiaoDien, giaoDienHtml } from "@/lib/giao-dien";
import { ApDungGiaoDien } from "@/components/giao-dien-dialog";
import { HoiAiNut } from "@/components/hoi-ai-nut";
import { cauHinhHoiAi, duocHoiAi } from "@/lib/ai/hoi-ai";
import { xemHopThu } from "@/lib/pham-vi-don";
import { xemZaloOA } from "@/lib/quyen-zalo-oa";
import { getMemberProjectIds } from "@/lib/api";
import { getSelectedProject } from "@/lib/scope";
import { khongTuHopThuCond } from "@/lib/nguon-inbox";
import type { NavBadges } from "@/components/app-nav";
import { HangTvProvider } from "@/components/hang-tv-context";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { locKhachLamViec } from "@/lib/khach-an";
import { chucDanhCuaToi } from "@/lib/chuc-danh";
import { linkAnhNv } from "@/lib/anh-dai-dien-nv";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const giaoDien = giaoDienHtml(user.giaoDien);
  const { projects, project } = await getSelectedProject(user);

  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page.
  const [anHopThu, dsHangTv, chAi, chucDanh, xemZalo] = await Promise.all([
    xemHopThu(user).then((x) => !x),
    layDsHangTv(),
    cauHinhHoiAi(),
    // Chức danh NS / PS / LS theo doanh thu tháng trước (18/11/2026, lib/chuc-danh.ts) — lỗi thì thôi không hiện.
    chucDanhCuaToi(user).catch(() => null),
    xemZaloOA(user).catch(() => false),
  ]);
  const hienHoiAi = duocHoiAi(user, chAi.nguoi) && project != null;
  const sidebarUser = { displayName: user.displayName, role: user.role, anHopThu, xemZalo, chucDanh, anh: linkAnhNv(user.id, user.anhDaiDienLuc), menuAn: user.menuAn ?? [] };
  const sidebarProjects = projects.map((p) => ({ id: p.id, name: p.name }));
  const selectedProjectId = project?.id ?? null;

  // Badge sidebar (chỉ role có rail = admin/ql, cũng là role vừa quản vừa gọi):
  // needCall = lead của tôi cần gọi (mọi project mình); queue = hàng chờ project đang chọn.
  // Sale cũng cần `needCall` — thanh tab dưới (mobile) đeo con số "còn bao nhiêu phải
  // gọi" lên tab "Việc của tôi". Hàng chờ thì chỉ admin/ql vào được nên không đếm.
  let badges: NavBadges | undefined;
  const canQueue = user.role === "admin" || user.role === "ql";
  if (canQueue || user.role === "sale") {
    const memberIds =
      user.role === "admin"
        ? projects.map((p) => p.id)
        : await getMemberProjectIds(user.id);
    // "Cần gọi" = mới / hẹn ĐÃ TỚI GIỜ / đang gọi bỏ quên >24h — dùng CHUNG needCallCond
    // với dashboard và tab "Cần gọi" ở /my (orderNeedCall), nếu không badge lệch số.
    const [needCallR, queueR] = await Promise.all([
      memberIds.length > 0
        ? db
            .select({ n: count() })
            .from(leads)
            .where(
              and(
                eq(leads.assignedTo, user.id),
                inArray(leads.projectId, memberIds),
                locKhachLamViec(user),
                needCallCond(),
              ),
            )
        : Promise.resolve([{ n: 0 }]),
      canQueue && project
        ? db
            .select({ n: count() })
            .from(leads)
            .where(
              and(
                eq(leads.projectId, project.id),
                eq(leads.status, "cho_chia"),
                locKhachLamViec(user),
                // Số từ page chat nằm tab riêng ở /queue — không đếm vào huy hiệu (15/09).
                khongTuHopThuCond(),
              ),
            )
        : Promise.resolve([{ n: 0 }]),
    ]);
    badges = {
      needCall: Number(needCallR[0]?.n ?? 0),
      queue: Number(queueR[0]?.n ?? 0),
    };
  }

  // Khung CỐ ĐỊNH chiều cao màn (h-dvh, cửa sổ KHÔNG cuộn); chrome (sidebar/topbar) đứng
  // yên, chỉ VÙNG NỘI DUNG <main> tự cuộn trong khung — kiểu app SaaS (Linear/Notion).
  // Trang vừa màn = không thanh cuộn; trang dài (list/bảng) chỉ cuộn TRONG main, không
  // đẩy cả cửa sổ. Áp cho MỌI trang cùng lúc.
  return (
    <HangTvProvider ds={dsHangTv}>
    <div className="hc-app-bg flex h-dvh overflow-hidden">
      {/* Giao diện cá nhân: đặt lên <html> (dialog, menu nổi nằm ngoài khung này) trước khi vẽ để không nháy màu.
          Giá trị đã qua danh sách trắng giaoDienHtml. */}
      <style dangerouslySetInnerHTML={{ __html: cssGiaoDien() }} />
      {giaoDien && <script dangerouslySetInnerHTML={{ __html: `document.documentElement.dataset.giaoDien=${JSON.stringify(giaoDien)}` }} />}
      <ApDungGiaoDien id={giaoDien} />
      <AppSidebar
        user={sidebarUser}
        projects={sidebarProjects}
        selectedProjectId={selectedProjectId}
        badges={badges}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          user={sidebarUser}
          projects={sidebarProjects}
          selectedProjectId={selectedProjectId}
          badges={badges}
        />
        {/* Đang mở hội thoại trên điện thoại (hộp thư / Zalo OA): thanh tab dưới ẩn → bỏ phần chừa đáy (02/12/2026). */}
        <main className="flex-1 overflow-y-auto p-2.5 pb-24 max-md:has-[[data-chat-mo]]:pb-2.5 md:p-5 md:pb-5 xl:p-6">
          <div className="mx-auto w-full max-w-[1720px]">
            {/* Thông báo admin gửi (01/12/2026): ghim trên đầu vài phút kể từ lúc mở CRM. */}
            <ThongBaoAdminDai />
            <MoiCaiApp />
            <MoiBatThongBao />
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
      </div>
      {/* Thanh tab dưới — chỉ mobile. `pb-24` ở <main> chừa chỗ để dòng cuối không bị
          thanh tab che. */}
      <MobileTabbar role={user.role} badges={badges} anHopThu={anHopThu} />
      {hienHoiAi && <HoiAiNut />}
      {/* Số đỏ trên biểu tượng app — chỉ người vào được hộp thư. */}
      {!anHopThu && <HuyHieuApp />}
    </div>
    </HangTvProvider>
  );
}
