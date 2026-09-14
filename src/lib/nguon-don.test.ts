import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * NGUỒN ĐƠN GỬI SANG NHANH PHẢI CỐ ĐỊNH — không ai sửa được từng đơn.
 *
 * Chuyện thật 12/09/2026: ô "Nguồn đơn" trên màn lên đơn là ô gõ tự do, kèm dòng hướng
 * dẫn "Tự điền từ nguồn lead — sửa lại nếu cần". Người chăm sóc sửa thành "Resale" cho
 * khớp với việc mình đang làm — hoàn toàn hợp lý theo góc nhìn của họ.
 *
 * Nhưng chị QL theo dõi doanh số THEO NGUỒN "TLsale" bên Nhanh. Đo được:
 *   TLsale 62 đơn · Resale 11 · resale 1 · không nguồn 2
 * → 12 đơn rơi khỏi báo cáo của chị, không cảnh báo, không dấu vết. Chị phải tự phát
 * hiện bằng mắt rồi nhắn hỏi.
 *
 * Hai khẳng định dưới khoá lại cả hai đầu: máy chủ không đọc nguồn do trình duyệt gửi,
 * và màn hình không còn ô cho sửa. Chặn một đầu thôi là chưa đủ — giấu ô trên giao diện
 * mà máy chủ vẫn nhận thì một lệnh gọi API thẳng vẫn nhét được nguồn lạ.
 */
describe("nguồn đơn Nhanh là cố định theo job", () => {
  const ACTIONS = readFileSync(
    "src/app/(app)/lead/[id]/ship-actions.ts",
    "utf8",
  );
  const DIALOG = readFileSync(
    "src/app/(app)/lead/[id]/ship-order-dialog.tsx",
    "utf8",
  );

  it("máy chủ lấy nguồn từ cấu hình job, KHÔNG đọc thứ trình duyệt gửi", () => {
    expect(ACTIONS).toContain("trafficSource: cfgSource");
    expect(ACTIONS).not.toContain("input.source?.trim() || cfgSource");
    expect(ACTIONS).not.toContain("trafficSource: input.source");
  });

  it("cấu hình job mặc định về TLsale khi chưa khai gì", () => {
    expect(ACTIONS).toContain('const NHANH_DEFAULT_SOURCE = "TLsale"');
    expect(ACTIONS).toContain(
      "const cfgSource = settings?.sourceDefault?.trim() || NHANH_DEFAULT_SOURCE",
    );
  });

  it("màn lên đơn KHÔNG còn ô cho gõ nguồn", () => {
    expect(DIALOG).not.toContain("setSource");
    expect(DIALOG).not.toContain('id="ship-source"');
    // Vẫn phải HIỆN nguồn ra cho người lên đơn biết đơn của mình vào đâu.
    expect(DIALOG).toContain("{defaultSource}");
  });
});
