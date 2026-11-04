import type { Metadata } from "next";

// Trang CÔNG KHAI — điều khoản dịch vụ cho ứng dụng Facebook. URL cũ
// app.daiquanmedia.com/terms.html trả 404 nên Meta báo thiếu chi tiết khi lên Live.
export const metadata: Metadata = {
  title: "Điều khoản dịch vụ · Hương Chất Kids - CRM",
  robots: { index: false },
};

const CAP_NHAT = "27/08/2026";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-neutral-800">
      <h1 className="text-2xl font-bold text-neutral-900">Điều khoản dịch vụ</h1>
      <p className="mt-1 text-sm text-neutral-500">Cập nhật: {CAP_NHAT}</p>

      <p className="mt-6">
        Hệ thống quản lý khách hàng (CRM) nội bộ của Hương Chã Kids dùng cho nhân viên
        chăm sóc và trả lời tin nhắn khách hàng qua Trang Facebook. Đây là công cụ nội bộ
        của doanh nghiệp, không cung cấp dịch vụ cho bên thứ ba.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">Sử dụng</h2>
      <p className="mt-2">
        Chỉ nhân viên được cấp tài khoản mới truy cập hệ thống. Nhân viên tự đăng nhập
        Facebook của mình để kết nối Trang mà mình có quyền quản lý, phục vụ việc tư vấn
        và xử lý đơn hàng.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">Dữ liệu</h2>
      <p className="mt-2">
        Việc thu thập, lưu trữ và xoá dữ liệu tuân theo{" "}
        <a href="/privacy" className="font-medium text-blue-600 underline">
          Chính sách quyền riêng tư
        </a>
        . Dữ liệu chỉ dùng nội bộ, không bán và không chia sẻ cho bên thứ ba.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">Liên hệ</h2>
      <p className="mt-2">
        Mọi thắc mắc:{" "}
        <a
          href="mailto:ads.mamtuong@gmail.com"
          className="font-medium text-blue-600 underline"
        >
          ads.mamtuong@gmail.com
        </a>
        .
      </p>
    </main>
  );
}
