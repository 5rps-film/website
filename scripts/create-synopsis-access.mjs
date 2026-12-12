// Run only when provisioning or replacing accounts. This invalidates existing sessions.
import { randomBytes, createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [configPath, ...accounts] = process.argv.slice(2);
if (!configPath || !accounts.length)
  throw Error("Expected a new secret file and account files");
const key = randomBytes(32);
const proofs = accounts.map((file) => {
  const lines = readFileSync(file, "utf8").trimEnd().split(/\r?\n/);
  if (lines.length !== 2 || !lines[0] || !lines[1] || lines[0].includes(":"))
    throw Error("Expected username and password on separate lines");
  return createHmac("sha256", key).update(lines.join(":")).digest("hex");
});
if (new Set(proofs).size !== accounts.length) throw Error("Duplicate account");
writeFileSync(configPath, JSON.stringify({ key: key.toString("base64"), proofs }), {
  mode: 0o600,
  flag: "wx",
});
