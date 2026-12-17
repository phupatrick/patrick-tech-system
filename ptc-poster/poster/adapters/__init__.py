from . import facebook_page, threads, tiktok, x, youtube

PLATFORMS = {
    "facebook": facebook_page.publish,
    "threads": threads.publish,
    "youtube": youtube.publish,
    "tiktok": tiktok.publish,
    "x": x.publish,
}
