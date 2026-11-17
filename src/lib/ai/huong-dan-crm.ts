/**
 * HƯỚNG DẪN CRM cho SIMI AI (05/11/2026) — bản chữ của trang /huong-dan + các tính năng đã làm sau đó. Sửa ở đây khi
 * đổi cách dùng. Viết việc người dùng LÀM. Menu mỗi vai trò khác nhau, nên phần Quản lý có ghi rõ.
 */
export const HUONG_DAN_CRM = `
# SALE: một ngày gọi khách
- Mở Việc, tab Cần gọi. Khách mới nhất ở trên, bấm Gọi ngay trên thẻ. Bấm Gọi sẽ mở điện thoại và tự ghi một cuộc gọi vào nhật ký.
- Trạng thái Mới / Đang gọi / Bỏ lưu ngay khi bấm. Hẹn lại và Chốt phải điền thêm rồi bấm Lưu thay đổi; chưa bấm Lưu là chưa lưu.
- Hẹn lại: phải có giờ hẹn. Tới giờ khách tự lên đầu danh sách Cần gọi.
- Chốt: nhập giá trị thật khách đồng ý, sửa tên/địa chỉ nếu đổi.
- Lên đơn: sau khi chốt bấm Lên đơn Nhanh.vn, chọn mã sản phẩm, số lượng, phường/xã rồi Đẩy đơn. Phí ship, chiết khấu, cọc nằm trong Thêm tuỳ chọn.
- Khách gọi thẳng cho mình: bấm Thêm số ở đầu trang Việc, nhập tên và số. Khách vào thẳng danh sách của mình.
- Tạo đơn hàng: mục Tạo đơn hàng trên menu dùng khi tạo đơn trực tiếp.

# HỘP THƯ (Facebook/Zalo của page)
- Lọc Khách đang chờ để thấy khách nhắn câu cuối mà shop chưa trả lời. Đây là việc làm trước.
- Bấm Tôi nhận để đồng nghiệp biết mình đang trả lời. Lọc Của tôi để chỉ thấy khách mình giữ.
- Tin có số điện thoại thì bảng bên phải hiện khách tương ứng; bấm sang trang khách để chốt và lên đơn.
- Nút ✨ ở ô soạn tin: AI gợi ý câu trả lời. Không tự gửi; nhân viên chọn, sửa rồi mới gửi.

# CHĂM SÓC SAU BÁN (Resale, CSKH)
- Mở Chăm sóc: danh sách khách đã chốt được giao cho mình, theo tháng nhận. Việc cần làm hôm nay gom các việc chăm đến hạn.
- Trên trang khách bấm Gọi; gọi xong ghi Ghi chú chăm sóc, đặt Hẹn chăm sóc tiếp, bấm Lưu chăm sóc.
- Ngày giao hàng: điền khi khách báo đã nhận; báo cáo tháng nhận tính theo ngày này.
- Khách mua lại: bấm Ghi đơn trong khối Đơn tái mua, đẩy đơn xong thì đơn sang Nhanh và tính doanh thu tái mua.
- Thêm số ở đầu trang Chăm sóc: khách vào thẳng danh sách của mình.

# TRA CỨU
- Ô tìm trên cùng: gõ SĐT, tên khách hoặc tên sản phẩm. Tìm theo sản phẩm sẽ mở danh sách khách đã mua.
- Khách theo sản phẩm: lọc khách đã mua một sản phẩm theo khoảng thời gian.
- Tình trạng đơn: lọc theo ngày/tháng/năm, nhân viên, trạng thái Nhanh. Ô tìm nhận mã đơn, tên, SĐT và tìm trong mọi thời gian. Bấm chi tiết để xem hành trình đơn và lịch sử thao tác trên Nhanh.
- Đơn website: mọi đơn từ huongchatkids.vn. Có nút Zalo nhắn khách, nút Copy đơn (STT, tên, SĐT, địa chỉ, sản phẩm, đơn giá, phí ship, tổng thu). Chỉ quản lý thấy.
- SIMI AI: nút góc dưới bên phải, hỏi bằng chữ hoặc gửi ảnh sản phẩm (nút ảnh, hoặc dán ảnh vào ô nhập). Có thể sai nên phải kiểm tra lại trước khi tư vấn.
- Thẻ khách: bấm thẻ để dán, bấm lại để gỡ. Lọc theo thẻ ở trang Lead.

# KHO
- Tồn đầu & phiếu nhập: Kho, tab Tồn đầu & phiếu nhập (admin, quản lý, kho). Nhập tồn đầu từng mã hoặc từ Excel, chọn được ngày trước đó; tồn tính từ ngày tồn đầu. Từ 05/11/2026 hàng nhập về lập phiếu trong CRM để có giá vốn, không lập tay thêm trên Nhanh. Admin bấm Đẩy sang Nhanh trên từng phiếu để Nhanh có số; đẩy rồi muốn sửa hay xoá phải làm tay trên Nhanh. Giá vốn tính bình quân: tổng giá trị ÷ tổng số lượng của tồn đầu và phiếu nhập có tiền (chỉ admin thấy).

# TÀI KHOẢN
- Bấm tên tài khoản góc trên: Thông báo trên điện thoại, Hồ sơ cá nhân, Đổi giao diện (chọn màu theo chủ đề thiên nhiên), Đổi mật khẩu, Đăng xuất.
- Quên mật khẩu: nhờ quản lý đặt lại ở mục Người dùng.
- Thưởng: xem điểm thưởng và nhiệm vụ của mình, lọc theo tháng.
- Nhật ký làm việc: xem lịch sử thao tác theo ngày, tháng.

# CHỈ DÀNH CHO QUẢN LÝ
- Chia khách: Hàng chờ, tick khách, chọn sale, Chia. Sale nghỉ hoặc ôm khách không gọi: Thu hồi gom khách treo rồi chuyển người khác hoặc trả về hàng chờ.
- Giao chăm sóc: Chăm sóc, chia khách đã chốt theo tháng. Khách chưa chốt: tìm ở ô tìm kiếm, bấm Giao chăm sóc.
- Doanh số theo người: Bán hàng, lọc ngày/tháng/năm. Đơn từ Nhanh gán theo tên nhân viên bên Nhanh; thiếu tên thì gán một lần ở cuối trang.
- Dashboard: chọn ngày/tháng/năm; có tổng doanh số, doanh số từng nguồn (Website, Resale, CSKH, Sale Page, Shopee), đơn chờ xử lý, tiền đang trên đường, mục tiêu tháng, tài chính tháng.
- COD: lọc đơn theo ngày tạo / xác nhận / nhận.
- Lương, Thưởng, Phạt: quản lý nhập và xem theo tháng.
- Nối page chat: Kênh chat, Nối qua Pancake, dán token cá nhân, Lấy danh sách page, tick page, Nối. Page báo đỏ thường do khoá hết hạn: nối lại.
- Kịch bản sale AI: chạy AI đọc hội thoại khách để lại SĐT và địa chỉ, đọc và duyệt kịch bản theo tình huống, sản phẩm, độ tuổi. SIMI AI chỉ dùng kịch bản đã duyệt.
- Kho kiến thức AI: duyệt nội dung sản phẩm, thêm ảnh thật của sản phẩm để SIMI so hình (mở từng mục, chỉ mục đã duyệt mới được dùng), chọn người được dùng SIMI AI, xem câu trả lời bị đánh dấu sai.
- Kiến thức sức khoẻ (chỉ admin): AI soạn bài về chiều cao, cân nặng, đề kháng, dinh dưỡng của trẻ từ các trang y tế uy tín, kèm nguồn; admin đọc, sửa, duyệt thì SIMI mới dùng. Sale thấy thiếu chủ đề nào thì báo admin soạn.
`.trim();
