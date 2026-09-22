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

  /**
   * BỐN TẦNG ƯU TIÊN (21/09/2026), từ trên xuống:
   *   1. ghi đè theo NGƯỜI  (bảng nhanh_nguon_nhan_su — vd Thuỷ Tiên → CSKH)
   *   2. theo VAI TRÒ       (role `resale` = CSKH → source_cskh; telesale → mặc định)
   *   3. theo LUỒNG         (bấm trong hộp thư = luồng sale → source_inbox;
   *                          bấm ở trang khách = luồng telesale → source_default)
   *   4. TLsale
   * Không tầng nào đọc TÊN NGUỒN do trình duyệt gửi — chỉ cờ "bấm ở đâu".
   */
  it("bốn tầng ưu tiên nguồn, tầng cuối là TLsale", () => {
    expect(ACTIONS).toContain('const NHANH_DEFAULT_SOURCE = "TLsale"');
    expect(ACTIONS).toContain("ghiDe?.trafficSource?.trim() ||");
    expect(ACTIONS).toContain("nguonVaiTro ||");
    expect(ACTIONS).toContain("nguonLuong ||");
    expect(ACTIONS).toContain("settings?.sourceDefault?.trim() ||");
    expect(ACTIONS).toContain("NHANH_DEFAULT_SOURCE");
  });

  /**
   * CSKH ĐI NGUỒN RIÊNG — 21/09/2026 chủ chốt "đơn telesale bắn lên có mã TLsale còn
   * cskh bắn lên phải đặt mã khác".
   *
   * Khoá bằng test vì từ khi BỎ cổng duyệt đơn CSKH (cùng ngày), đây là thứ DUY NHẤT
   * còn tách doanh số hai đội. Ai gỡ nhầm tầng này thì đơn CSKH lặng lẽ chảy vào
   * TLsale, báo cáo theo nguồn của chị QL sai mà không có dấu hiệu nào báo.
   */
  it("đơn CSKH (role resale) đi nguồn riêng, telesale giữ TLsale", () => {
    expect(ACTIONS).toContain('const laCskh = user.role === "resale"');
    expect(ACTIONS).toContain('settings?.sourceCskh?.trim() || "CSKH"');
    // ID nguồn cũng phải theo vai trò, không thì Nhanh nhận id TLsale kèm tên CSKH.
    expect(ACTIONS).toContain("settings?.sourceCskhId ?? 9");
    expect(ACTIONS).toContain("idVaiTro ??");
  });

  /**
   * 21/09/2026 — BỎ cổng duyệt đơn CSKH theo yêu cầu của chủ. Giữ khẳng định này để
   * lần sau không ai vô tình dựng lại một nhánh "chờ duyệt" nửa vời: nếu cần duyệt
   * trở lại thì phải làm cả trang duyệt + hàng chờ, chứ không phải chặn im trong lõi.
   */
  it("lên đơn KHÔNG còn nhánh chờ duyệt — bấm là gửi thẳng sang Nhanh", () => {
    expect(ACTIONS).not.toContain("donChoDuyet");
    expect(ACTIONS).not.toContain("choDuyet");
    expect(ACTIONS).not.toContain("duyetDonCskh");
  });

  it("luồng hộp thư chỉ đổi NGUỒN theo cấu hình job, không nhận tên nguồn từ client", () => {
    // Client chỉ gửi được cờ boolean `tuHopThu`; tên + ID lấy từ `settings`.
    expect(ACTIONS).toContain("input.tuHopThu");
    expect(ACTIONS).toContain("settings?.sourceInbox?.trim()");
    expect(ACTIONS).not.toContain("input.sourceInbox");
    expect(ACTIONS).not.toContain("input.trafficSource");
  });

  /**
   * 21/09/2026 — ghi đè nguồn theo NGƯỜI (chủ: đơn Thuỷ Tiên phải vào nguồn CSKH).
   * Ghi đè lấy từ CSDL theo id người lên đơn, tuyệt đối không phải từ input.
   */
  it("ghi đè theo người lấy từ CSDL, không lấy từ input", () => {
    expect(ACTIONS).toContain("docNguonNhanSu(lead.projectId, user.id)");
    expect(ACTIONS).not.toContain("input.trafficSource");
    expect(ACTIONS).not.toContain("input.trafficSourceId");
  });

  it("sửa đơn giữ nguồn của NGƯỜI TẠO đơn, không phải người đang sửa", () => {
    const SUA = readFileSync(
      "src/app/(app)/lead/[id]/sua-don-action.ts",
      "utf8",
    );
    expect(SUA).toContain("docNguonNhanSu(lead.projectId, don.createdBy)");
    expect(SUA).not.toContain("docNguonNhanSu(lead.projectId, user.id)");
  });

  it("màn lên đơn KHÔNG còn ô cho gõ nguồn", () => {
    expect(DIALOG).not.toContain("setSource");
    expect(DIALOG).not.toContain('id="ship-source"');
    // Vẫn phải HIỆN nguồn ra cho người lên đơn biết đơn của mình vào đâu.
    expect(DIALOG).toContain("{defaultSource}");
  });
});
