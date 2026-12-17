from .base import PublishError, payload, remote_id, require_config, text

GRAPH = "https://graph.threads.com/v1.0"


def publish(job, config, _media_root, api):
    if job.get("media"):
        raise PublishError("unsupported: adapter Threads hiện hỗ trợ bài chữ và link")
    token = require_config(config, "TOKEN")
    actor = remote_id(require_config(config, "ACTOR_ID"), r"\d{1,30}", write=False)
    message = text(job)
    if len(message) > 500:
        raise PublishError("bài Threads vượt quá 500 ký tự")
    auth = payload(api.request("GET", GRAPH + "/me", token=token, params={"fields": "id"}, safe=True))
    if str(auth.get("id")) != actor:
        raise PublishError("Threads token không khớp ACTOR_ID")
    response = api.request("POST", f"{GRAPH}/{actor}/threads", token=token, data={
        "media_type": "TEXT", "text": message,
    })
    container = remote_id(payload(response, write=True).get("id"), r"\d{1,30}")
    api.pause(30)
    response = api.request("POST", f"{GRAPH}/{actor}/threads_publish", token=token, data={
        "creation_id": container,
    })
    post_id = remote_id(payload(response, write=True).get("id"), r"\d{1,30}")
    try:
        details = payload(api.request("GET", f"{GRAPH}/{post_id}", token=token,
                                      params={"fields": "permalink"}, safe=True))
    except PublishError:
        return ""
    url = details.get("permalink")
    return url if isinstance(url, str) and url.startswith(("https://www.threads.com/", "https://www.threads.net/")) else ""
