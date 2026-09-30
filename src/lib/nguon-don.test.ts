import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
   * BA TẦNG ƯU TIÊN, từ trên xuống:
   *   1. ghi đè theo NGƯỜI  (bảng nhanh_nguon_nhan_su — vd Thuỷ Tiên → CSKH)
   *   2. theo LUỒNG         (bấm trong hộp thư = luồng sale → source_inbox;
   *                          bấm ở trang khách = luồng telesale → source_default)
   *   3. TLsale
   * Không tầng nào đọc TÊN NGUỒN do trình duyệt gửi — chỉ cờ "bấm ở đâu".
   */
  it("bốn tầng ưu tiên nguồn, tầng cuối là TLsale", () => {
    // Cửa hàng chung (HCMAB) mặc định TLsale; cửa hàng riêng (HC COS, 30/09/2026) không mượn ID HCMAB.
    expect(ACTIONS).toContain('const NHANH_DEFAULT_SOURCE = cuaHangRieng ? "" : "TLsale"');
    expect(ACTIONS).toContain("const ID_CSKH_MAC_DINH = cuaHangRieng ? null : 9");
    expect(ACTIONS).toContain("ghiDe?.trafficSource?.trim() ||");
    expect(ACTIONS).toContain("nguonCskhPage ||");
    expect(ACTIONS).toContain("nguonLuong ||");
    expect(ACTIONS).toContain("settings?.sourceDefault?.trim() ||");
    expect(ACTIONS).toContain("NHANH_DEFAULT_SOURCE");
    expect(ACTIONS).toContain(
      "ghiDe?.trafficSourceId ?? idCskhPage ?? idLuong ?? NHANH_DEFAULT_SOURCE_ID",
    );
  });

  /**
   * CHỈ TÀI KHOẢN CSKH PAGE (role `cskh`) MỚI ĐI NGUỒN CSKH (25/09/2026).
   *
   * Chủ: "chưa có loại tk cskh nên chưa chia được người theo id nguồn TLsale và CSKH".
   * Telesale (`sale`) + resale là ĐỘI TLSALE. Bản 21/09 từng cho mọi tài khoản `resale`
   * đi CSKH vì tưởng `resale` = đội CSKH → 21→25/09 toàn bộ đơn TLsale bị bắn sang CSKH,
   * và Nhanh KHÔNG cho sửa nguồn đơn đã tạo qua API (phải sửa tay từng đơn).
   */
  it("nguồn CSKH chỉ theo vai trò `cskh`, KHÔNG BAO GIỜ theo `resale`", () => {
    expect(ACTIONS).toContain('const laCskhPage = user.role === "cskh"');
    expect(ACTIONS).toContain('laCskhPage ? settings?.sourceCskh?.trim() || "CSKH" : null');
    expect(ACTIONS).toContain("laCskhPage ? (settings?.sourceCskhId ?? ID_CSKH_MAC_DINH) : null");
    // Không dòng nào vừa nhắc resale vừa chọn nguồn CSKH.
    for (const dong of ACTIONS.split("\n")) {
      if (/"resale"/.test(dong)) expect(dong).not.toMatch(/sourceCskh|CSKH/);
    }
    expect(ACTIONS).not.toContain("nguonVaiTro");
  });

  it("CSKH page chỉ lên đơn cho khách ĐÃ NHẮN PAGE của job", () => {
    expect(ACTIONS).toContain("laKhachNhanPage(lead.id, lead.projectId)");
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

  // 28/09/2026 — chủ: "tất cả người trong hộp thư đều là nguồn đơn Nhanh là CSKH".
  it("đơn lên từ hộp thư mà job không khai nguồn hộp thư → CSKH (id 9)", () => {
    expect(ACTIONS).toContain('nguonInbox || settings?.sourceCskh?.trim() || "CSKH"');
    expect(ACTIONS).toContain("(settings?.sourceCskhId ?? ID_CSKH_MAC_DINH)");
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

describe("đội page: NV bán + nguồn không rơi về TLsale (01/10/2026)", () => {
  const SA = readFileSync(join(__dirname, "..", "app/(app)/lead/[id]/ship-actions.ts"), "utf8");
  const SD = readFileSync(join(__dirname, "..", "app/(app)/lead/[id]/sua-don-action.ts"), "utf8");
  it("Sale page luôn đi luồng hộp thư (không rơi TLsale khi bấm ở trang khách)", () => {
    expect(SA).toContain('const luongHopThu = input.tuHopThu || user.role === "sale_page";');
    expect(SA).toContain("const nguonLuong = luongHopThu");
  });
  it("NV bán đội page = chính người lên đơn (tên Nhanh), ghi đè theo người vẫn thắng", () => {
    expect(SA).toContain("if (laDoiPageChat && ghiDe?.nhanhSaleId == null) {");
    expect(SA).toContain("maNvNhanhCuaNguoi(lead.projectId, user.id, cauHinhNhanh)");
  });
  it("sửa đơn giữ nguyên nguồn + NV đơn đang có", () => {
    expect(SD).toMatch(/const cfgSource =\s+nguonCu \|\|/);
    expect(SD).toMatch(/const cfgSourceId =\s+idNguonCu \?\?/);
    expect(SD).toMatch(/const cfgSaleId =\s+nvCu \?\?/);
  });
});
