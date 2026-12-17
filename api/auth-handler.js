import handler from "../server/auth-http.js";
import {appOrigin} from "../server/auth.js";

export default async function authHandler(req, res) {
  const url = new URL(req.url, appOrigin);
  const path = url.pathname.startsWith("/api/auth/")
    ? url.pathname.slice("/api/auth/".length)
    : url.searchParams.get("ptcAuthPath");
  if (!path || !/^[a-z-]+(?:\/[a-z-]+)?$/.test(path)) {
    res.writeHead(404).end();
    return;
  }
  url.searchParams.delete("ptcAuthPath");
  req.url = "/api/auth/" + path + url.search;
  await handler(req, res);
}
