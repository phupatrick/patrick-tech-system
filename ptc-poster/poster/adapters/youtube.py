import re

from .base import PublishError, Unconfirmed, https_upload, payload, remote_id, require_config, text, video

API_URL = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"
CHUNK = 8 * 1024 * 1024


def next_offset(response, size):
    match = re.fullmatch(r"bytes=0-(\d+)", response.headers.get("Range", ""))
    offset = int(match[1]) + 1 if match else 0
    if offset >= size:
        raise Unconfirmed("YouTube chưa xác nhận video sau khi nhận đủ dữ liệu")
    return offset


def upload_bytes(api, url, token, path, mime, size):
    offset = 0
    recoveries = 0
    with path.open("rb") as source:
        while offset < size:
            source.seek(offset)
            chunk = source.read(min(CHUNK, size - offset))
            if not chunk:
                raise Unconfirmed("tệp video đã thay đổi trong khi tải")
            try:
                response = api.request("PUT", url, token=token, allow=(308,), data=chunk, headers={
                    "Content-Type": mime, "Content-Length": str(len(chunk)),
                    "Content-Range": f"bytes {offset}-{offset + len(chunk) - 1}/{size}",
                })
            except Unconfirmed:
                if recoveries >= 2:
                    raise
                api.pause(2 ** recoveries)
                recoveries += 1
                try:
                    response = api.request("PUT", url, token=token, safe=True, allow=(308,), data=b"",
                                           headers={"Content-Length": "0", "Content-Range": f"bytes */{size}"})
                except PublishError:
                    raise Unconfirmed("không xác minh được phiên tải YouTube") from None
            if response.status_code != 308:
                return payload(response, write=True)
            resumed = next_offset(response, size)
            if resumed <= offset:
                if recoveries >= 2:
                    raise Unconfirmed("tải YouTube không tiến triển sau hai lần thử lại")
                recoveries += 1
            offset = resumed
    raise Unconfirmed("YouTube chưa xác nhận video")


def publish(job, config, media_root, api):
    path, mime = video(job, media_root)
    size = path.stat().st_size
    token = require_config(config, "TOKEN")
    actor = remote_id(require_config(config, "ACTOR_ID"), r"UC[a-zA-Z0-9_-]{22}", write=False)
    privacy = require_config(config, "PRIVACY")
    audience = require_config(config, "MADE_FOR_KIDS")
    if privacy not in ("private", "unlisted", "public") or audience not in ("true", "false"):
        raise PublishError("cần cấu hình PRIVACY và MADE_FOR_KIDS hợp lệ")
    if privacy != "private" and config.get("AUDITED") != "true":
        raise PublishError("YouTube chưa xác nhận audit; dự án chưa xác minh chỉ được tải riêng tư")
    info = payload(api.request("GET", API_URL + "/channels", token=token, safe=True,
                               params={"part": "id", "mine": "true"}))
    if [item.get("id") for item in info.get("items", [])] != [actor]:
        raise PublishError("YouTube token không khớp ACTOR_ID")
    start = api.request("POST", UPLOAD, token=token,
                        params={"part": "snippet,status", "uploadType": "resumable"}, headers={
                            "X-Upload-Content-Length": str(size), "X-Upload-Content-Type": mime,
                        }, json={
                            "snippet": {"title": job.get("title"), "description": text(job), "categoryId": "28"},
                            "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": audience == "true"},
                        })
    url = https_upload(start.headers.get("Location"), ("googleapis.com",))
    info = upload_bytes(api, url, token, path, mime, size)
    return "https://www.youtube.com/watch?v=" + remote_id(info.get("id"), r"[a-zA-Z0-9_-]{11}")
