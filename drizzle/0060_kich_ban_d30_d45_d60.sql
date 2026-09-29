-- 29/09/2026 — LỊCH CHĂM ĐỔI SANG D3 · D7 · D15 · D30 · D45 · D60 (chủ). Kịch bản đang có chỉ
-- có nội dung mốc 3/5/7/15 → thêm nội dung MẶC ĐỊNH cho 30/45/60. Toán tử `mặc định || cũ`
-- nên nội dung đã có (kể cả nếu admin đã soạn 30/45/60) được GIỮ NGUYÊN. Admin sửa lại ở
-- trang Kịch bản chăm / để AI soạn lại theo 6 mốc.
UPDATE kich_ban_cham SET theo_moc = $j${
  "30": {
    "cauHoi": [
      "Sau 1 tháng dùng, chị thấy bé có thay đổi gì không (ăn, ngủ, tiêu hoá, sức khoẻ)?",
      "Sản phẩm của bé còn khoảng bao nhiêu, dự kiến dùng hết lúc nào ạ?",
      "Chị có muốn em chuẩn bị sẵn đơn tiếp để bé dùng không bị ngắt quãng không?"
    ],
    "tinNhan": "Dạ chị {ten} ơi, bé dùng được khoảng 1 tháng rồi ạ, chị thấy bé có thay đổi gì không ạ? Nếu hàng sắp hết chị báo em để em chuẩn bị đơn tiếp, bé dùng đều không bị ngắt quãng nhé."
  },
  "45": {
    "cauHoi": [
      "Bé đã dùng hết sản phẩm chưa ạ?",
      "Chị có cần em tư vấn liệu trình tiếp theo cho bé không?",
      "Chị đã biết ưu đãi hạng thành viên của mình khi mua tiếp chưa ạ?"
    ],
    "tinNhan": "Dạ chị {ten} ơi, em hỏi thăm bé mình dùng hết sản phẩm chưa ạ? Nếu chị muốn cho bé dùng tiếp, em tư vấn liệu trình phù hợp và áp ưu đãi thành viên cho mình nhé."
  },
  "60": {
    "cauHoi": [
      "Sau 2 tháng, chị đánh giá thế nào về sản phẩm với bé?",
      "Chị có muốn dùng liệu trình dài hơn / combo để tiết kiệm hơn không?",
      "Chị cho em xin cảm nhận để shop phục vụ mình tốt hơn được không ạ?"
    ],
    "tinNhan": "Dạ chị {ten} ơi, bé dùng được 2 tháng rồi, chị thấy sản phẩm thế nào ạ? Nếu chị muốn cho bé dùng lâu dài, em gửi chị combo liệu trình để tiết kiệm hơn, chị cần tư vấn thêm cứ nhắn em nhé."
  }
}$j$::jsonb || theo_moc;

-- Nhóm Canxi: câu hỏi D30 đúng trọng tâm (chiều cao / cân nặng), chỉ khi chưa có nội dung riêng.
UPDATE kich_ban_cham
   SET theo_moc = jsonb_set(
         theo_moc, '{30,cauHoi,0}',
         to_jsonb('Sau 1 tháng dùng canxi, chị thấy bé ăn ngủ thế nào, chiều cao cân nặng có thay đổi không ạ?'::text))
 WHERE ten ILIKE 'canxi%'
   AND theo_moc->'30'->'cauHoi'->>0 = 'Sau 1 tháng dùng, chị thấy bé có thay đổi gì không (ăn, ngủ, tiêu hoá, sức khoẻ)?';
