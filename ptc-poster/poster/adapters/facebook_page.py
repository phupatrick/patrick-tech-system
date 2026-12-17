import re

from .base import PublishError, payload, remote_id, require_config, text


def publish(job, config, _media_root, api):
    if job["channel"].get("kind") not in ("Trang (Page)", "Page", "page"):
        raise PublishError("unsupported: Facebook chỉ hỗ trợ Trang (Page)")
    if job.get("media"):
        raise PublishError("unsupported: adapter Facebook hiện hỗ trợ bài chữ và link")
    token = require_config(config, "TOKEN")
    actor = remote_id(require_config(config, "ACTOR_ID"), r"\d{1,30}", write=False)
    version = config.get("GRAPH_VERSION") or "v27.0"
    if not re.fullmatch(r"v\d{1,3}\.\d{1,2}", version):
        raise PublishError("phiên bản Graph API không hợp lệ")
    graph = "https://graph.facebook.com/" + version
    auth = payload(api.request("GET", graph + "/me", token=token, params={"fields": "id"}, safe=True))
    if str(auth.get("id")) != actor:
        raise PublishError("Page token không khớp ACTOR_ID")
    body = {"message": text(job)}
    if job.get("affLink") or job.get("link"):
        body["link"] = job.get("affLink") or job["link"]
    response = api.request("POST", f"{graph}/{actor}/feed", token=token, data=body)
    post_id = remote_id(payload(response, write=True).get("id"), r"\d{1,30}(?:_\d{1,30})?")
    return f"https://www.facebook.com/{actor}/posts/{post_id.split('_')[-1]}"
