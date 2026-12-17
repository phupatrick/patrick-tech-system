from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock
import json

import pytest
import requests

from poster.adapters import facebook_page, threads, tiktok, x, youtube
from poster.adapters.base import API, PublishError, Unconfirmed
from poster.selector import detect_source, skip_reason
from poster.store import Store
from poster.sync import run_once

NOW = datetime(2026, 12, 17, 10, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def disable_network(monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail("Unexpected real HTTP request")
    monkeypatch.setattr(requests.Session, "request", unexpected)


@pytest.fixture
def root(tmp_path):
    for folder in ("inbox/media", "outbox", "data"):
        (tmp_path / folder).mkdir(parents=True)
    return tmp_path


def job(**changes):
    return {
        "id": "job-1", "channelId": "p1", "title": "Bài thử", "body": "Nội dung",
        "status": "scheduled", "autoPost": True, "scheduledAt": "2026-12-17T17:00",
        "channel": {"id": "p1", "platform": "facebook", "kind": "Trang (Page)", "role": "aff",
                    "connected": True, "autoPost": True},
    } | changes


def run(root, jobs, publisher=None, *, live=False):
    (root / "inbox" / "queue.json").write_text(json.dumps(jobs), encoding="utf-8")
    with_store = Store(root)
    try:
        return run_once(root, with_store, live=live, now=NOW, publishers={"facebook": publisher},
                        config_for=lambda _: {})
    finally:
        with_store.close()


def results(root):
    return [json.loads(line) for line in (root / "outbox/results.jsonl").read_text(encoding="utf-8").splitlines()]


def test_selects_vietnam_time():
    assert skip_reason(job(), NOW) is None
    assert skip_reason(job(scheduledAt="2026-12-17T17:01"), NOW) == "chưa tới giờ"
    assert skip_reason(job(scheduledAt="2026-02-30T17:00"), NOW) == "lịch đăng không hợp lệ"


def test_connected_and_strict_approval():
    disconnected = job()
    disconnected["channel"]["connected"] = False
    assert skip_reason(disconnected, NOW) == "kênh chưa kết nối"
    assert skip_reason(job(autoPost="true"), NOW) == "chưa bật tự đăng cho cả bài và kênh"
    assert skip_reason(job(status="draft"), NOW) == "chưa duyệt hoặc chưa hẹn giờ"


def test_affiliate_disclosure_and_role():
    post = job(affLink="https://shopee.vn/item", disclosure=False)
    assert skip_reason(post, NOW) == "thiếu nhãn quảng cáo"
    post["disclosure"] = True
    post["channel"]["role"] = "content"
    assert skip_reason(post, NOW) == "vai trò kênh không được đăng AFF"


@pytest.mark.parametrize("url,expected", [
    ("https://m.shopee.vn/item", "shopee"), ("https://shp.ee/a", "shopee"),
    ("https://shop.tiktok.com/item", "tiktokshop"), ("http://shopee.vn/a", None),
    ("https://shopee.vn.evil.com/a", None), ("https://evil.com@shopee.vn/item", None),
    ("https://evil.com\\.shopee.vn", None),
])
def test_affiliate_url_boundary(url, expected):
    assert detect_source(url) == expected


def test_affiliate_wrong_platform_and_tiktok_product_anchor():
    post = job(affLink="https://shop.tiktok.com/p", disclosure=True, productAnchor=True)
    assert skip_reason(post, NOW) == "sai nguồn link AFF"
    post["channel"]["platform"] = "tiktok"
    assert skip_reason(post, NOW) == "cần gắn sản phẩm trong app TikTok"
    with pytest.raises(PublishError, match="gắn sản phẩm"):
        tiktok.publish(post, {}, None, None)


def test_dry_run_cannot_call_adapter(root):
    adapter = Mock(side_effect=AssertionError("dry-run published"))
    output = run(root, [job(), job(id="job-2")], adapter)
    assert output == {"posted": 0, "failed": 0, "skipped": 2}
    assert ["dry-run: đủ điều kiện", "tối đa một bài mỗi kênh trong lượt"] == [row["error"] for row in results(root)]
    adapter.assert_not_called()


def test_live_mock_does_not_post_twice(root):
    adapter = Mock(return_value="https://www.facebook.com/1/posts/2")
    first = run(root, [job()], adapter, live=True)
    second = run(root, [job()], adapter, live=True)
    assert first["posted"] == 1 and second["skipped"] == 1
    adapter.assert_called_once()
    assert len([row for row in results(root) if row["status"] == "posted"]) == 1


def test_sqlite_claim_is_atomic(root):
    Store(root).close()
    def claim():
        store = Store(root)
        try:
            return store.claim(job(), "revision")
        finally:
            store.close()
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: claim(), range(2))) == [False, True]


def test_ambiguous_publish_requires_review_even_after_edit(root):
    adapter = Mock(side_effect=Unconfirmed("chưa xác định"))
    assert run(root, [job()], adapter, live=True)["failed"] == 1
    assert run(root, [job(body="Đã thay đổi")], adapter, live=True)["skipped"] == 1
    adapter.assert_called_once()


def response(status=200, body=None, headers=None):
    return SimpleNamespace(status_code=status, headers=headers or {}, json=lambda: body or {})


def test_http_4xx_does_not_retry():
    session = Mock()
    session.request.return_value = response(403)
    with pytest.raises(PublishError, match="HTTP 403"):
        API(session, Mock()).request("GET", "https://example.com", safe=True)
    session.request.assert_called_once()


def test_retry_safe_5xx_retries_exactly_twice():
    session = Mock()
    session.request.side_effect = [response(503), response(502), response()]
    pause = Mock()
    API(session, pause).request("GET", "https://example.com", safe=True)
    assert session.request.call_count == 3
    assert [call.args[0] for call in pause.call_args_list] == [1, 2]


def test_ambiguous_post_is_not_retried():
    session = Mock()
    session.request.return_value = response(503)
    with pytest.raises(Unconfirmed):
        API(session, Mock()).request("POST", "https://example.com")
    session.request.assert_called_once()


def test_facebook_page_account_and_post():
    api = Mock()
    api.request.side_effect = [response(body={"id": "1"}), response(body={"id": "1_2"})]
    assert facebook_page.publish(job(), {"ACTOR_ID": "1", "TOKEN": "mock"}, None, api).endswith("/posts/2")
    assert api.request.call_args.args[1] == "https://graph.facebook.com/v27.0/1/feed"


def test_threads_container_then_publish():
    api = Mock()
    api.request.side_effect = [
        response(body={"id": "1"}), response(body={"id": "2"}), response(body={"id": "3"}),
        response(body={"permalink": "https://www.threads.com/@user/post/test"}),
    ]
    assert threads.publish(job(), {"ACTOR_ID": "1", "TOKEN": "mock"}, None, api).endswith("/test")
    assert api.request.call_args_list[2].kwargs["data"] == {"creation_id": "2"}


def test_youtube_resumable_upload_recovers_offset(root):
    file = root / "inbox/media/video.mp4"
    file.write_bytes(b"abc")
    actor = "UC" + "x" * 22
    api = Mock()
    api.request.side_effect = [
        response(body={"items": [{"id": actor}]}),
        response(headers={"Location": "https://www.googleapis.com/upload/resumable"}),
        Unconfirmed("interrupted"), response(308, headers={"Range": "bytes=0-1"}),
        response(201, body={"id": "A23456789_1"}),
    ]
    config = {"ACTOR_ID": actor, "TOKEN": "mock", "PRIVACY": "private", "MADE_FOR_KIDS": "false"}
    assert youtube.publish(job(media="video.mp4"), config, file.parent, api).endswith("A23456789_1")
    assert api.request.call_args.kwargs["data"] == b"c"


def test_x_without_write_access():
    api = Mock()
    api.request.side_effect = [response(body={"data": {"id": "1"}}), PublishError("HTTP 403")]
    with pytest.raises(PublishError, match="unsupported:"):
        x.publish(job(), {"ACTOR_ID": "1", "TOKEN": "mock"}, None, api)
