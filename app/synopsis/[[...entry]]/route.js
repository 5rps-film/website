import { createDecipheriv, createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import entries from "../../../synopsis-private/index.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  Vary: "Authorization, Accept-Encoding",
};
let pack;
async function serve(request, { params }) {
  let config, key;
  try {
    config = JSON.parse(process.env.SYNOPSIS_ACCESS_V1 || "{}");
    key = Buffer.from(config.key, "base64");
    if (key.length !== 32 || !Array.isArray(config.proofs) || !config.proofs.length) throw Error();
  } catch {
    return new Response(null, {status:503,headers});
  }
  const basic = /^Basic ([a-z0-9+/]+=*)$/i.exec(request.headers.get("authorization") || "");
  const proof = createHmac("sha256", key).update(Buffer.from(basic?.[1] || "", "base64")).digest();
  const authorized = config.proofs.reduce((ok, hex) => {
    const known = Buffer.from(hex, "hex");
    return (known.length === proof.length && timingSafeEqual(known, proof)) || ok;
  }, false);
  if (!basic || !authorized) return new Response(null, {status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="5RPS synopsis", charset="UTF-8"'}});
  const segments = params.entry || [];
  const html = segments.length === 0;
  const name = html ? "index.html" : segments.length === 2 && segments[0] === "assets" && /^[0-9a-f]{64}\.(?:webp|jpg|png)$/.test(segments[1]) ? segments[1] : null;
  if (!name || !Object.hasOwn(entries, name)) return new Response(null, {status:404,headers});
  const head = {...headers, "Content-Type":html?"text/html; charset=utf-8":name.endsWith(".webp")?"image/webp":name.endsWith(".png")?"image/png":"image/jpeg"};
  // Hashed artwork can be reused by this authenticated browser, never a shared cache.
  if (!html) head["Cache-Control"]="private, max-age=900";
  const br = html && /(?:^|,)\s*br\s*(?:,|$)/i.test(request.headers.get("accept-encoding") || "");
  if (br) head["Content-Encoding"]="br";
  if(request.method === "HEAD") return new Response(null,{headers:head});
  // Literal path lets Next trace this private file into the server function.
  // Only the requested entry is decrypted and sent. Warm invocations reuse the encrypted pack.
  const bytes = pack || (pack = await readFile(path.join(process.cwd(),"synopsis-private/content.pack")));
  const [start,length] = entries[name], sealed = bytes.subarray(start,start+length);
  const dec = createDecipheriv("aes-256-gcm",key,sealed.subarray(0,12));
  dec.setAAD(Buffer.from(name));dec.setAuthTag(sealed.subarray(-16));
  const body = Buffer.concat([dec.update(sealed.subarray(12,-16)),dec.final()]);
  return new Response(html && !br ? brotliDecompressSync(body) : body,{headers:head});
}
export const GET=serve;
export const HEAD=serve;
