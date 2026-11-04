import type { Metadata } from "next";

// Trang CÔNG KHAI (ngoài nhóm (app) nên không đòi đăng nhập). Bắt buộc phải có để
// ứng dụng Facebook lên chế độ Chính thức — Meta tự tải trang này về kiểm; URL cũ
// app.daiquanmedia.com/privacy.html trả 404 nên Meta báo "URL không hợp lệ".
export const metadata: Metadata = {
  title: "Chính sách quyền riêng tư · Hương Chất Kids - CRM",
  robots: { index: false },
};

const CAP_NHAT = "27/08/2026";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-neutral-800">
      <h1 className="text-2xl font-bold text-neutral-900">
        Chính sách quyền riêng tư
      </h1>
      <p className="mt-1 text-sm text-neutral-500">Cập nhật: {CAP_NHAT}</p>

      <p className="mt-6">
        Tài liệu này mô tả cách hệ thống quản lý khách hàng (CRM) nội bộ của Hương Chã
        Kids sử dụng dữ liệu khi kết nối với Trang Facebook, nhằm hỗ trợ nhân viên chăm
        sóc và trả lời tin nhắn của khách hàng.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">
        Dữ liệu chúng tôi truy cập
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Danh sách các Trang Facebook mà nhân viên có quyền quản lý.</li>
        <li>
          Nội dung hội thoại và tin nhắn giữa khách hàng và Trang, để hiển thị lại cho
          đúng nhân viên phụ trách trả lời.
        </li>
        <li>Tên và ảnh đại diện công khai của khách hàng nhắn tin đến Trang.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">
        Mục đích sử dụng
      </h2>
      <p className="mt-2">
        Dữ liệu chỉ dùng để nhân viên chăm sóc khách hàng, tư vấn và xử lý đơn hàng. Mỗi
        Trang chỉ thuộc về một nhóm công việc; hệ thống ghi nhận nhân viên nào kết nối
        Trang nào để phục vụ tra cứu trách nhiệm nội bộ.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">Lưu trữ và bảo mật</h2>
      <p className="mt-2">
        Mã truy cập (token) được mã hoá trước khi lưu. Dữ liệu nằm trên máy chủ riêng của
        công ty, chỉ nhân viên được phân quyền mới truy cập được. Chúng tôi{" "}
        <strong>không bán, không chia sẻ</strong> dữ liệu này cho bên thứ ba.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">
        Xoá dữ liệu
      </h2>
      <p className="mt-2">
        Nhân viên có thể ngắt kết nối Trang bất cứ lúc nào trong phần Cài đặt · Kênh chat;
        khi đó token và hội thoại liên quan sẽ được gỡ khỏi hệ thống. Để yêu cầu xoá toàn
        bộ dữ liệu, liên hệ theo địa chỉ bên dưới.
      </p>

      <h2 className="mt-8 text-lg font-semibold text-neutral-900">Liên hệ</h2>
      <p className="mt-2">
        Mọi thắc mắc về quyền riêng tư, vui lòng liên hệ:{" "}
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
