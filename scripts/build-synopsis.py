#!/usr/bin/env python3
"""Build a read-only, image-externalized synopsis from the standalone source."""
import base64, concurrent.futures, hashlib, os, re, subprocess, sys, tempfile
from pathlib import Path

if len(sys.argv) != 3:
    raise SystemExit('Usage: python3 build-synopsis.py input.html outputdir')
source, dest = Path(sys.argv[1]), Path(sys.argv[2])
html = source.read_text(encoding='utf-8')
assets = dest / 'assets'
assets.mkdir(parents=True, exist_ok=True)
pattern = re.compile(r'data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)')
matches = list(pattern.finditer(html))
if not matches:
    raise SystemExit('No embedded raster images found')
unique = {(m.group(1), m.group(2)) for m in matches}
def convert(item):
    kind, encoded = item
    original = base64.b64decode(encoded, validate=True)
    with tempfile.TemporaryDirectory() as temp:
        inp = Path(temp) / ('input.' + ('jpg' if kind == 'jpeg' else kind))
        out = Path(temp) / 'output.webp'
        inp.write_bytes(original)
        subprocess.run(['magick', str(inp), '-auto-orient', '-resize', '1600x1600>', '-strip', '-quality', '82', str(out)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        optimized = out.read_bytes()
        if len(optimized) < len(original):
            data, ext = optimized, 'webp'
        else:
            data, ext = original, {'jpeg': 'jpg'}.get(kind, kind)
    name = hashlib.sha256(data).hexdigest() + '.' + ext
    (assets / name).write_bytes(data)
    return item, '/synopsis/assets/' + name
with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
    replacements = dict(pool.map(convert, unique))
html = pattern.sub(lambda m: replacements[(m.group(1), m.group(2))], html)
# Remove the complete editor and its loopback/local-draft machinery, preserving reader initialization.
start = html.index('// Inline story editor: source remains the single canonical data model.')
end = html.index('</script>', start)
html = html[:start] + html[end:]
html = re.sub(r"const localKey=document\.querySelector\('meta\[name=\"plot-local-editor\"\]'\)\?\.content\|\|'';\s*document\.querySelector\('meta\[name=\"plot-local-editor\"\]'\)\?\.remove\(\);\s*const editorOriginalHTML=.*?;\n", '', html, count=1)
old="const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};"
new="const make=(tag,cls,text)=>{const e=document.createElement(tag);if(tag==='img'){e.loading='lazy';e.decoding='async'}if(cls)e.className=cls;if(text)e.textContent=text;return e};"
if html.count(old) != 1: raise SystemExit('Reader image factory changed; update builder')
html=html.replace(old,new)
# Built-in reader images are hidden on home; defer their fetch until the panel becomes visible.
html=re.sub(r'<img (id="(?:mid-image|hero-img|pv-img|cut-art|large-img)"[^>]*)>', r'<img loading="lazy" decoding="async" \1>', html)
# Home's pitch artwork is immediately visible and should load without lazy delays.
html=html.replace("card.dataset.pitchChoice=option.route;img.src=option.art;", "card.dataset.pitchChoice=option.route;img.loading='eager';img.src=option.art;")
html=html.replace('if(!editing)leaveActCut(false)', 'leaveActCut(false)')
(dest / 'index.html').write_text(html, encoding='utf-8')
print(f'{len(matches)} raster references, {len(unique)} unique inputs; HTML {(dest / "index.html").stat().st_size:,} bytes; assets {sum(p.stat().st_size for p in assets.iterdir() if p.is_file()):,} bytes')
