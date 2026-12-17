from datetime import datetime
import hashlib
import json

from .adapters.base import API, PublishError, Unconfirmed
from .selector import VN, scheduled_time, skip_reason, valid_id


def read_queue(path):
    if not path.is_file():
        return []
    with path.open(encoding="utf-8-sig") as source:
        rows = json.load(source)
    if not isinstance(rows, list):
        raise ValueError("queue.json phải chứa một mảng bài")
    result = []
    seen = set()
    text_fields = ("title", "body", "link", "media", "affLink")
    for job in rows:
        if not isinstance(job, dict) or not valid_id(job.get("id")) or job["id"] in seen:
            raise ValueError("queue.json chứa bài thiếu ID hợp lệ hoặc trùng ID")
        if any(not isinstance(job.get(field, ""), str) for field in text_fields):
            raise ValueError("queue.json chứa trường văn bản không hợp lệ")
        seen.add(job["id"])
        result.append(job)
    return result


def fingerprint(job):
    message = json.dumps(job, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(message).hexdigest()


def outcome(job, status, error="", url="", now=None):
    at = (now or datetime.now(VN)).isoformat(timespec="seconds")
    return {
        "id": job["id"], "status": status, "postUrl": url,
        "postedAt": at if status == "posted" else "", "error": error,
        "agent": "ptc-poster", "at": at,
    }


def run_once(root, store, *, live=False, publishers=None, config_for=None, now=None):
    now = now or datetime.now(VN)
    queue_path = root / "inbox" / "queue.json"
    outbox = root / "outbox" / "results.jsonl"
    jobs = read_queue(queue_path)
    jobs.sort(key=lambda job: scheduled_time(job) or datetime.max.replace(tzinfo=VN))
    channels = set()
    totals = {"posted": 0, "failed": 0, "skipped": 0}
    api = None
    try:
        for job in jobs:
            revision = fingerprint(job)
            why = skip_reason(job, now)
            cid = job.get("channelId")
            if not why and store.already_posted(job["id"]):
                why = "bài đã đăng"
            if not why and cid in channels:
                why = "tối đa một bài mỗi kênh trong lượt"
            if not why:
                channels.add(cid)
                if not live:
                    why = "dry-run: đủ điều kiện"
                elif not store.claim(job, revision):
                    why = "bài hoặc kênh đã được xử lý/đang chờ đối chiếu"
            if why:
                result = outcome(job, "skipped", error=why, now=now)
                store.record(revision, result)
            else:
                try:
                    latest = next((row for row in read_queue(queue_path) if row["id"] == job["id"]), None)
                    if not latest or fingerprint(latest) != revision:
                        raise PublishError("hàng đợi đã thay đổi trước khi gọi API")
                    api = api or API()
                    adapter = publishers[job["channel"]["platform"]]
                    url = adapter(job, config_for(cid), root / "inbox" / "media", api)
                except Unconfirmed as error:
                    result = outcome(job, "failed", error=str(error))
                    store.record(revision, result, "review")
                except PublishError as error:
                    result = outcome(job, "failed", error=str(error))
                    store.record(revision, result, "failed")
                except (OSError, ValueError, TypeError, KeyError):
                    result = outcome(job, "failed", error="lỗi xử lý; cần đối chiếu trước khi thử lại")
                    store.record(revision, result, "review")
                else:
                    result = outcome(job, "posted", url=url)
                    store.record(revision, result, "posted")
            totals[result["status"]] += 1
    finally:
        if api is not None:
            api.session.close()
        store.write_outbox(outbox)
    return totals
