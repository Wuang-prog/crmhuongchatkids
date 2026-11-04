import type { Metadata } from "next";

// Meta có ô "URL hướng dẫn xoá dữ liệu" riêng — trỏ về đây cho hợp lệ.
export const metadata: Metadata = {
  title: "Hướng dẫn xoá dữ liệu · Hương Chất Kids - CRM",
  robots: { index: false },
};

export default function DataDeletionPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-neutral-800">
      <h1 className="text-2xl font-bold text-neutral-900">Hướng dẫn xoá dữ liệu</h1>
      <p className="mt-6">
        Để gỡ dữ liệu Facebook khỏi hệ thống CRM của Hương Chã Kids:
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>
          Đăng nhập CRM, vào <strong>Cài đặt · Kênh chat</strong>, chọn Trang cần gỡ và
          bấm ngắt kết nối. Token và hội thoại liên quan sẽ được xoá.
        </li>
        <li>
          Hoặc gửi yêu cầu tới{" "}
          <a
            href="mailto:ads.mamtuong@gmail.com"
            className="font-medium text-blue-600 underline"
          >
            ads.mamtuong@gmail.com
          </a>{" "}
          kèm tên Trang; chúng tôi xoá trong vòng 7 ngày và phản hồi khi hoàn tất.
        </li>
      </ol>
    </main>
  );
}
