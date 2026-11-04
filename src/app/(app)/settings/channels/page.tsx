import { eq } from "drizzle-orm";
import { Link2, MessageSquare, TriangleAlert } from "lucide-react";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, getSelectedProject } from "@/lib/scope";
import {
  fbDaCauHinh,
  maUngDung,
  thieuCauHinh,
  urlChuyenHuong,
} from "@/lib/fb-oauth";
import { formatDateTime } from "@/lib/format";
import {
  maUngDungZalo,
  thieuCauHinhZalo,
  urlChuyenHuongZalo,
  zaloDaCauHinh,
} from "@/lib/zalo-oa";
import { PageHeader } from "@/components/page-header";
import { FbConnectButton } from "./fb-connect-button";
import { FbTokenPaste } from "./fb-token-paste";
import { FbPageRemove } from "./fb-page-actions";
import { PancakeConnect } from "./pancake-connect";
import { pancakeTinhTrang } from "@/lib/pancake";
import { laLoiKhoaPage, loiKeoPage } from "@/lib/hop-thu-pancake";
import { docNhipCron } from "@/lib/cron-heartbeat";
import { Button } from "@/components/ui/button";
import { SectionLabel } from "@/components/section-label";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Kênh chat · Hương Chất Kids - CRM" };

const LOI: Record<string, string> = {
  chua_cau_hinh_zalo:
    "Hệ thống chưa có thông tin ứng dụng Zalo (ZALO_APP_ID / ZALO_APP_SECRET). Báo quản trị hệ thống thêm vào rồi thử lại.",
  doi_token_that_bai_zalo: "Không đổi được mã Zalo sang token. Thử nối lại.",
  khong_doc_duoc_oa:
    "Không đọc được thông tin OA. Kiểm tài khoản có quyền quản trị OA không.",
  oa_thuoc_job_khac:
    "OA này đã được nối vào job khác — một OA chỉ thuộc một job.",
  thieu_job: "Chưa chọn job.",
  khong_du_quyen:
    "Chỉ quản trị job hoặc QL của job này mới nối được tài khoản.",
  chua_cau_hinh_ung_dung:
    "Hệ thống chưa có thông tin ứng dụng Facebook (FB_APP_ID / FB_APP_SECRET). Báo quản trị hệ thống thêm vào rồi thử lại.",
  nguoi_dung_huy: "Bạn đã huỷ ở màn đăng nhập Facebook.",
  state_khong_hop_le:
    "Phiên nối đã hết hạn (quá 60 phút kể từ lúc bấm). Bấm lại nút bên dưới để nối.",
  sai_phien: "Tài khoản CRM không khớp với phiên nối. Đăng nhập lại rồi thử.",
  thieu_code: "Facebook không trả về mã xác thực.",
  doi_token_that_bai:
    "Không đổi được mã sang token. Thử lại hoặc kiểm cấu hình ứng dụng.",
  khong_co_page: "Tài khoản Facebook này không quản lý page nào.",
};

/** Webhook nhận trong 30 phút gần nhất = đang chạy. */
function vuaNhan(luc: Date): boolean {
  return Date.now() - luc.getTime() < 30 * 60_000;
}

export default async function ChannelsPage({
  searchParams,
}: {
  searchParams: Promise<{
    loi?: string;
    ok?: string;
    them?: string;
    boQua?: string;
  }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const vaiTro = await getProjectRole(user, project.id);
  // Mọi thành viên của job tự nối được page của mình (mỗi sale login via riêng).
  const noiDuoc = Boolean(vaiTro);

  const ds = await db.query.channelAccounts.findMany({
    where: eq(channelAccounts.projectId, project.id),
  });
  // Pancake đang lỗi/hạn chế phía họ? (trạng thái trong tiến trình, đo từ cron kéo)
  const tt = pancakeTinhTrang();
  const nhipGoc = (await docNhipCron()).get("webhook-pancake");
  const nhipWebhook = nhipGoc?.ranAt ? { ranAt: nhipGoc.ranAt, note: nhipGoc.note } : null;
  const pancake = {
    biHan: tt.biHan,
    lyDo: tt.lyDo,
    thuLaiSauGiay: Math.ceil(tt.thuLaiSau / 1000),
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        icon={Link2}
        title="Kênh chat"
        description={`${project.name} · mỗi job nối tài khoản riêng, page riêng`}
      />

      {sp.loi && (
        <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
          {LOI[sp.loi] ?? `Lỗi: ${sp.loi}`}
        </div>
      )}
      {sp.ok && (
        <div className="border-moss/40 bg-primary/10 text-primary rounded-md border px-3 py-2 text-sm">
          Đã nối {sp.them ?? 0} page vào job này.
          {sp.boQua && Number(sp.boQua) > 0 && (
            <> Bỏ qua {sp.boQua} page vì đã thuộc job khác.</>
          )}
        </div>
      )}

      <section className="space-y-2">
        <SectionLabel>Page đã nối vào job</SectionLabel>

        {/* Cảnh báo cấu hình Facebook chỉ còn liên quan tới CÁCH CŨ — chuyển xuống dưới. */}
        {false && !fbDaCauHinh() && (
          <div className="border-accent-warm/40 bg-accent-warm/10 rounded-md border px-3 py-2.5 text-sm">
            <p className="text-accent-warm flex items-center gap-1.5 font-medium">
              <TriangleAlert className="size-4" aria-hidden />
              Còn một bước nữa là nối được
            </p>
            <ol className="text-muted-foreground mt-1.5 space-y-1.5 pl-4 [list-style:decimal]">
              <li>
                Mã ứng dụng:{" "}
                {thieuCauHinh().appId ? (
                  <b className="text-accent-warm">chưa có</b>
                ) : (
                  <>
                    <b className="text-foreground">đã có</b>{" "}
                    <span className="font-mono text-xs">{maUngDung()}</span>
                  </>
                )}
              </li>
              <li>
                Khoá bí mật ứng dụng:{" "}
                {thieuCauHinh().appSecret ? (
                  <>
                    <b className="text-accent-warm">chưa có</b> — vào{" "}
                    <b>developers.facebook.com</b> › ứng dụng{" "}
                    <span className="font-mono text-xs">{maUngDung()}</span> ›
                    Cài đặt › Cơ bản › bấm <b>Hiện</b> ở ô{" "}
                    <b>Khoá bí mật của ứng dụng</b>, sao chép rồi gửi cho quản
                    trị hệ thống thêm vào{" "}
                    <span className="font-mono text-xs">FB_APP_SECRET</span>.
                  </>
                ) : (
                  <b className="text-foreground">đã có</b>
                )}
              </li>
              <li>
                Trong cùng ứng dụng đó, mục{" "}
                <b>Đăng nhập bằng Facebook › Cài đặt</b>, thêm đúng chuỗi này
                vào <b>URI chuyển hướng OAuth hợp lệ</b>:
                <span className="bg-muted mt-1 block rounded px-2 py-1 font-mono text-xs break-all">
                  {urlChuyenHuong()}
                </span>
              </li>
            </ol>
          </div>
        )}

        <div className="border-border rounded-lg border">
          {ds.length === 0 && (
            <p className="text-muted-foreground p-4 text-center text-sm">
              Job này chưa nối page nào.
            </p>
          )}
          {ds.map((c) => (
            <div
              key={c.id}
              className="border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1 border-b p-3 last:border-b-0"
            >
              <MessageSquare
                className="text-primary size-4 shrink-0"
                aria-hidden
              />
              <span className="font-medium">{c.ten}</span>
              {/* ĐƯỜNG NỐI — Pancake hay gọi thẳng API. Sếp quyết 14/09/2026 chuyển sang
                  Pancake; page nào còn đi đường cũ phải nhìn ra ngay để chuyển. */}
              <span
                className={
                  "rounded px-1.5 py-px text-[10px] font-semibold " +
                  (c.nhaCungCap === "pancake"
                    ? "bg-primary/10 text-primary"
                    : "bg-accent-warm/15 text-accent-warm")
                }
              >
                {c.nhaCungCap === "pancake"
                  ? `Pancake · ${c.nenTang ?? c.kenh}`
                  : `API ${c.kenh === "zalo_oa" ? "Zalo" : "Facebook"} trực tiếp`}
              </span>
              <span className="text-muted-foreground font-mono text-xs">
                {c.externalId}
              </span>
              {/* CẢNH BÁO NGỪNG KÉO (14/09/2026). Cron chạy mỗi phút; page quá 15 phút
                  chưa kéo được là có chuyện (token hỏng, bị gỡ quyền, cron kẹt) — và
                  không có lỗi nào khác nổi lên. Với Pancake, quá 7 ngày là tin mất hẳn. */}
              {(() => {
                const phut = c.syncedAt
                  ? Math.round((Date.now() - c.syncedAt.getTime()) / 60_000)
                  : null;
                const tre = phut == null || phut > 15;
                // Pancake đang lỗi/hạn chế phía họ → không phải khoá page hỏng; nói đúng
                // để chủ không bấm × nối lại (chính cú bấm đó đã xoá 69k hội thoại 15/09).
                const doPancake = c.nhaCungCap === "pancake" && pancake.biHan;
                return (
                  <span
                    className={
                      "ml-auto text-xs " +
                      (tre
                        ? doPancake
                          ? "text-accent-warm font-medium"
                          : "text-destructive font-medium"
                        : "text-muted-foreground")
                    }
                    title={
                      tre
                        ? doPancake
                          ? `Pancake trả lỗi: ${pancake.lyDo ?? "?"} — CRM tự thử lại, không cần nối lại page`
                          : "Quá 15 phút chưa kéo được — kiểm khoá page / kết nối"
                        : undefined
                    }
                  >
                    {c.syncedAt
                      ? tre
                        ? doPancake
                          ? `⏳ Pancake đang lỗi phía họ (${phut} phút) — CRM tự thử lại sau ${pancake.thuLaiSauGiay}s, KHÔNG cần nối lại`
                          : `⚠ ${phut} phút chưa kéo được (lần cuối ${formatDateTime(c.syncedAt)})`
                        : `Kéo lần cuối ${formatDateTime(c.syncedAt)}`
                      : "⚠ Chưa kéo hội thoại lần nào"}
                  </span>
                );
              })()}
              {noiDuoc && <FbPageRemove id={c.id} ten={c.ten} />}
              {/* KHOÁ PAGE HỎNG (28/09/2026 — sự cố page Kids 15:08): nói đúng lý do +
                  cách sửa ngay dưới page. Nối lại bằng ô Pancake bên dưới = CẬP NHẬT khoá,
                  giữ nguyên dữ liệu; nút × thì XOÁ page (15/09 từng mất 69k hội thoại). */}
              {(() => {
                const loi = loiKeoPage.get(c.id);
                if (!loi || c.nhaCungCap !== "pancake" || !laLoiKhoaPage(loi.loi)) return null;
                return (
                  <div className="border-destructive/30 bg-destructive/5 text-foreground mt-1.5 w-full rounded-lg border p-2.5 text-xs">
                    <p className="text-destructive font-semibold">
                      Khoá kết nối của page này đã hỏng (Pancake báo: “{loi.loi.slice(0, 120)}”) —
                      tin nhắn của page KHÔNG về CRM.
                    </p>
                    <p className="text-muted-foreground mt-1">
                      Thường do ai đó vừa tạo lại token / kết nối lại page bên Pancake. Cách sửa
                      (giữ nguyên toàn bộ hội thoại):
                    </p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                      <li>
                        Pancake → ảnh đại diện → <b>Account</b> → <b>Personal Settings</b> → sao chép{" "}
                        <b>Access token</b>.
                      </li>
                      <li>
                        Dán vào ô <b>“Access token Pancake của bạn”</b> ngay bên dưới → bấm{" "}
                        <b>Lấy danh sách page</b>.
                      </li>
                      <li>
                        Page này đã được tick sẵn → bấm <b>Nối</b>. Tin bị lỡ tự kéo bù trong 1–2 phút.
                      </li>
                    </ol>
                    <p className="text-destructive mt-1 font-semibold">KHÔNG bấm × — nút đó xoá page khỏi CRM.</p>
                  </div>
                );
              })()}
            </div>
          ))}
        </div>

        {noiDuoc ? (
          <div className="space-y-3">
            {/* PANCAKE — CÁCH NỐI CHÍNH (sếp quyết 14/09/2026).
                App Facebook của công ty đang ở chế độ Phát triển: sale không tự nối được
                page nếu không được thêm làm tester từng người. Pancake thì ai cũng có tài
                khoản, gom sẵn Facebook/Instagram/Zalo/TikTok — dán token là nối. */}
            <div>
              <p className="mb-1.5 text-sm font-medium">Nối qua Pancake</p>
              <PancakeConnect projectId={project.id} />
              {/* WEBHOOK — tin về tức thì thay vì chờ cron mỗi phút. Ba bước bên Pancake
                  đều cần quản trị Pancake làm (mở tính năng qua support, 1 slot/page,
                  dán URL vào Settings → Tools). Hiện sẵn URL để khỏi phải hỏi. */}
              {/* NHỊP WEBHOOK (28/09/2026 — chủ: "tôi bật webhook Pancake rồi mà"): nói
                  thẳng Pancake có gọi tới không, lần cuối lúc nào, gửi loại sự kiện gì. */}
              {process.env.PANCAKE_WEBHOOK_TOKEN && (
                <p className="mt-2 text-xs">
                  <b>Webhook Pancake:</b>{" "}
                  {nhipWebhook ? (
                    <span
                      className={
                        vuaNhan(nhipWebhook.ranAt)
                          ? "text-emerald-700"
                          : "text-accent-warm"
                      }
                    >
                      lần cuối nhận {formatDateTime(nhipWebhook.ranAt)}
                      {nhipWebhook.note ? ` · ${nhipWebhook.note}` : ""}
                    </span>
                  ) : (
                    <span className="text-destructive">
                      CHƯA nhận được lần nào — kiểm tra lại URL đã dán trong Pancake (mở mục bên
                      dưới để sao chép đúng chuỗi).
                    </span>
                  )}
                </p>
              )}
              {process.env.PANCAKE_WEBHOOK_TOKEN ? (
                <details className="text-muted-foreground mt-2 text-xs">
                  <summary className="cursor-pointer">
                    Muốn tin về tức thì (không chờ 1 phút)? Bật webhook Pancake
                  </summary>
                  <ol className="mt-1.5 space-y-1 pl-4 [list-style:decimal]">
                    <li>
                      Liên hệ hỗ trợ Pancake mở tính năng Webhook cho page (tốn
                      1 connection slot/page).
                    </li>
                    <li>
                      Vào page → <b>Settings → Tools → Webhook</b>, dán đúng
                      chuỗi này:
                      <span className="bg-muted mt-1 block rounded px-2 py-1 font-mono break-all select-all">
                        {`${(process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "")}/api/webhook/pancake/${process.env.PANCAKE_WEBHOOK_TOKEN}`}
                      </span>
                    </li>
                    <li>
                      Bật sự kiện <b>messaging</b> và <b>conversation</b>.
                    </li>
                  </ol>
                  <p className="mt-1.5">
                    CRM chỉ coi webhook là tín hiệu, nội dung luôn kéo lại từ
                    API bằng khoá page — nên cron mỗi phút vẫn chạy song song
                    làm lưới đỡ.
                  </p>
                </details>
              ) : null}
            </div>

            <details className="text-muted-foreground text-xs">
              <summary className="cursor-pointer">
                Cách cũ: nối thẳng bằng API Facebook (tạm không dùng)
              </summary>
              <div className="mt-2 space-y-2">
                {!fbDaCauHinh() && (
                  <p className="text-accent-warm">
                    Ứng dụng Facebook chưa cấu hình đủ (FB_APP_ID /
                    FB_APP_SECRET).
                  </p>
                )}
                {/* Liên kết thường, không chạy mã trình duyệt — trình chặn quảng cáo chặn
                được SDK Facebook nhưng không chặn được cái này. */}
                <FbConnectButton projectId={project.id} />
                {/* Facebook báo "Không thể tải URL" khi ô URI chuyển hướng bên Meta trống.
                Ô đó KHÔNG đặt được qua API (đã thử 4 tên trường, Meta trả success rồi
                vứt đi), nên phải dán tay — để sẵn chuỗi ở đây cho khỏi phải hỏi. */}
                <details className="text-muted-foreground text-xs">
                  <summary className="cursor-pointer">
                    Facebook báo &ldquo;Không thể tải URL&rdquo;?
                  </summary>
                  <p className="mt-1.5">
                    Vào <b>developers.facebook.com</b> › ứng dụng{" "}
                    <span className="font-mono">{maUngDung()}</span> ›{" "}
                    <b>Đăng nhập bằng Facebook › Cài đặt</b>, dán đúng chuỗi này
                    vào ô <b>URI chuyển hướng OAuth hợp lệ</b> rồi Lưu:
                  </p>
                  <span className="bg-muted mt-1 block rounded px-2 py-1 font-mono break-all">
                    {urlChuyenHuong()}
                  </span>
                </details>
                <FbTokenPaste projectId={project.id} />
              </div>
            </details>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            Chỉ quản trị job hoặc QL của job này mới nối được tài khoản.
          </p>
        )}

        <p className="text-muted-foreground text-xs">
          Bạn dùng <b>tài khoản Pancake của chính bạn</b> và chỉ chọn được page
          bạn có quyền. Hệ thống lưu khoá riêng của <b>page</b> (không hết hạn),
          không lưu token cá nhân. Một page chỉ thuộc một job — để hai đội không
          cùng trả lời một khách. Pancake chỉ giữ tin nhắn <b>7 ngày</b>; CRM tự
          kéo đủ nội dung về trước hạn đó và giữ lâu dài.
        </p>
      </section>

      {/* ZALO OA — CÙNG MỘT HỘP THƯ VỚI FACEBOOK (08/09/2026).
          Chủ đặt mục tiêu nhân viên chat cả page Facebook lẫn Zalo trên một giao diện.
          Bảng hội thoại vốn không gắn với Facebook nên phần hiển thị, chia người phụ
          trách, nhãn, ghi chú, gán lead dùng lại nguyên vẹn — chỉ khác lớp gọi API. */}
      <section className="space-y-2">
        <SectionLabel>Zalo OA</SectionLabel>

        {!zaloDaCauHinh() ? (
          <div className="border-accent-warm/40 bg-accent-warm/10 rounded-md border px-3 py-2.5 text-sm">
            <p className="text-accent-warm flex items-center gap-1.5 font-medium">
              <TriangleAlert className="size-4" aria-hidden />
              Chưa nối được Zalo — còn thiếu thông tin ứng dụng
            </p>
            <ol className="text-muted-foreground mt-1.5 space-y-1.5 pl-4 [list-style:decimal]">
              <li>
                Vào <b>developers.zalo.me</b> › tạo ứng dụng › thêm sản phẩm{" "}
                <b>Official Account</b>.
              </li>
              <li>
                Mã ứng dụng:{" "}
                {thieuCauHinhZalo().appId ? (
                  <b className="text-accent-warm">chưa có</b>
                ) : (
                  <>
                    <b className="text-foreground">đã có</b>{" "}
                    <span className="font-mono text-xs">{maUngDungZalo()}</span>
                  </>
                )}{" "}
                · Khoá bí mật:{" "}
                {thieuCauHinhZalo().appSecret ? (
                  <b className="text-accent-warm">chưa có</b>
                ) : (
                  <b className="text-foreground">đã có</b>
                )}
              </li>
              <li>
                Khai đúng chuỗi này vào ô <b>Redirect URI</b> của ứng dụng:
                <span className="bg-muted mt-1 block rounded px-2 py-1 font-mono text-xs break-all">
                  {urlChuyenHuongZalo()}
                </span>
              </li>
              <li>
                Gửi <span className="font-mono text-xs">ZALO_APP_ID</span> và{" "}
                <span className="font-mono text-xs">ZALO_APP_SECRET</span> cho
                quản trị hệ thống để thêm vào máy chủ.
              </li>
            </ol>
          </div>
        ) : noiDuoc ? (
          <Button
            asChild
            variant="outline"
            className="w-full pointer-coarse:h-11"
          >
            <a href={`/api/zalo/connect?project=${project.id}`}>
              <MessageSquare />
              Nối Zalo OA vào job này
            </a>
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">
            Chỉ thành viên của job mới nối được Zalo OA.
          </p>
        )}

        <p className="text-muted-foreground text-xs">
          Token Zalo chỉ sống <b>1 giờ</b> nên hệ thống tự làm mới ngầm — không
          phải nối lại hằng ngày. Cửa sổ trả lời khách của Zalo là <b>7 ngày</b>{" "}
          kể từ tin cuối của họ; quá hạn thì Zalo chặn và màn hình sẽ báo rõ.
        </p>
      </section>
    </div>
  );
}
