from .base import PublishError


def publish(job, _config, _media_root, _api):
    if job.get("productAnchor"):
        raise PublishError("cần gắn sản phẩm trong app TikTok")
    # TODO: Offer Direct Post only in an audited creator-facing integration
    # with the required preview, privacy controls, and per-post consent.
    raise PublishError(
        "unsupported: TikTok Direct Post cần app hướng tới nhà sáng tạo, audit và quyền video.publish; "
        "app chưa audit chỉ đăng riêng tư. Worker này chưa bật Direct Post."
    )
