from .base import PublishError, payload, remote_id, require_config, text

API_URL = "https://api.x.com/2"


def publish(job, config, _media_root, api):
    if job.get("media"):
        raise PublishError("unsupported: adapter X hiện hỗ trợ bài chữ và link")
    token = require_config(config, "TOKEN")
    actor = remote_id(require_config(config, "ACTOR_ID"), r"\d{1,30}", write=False)
    try:
        auth = payload(api.request("GET", API_URL + "/users/me", token=token, safe=True)).get("data") or {}
        if str(auth.get("id")) != actor:
            raise PublishError("X token không khớp ACTOR_ID")
        response = api.request("POST", API_URL + "/tweets", token=token, json={"text": text(job)})
    except PublishError as error:
        if str(error).startswith(("HTTP 401", "HTTP 402", "HTTP 403")):
            raise PublishError("unsupported: X cần quyền ghi tweet.write và quyền/API credit hợp lệ") from None
        raise
    post = payload(response, write=True).get("data") or {}
    return "https://x.com/i/web/status/" + remote_id(post.get("id"), r"\d{1,30}")
