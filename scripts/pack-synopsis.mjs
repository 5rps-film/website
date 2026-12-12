import { randomBytes, createCipheriv } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";
// Content releases never replace account verifiers or session signing keys.
const [web, keyPath, ...extra] = process.argv.slice(2);
if (!web || !keyPath || extra.length)
  throw Error("Expected web directory and new content key file only");
const key = randomBytes(32);
writeFileSync(keyPath, key.toString("base64"), { mode: 0o600, flag: "wx" });
let pos=0;const parts=[],index={};
for(const leaf of ["index.html",...readdirSync(join(web,"assets")).sort()]){
 if(leaf!=="index.html"&&!/^[0-9a-f]{64}\.(?:webp|jpg|png)$/.test(leaf))throw Error("Unexpected asset name");
 const input=leaf==="index.html"?brotliCompressSync(readFileSync(join(web,leaf))):readFileSync(join(web,"assets",leaf));
 const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);
 c.setAAD(Buffer.from(leaf));
 const bytes=Buffer.concat([iv,c.update(input),c.final(),c.getAuthTag()]);
 index[leaf]=[pos,bytes.length];pos+=bytes.length;parts.push(bytes);
}
mkdirSync("synopsis-private",{recursive:true});
writeFileSync("synopsis-private/content.pack",Buffer.concat(parts));writeFileSync("synopsis-private/index.json",JSON.stringify(index));
