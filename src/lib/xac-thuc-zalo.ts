/**
 * XÁC THỰC TÊN MIỀN crm.huongchatkids.com VỚI ZALO (02/12/2026 — chủ nối Zalo OA Hương Chất Kids, developers.zalo.me
 * đòi xác thực tên miền trước khi cho khai URL gọi lại /api/zalo/callback). Mã CÔNG KHAI (ai mở trang cũng thấy).
 * Gắn ở: thẻ meta của root layout (mọi trang, kể cả /login) + trang "/" cho khách chưa đăng nhập (proxy.ts trả 200
 * kèm thẻ meta rồi chuyển sang /login — máy kiểm của Zalo có thể không theo chuyển hướng 307).
 * Không xoá: Zalo có thể kiểm lại định kỳ.
 */
export const TEN_META_ZALO = "zalo-platform-site-verification";
export const MA_XAC_THUC_ZALO = "Fjs59CFs3GKMWOm6rOSg2WkdloddqMH-DpWs";

export const trangGocXacThucZalo = () =>
  `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="${TEN_META_ZALO}" content="${MA_XAC_THUC_ZALO}"/>` +
  `<meta http-equiv="refresh" content="0;url=/login"><title>Hương Chất Kids - CRM</title></head>` +
  `<body><script>location.replace("/login")</script><a href="/login">Đăng nhập</a></body></html>`;
