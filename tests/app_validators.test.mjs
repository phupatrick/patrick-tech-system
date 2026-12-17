import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Load the actual app validators so the browser and unit tests share one implementation.
const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const source = html.slice(html.indexOf("const AFF_HOSTS ="), html.indexOf("/* END AFF VALIDATORS */"));
const {detectSource, validateAffLink, canAttach} = vm.runInNewContext(
  source + "\n({detectSource, validateAffLink, canAttach});", {URL});

test("HTTPS host matching accepts supported domains and true subdomains only", () => {
  for (const host of ["shopee.vn", "m.shopee.vn", "shope.ee", "shp.ee"]) {
    assert.equal(detectSource("https://" + host + "/test"), "shopee");
  }
  assert.equal(detectSource("https://shop.tiktok.com/item"), "tiktokshop");
  for (const url of ["http://shopee.vn/a", "https://shopee.vn.evil.com", "https://tiktok.com.evil",
    "https://evil.com@shopee.vn/test", "https://shopee.vn:8443/x", "https://evil.com\\.shopee.vn"]) {
    assert.equal(detectSource(url), null, url);
  }
});

test("link source must match the selected provider", () => {
  assert(validateAffLink("https://shopee.vn/p", "shopee"));
  assert(validateAffLink("https://tiktok.com/p", "tiktokshop"));
  assert(!validateAffLink("https://tiktok.com/p", "shopee"));
  assert(!validateAffLink("https://shopee.vn/p", "tiktokshop"));
});

test("platform × role × product source", () => {
  const providers = {facebook: "shopee", threads: "shopee", tiktok: "tiktokshop"};
  for (const platform of ["facebook", "threads", "tiktok", "x", "youtube", "unknown"]) {
    for (const role of ["content", "content_aff", "aff", "business", "support", "unknown"]) {
      for (const [source, url] of [["shopee", "https://shp.ee/p"], ["tiktokshop", "https://tiktok.com/p"]]) {
        assert.equal(canAttach({platform, role}, {source, url}),
          providers[platform] === source && (role === "content_aff" || role === "aff"),
          [platform, role, source].join(" "));
      }
    }
  }
});
