import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { loginPage } from "../../../lib/synopsis-login";
import {
  accessConfig,
  chosenLanguage,
  hasSession,
  login,
  clearSession,
  prefCookie,
} from "../../../lib/synopsis-session";
import entries from "../../../synopsis-private/index.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  Vary: "Cookie, Accept-Language, Accept-Encoding",
};
let pack;
async function serve(request, { params }) {
  const segments = params.entry || [];
  const html = segments.length === 0;
  const lang = chosenLanguage(request);
  const config = accessConfig();
  // Only the pack key rotates when the synopsis is republished.
  const key = Buffer.from(process.env.SYNOPSIS_CONTENT_KEY || "", "base64");
  if (!config || key.length !== 32)
    return new Response(null, { status: 503, headers });
  const loginHeaders = new Headers({
    ...headers,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Language": lang,
  });
  if (new URL(request.url).searchParams.get("lang") === lang)
    loginHeaders.append("Set-Cookie", prefCookie(lang));
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (
      (origin !== new URL(request.url).origin &&
        origin !== "https://www.5rps.jp") ||
      ![null, "same-origin", "none"].includes(
        request.headers.get("sec-fetch-site"),
      )
    )
      return new Response(null, { status: 403, headers });
    if (!html && !(segments.length === 1 && segments[0] === "logout"))
      return new Response(null, { status: 404, headers });
    const out = new Headers(headers);
    out.set("Location", "/synopsis");
    out.append("Set-Cookie", prefCookie(lang));
    if (html) {
      if (
        request.headers.get("content-type")?.split(";")[0] !==
        "application/x-www-form-urlencoded"
      )
        return new Response(null, { status: 415, headers });
      if (Number(request.headers.get("content-length")) > 8192)
        return new Response(null, { status: 413, headers });
      const raw = await request.text();
      if (raw.length > 8192)
        return new Response(null, { status: 413, headers });
      const form = new URLSearchParams(raw),
        session = login(config, form.get("username"), form.get("password"));
      if (!session)
        return new Response(loginPage(lang, true), {
          status: 401,
          headers: loginHeaders,
        });
      out.append("Set-Cookie", session);
    } else out.append("Set-Cookie", clearSession);
    return new Response(null, { status: 303, headers: out });
  }
  const priorConfig = accessConfig("V1");
  if (!hasSession(config, request) && !(priorConfig && hasSession(priorConfig, request))) {
    return html
      ? new Response(request.method === "HEAD" ? null : loginPage(lang), {
          headers: loginHeaders,
        })
      : new Response(null, { status: 401, headers });
  }
  const name = html
    ? "index.html"
    : segments.length === 2 &&
        segments[0] === "assets" &&
        /^[0-9a-f]{64}\.(?:webp|jpg|png)$/.test(segments[1])
      ? segments[1]
      : null;
  if (!name || !Object.hasOwn(entries, name))
    return new Response(null, { status: 404, headers });
  const head = {
    ...headers,
    "Content-Type": html
      ? "text/html; charset=utf-8"
      : name.endsWith(".webp")
        ? "image/webp"
        : name.endsWith(".png")
          ? "image/png"
          : "image/jpeg",
  };
  if (html) {
    head["Content-Language"] = lang;
    if (new URL(request.url).searchParams.get("lang") === lang)
      head["Set-Cookie"] = prefCookie(lang);
  }
  const br =
    html &&
    /(?:^|,)\s*br\s*(?:,|$)/i.test(
      request.headers.get("accept-encoding") || "",
    );
  if (br) head["Content-Encoding"] = "br";
  if (request.method === "HEAD") return new Response(null, { headers: head });
  // Literal path lets Next trace this private file into the server function.
  // Only the requested entry is decrypted and sent. Warm invocations reuse the encrypted pack.
  const bytes =
    pack ||
    (pack = await readFile(
      path.join(process.cwd(), "synopsis-private/content.pack"),
    ));
  const [start, length] = entries[name],
    sealed = bytes.subarray(start, start + length);
  const dec = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
  dec.setAAD(Buffer.from(name));
  dec.setAuthTag(sealed.subarray(-16));
  const body = Buffer.concat([
    dec.update(sealed.subarray(12, -16)),
    dec.final(),
  ]);
  if (!html) return new Response(body, { headers: head });
  const logout =
    '<form class="synopsis-logout" method="post" action="/synopsis/logout"><button class="control"><span lang="ja">ログアウト</span><span lang="en">Sign out</span></button></form>';
  const reader = brotliDecompressSync(body)
    .toString("utf8")
    .replace(
      "changeLanguage(startLanguage);",
      'changeLanguage("' + lang + '");',
    )
    .replace(
      "$('language').onchange=()=>changeLanguage($('language').value);",
      "$('language').onchange=()=>{changeLanguage($('language').value);document.cookie='5rps-synopsis-language='+language+'; Path=/synopsis; Secure; SameSite=Lax; Max-Age=31536000';history.replaceState(null,'','/synopsis')};",
    )
    .replace("</nav>", logout + "</nav>")
    .replace(
      "</head>",
      "<style>.synopsis-logout{margin:0;display:inline-flex}html:lang(en) .synopsis-logout [lang=ja],html:lang(ja) .synopsis-logout [lang=en]{display:none}</style></head>",
    );
  return new Response(
    br
      ? brotliCompressSync(reader, {
          params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
        })
      : reader,
    { headers: head },
  );
}
export const GET = serve;
export const HEAD = serve;

export const POST = serve;
