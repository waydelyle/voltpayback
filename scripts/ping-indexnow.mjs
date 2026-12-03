#!/usr/bin/env node

const HOST = "voltpayback.com";
const KEY = "f2340889e366b85894548aa84175b1bd";
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const ENDPOINT = "https://api.indexnow.org/IndexNow";

async function fetchSitemapUrls() {
  const res = await fetch(SITEMAP_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${SITEMAP_URL}: HTTP ${res.status}`);
  }
  const xml = await res.text();
  const urls = Array.from(
    new Set(
      [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) =>
        m[1].replace(/&amp;/g, "&").trim(),
      ),
    ),
  );
  if (urls.length === 0) {
    throw new Error(`No <loc> URLs found in ${SITEMAP_URL}`);
  }
  return urls;
}

async function main() {
  const cliUrls = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const urlList = cliUrls.length > 0 ? cliUrls : await fetchSitemapUrls();

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: HOST,
      key: KEY,
      keyLocation: KEY_LOCATION,
      urlList,
    }),
  });

  const body = await res.text();
  console.log(
    `[IndexNow] host=${HOST} urls=${urlList.length} status=${res.status}${body ? ` body=${body.trim()}` : ""}`,
  );
  if (res.status !== 200 && res.status !== 202) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`[IndexNow] error for ${HOST}:`, err.message);
  process.exitCode = 1;
});
