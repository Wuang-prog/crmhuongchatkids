import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { TrangCaiAppClient } from "./trang-cai-app-client";

export const metadata: Metadata = { title: "Cài app - Hương Chất Kids CRM" };

/**
 * TRANG CÀI APP (02/12/2026) — công khai (proxy.ts bỏ qua), để gửi link / in mã QR cho nhân viên mới: quét bằng
 * điện thoại là vào đúng trang này, bấm "Cài app CRM". Không có dữ liệu gì ngoài hướng dẫn.
 */
export default async function CaiAppPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "crm.huongchatkids.com";
  const giaoThuc = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${giaoThuc}://${host}/cai-app`;
  const qr = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return <TrangCaiAppClient link={link} qrSvg={qr} />;
}
