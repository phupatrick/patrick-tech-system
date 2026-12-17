"""HTTP handling shared by the official publishing APIs."""

import mimetypes
from pathlib import Path
import re
from time import sleep
from urllib.parse import urlsplit

import requests


class PublishError(Exception):
    """A sanitized display message with no request or response payload."""


class Unconfirmed(PublishError):
    """A write could have succeeded and needs verification before retrying."""


class API:
    def __init__(self, session=None, pause=sleep):
        self.session = session or requests.Session()
        self.session.trust_env = False
        self.pause = pause

    def request(self, method, url, *, token=None, safe=False, allow=(), **options):
        headers = dict(options.pop("headers", {}))
        if token:
            headers["Authorization"] = "Bearer " + token
        for attempt in range(3):
            try:
                response = self.session.request(
                    method, url, headers=headers, allow_redirects=False,
                    timeout=(10, 90), **options
                )
            except requests.ConnectTimeout:
                if attempt == 2:
                    raise PublishError("hết thời gian kết nối") from None
            except requests.RequestException:
                if not safe:
                    raise Unconfirmed("chưa xác định kết quả ghi API; cần đối chiếu bài trên nền tảng") from None
                if attempt == 2:
                    raise PublishError("lỗi mạng sau hai lần thử lại") from None
            else:
                code = response.status_code
                if 200 <= code < 300 or code in allow:
                    return response
                if 500 <= code < 600:
                    if not safe:
                        raise Unconfirmed(f"HTTP {code}; cần đối chiếu bài trên nền tảng")
                    if attempt == 2:
                        raise PublishError(f"HTTP {code} sau hai lần thử lại")
                else:
                    raise PublishError(f"HTTP {code}; kiểm tra quyền, giới hạn và yêu cầu API")
            self.pause(2 ** attempt)
        raise PublishError("không nhận được phản hồi API")


def payload(response, *, write=False):
    try:
        value = response.json()
    except ValueError:
        value = None
    if not isinstance(value, dict):
        error = Unconfirmed if write else PublishError
        raise error("phản hồi API không hợp lệ")
    return value


def remote_id(value, pattern=r"[a-zA-Z0-9_-]{1,150}", *, write=True):
    if not isinstance(value, (str, int)) or not re.fullmatch(pattern, str(value)):
        error = Unconfirmed if write else PublishError
        raise error("API không trả về ID hợp lệ")
    return str(value)


def require_config(config, field):
    value = config.get(field, "").strip()
    if not value:
        raise PublishError("thiếu cấu hình " + field + " cho kênh trong .env")
    return value


def https_upload(url, domains):
    if not isinstance(url, str):
        raise PublishError("API không trả về URL tải lên")
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        trusted = any(host == domain or host.endswith("." + domain) for domain in domains)
        if parts.scheme == "https" and trusted and parts.username is None and parts.port in (None, 443):
            return url
    except ValueError:
        pass
    raise PublishError("URL tải lên nằm ngoài tên miền API đã xác minh")


def text(job, *, links=True):
    body = (job.get("body") or job.get("title") or "").strip()
    sections = [body] if body else []
    if job.get("affLink"):
        if not any(v in body.casefold() for v in ("tiếp thị liên kết", "#quangcao", "#ad ")):
            sections.append("Bài viết có link tiếp thị liên kết.")
    if links:
        for url in dict.fromkeys(filter(None, (job.get("link"), job.get("affLink")))):
            if url not in body:
                sections.append(url)
    return "\n\n".join(sections)


def video(job, root):
    name = job.get("media")
    if not name or not isinstance(name, str) or name in (".", "..") or re.search(r"[/\\:\x00-\x1f]", name):
        raise PublishError("cần tên tệp video trong inbox/media")
    path = (root / name).resolve()
    mime = mimetypes.guess_type(path.name)[0]
    if not path.is_relative_to(root.resolve()) or not path.is_file() or not mime or not mime.startswith("video/"):
        raise PublishError("không tìm thấy tệp video hợp lệ trong inbox/media")
    if path.stat().st_size == 0:
        raise PublishError("tệp video rỗng")
    return path, mime
