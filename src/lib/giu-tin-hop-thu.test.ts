import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * CRON KHÔNG ĐƯỢC KÉO ĐỦ TIN CHO MỌI HỘI THOẠI — khoá lại bằng test vì đây là loại
 * lỗi không ai thấy cho tới lúc sập.
 *
 * Chuyện thật 21/09/2026: luật cũ kéo đủ tin cho MỌI hội thoại Pancake, kể cả người
 * nhắn một câu từ 2018 rồi thôi. Bảng `conversation_messages` phình 9 MB → 3,1 GB
 * trong MỘT TUẦN (3,97 triệu tin, 65% thuộc hội thoại không gắn lead). Ổ 20 GB còn
 * 6,5 GB, tiêu ~1,1 GB/ngày → còn ~6 ngày là Postgres ngừng ghi và CRM chết.
 *
 * Ai bỏ điều kiện lọc này thì đồng hồ đếm ngược chạy lại — nên test đọc thẳng mã nguồn.
 */
describe("kéo tin hộp thư: chỉ khách thật + hội thoại còn nóng", () => {
  const SRC = readFileSync("src/lib/hop-thu-pancake.ts", "utf8");

  it("truy vấn chọn hội thoại có lọc theo lead_id hoặc mốc nóng", () => {
    expect(SRC).toContain("NGAY_CUU_TIN_VO_DANH");
    expect(SRC).toMatch(
      /leadId\} is not null or \$\{conversations\.tinCuoiAt\} > \$\{nguongNong\}/,
    );
  });

  it("cửa sổ cứu tin vô danh đúng 7 ngày (bằng cửa sổ Pancake giữ tin)", () => {
    expect(SRC).toMatch(/const NGAY_CUU_TIN_VO_DANH = 7;/);
  });

  it("hội thoại đã gắn lead vẫn được kéo đủ, không giới hạn thời gian", () => {
    // Vế lead đứng TRƯỚC `or` → khách thật không bị mốc thời gian chặn.
    const m = SRC.match(/\(\$\{conversations\.leadId\} is not null or [^`]+\)/);
    expect(m).not.toBeNull();
  });
});
