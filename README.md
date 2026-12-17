# Patrick Tech · Quản lý kênh

Ứng dụng web quản lý các kênh Facebook, TikTok, YouTube, Threads và X. Có lịch đăng, kho nội dung, nhật ký và bảng theo dõi tiến độ kiếm tiền. Sáu ô kênh ban đầu theo sơ đồ Patrick Tech, chưa điền tài khoản.

## Mở ứng dụng

- [Vercel](https://patrick-tech-system.vercel.app/)
- [GitHub Pages](https://phupatrick.github.io/patrick-tech-system/)
- Chạy trên máy bằng Node.js rồi mở địa chỉ in ra trong terminal.

```powershell
node serve.mjs
```

Mở **Dữ liệu → Cài ứng dụng** trong trình duyệt hỗ trợ PWA. Những tệp cần để mở ứng dụng ngoại tuyến được lưu sau lần mở trực tuyến đầu tiên.

## Sử dụng

- Mở **Kênh** và chọn **Sửa** để điền thông tin, số liệu và đánh dấu đã đăng nhập trên nền tảng.
- Tạo bài ở **Lịch đăng** hoặc dùng **Rải lịch** ở **Kho nội dung**. Giờ hẹn dùng UTC+7. Bài affiliate cần đúng loại kênh và có nhãn quảng cáo trước khi hẹn giờ.
- Đăng bài trên nền tảng, rồi chọn **Đã đăng** trong lịch để cập nhật nhật ký.
- Mở **Dữ liệu** để xuất hoặc nhập bản sao JSON. Mỗi tên miền và hồ sơ trình duyệt có kho cục bộ riêng. Tệp sao lưu giúp chuyển dữ liệu giữa các bản.

## Triển khai

GitHub Pages xuất bản thư mục `app/` từ nhánh `main` qua GitHub Actions. Vercel dùng cùng thư mục theo `vercel.json`. Mã nguồn công khai chỉ chứa chương trình và các ô kênh trống. Bản này dùng dữ liệu cục bộ, thao tác đăng thủ công và số liệu nhập tay.
