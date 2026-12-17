import {toNodeHandler} from "better-auth/node";
import {authAvailable, getAuth} from "../../server/auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!authAvailable) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({message: "Dịch vụ đăng nhập chưa được cấu hình."}));
    return;
  }
  await toNodeHandler(getAuth())(req, res);
}
