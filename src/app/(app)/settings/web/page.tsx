import { Globe } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { docNhipCron } from "@/lib/cron-heartbeat";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Kết nối web · Hương Chất Kids - CRM" };

const CRM = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "");

function Khoi({ tieuDe, children }: { tieuDe: string; children: React.ReactNode }) {
  return (
    <section className="hc-panel space-y-2 p-4">
      <h2 className="font-heading text-base">{tieuDe}</h2>
      {children}
    </section>
  );
}

function Ma({ children }: { children: string }) {
  return (
    <pre className="bg-muted overflow-x-auto rounded-lg p-3 font-mono text-xs leading-relaxed whitespace-pre select-all">
      {children}
    </pre>
  );
}

/**
 * KẾT NỐI WEB huongchatkids.vn (29/09/2026) — chỉ admin. Gom mọi thứ người quản lý web /
 * Apps Script cần dán: đường nhận đơn, đường tra hạng, khoá bí mật cho Apps Script. Khoá
 * chỉ hiện ở đây (không gửi qua chat). Chi tiết: lib/web-ket-noi*.ts.
 */
export default async function KetNoiWebPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const [duAn, nhip] = await Promise.all([duAnWeb(), docNhipCron()]);
  const token = process.env.WEB_ORDER_TOKEN;
  const khoa = process.env.WEB_API_KEY;
  const gas = process.env.WEB_GAS_URL;
  const urlDon = token ? `${CRM}/api/webhook/web-don/${token}` : "(chưa cấu hình WEB_ORDER_TOKEN trên máy chủ)";
  const urlHang = `${CRM}/api/webhook/web-hang`;
  const urlKhach = `${CRM}/api/webhook/web-khach`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        icon={Globe}
        title="Kết nối web huongchatkids.vn"
        description={`Đơn web vào CRM (job ${duAn?.name ?? "?"}) · web tra hạng thành viên theo SĐT`}
      />

      {/* TÌNH TRẠNG KẾT NỐI (01/10/2026): lần gần nhất web / Apps Script gọi từng đường. */}
      <Khoi tieuDe="Tình trạng kết nối — lần gọi gần nhất">
        <ul className="divide-y rounded-lg border text-sm">
          {(
            [
              ["web-don", "Đơn web gửi về CRM"],
              ["web-hang", "Tra hạng công khai (khung Mua nhanh)"],
              ["web-khach", "Hồ sơ khách sau OTP (Apps Script)"],
              ["web-khach-sai-khoa", "Apps Script gọi với KHOÁ SAI"],
            ] as const
          ).map(([k, nhan]) => {
            const n = nhip.get(k);
            const loi = k === "web-khach-sai-khoa";
            return (
              <li key={k} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                <span className="font-medium">{nhan}</span>
                <span className={n ? (loi ? "text-destructive" : "text-status-chot") : "text-muted-foreground"}>
                  {n?.ranAt ? formatDateTime(n.ranAt) : loi ? "chưa lần nào (tốt)" : "chưa có lần gọi nào"}
                </span>
                {n?.note && <span className="text-muted-foreground text-xs">{n.note}</span>}
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground text-xs">
          Ghi từ 01/10/2026. Không lưu số điện thoại khách. Nếu dòng “khoá sai” có giờ gần đây: CRM_KEY trong Apps Script
          không khớp khoá ở mục 3.
        </p>
      </Khoi>

      <Khoi tieuDe="1. Đơn web → CRM (vẫn giữ Google Sheet)">
        <p className="text-muted-foreground text-sm">
          Mỗi đơn khách đặt trên web sẽ thành <b>khách mới trong Hàng chờ</b> (nhãn “Đơn web”, ghi
          đủ sản phẩm, giảm giá, ship, tổng tiền), admin/QL nhận thông báo, lên đơn Nhanh tự đi nguồn{" "}
          <b>Web</b>. CRM chuyển tiếp nguyên đơn sang Google Sheet cũ
          {gas ? " — đã cấu hình" : " — CHƯA cấu hình WEB_GAS_URL"}.
        </p>
        <p className="text-sm font-semibold">Người quản lý web sửa trong file <code>js/data.js</code> (2 chỗ):</p>
        <Ma>{`orderEndpoint: '${urlDon}',

loyalty: {
  enabled: true,
  endpoint: '${gas ?? "<link Apps Script cũ (đuôi /exec)>"}',   // ⚠ BẮT BUỘC điền link Apps Script cũ
  ...
},`}</Ma>
        <p className="text-accent-warm text-xs">
          ⚠ Phải điền <b>loyalty.endpoint</b> = link Apps Script cũ. Nếu để trống, phần OTP / khách
          thân thiết của web sẽ gọi nhầm sang CRM và không đăng nhập được.
        </p>
      </Khoi>

      <Khoi tieuDe="2. Tra hạng theo SĐT (công khai — chỉ hạng + % giảm)">
        <p className="text-muted-foreground text-sm">
          Trả: có phải khách không, hạng (Silver / Gold / Diamond), % giảm, số đơn đã mua, tên ĐÃ CHE
          (Nguyễn T** H***). Không trả tiền, địa chỉ, sản phẩm. Chặn 30 lần / 10 phút / máy.
        </p>
        <Ma>{`// Gọi từ web (đã mở cho tên miền huongchatkids.vn):
fetch('${urlHang}?sdt=' + encodeURIComponent(sdt))
  .then((r) => r.json())
  .then((kq) => {
    // kq = { ok: true, co: true, ten: "Nguyễn T** H***", soDon: 3,
    //        hang: { key: "silver", label: "Silver", discount: 5 } }
  });

// Hoặc JSONP (giống cách web đang gọi Apps Script):
//   ${urlHang}?sdt=0912345678&callback=tenHam`}</Ma>
      </Khoi>

      <Khoi tieuDe="3. Hồ sơ đầy đủ cho Apps Script (sau khi khách nhập đúng OTP)">
        <p className="text-muted-foreground text-sm">
          Để hạng trên web tính theo <b>đơn thật trong CRM / Nhanh</b> thay vì Google Sheet: trong Apps
          Script, lúc xác thực OTP xong (và lúc trả hồ sơ), hỏi CRM bằng khoá bí mật. Khoá này{" "}
          <b>tuyệt đối không đặt trong mã web</b> — chỉ để ở Apps Script (Script Properties).
        </p>
        <p className="text-sm">
          Khoá bí mật (CRM_KEY):{" "}
          {khoa ? (
            <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs select-all">{khoa}</code>
          ) : (
            <span className="text-destructive">chưa cấu hình WEB_API_KEY trên máy chủ</span>
          )}
        </p>
        <Ma>{`// Apps Script → Project Settings → Script Properties: thêm CRM_KEY = <khoá ở trên>
function layKhachTuCRM(sdt) {
  var key = PropertiesService.getScriptProperties().getProperty('CRM_KEY');
  var url = '${urlKhach}?sdt=' + encodeURIComponent(sdt) + '&key=' + encodeURIComponent(key);
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  return JSON.parse(r.getContentText());
  // → { ok, co, kh: { sdt, ten, tongChiTieu, soDon, hang, giam },
  //     donHang: [{ ma, ngay, tien, trangThai }] }  — đúng tên trường web đang đọc
}

// Trong hàm trả hồ sơ (action 'xacThuc' / 'hoSo'), sau khi OTP đúng:
//   var crm = layKhachTuCRM(sdt);
//   if (crm && crm.co) { kh.tongChiTieu = crm.kh.tongChiTieu; donHang = crm.donHang; }`}</Ma>
      </Khoi>
    </div>
  );
}
