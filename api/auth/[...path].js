import {toNodeHandler} from "better-auth/node";
import {appOrigin, authAvailable, getAuth, turnstileAvailable} from "../../server/auth.js";

const protectedPaths = new Set(["/api/auth/sign-in/email", "/api/auth/sign-up/email"]);

async function verifyTurnstile(req) {
  const token = req.headers["x-captcha-response"];
  if (typeof token !== "string" || !token.length || token.length > 2048) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: new URLSearchParams({secret: process.env.TURNSTILE_SECRET_KEY, response: token}),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true && result.action === "account"
      && result.hostname === new URL(appOrigin).hostname;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!authAvailable) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({message: "Dịch vụ đăng nhập chưa được cấu hình."}));
    return;
  }
  if (turnstileAvailable && req.method === "POST" &&
      protectedPaths.has(new URL(req.url, appOrigin).pathname) && !await verifyTurnstile(req)) {
    res.statusCode = 403;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({message: "Xác minh Cloudflare chưa thành công. Hãy thử lại."}));
    return;
  }
  await toNodeHandler(getAuth())(req, res);
}
