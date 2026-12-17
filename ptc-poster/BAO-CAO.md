# Báo cáo triển khai · ptc-poster và Sản phẩm AFF
- Hoàn thành worker Python 3.12, SQLite chống đăng trùng và đồng bộ queue.json/results.jsonl từ ứng dụng.
- Dry-run mặc định. Kiểm thử một bài đã duyệt và xác nhận bài vẫn ở lịch, nhật ký đăng không tăng. Không gửi bài thật.
- Facebook Page, Threads, YouTube và X có adapter API chính thức đã kiểm thử với HTTP giả lập. Facebook hồ sơ cá nhân không hỗ trợ; bật thật cần token, quyền và phê duyệt phù hợp.
- TikTok Direct Post để stub theo điều kiện sử dụng của nền tảng. Bài có productAnchor cần gắn sản phẩm trong app TikTok.
- Sản phẩm AFF có lọc link, chỉnh sửa, kho products, hướng dẫn Claude đọc và xem trước bài/kịch bản trước khi lưu nháp. Capability sample được kiểm thử bằng giả lập.
- Kiểm tra đạt 22 pytest, 3 Node test, cú pháp JS và luồng trình duyệt desktop/mobile. [Chi tiết kỹ thuật](README.md).
- Web chạy tại [Vercel](https://patrick-tech-system.vercel.app/) và [GitHub Pages](https://phupatrick.github.io/patrick-tech-system/).
- Gửi app/index.html cho Claude để bật capability sample và cập nhật bản đang chạy.
