"""Erzeugt kleinere WebP-Versionen (480/800/1200 px breit) für alle Bilder in src/images
und schreibt src/_lib/imgsizes.json. Danach baut Eleventy automatisch srcset ein.
Aufruf (im Ordner easylife-web):  python tools/make-image-sizes.py"""
import os, json, re
from PIL import Image
ROOT = "src/images"; WIDTHS = (480, 800, 1200); out = {}
for dp, _, files in os.walk(ROOT):
    for f in files:
        if not f.endswith(".webp") or re.search(r"-w\d+\.webp$", f): continue
        base = os.path.join(dp, f)[:-5]
        src = next((base + e for e in (".jpg", ".jpeg", ".png") if os.path.exists(base + e)), base + ".webp")
        im = Image.open(src); w, h = im.size
        if w < 700: continue
        sizes = []
        for tw in WIDTHS:
            if tw >= w: break
            dst = f"{base}-w{tw}.webp"
            if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
                im2 = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB").resize((tw, round(h * tw / w)), Image.LANCZOS)
                im2.save(dst, quality=78, method=6)
            sizes.append(tw)
        out["/" + base[len("src/"):].replace(os.sep, "/")] = {"w": w, "v": sizes}
json.dump(out, open("src/_lib/imgsizes.json", "w"), indent=0, sort_keys=True)
print(len(out), "Bilder")
