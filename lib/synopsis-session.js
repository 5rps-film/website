import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const sessionCookie = "__Host-5rps-synopsis";
export const localeCookie = "5rps-synopsis-language";
const lifetime = 8 * 60 * 60;
const cookie = (request, name) =>
  (request.headers.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + "="))
    ?.slice(name.length + 1);
const tag = (key, msg) =>
  createHmac("sha256", key).update(msg).digest("base64url");
function equal(a, b) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function accessConfig(version = "V2") {
  try {
    const { key, proofs } = JSON.parse((version === "V1" ? process.env.SYNOPSIS_ACCESS_V1 : process.env.SYNOPSIS_ACCESS_V2) || "{}");
    const bytes = Buffer.from(key, "base64");
    if (
      bytes.length === 32 &&
      Array.isArray(proofs) &&
      proofs.length &&
      proofs.every((v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v))
    )
      return { key: bytes, proofs };
  } catch {}
  return null;
}
export function chosenLanguage(req) {
  const explicit = new URL(req.url).searchParams.get("lang");
  if (explicit === "en" || explicit === "ja") return explicit;
  const saved = cookie(req, localeCookie);
  if (saved === "en" || saved === "ja") return saved;
  const languages = (req.headers.get("accept-language") || "")
    .split(",")
    .map((s, i) => {
      const [code, ...params] = s.trim().toLowerCase().split(";");
      const quality = params
        .map((v) => v.trim())
        .find((v) => v.startsWith("q="));
      return {
        lang: code.split("-")[0],
        q: quality ? Number(quality.slice(2)) : 1,
        i,
      };
    })
    .filter((v) => ["en", "ja"].includes(v.lang) && v.q > 0 && v.q <= 1)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return languages[0]?.lang || "en";
}
export const prefCookie = (lang) =>
  localeCookie +
  "=" +
  lang +
  "; Path=/synopsis; Secure; SameSite=Lax; Max-Age=31536000";
const accountId = (key, proof) => tag(key, "synopsis/account/v1/" + proof);
export function login(config, user, password) {
  if (!user || !password || user.includes(":")) return null;
  const candidate = createHmac("sha256", config.key)
    .update(user + ":" + password)
    .digest("hex");
  let found = null;
  for (const p of config.proofs) if (equal(p, candidate)) found = p;
  if (!found) return null;
  const value = [
    Math.floor(Date.now() / 1000) + lifetime,
    accountId(config.key, found),
    randomBytes(16).toString("hex"),
  ].join(".");
  return (
    sessionCookie +
    "=" +
    value +
    "." +
    tag(config.key, "synopsis/session/v1/" + value) +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
    lifetime
  );
}
export function hasSession(config, req) {
  const token = cookie(req, sessionCookie) || "";
  if (
    !/^\d{10}\.[A-Za-z0-9_-]{43}\.[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)
  )
    return false;
  const [until, id, nonce, sig] = token.split("."),
    now = Math.floor(Date.now() / 1000);
  return (
    Number(until) > now &&
    Number(until) <= now + lifetime &&
    equal(
      sig,
      tag(config.key, "synopsis/session/v1/" + [until, id, nonce].join(".")),
    ) &&
    config.proofs.some((p) => equal(id, accountId(config.key, p)))
  );
}
export const clearSession =
  sessionCookie + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
