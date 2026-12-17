# ptc-poster

Worker Python 3.12 đọc `inbox/queue.json`, dùng SQLite trong `data/` để giữ trạng thái và ghi `outbox/results.jsonl`. Tất cả giờ hẹn dùng UTC+7. Chế độ mặc định **dry-run**, không khởi tạo client HTTP và không đọc `.env`.

```powershell
cd ptc-poster
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m poster run --once
.\.venv\Scripts\python.exe -m poster run --loop --interval 300
.\.venv\Scripts\python.exe -m poster status
```

Lệnh `run --loop` chạy liên tục trong terminal. Dừng bằng Ctrl+C. Chỉ `run --once --live` hoặc `run --loop --interval 300 --live` mới bật đăng thật. Bản triển khai hiện tại kiểm thử và chạy bằng dry-run.

## Kết nối app và web

1. Mở **Dữ liệu → Worker đăng bài → Chọn thư mục worker**, chọn thư mục `ptc-poster` trong Chrome hoặc Edge trên máy chạy worker. Giữ tab mở để đồng bộ thay đổi và kết quả. Có thể dùng **Xuất queue.json** vào `inbox/` và **Nhập results.jsonl** từ `outbox/` ở trình duyệt khác.
2. Sau khi đọc và duyệt bài, chọn **Đã hẹn giờ**, bật tự đăng trên bài lẫn kênh và chọn **Đưa kênh vào danh sách kiểm thử của worker**. Quyền đăng thật được cấu hình riêng ở phần **Cấu hình quyền**. Tệp video đặt trong `inbox/media/`. Ghi chính xác tên tệp vào bài.
3. Chạy worker ở chế độ mặc định. Dòng `skipped` với lý do `dry-run: đủ điều kiện` chỉ xác nhận bài qua bộ lọc. Nó không đổi trạng thái bài hoặc cộng nhật ký đăng. Kết quả thật xác nhận từ API mới đổi trạng thái thành `posted` và cộng nhật ký một lần.
4. Trước khi dừng gửi bài sang worker khi đang mở tab, chọn **Ngắt đồng bộ và dọn inbox**. Đóng tab giữ lại bản queue đã ghi lần cuối. Dừng worker nếu cần ngừng xử lý bản queue đó.

Worker chọn tối đa một bài mỗi kênh trong một lượt. Một bài đã đăng bị khóa theo ID kể cả khi sửa nội dung. Nếu ghi API không trả kết quả chắc chắn, SQLite giữ trạng thái `review` và chặn kênh cho tới khi có người đối chiếu. Trạng thái `posting` còn sót sau sự cố cũng cần đối chiếu. Giữ nguyên SQLite khi điều tra để còn dấu vết chống đăng trùng. Đọc API an toàn có tối đa hai lần thử lại khi gặp 5xx hoặc lỗi mạng, và YouTube kiểm tra offset trước khi tải tiếp. Các API tạo bài chưa có khóa idempotency chỉ thử lại khi chắc chắn kết nối chưa tới máy chủ.

## Cấu hình quyền

Để chuẩn bị cho lần bật đăng thật sau này, sao chép `.env.example` thành `.env` và điền bằng trình quản lý mật khẩu. Quy ước `PTC_<ID_KÊNH>_TOKEN` và `PTC_<ID_KÊNH>_ACTOR_ID`, chữ hoa và đổi dấu gạch thành gạch dưới. Facebook có `GRAPH_VERSION` tùy chọn. YouTube yêu cầu `PRIVACY`, `MADE_FOR_KIDS` và xác nhận `AUDITED=true` khi dùng chế độ công khai hoặc không công khai có link. Cấu hình ở tài khoản API cần khớp với kênh. Token chỉ được đọc từ `.env`, không đưa vào app, kho GitHub, Vercel, inbox hoặc outbox.

## Chọn nhạc khi đăng TikTok

Trong lịch đăng, **Nhạc TikTok** lưu tên hoặc link âm thanh tham khảo. Khi đăng thủ công, mở **Thêm âm thanh**, chọn bản đang thịnh hành nếu phù hợp và giữ nguyên tiếng gốc của video. Đặt nhạc thêm ở **0%** nếu TikTok vẫn hiển thị tên âm thanh đã chọn trong bản xem trước. Nếu cần giữ nhạc ở mức nghe được, dùng âm lượng rất nhỏ hoặc giữ tiếng gốc. TikTok có tính đến âm thanh trong đề xuất, nhưng không công bố rằng thêm nhạc ở 0% làm tăng lượt xem. [Thêm nhạc](https://developers.tiktok.com/docs/en/content-posting-api-get-started) · [Cách TikTok đề xuất nội dung](https://support.tiktok.com/en/using-tiktok/exploring-videos/how-tiktok-recommends-content)

Với bài AFF hoặc quảng bá, ưu tiên nhạc được phép tại Việt Nam trong [Thư viện nhạc thương mại](https://ads.tiktok.com/business/creativecenter/music/playList/pc/en). Bật nhãn nội dung thương mại và gắn sản phẩm khi có trong TikTok. [Hướng dẫn nhạc thương mại](https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library) · [Nhãn nội dung](https://support.tiktok.com/en/business-and-creator/creator-and-business-accounts/promoting-a-brand-product-or-service)

## Hiện trạng API

Đối chiếu tài liệu chính thức ngày 2026-12-17. Các adapter được kiểm thử bằng HTTP giả lập.

| Nền tảng | Hỗ trợ và điều kiện |
| --- | --- |
| Facebook Page | Bài chữ/link qua `POST /{page-id}/feed`. Cần Page token, quyền tạo bài cho Trang, `pages_manage_posts`, `pages_read_engagement` và `pages_show_list`. Dùng quyền/phê duyệt phù hợp với đối tượng dùng app. Giới hạn tùy app và Page. Hồ sơ cá nhân để thao tác thủ công. [Page Feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/) · [Giới hạn](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/) |
| Threads | Tạo text container qua `/threads`, sau đó `/threads_publish`. Cần quyền `threads_basic`, `threads_content_publish` và cấp quyền cho tài khoản. Tài liệu công bố giới hạn 250 bài trong 24 giờ. [Threads posts](https://developers.facebook.com/documentation/threads/posts) |
| YouTube | `videos.insert` resumable, OAuth với quyền tải video và đọc định danh kênh. Tài liệu hiện ghi 1 đơn vị trong quota Video Uploads riêng, mặc định 100 lượt/ngày và 100 lượt/phút mỗi dự án. Dự án chưa xác minh dùng riêng tư. [videos.insert](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert) · [Resumable uploads](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol) |
| TikTok | Direct Post để stub. API chính thức cần `video.publish`, duyệt app và luồng chọn quyền riêng tư/đồng ý; công cụ chỉ đăng cho tài khoản của nhóm không đáp ứng đối tượng của Direct Post. App chưa audit chỉ đăng riêng tư. Bài có sản phẩm gắn trong video luôn được bỏ qua để gắn trên TikTok. [Content Posting API](https://developers.tiktok.com/docs/en/content-posting-api-overview) · [Hướng dẫn chia sẻ](https://developers.tiktok.com/docs/en/content-sharing-guidelines) |
| X | Bài chữ/link qua `POST /2/tweets` với OAuth người dùng, `tweet.write`, `tweet.read`, `users.read` và quyền hoặc API credit phù hợp. Lỗi quyền ghi được báo unsupported. Quota theo app và gói. [Create or Edit Post](https://docs.x.com/x-api/posts/create-post) |

Link AFF chỉ được dùng với Shopee trên Facebook/Threads và TikTok Shop trên TikTok, ở kênh AFF tương ứng. Bài phải qua bước xác nhận nhãn. Hai adapter chữ của Meta ghi dòng công khai về tiếp thị liên kết trong nội dung. Nếu kênh hoặc chương trình yêu cầu nhãn thương mại riêng mà API đang dùng chưa cung cấp cho loại bài đó, thao tác trên nền tảng.

## Sản phẩm AFF và Claude

App web độc lập cho nhập link, quản lý sản phẩm, cập nhật thông tin thủ công, sao lưu và kết nối worker. Trong Claude Artifact có quyền kho dữ liệu, module dùng collection `products` và hướng dẫn ở tab **Dữ liệu → Agent · Đọc sản phẩm** để Claude lấy các bản ghi chờ đọc. Tính năng soạn bài/kịch bản dùng `claude.use("sample")`; nếu capability chưa được cấp, nút ẩn. Khi lưu từ màn hình xem trước, tất cả bài AFF đều là bản nháp, chưa xác nhận nhãn và tắt tự đăng.
