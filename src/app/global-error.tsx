"use client";

/**
 * MÀN LỖI CẤP GỐC — chỉ chạy khi chính root layout hỏng (hiếm). Lúc đó layout, theme và
 * CSS của app đều không dùng được, nên file này phải TỰ dựng <html>/<body> và tô màu
 * bằng style nội tuyến, không import gì của dự án.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
          background: "#faf9f7",
          color: "#1c1917",
        }}
      >
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 17, fontWeight: 600, margin: "0 0 8px" }}>
            Hệ thống đang gặp sự cố
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.55, color: "#57534e", margin: "0 0 20px" }}>
            Bấm “Tải lại” trước. Nếu vẫn không vào được, báo quản trị kèm mã lỗi bên dưới.
          </p>
          <button
            onClick={reset}
            style={{
              minHeight: 44,
              padding: "0 20px",
              fontSize: 14,
              fontWeight: 500,
              color: "#fff",
              background: "#ab1d1d",
              border: 0,
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            Tải lại
          </button>
          {error.digest && (
            <p style={{ fontSize: 11, color: "#78716c", marginTop: 20 }}>
              Mã lỗi: <span style={{ fontFamily: "ui-monospace, monospace" }}>{error.digest}</span>
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
