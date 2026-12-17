# Patrick Tech · Quản lý kênh

Ứng dụng web quản lý các kênh Facebook, TikTok, YouTube, Threads và X. Có lịch đăng, kho nội dung, nhật ký và bảng theo dõi tiến độ kiếm tiền.

## Mở ứng dụng

- [Vercel](https://patrick-tech-system.vercel.app/)
- [GitHub Pages](https://phupatrick.github.io/patrick-tech-system/)
- Chạy trên máy bằng Node.js rồi mở địa chỉ in ra trong terminal.

```powershell
node serve.mjs
```

Mở **Dữ liệu → Cài ứng dụng** trong trình duyệt hỗ trợ PWA. Những tệp cần để mở ứng dụng ngoại tuyến được lưu sau lần mở trực tuyến đầu tiên.

## Sử dụng

- Mở **Kênh → Sửa** để nhập thông tin, số liệu, đối tượng, chủ đề, quốc gia và từ khóa. Danh sách chia nhóm theo nền tảng và lọc theo loại kênh cùng các trường phân loại.
- Mỗi kênh có nút **Đăng nhập** mở trang chính thức của nền tảng trong tab mới. Trình duyệt dùng phiên hiện có. Nếu có nhiều tài khoản, chọn đúng tài khoản trên nền tảng.
- Chọn **Mở dữ liệu trên thiết bị** để xem dữ liệu cục bộ. Nếu chưa có kênh nào, bạn có thể tự thêm kênh hoặc chọn **Thêm 6 kênh mẫu** ở tab **Kênh**. Các kênh mẫu bắt đầu với số liệu trống.
- Trên Vercel, chọn **Đăng nhập → Tạo tài khoản** để dùng Workspace trực tuyến. Chủ workspace có thể mời thành viên bằng liên kết dùng một lần, hiệu lực 7 ngày và cấp quyền **Chỉnh sửa** hoặc **Chỉ xem**. Dữ liệu cục bộ có thể nhập vào workspace mới từ cửa sổ Workspace.
- Tạo bài ở **Lịch đăng** hoặc dùng **Rải lịch** ở **Kho nội dung**. Giờ hẹn dùng UTC+7. Bài affiliate cần đúng loại kênh và có nhãn quảng cáo trước khi hẹn giờ.
- Với bài đã lên lịch, chọn **Mở để đăng**, sao chép nội dung rồi mở trang chính thức của nền tảng. Kiểm tra đúng tài khoản, thêm tệp đính kèm và xác nhận trên nền tảng. Sau khi đăng thành công, chọn **Đã đăng** trong lịch để cập nhật nhật ký.
- Mở **Dữ liệu** để xuất hoặc nhập bản sao JSON. Mỗi tên miền và hồ sơ trình duyệt có kho cục bộ riêng. Tệp sao lưu giúp chuyển dữ liệu giữa các bản.

## Triển khai

GitHub Pages xuất bản thư mục `app/` từ nhánh `main` qua GitHub Actions. Vercel phục vụ cùng giao diện và API Workspace. Workspace dùng PostgreSQL (`DATABASE_URL`, `PTC_AUTH_SECRET`). Đăng nhập Google cần `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` và callback `/api/auth/callback/google`. Cloudflare Turnstile xác minh form email khi đã có cả `TURNSTILE_SITE_KEY` và `TURNSTILE_SECRET_KEY`.

[Worker ptc-poster](ptc-poster/README.md) dùng API chính thức với thông tin cấp quyền riêng cho từng nền tảng. Chế độ mặc định là dry-run. Phiên đăng nhập ở trang nền tảng có thể được trình duyệt giữ lại cho lần đăng thủ công tiếp theo.
