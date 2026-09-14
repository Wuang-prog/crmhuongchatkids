import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Test này KHÔNG chép lại logic — nó soi chính mã nguồn thật.
 *
 * Vì sao: bản test trước tự viết lại nhánh rẽ rồi kiểm bản chép đó, nên khi tôi thêm
 * tham số `cred` vào createShipOrder mà QUÊN truyền ở chỗ gọi duy nhất, test vẫn xanh.
 * Nhầm lẫn đó suýt khiến đơn của job này bay lên gian hàng job khác.
 */

const NHANH = readFileSync("src/lib/nhanh.ts", "utf8");
const SHIP = readFileSync("src/app/(app)/lead/[id]/ship-actions.ts", "utf8");

describe("createShipOrder BẮT BUỘC nhận tài khoản của job", () => {
  it("tham số cred của createShipOrder không được để tuỳ chọn", () => {
    // Có dấu `?` là trình biên dịch thôi bắt lỗi, và người sau lại quên truyền.
    // Chỉ xét ĐÚNG hàm tạo đơn: postV3 vẫn để tuỳ chọn có chủ ý vì các lệnh CHỈ ĐỌC
    // (tra hãng vận chuyển, tra phí) dùng token chung là đủ và không hại gì.
    const i = NHANH.indexOf("export async function createShipOrder");
    expect(i).toBeGreaterThan(-1);
    const chuKy = NHANH.slice(i, NHANH.indexOf("{", NHANH.indexOf("Promise<ShipOrderResult>", i)));
    expect(chuKy).toContain("cred: NhanhCred");
    expect(chuKy).not.toContain("cred?: NhanhCred");
  });

  it("chỗ gọi duy nhất phải truyền cauHinhNhanh xuống", () => {
    const i = SHIP.indexOf("await createShipOrder(");
    expect(i).toBeGreaterThan(-1);
    // Quét từ lời gọi tới dấu đóng, phải thấy đối số thứ hai.
    // Cửa sổ rộng: khối productList có nhiều chú thích nên đối số thứ hai nằm khá xa
    // lời gọi. Quét hẹp quá là test đỏ oan mỗi lần thêm chú thích.
    const doan = SHIP.slice(i, i + 8000);
    expect(doan).toContain("cauHinhNhanh,");
  });

  it("phải chặn trước khi gọi nếu job chưa cắm tài khoản", () => {
    expect(SHIP).toContain("layCauHinhNhanh(lead.projectId)");
    expect(SHIP).toContain("nhanh_chua_cau_hinh");
    // Chốt chặn phải nằm TRƯỚC lời gọi, không phải sau.
    expect(SHIP.indexOf("nhanh_chua_cau_hinh")).toBeLessThan(
      SHIP.indexOf("await createShipOrder("),
    );
  });

  it("job có token riêng thì không bao giờ rơi vào chế độ giả lập", () => {
    // Giả lập chỉ được phép khi đang dùng đúng token chung từ biến môi trường.
    expect(NHANH).toContain(
      "cred.token === process.env.NHANH_ACCESS_TOKEN_V3 && isNhanhMock()",
    );
  });
});
