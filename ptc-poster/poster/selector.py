from datetime import datetime, timedelta, timezone
import re
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    VN = ZoneInfo("Asia/Ho_Chi_Minh")
except ZoneInfoNotFoundError:
    VN = timezone(timedelta(hours=7), "ICT")

AFF_HOSTS = {
    "shopee": ("shopee.vn", "shope.ee", "shp.ee"),
    "tiktokshop": ("tiktok.com",),
}
AFF_PLATFORMS = {"facebook": "shopee", "threads": "shopee", "tiktok": "tiktokshop"}
AFF_ROLES = {"content_aff", "aff"}
PLATFORMS = {"facebook", "threads", "youtube", "tiktok", "x"}
IDENTIFIER = re.compile(r"[a-zA-Z0-9_-]{1,100}")
SCHEDULE = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}")


def valid_id(value):
    return isinstance(value, str) and bool(IDENTIFIER.fullmatch(value))


def detect_source(url):
    if not isinstance(url, str) or not url.startswith("https://"):
        return None
    if re.search(r"[\\\x00-\x20]", url):
        return None
    try:
        parts = urlsplit(url)
        if parts.username is not None or parts.password is not None:
            return None
        if parts.port not in (None, 443):
            return None
        host = parts.hostname or ""
    except ValueError:
        return None
    for source, domains in AFF_HOSTS.items():
        if any(host == domain or host.endswith("." + domain) for domain in domains):
            return source
    return None


def scheduled_time(job):
    value = job.get("scheduledAt")
    if isinstance(value, str) and SCHEDULE.fullmatch(value):
        try:
            return datetime.fromisoformat(value).replace(tzinfo=VN)
        except ValueError:
            pass
    return None


def skip_reason(job, now):
    if job.get("status") != "scheduled":
        return "chưa duyệt hoặc chưa hẹn giờ"
    when = scheduled_time(job)
    if when is None:
        return "lịch đăng không hợp lệ"
    if when > now:
        return "chưa tới giờ"
    channel = job.get("channel")
    if not isinstance(channel, dict) or not valid_id(job.get("channelId")) or channel.get("id") != job["channelId"]:
        return "kênh không hợp lệ"
    platform = channel.get("platform")
    if not isinstance(platform, str) or platform not in PLATFORMS:
        return "nền tảng không hỗ trợ"
    if channel.get("connected") is not True:
        return "kênh chưa kết nối"
    if job.get("autoPost") is not True or channel.get("autoPost") is not True:
        return "chưa bật tự đăng cho cả bài và kênh"
    if job.get("affLink"):
        role = channel.get("role")
        if not isinstance(role, str) or role not in AFF_ROLES:
            return "vai trò kênh không được đăng AFF"
        if job.get("disclosure") is not True:
            return "thiếu nhãn quảng cáo"
        source = detect_source(job["affLink"])
        if source is None or source != AFF_PLATFORMS.get(platform):
            return "sai nguồn link AFF"
    if platform == "tiktok" and job.get("productAnchor"):
        return "cần gắn sản phẩm trong app TikTok"
    return None
