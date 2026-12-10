import { randomBytes, createCipheriv, createHmac } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";
const [web, configPath, ...accounts] = process.argv.slice(2);
if (!web || !configPath || !accounts.length) throw Error("Expected web directory, new secret file and account files");
const key = randomBytes(32);
const proofs = accounts.map(file => {
 const lines=readFileSync(file,"utf8").trimEnd().split(/\r?\n/);
 if(lines.length!==2||!lines[0]||!lines[1]||lines[0].includes(":"))throw Error("Expected username and password on separate lines");
 return createHmac("sha256",key).update(lines.join(":")).digest("hex");
});
if(new Set(proofs).size!==accounts.length)throw Error("Duplicate account");
writeFileSync(configPath,JSON.stringify({key:key.toString("base64"),proofs}),{mode:0o600,flag:"wx"});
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
