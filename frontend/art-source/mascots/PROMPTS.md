# Mô tả ảnh cho các dáng mascot mới

Đính kèm `happy.png` làm ảnh tham chiếu nhân vật, dán **phần chung**, rồi thêm **một** dáng bên dưới. Tạo từng ảnh một.

## Phần chung

> Use the attached image as the exact character reference. Same girl, same 3D animated style, same face, same head-to-body proportions, same lighting. Black hair with side-swept bangs and a low side ponytail tied with an orange bow, black rounded-square glasses, cream polo shirt with a small orange apple badge, black pleated skirt, cream leggings, orange and cream sneakers. Full body from head to shoes, standing, centered, nothing cropped. Friendly teacher for young children. Transparent background, clean edges, no outline, no glow, no shadow on the ground, no text. Portrait 1:2, 1120 x 2240 px, about 90 px of empty space above the head and below the shoes.

## Dáng cần vẽ

| Tên file | Dùng khi | Mô tả thêm vào phần chung |
|---|---|---|
| `listening.png` | Bé nghe hoặc nói, cô đang nói | Pose: one hand cupped behind her ear, head tilted slightly toward that hand, body leaning in a little. Eyes open and attentive, soft closed-mouth smile. The other arm relaxed at her side. |
| `thinking.png` | Bé chọn đáp án, điền chữ | Pose: index finger resting on her chin, other arm folded across her waist supporting the elbow. Eyes looking up to one side, curious light smile. Not worried or confused. No question marks or thought bubbles. |
| `point-left.png` | Hướng bé nhìn vào bảng | Pose: arm fully extended toward the LEFT edge of the image, index finger pointing at shoulder height. Body turned slightly left, face still toward the viewer, cheerful smile. The whole hand stays inside the image. |
| `reading.png` | Bé đọc từ hoặc đọc câu | Pose: holding an open light-blue ABC storybook with both hands at chest height, eyes looking down at the page, gentle smile. The book must not cover her mouth or glasses. |

## Vẽ lại khi có dịp

Ba ảnh này đã được sửa viền và kính, nhưng đầu vẫn to hơn so với thân nếu đặt cạnh các ảnh còn lại. Vẽ lại theo cùng phần chung:

| Tên file | Mô tả thêm |
|---|---|
| `sad.png` | Pose: gentle concerned look, eyebrows raised in the middle, small closed mouth, holding a light-blue book at her side. She MUST wear her glasses. |
| `laughing.png` | Pose: laughing happily with eyes closed, one hand on her tummy, holding a light-blue book. |
| `playful_wink_.png` | Pose: playful wink with one eye, one hand on her hip, holding a light-blue ABC book. |

## Kiểm tra trước khi dùng

- Có kính, nơ cam và huy hiệu quả táo; mỗi tay đủ năm ngón.
- Nền trong suốt thật, không phải nền trắng hoặc nền ca-rô.
- Thấy đủ từ tóc đến giày, đầu to bằng trong `happy.png`.
- `point-left` chỉ về phía **trái của ảnh**, vì bảng nằm bên trái mascot trên laptop.

Đặt ảnh vào thư mục này rồi chạy `node scripts/convert-mascots.mjs` từ `frontend/`. Dáng mới còn cần được khai báo trong `src/mascot.js`. Ba ảnh vẽ lại cần bỏ `compact` ở đó, và `sad.png` cần xóa `overlays/sad.png`.
