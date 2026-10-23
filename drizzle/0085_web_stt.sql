-- 23/10/2026 — SỐ THỨ TỰ ĐƠN WEB theo job + năm (chủ: "tên khách hàng sẽ cấu trúc như này: WEB+ năm/
-- số thứ tự đơn Tên KH (vd: WEB2026/000001 Anh Tân)… sang năm 2027 sẽ set lại WEB2027/").
-- Cấp số bằng upsert … returning (một câu, không trùng số khi 2 đơn về cùng lúc). lib/web-ket-noi-db.ts.
CREATE TABLE IF NOT EXISTS web_stt (
  project_id integer NOT NULL REFERENCES projects(id),
  nam integer NOT NULL,
  so integer NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, nam)
);
