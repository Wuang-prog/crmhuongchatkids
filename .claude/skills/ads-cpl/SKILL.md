---
name: ads-cpl
description: Playbook hạ CPL cho hệ Meta Ads bán thực phẩm bổ sung trẻ em tại VN (act_2211829052664291, pixel 1545453597248153, landing huongchatkids.com + hc3do). Dùng khi cần lên/sửa cấu trúc campaign, chọn tệp, tối ưu event Lead/Purchase qua CAPI, đọc CPL từ CRM, quyết định tăng-giảm-cắt ngân sách, hoặc chẩn đoán CPL tăng (creative fatigue, learning phase, tần suất).
---

# Hạ CPL — Meta Ads TPBS trẻ em (VN)

Ký hiệu nguồn: **[META]** = quy tắc/tài liệu chính thức của Meta. **[KN]** = benchmark hoặc kinh nghiệm cộng đồng/agency 2026 (kiểm chứng lại bằng số của mình). Link đầy đủ: `references/nguon.md`.

**Nguồn sự thật về CPL = CRM theo `campaign_id`, KHÔNG phải Ads Manager.** Attribution của Meta thường lệch 20–40% so với thực tế sau iOS 14.5 [KN]. Mọi quyết định cắt/scale dưới đây đọc theo CPL CRM.

---

## 0. Số liệu thật của hệ này (cập nhật 05/08/2026)

| Chỉ số | Giá trị | Ghi chú |
|---|---|---|
| Chi 7 ngày | 48.000.000đ | |
| Lead CRM 7 ngày | 71 | |
| **CPL thật** | **~676.000đ** | Cần giảm **2,7 lần** để về 250k |
| Camp tay của chủ | CPL 424k – 2,85tr | Biên độ 6,7 lần → phần lớn ngân sách đang chảy vào camp tệ |
| 2 camp AI mới | CBO 500k/ngày, Outcome Leads, event Lead (pixel+CAPI), VN 24–45, 3 video/camp | CPL sơ bộ 86k **nhưng chỉ 3 lead → chưa có ý nghĩa thống kê, cấm scale dựa vào đây** |
| Hạ tầng đã có | Pixel toàn site + Advanced Matching, CAPI Lead dedupe `event_id`, `external_id=sha256(phone)`, Purchase CAPI từ CRM, AVIF, form 2 ô (<0.3s) | Tốt hơn ~90% shop VN — lợi thế cần khai thác |
| Sắp có | CA 35k SĐT khách mua + 4.5k lead CRM, LAL 1%/3% | |
| Mục tiêu | CPL 200.000–300.000đ | |
| Bối cảnh giá VN | CPM VN ~$1,83; CPC ~$0,16; CPM ngành Health & Wellness 2026 **+38% YoY** [KN] | CPL cao ≠ do đấu giá, mà do funnel |

**Kết luận chẩn đoán:** với CPM VN rẻ, CPL 676k gần như chắc chắn KHÔNG phải do giá thầu mà do (a) ngân sách bị băm nhỏ → không adset nào thoát learning, (b) creative ít/trùng ý tưởng, (c) tệp và event tối ưu chưa dùng hết dữ liệu first-party đang có.

---

## 1. Phép tính gốc — ngân sách tối thiểu để Meta học được

**[META]** Ad set thoát learning phase sau **~50 sự kiện tối ưu trong 7 ngày** kể từ lần chỉnh sửa đáng kể gần nhất. Chưa đủ thì trạng thái là *Learning limited* — chi phí dao động mạnh.

**Công thức [KN]:** `Ngân sách/ngày/adset tối thiểu = CPL mục tiêu × 50 ÷ 7`

Áp cho hệ này:

| CPL mục tiêu | Ngân sách/ngày/**ad set** cần có |
|---|---|
| 250.000đ | **~1.790.000đ** |
| 300.000đ | ~2.140.000đ |
| 676.000đ (hiện tại) | ~4.830.000đ |

**Đây là con số quan trọng nhất trong file này.** CBO 500k/ngày ở CPL 250k = 2 lead/ngày = 14 lead/tuần → vĩnh viễn learning limited. Muốn CPL 250k phải cho **ít nhất 1 ad set ăn ≥1,8tr/ngày**, không phải 4 camp mỗi camp 500k.

Ngân sách test 5tr/page:
- Nếu là **5tr/ngày/page**: đủ chạy 1 camp CBO, 1–2 ad set → thoát learning trong tuần đầu. Làm cách này.
- Nếu là **5tr tổng**: chỉ đủ ~2–3 ngày dữ liệu ở mức 1,8tr/ngày. Chấp nhận đây là "mua dữ liệu", đừng kỳ vọng CPL ổn định; hoặc dồn hết 5tr vào **1 page + 1 ad set** trong 3 ngày để lấy tín hiệu sạch thay vì rải 2 page.

**Ngoại lệ [KN]:** nếu CPL đã đạt mục tiêu mà vẫn *Learning limited*, **đừng tắt**. Nhãn đó nói về lượng dữ liệu, không phải chất lượng ads. Thoát learning chỉ cải thiện CPA thêm ~5–10%.

---

## 2. Cấu trúc campaign

**Chuẩn 2026 (Andromeda):** Meta khớp *creative → người dùng*, không còn khớp *tệp → ads* [KN]. Cấu trúc càng đơn giản càng tốt; băm nhỏ adset = băm nhỏ tín hiệu.

### Cấu trúc nên chạy
```
CAMP 1 — Prospecting (80–85% ngân sách)
  Outcome: Leads · CBO (Advantage campaign budget) · Lowest Cost
  1 ad set  (tối đa 2)  ·  ≥1,8tr/ngày/ad set
  Advantage+ Audience BẬT · VN · min age 18 · gợi ý 22–45 nữ
  8–12 creative KHÁC BIỆT VỀ Ý TƯỞNG (xem §4)
  Exclude: lead 30 ngày + đã mua 180 ngày

CAMP 2 — Retargeting (15–20% ngân sách)
  Outcome: Leads · ABO · 300–600k/ngày
  1 ad set gộp: VV50% 14d + VV95% 30d + LP-no-lead 7/30d
  Exclude: đã điền form 30 ngày, đã mua 365 ngày
```

### CBO hay ABO
- **[KN] ABO khi TEST** (creative/tệp mới): mỗi nhánh được chia tiền công bằng, so sánh mới sạch. CBO sẽ bỏ đói nhánh khởi động chậm trước khi nó đủ dữ liệu.
- **[KN] CBO khi SCALE** cái đã thắng. Meta khuyến nghị **3–5 ad set/camp CBO là trần**; với ngân sách nhỏ CBO càng ít đất tối ưu.
- Với hệ này: camp AI hiện tại đang CBO 500k — sai ở **mức ngân sách**, không sai ở CBO. Giữ CBO, nâng tiền, giảm số ad set.

### Advantage+ Audience — bật hay tắt khi đã có CA/LAL?
**[META] Phân biệt hard control vs suggestion khi Advantage+ bật:**

| Là **CONTROL** (Meta buộc tuân thủ) | Là **SUGGESTION** (Meta được phép vượt) |
|---|---|
| Vị trí, ngôn ngữ, **tuổi tối thiểu**, **EXCLUSIONS**, Special Ad Category | Tuổi (trần), giới tính, sở thích, **Custom Audience**, **Lookalike** |

Hệ quả thực hành:
- **BẬT Advantage+ cho prospecting**, thả CA 35k SĐT + LAL vào ô gợi ý → Meta dùng làm seed rồi tự mở rộng. Đây là cách khai thác 35k SĐT đúng nhất trong 2026 [KN].
- **TẮT Advantage+ cho camp retarget** — nếu không Meta sẽ tràn ra ngoài tệp warm và retarget mất nghĩa.
- **Exclusion vẫn là control kể cả khi Advantage+ bật** [META] → luôn đặt exclusion, đừng đặt danh sách khách cũ vào ô "gợi ý" (Meta sẽ vẫn chạy vào họ).
- **Cảnh báo [META]:** từ **18/05/2026** cửa sổ Custom Audience theo sự kiện Purchase mở rộng **180 → 730 ngày**. Kiểm tra lại tệp exclude, nếu không sẽ vô tình chặn 2 năm khách khỏi prospecting.

### Số ads / ad set
- **[META]** Giới hạn kỹ thuật 50 ads/ad set; khuyến nghị **≤6 ads** — trên 6 Meta thấy trung bình không thêm lợi ích.
- **[KN]** Thực chiến 3–6 ads/ad set. Quy tắc tiền: `ngân sách adset ÷ số ads` phải ≥ 1 lead kỳ vọng/ngày. Ở CPL 250k và adset 1,8tr/ngày → tối đa **7 ads**. 3 video/camp hiện tại là **quá ít** so với nhu cầu của Andromeda.

---

## 3. Tệp — thứ tự ưu tiên

**Thứ tự triển khai (cao → thấp về tác động):**

1. **Custom Audience khách ĐÃ MUA (35k SĐT)** — upload hashed. Dùng 2 việc: (a) seed cho LAL, (b) exclude khỏi prospecting.
2. **LAL 1% từ seed CHẤT, không phải seed TO.** [KN] "LAL 1% từ 500 khách đã mua thắng LAL 1% từ 5.000 lead". → **Đừng seed cả 35k**. Seed = nhóm mua ≥2 lần hoặc giá trị đơn cao nhất (lý tưởng 1.000–10.000 người). Giữ 4.5k lead CRM làm seed riêng để so.
   - **[META]** LAL tối thiểu 100 người trong seed; **[KN]** dưới 1.000 là nhiễu.
3. **LAL 3%** chỉ mở khi 1% đã bão hòa (frequency >3,5) hoặc cần scale.
4. **Broad + Advantage+** — [KN] dưới Andromeda broad cho ROAS cao hơn lookalike ~49%; LAL chỉ còn giá trị rõ với tài khoản nhỏ (<$5k/tháng). Hệ này ~$8k/tháng → **chạy song song broad vs LAL, đừng tin lý thuyết, đọc CPL CRM sau 7 ngày.**

**Exclude — khi nào:**
- Prospecting: exclude **đã mua 90–180 ngày** + **lead 30 ngày** (đang được sale gọi, quảng cáo thêm là đốt tiền). [KN] exclusion đúng tiết kiệm 18–24% ngân sách lãng phí.
- Retarget: exclude **đã điền form 30 ngày** + **đã mua 365 ngày**.
- **Không exclude khách cũ khỏi camp bán lại/upsell** — TPBS trẻ em là hàng mua lặp, khách cũ là tệp rẻ nhất.

**Dựng tệp retarget (Events Manager → Audiences):**
| Tệp | Cách dựng | Cửa sổ |
|---|---|---|
| Xem video 50% | Video engagement → ThruPlay/50% | 14 ngày |
| Xem video 95% | Video engagement → 95% | 30 ngày |
| Vào landing chưa điền form | Website: all visitors **MINUS** người có event `Lead` | 7 ngày (nóng) + 30 ngày |
| Tương tác FB/IG page | Page/IG engagers | 60 ngày |

**Ngân sách retarget:** [KN] 15–20% tổng ngân sách (giai đoạn đầu, traffic còn ít thì 10–15%). CPL tệp warm thường thấp hơn cold **40–60%** → nhưng tệp nhỏ, đừng đổ quá tay kẻo frequency vọt.

---

## 4. Creative — đòn bẩy mạnh nhất

**[KN] Creative chiếm ~56% kết quả campaign trong 2026** — hơn cả tệp, ngân sách, vị trí cộng lại.

### Định dạng & độ dài (tệp mẹ bỉm VN)
- **Dọc 9:16 là mặc định.** >70% impression Meta là mobile; video dọc +25–30% tương tác [KN].
- **Reels/Stories: 6–15 giây. Feed: 15–30 giây.** [KN] Video 15s đạt ThruPlay ~28% vs 19% cho video ≥60s.
- Mẹ bỉm VN xem không tiếng → **phụ đề cứng tiếng Việt bắt buộc**.

### Hook 3 giây đầu
- Mục tiêu **Hook rate (3s view / impression) ≥25%**, top ≥30–35%. Benchmark theo vị trí [KN]: Feed 18–28%, Reels 24–36%, Stories 22–32%.
- Cùng body + CTA, chỉ đổi hook → chênh lệch hiệu quả **2–5 lần** [KN]. Hook là thứ đáng test nhất.
- Hook chạy được cho ngách này: mẹ thật cầm sản phẩm nói tình huống ("con em 3 tuổi 12kg, biếng ăn 6 tháng…"), cận cảnh bữa ăn thật, câu hỏi trực diện. **Tránh**: before/after, "chữa khỏi", so sánh gây mặc cảm ngoại hình → vi phạm chính sách (§8).

### Bao nhiêu creative chạy song song
- **[KN] 8–12 concept KHÁC NHAU VỀ Ý TƯỞNG mỗi campaign.** Đổi caption/crop/font **không** tạo entity mới với Andromeda — 50 biến thể nhỏ = 1 tài sản.
- Khác biệt thật = khác **định dạng** (UGC / quay studio / testimonial / demo), khác **nhân vật** (mẹ / chuyên gia / trẻ), khác **góc bán** (biếng ăn / hay ốm / chiều cao / hết táo bón), khác **mức nhận thức**.
- Tỷ lệ thư viện gợi ý [KN]: UGC & testimonial 30–40% (CPA thấp nhất), demo sản phẩm 20–30%, lifestyle 15–25%, founder/dược sĩ nói thẳng 10–20%, khuyến mãi 10–20%.
- **3 video/camp hiện tại là điểm nghẽn số 2 sau ngân sách.**

### Creative fatigue — ngưỡng đo
| Tín hiệu | Theo dõi | HÀNH ĐỘNG | Nguồn |
|---|---|---|---|
| Frequency 7 ngày, cold | 2,5 | **≥3,5** | [KN], khớp nghiên cứu Meta "suy giảm sau 3–4" |
| Frequency 7 ngày, retarget | 4–6 | **≥7** | [KN] |
| CTR 3 ngày so trung bình 14 ngày | −10…−20% | **−20% trở lên, kéo dài ≥3 ngày** | [KN] |
| CPM so trung bình 14 ngày | +10…+20% | **+20% không lý do đấu giá** | [KN] |
| First-time impression ratio | 40–60% | **<40%** | [KN] |
| Hook rate so nền của chính creative | −10…−15% | **−15%** (báo sớm nhất, trước CTR vài ngày) | [KN] |
| Nhãn trong Ads Manager | *Creative limited* (chi phí cao hơn, <2×) | *Creative fatigue* (**≥2×** chi phí cũ) | **[META]** — nhãn này trễ, đừng đợi |

**Nhịp thay creative** [KN] theo mức chi ~$8k/tháng của hệ này: **2–3 creative mới mỗi 2 tuần cho cold, mỗi tuần cho retarget.** Cách thay đúng: **đẩy 2–4 biến thể mới vào chạy SONG SONG**, để chúng thoát learning rồi mới tắt cái cũ — đừng tắt sạch rồi lên mới (reset learning).

---

## 5. Tối ưu theo event — chỗ ăn tiền của "lead rác"

### Hiện tại nên tối ưu gì
**Giữ tối ưu event `Lead` (pixel+CAPI dedupe)** cho tới khi có đủ volume ở event sâu hơn. Lý do: [KN] value optimization / tối ưu Purchase cần **≥50 sự kiện Purchase có giá trị mỗi tuần** mới học được. Hệ này 71 lead/tuần → số đơn chốt chắc chắn dưới 50 → tối ưu Purchase bây giờ sẽ khiến Meta đói tín hiệu và CPL vọt.

### Lộ trình lên tín hiệu chất (làm ngay, thu hoạch sau 4–6 tuần)
1. Trong CRM, đánh dấu trạng thái lead: `LeadQualified` (nghe máy + đúng chân dung) → `Purchase`.
2. Bắn `LeadQualified` về Meta qua **CAPI với `action_source: system_generated`**, kèm `event_id` riêng, `external_id = sha256(phone)`, `fbc/fbp` lưu từ lúc submit (**[META] fbc/fbp KHÔNG được hash** — hash là hỏng match).
3. Khi `LeadQualified` đạt **~50 sự kiện/tuần**, đổi camp scale sang tối ưu event đó. [KN] gửi tín hiệu closed-won ngược về Meta thường kéo CPL **giảm 20–35% trong 4–6 tuần** và cải thiện lead-to-pipeline **30–50%**.
4. Giữ 1 camp vẫn tối ưu `Lead` làm đối chứng, đừng đổi hết cùng lúc.

### Conversion Leads / CAPI for CRM — ĐIỀU KIỆN CỨNG, đọc kỹ
**[META] Tài liệu Meta for Developers ghi rõ tính năng này dành cho Facebook/Instagram Lead Ads (Instant Forms) — KHÔNG áp dụng cho lead từ website.** Điều kiện đủ:
- Có **Meta Lead ID 15–17 chữ số** lưu trong CRM (hoặc fallback: click ID / phone / email)
- **≥200 lead/tháng** (một số tài liệu ghi 250)
- Upload dữ liệu **tối thiểu 1 lần/ngày**
- Giai đoạn tối ưu xảy ra **trong 28 ngày** kể từ khi sinh lead
- Tỷ lệ chuyển đổi của giai đoạn đó nằm trong **1%–40%**
- Meta báo: Conversion Leads + CAPI for CRM giảm **~19–21% chi phí mỗi lead chất**; Advantage+ leads giảm **~10% cost per qualified lead**, **14% CPL**.

**→ Với 2 landing tự host hiện tại, hệ này KHÔNG đủ điều kiện dùng Conversion Leads.** Có 2 đường:
- **(A) Đường custom event** (khuyến nghị, giữ landing): làm đúng lộ trình 4 bước ở trên — đây là "Conversion Leads phiên bản website", đạt gần cùng mục đích.
- **(B) Test Instant Form song song**: mở đúng điều kiện dùng Conversion Leads. Hệ này 71 lead/tuần ≈ 280/tháng → **đã vượt ngưỡng 200/tháng**. Xem §6 về đánh đổi chất lượng.

### Event Match Quality (EMQ)
**[KN] Sàn 6,0/10; mục tiêu ≥7,0** cho event Lead. Pixel-only mất 30–40% conversion; Pixel+CAPI thu thêm 8–19% conversion được quy kết và giảm CPA ~12%.
Đang gửi: `external_id`, phone. **Cần bổ sung để lên 7+:** `em` (nếu xin được), `fn`/`ln` (tách từ ô tên đang có), `ct`/`st`/`country=VN`, `client_user_agent`, `client_ip_address`, `fbc`/`fbp`. Kiểm tra tại Events Manager → Data Sources → Event Match Quality mỗi tuần.

---

## 6. Landing / CRO

- **Form 1 ô SĐT vs 2 ô (tên+SĐT):** [KN] Unbounce 2026 — form 1 trường 13,4% CVR, 3 trường 10,1%, 5 trường 7,8%. Mỗi trường thêm mất ~10–15% conversion. → Bỏ ô tên **có thể** tăng lead ~15%, nhưng mất `fn` (giảm EMQ) và sale gọi khó hơn. **Cách xử đúng: giữ 2 ô nhưng ô tên KHÔNG bắt buộc** — được cả CVR lẫn dữ liệu. Test A/B và đo bằng **CPL CRM**, không đo bằng số lead thô.
- **Tốc độ:** [KN] Google (900.000 landing page mobile) — 1s → 3s thì xác suất thoát **+32%**; 1s → 10s **+123%**; 53% người rời nếu >3s. Trang 1s có CVR ~40% vs 3s ~29%. Landing hiện tại phản hồi form <0,3s + AVIF là đang tốt — **giữ LCP mobile <2,5s và đừng thêm script bên thứ ba**.
- **Trang cảm ơn:** bắt buộc, để (a) fire event `Lead` sạch, (b) đặt kỳ vọng "sẽ gọi trong 5 phút", (c) thêm CTA phụ (Zalo/hotline) vớt người sốt ruột. Đừng redirect sang trang cảm ơn chậm — fire event trước rồi mới điều hướng.
- **Instant Form vs Landing:** [KN] Instant Form CPL rẻ hơn **30–50%**, tỷ lệ hoàn tất cao hơn 2,5–4 lần; NHƯNG lead từ landing lên SQL **40–55%** so với **25–40%** từ form. → Test Instant Form là đòn hạ CPL nhanh nhất về mặt số, nhưng **bắt buộc so bằng CPL-đã-chốt trong CRM**, không so CPL thô.
- **Tốc độ gọi lead:** [KN] MIT/InsideSales — gọi trong 5 phút thì khả năng qualify cao **21 lần** so với 30 phút; sau 5 phút chất lượng lead rớt ~80%. Đây là đòn "hạ CPL hiệu dụng" rẻ nhất, không tốn đồng ads nào.

---

## 7. Quy tắc vận hành

| Tình huống | Quy tắc | Nguồn |
|---|---|---|
| Vừa lên camp | **Không sờ vào trong 7 ngày** (hoặc tới khi đủ 50 event) | [META]+[KN] |
| Đánh giá | Đọc theo **cửa sổ trượt 7 ngày**, không đọc theo ngày | [KN] |
| Chỉnh sửa reset learning | Đổi tệp, đổi event tối ưu, đổi bid strategy, đổi vị trí, đổi creative, **đổi ngân sách >20%** | [META] (danh mục) + [KN] (mốc 20%) |
| Tăng ngân sách | **+20–25% mỗi 3–4 ngày**, chờ 48–72h mới tăng tiếp | [KN] |
| Khi nào nhân bản thay vì tăng | Khi cần nhảy **>50%** ngân sách một lúc, hoặc khi frequency cold >3,5 mà CPL vẫn tốt → duplicate camp thắng, đặt ngân sách mới ở mức đích, để bản cũ chạy song song 3–4 ngày rồi tắt bản kém | [KN] |
| Cắt **ad** | Chi ≥ **2× CPL mục tiêu** (≈500k) mà **0 lead** → tắt. Hoặc CTR 3 ngày < 80% trung bình 14 ngày | [KN] |
| Cắt **ad set** | Chi ≥ **3× CPL mục tiêu** (≈750k) mà 0 lead; hoặc sau 50 event mà CPL > 1,5× mục tiêu | [KN] |
| **Không kết luận** | Dưới **30 lead** hoặc dưới 3 ngày — mẫu 3 lead (CPL 86k) là nhiễu, không phải kết quả | [KN] |
| Bid strategy | Bắt đầu **Lowest Cost**. Chỉ chuyển **Cost Cap** khi đã ổn định; đặt cap **cao hơn CPL mục tiêu 10–20%** (≈275–300k) | [KN] |
| Camp tay CPL >600k | Tắt ngay, dồn tiền — đó là nguồn kéo CPL trung bình lên 676k | — |

---

## 8. Chính sách Meta cho TPBS trẻ em (reject = CPL tăng ngay)

**[META] Transparency Center – Health & Wellness:**
- Quảng cáo thực phẩm bổ sung / quản lý cân nặng **phải target 18+**. Vitamin/thực phẩm bổ sung thông thường không bị ràng tuổi **trừ khi** có claim tăng/giảm cân. → Giữ **min age 18** (là hard control), gợi ý 22–45.
- **Cấm**: claim chữa khỏi bệnh không chữa được, **câu nói hạ thấp ngoại hình** ("con còi", "con gầy xấu"), ảnh **before/after** kiểu cân nặng, clickbait hứa hẹn kèm mốc thời gian mà không có disclaimer.
- **Được phép** khi target 18+: minh họa cách dùng, nêu tác động, **nói rõ thời gian để thấy kết quả**.
- **[META] Meta quét cả landing page**: nếu landing claim mạnh hơn ad → disapprove. Đồng bộ câu chữ giữa video, caption và landing.
- **[KN]** Nhiều tài khoản 2026 bị reject vì thiếu disclaimer kiểu "Sản phẩm không phải là thuốc, không có tác dụng thay thế thuốc chữa bệnh" **ngay trong ad copy**, không chỉ trên landing. Thêm câu này vào mọi caption.

---

## 9. Việc tiếp theo nên làm — xếp theo tác động CPL

1. **Gộp ngân sách.** Tắt mọi camp tay CPL >600k. Dồn về **1 camp CBO prospecting, 1 ad set, ≥1,8tr/ngày** (§1). Đây là thay đổi duy nhất có thể tự nó kéo CPL từ 676k xuống vùng 300k, vì hiện tại chưa ad set nào từng thoát learning.
2. **Nâng creative từ 3 lên 8–12 concept khác biệt thật.** Không phải 12 caption — 12 ý tưởng (§4). Đòn bẩy thứ hai vì creative quyết ~56% kết quả.
3. **Upload CA 35k SĐT + dựng LAL 1% từ seed CHẤT** (khách mua ≥2 lần / giá trị cao), không seed cả 35k. Thả CA/LAL vào ô gợi ý của Advantage+, đặt exclusion là control (§3).
4. **Dựng camp retarget 15–20% ngân sách**: VV50%/95% + landing-no-lead 7/30 ngày, tắt Advantage+ ở camp này. CPL warm thường thấp hơn cold 40–60%.
5. **Kéo EMQ event Lead lên ≥7,0**: bổ sung `fn`/`ln`, `ct/st/country`, `client_ip_address`, `client_user_agent`, `fbc/fbp` (không hash). Rẻ, làm 1 lần, ăn dài (§5).
6. **Bắt đầu bắn `LeadQualified` từ CRM qua CAPI ngay hôm nay** — chưa dùng để tối ưu, chỉ để tích lũy. Khi đạt ~50/tuần thì chuyển camp scale sang tối ưu event đó (§5).
7. **Đặt SLA gọi lead <5 phút.** Không tốn ads, nhân hiệu quả 21 lần ở khâu qualify (§6).
8. **Test Instant Form song song landing** trên 1 camp riêng (§6) — nếu CPL-đã-chốt tốt hơn, mở đường dùng Conversion Leads chính chủ (hệ đã vượt ngưỡng 200 lead/tháng).
9. **A/B ô tên bắt buộc vs không bắt buộc** trên landing, đo bằng CPL CRM chứ không đo lead thô.
10. **Áp kỷ luật vận hành §7**: no-touch 7 ngày, +20%/3–4 ngày, cắt ad ở 500k-không-lead. Việc "sờ" camp mỗi ngày đang là nguyên nhân ngầm khiến learning không bao giờ kết thúc.

---

## 10. Thẻ ngưỡng nhanh

```
Ngân sách/ngày/adset ≥ CPL_mục_tiêu × 50 ÷ 7   → 250k ⇒ 1,79tr
No-touch sau khi lên camp                       → 7 ngày
Tăng ngân sách                                  → +20–25% / 3–4 ngày
Cắt ad                                          → chi 500k, 0 lead
Cắt adset                                       → chi 750k, 0 lead
Kết luận camp                                   → ≥30 lead
Frequency cold hành động                        → ≥3,5 (7 ngày)
CTR 3d so 14d hành động                         → −20%
Hook rate mục tiêu                              → ≥25%
Video dọc                                       → Reels 6–15s, Feed 15–30s
Ads/adset                                       → 3–6 (trần Meta 6)
Concept creative/camp                           → 8–12 khác biệt thật
Adset/camp CBO                                  → 1–2 (trần 3–5)
EMQ                                             → sàn 6,0, đích ≥7,0
Retarget share                                  → 15–20% ngân sách
Seed LAL                                        → ≥1.000, lý tưởng 1.000–10.000 khách MUA
Exclude prospecting                             → mua 90–180d + lead 30d
Cost Cap (khi ổn định)                          → 275–300k
Gọi lead                                        → <5 phút
```
