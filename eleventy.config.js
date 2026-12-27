// EasyLife Web – Eleventy-Konfiguration (normalerweise nicht bearbeiten)
// Ausgabe: _site/<domain>/...  (ein Unterordner je Domain)
import fs from "node:fs";
import zlib from "node:zlib";
import * as yaml from "js-yaml";
import { merge, urlFor } from "./src/_lib/helpers.js";


// Kleines ZIP-Entpacken ohne Zusatzpaket (für game.zip; unterstützt "gespeichert" und "deflate")
function unzipTo(zipFile, dest) {
  const buf = fs.readFileSync(zipFile);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error(zipFile + ": kein gültiges ZIP");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/") || name.includes("..")) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    const out = `${dest}/${name}`;
    fs.mkdirSync(out.slice(0, out.lastIndexOf("/")), { recursive: true });
    fs.writeFileSync(out, method === 8 ? zlib.inflateRawSync(data) : data);
  }
}

export default function (eleventyConfig) {
  // Reste der ersten Version (nicht mehr benutzt)
  eleventyConfig.ignores.add("src/en/**");

  eleventyConfig.addDataExtension("yml,yaml", (contents) => yaml.load(contents));

  // Bilder, CSS, Schriften nach dem Bauen in jede Domain kopieren
  eleventyConfig.on("eleventy.after", () => {
    for (const domain of ["easylifevietnam.com", "einfachasien.com"]) {
      // Touren-Fotos (nur für die englische Aktivitäten-Seite) nur kopieren, wenn eine Seite der Domain sie nutzt
      const used = new Set();
      for (const f of fs.readdirSync(`_site/${domain}`, { recursive: true })) {
        if (String(f).endsWith(".html"))
          for (const m of fs.readFileSync(`_site/${domain}/${f}`, "utf8").matchAll(/\/images\/tours\/[^"')\s]+/g)) used.add("src" + m[0]);
      }
      fs.cpSync("src/images", `_site/${domain}/images`, {
        recursive: true,
        filter: (src) => !src.startsWith("src/images/tours/") || fs.statSync(src).isDirectory() || used.has(src),
      });
      fs.cpSync("src/assets", `_site/${domain}/assets`, { recursive: true });
      // Browser-Spiel unverändert nach /game/: Ordner "game" im Projekt – oder, falls es den nicht gibt, "game.zip" entpacken
      if (fs.existsSync("game")) fs.cpSync("game", `_site/${domain}/game`, { recursive: true });
      else if (fs.existsSync("game.zip")) unzipTo("game.zip", `_site/${domain}/game`);
    }
    fs.cpSync("redirects", "_site", { recursive: true });
  });
  eleventyConfig.addWatchTarget("src/assets/");
  eleventyConfig.addWatchTarget("src/_lib/");

  // Bilder als WebP ausliefern (kleiner = schneller): <img src="/images/x.jpg"> -> x.webp, wenn src/images/x.webp existiert.
  // Die JPG/PNG bleiben für Vorschaubilder (og:image) und Schema erhalten.
  // Bilder als WebP ausliefern (kleiner = schneller): <img src="/images/x.jpg"> -> x.webp, wenn src/images/x.webp existiert.
  // Gibt es kleinere Versionen (tools/make-image-sizes.py -> src/_lib/imgsizes.json), kommt srcset dazu,
  // damit Handys nicht das große Bild laden. Die JPG/PNG bleiben für Vorschaubilder (og:image) und Schema erhalten.
  const imgSizes = fs.existsSync("src/_lib/imgsizes.json") ? JSON.parse(fs.readFileSync("src/_lib/imgsizes.json", "utf8")) : {};
  eleventyConfig.addTransform("webp", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return content.replace(/<img\b[^>]*>/gi, (tag) => {
      const m = tag.match(/\ssrc="(\/images\/[^"]+)\.(jpe?g|png|webp)"/i);
      if (!m || !fs.existsSync(`src${m[1]}.webp`)) return tag;
      const base = m[1];
      let out = tag.replace(m[0], ` src="${base}.webp"`);
      const info = imgSizes[base];
      if (info && info.v.length && !/\ssrcset=/.test(out)) {
        const set = [...info.v.map((w) => `${base}-w${w}.webp ${w}w`), `${base}.webp ${info.w}w`].join(", ");
        out = out.replace(/^<img\b/i, `<img srcset="${set}"` + (/\ssizes=/.test(out) ? "" : ` sizes="(max-width: 760px) 100vw, 50vw"`));
      }
      return out;
    });
  });

  const lang = (ctx) => ctx.lang || "en";

  // Brotkrumen als schema.org-Liste
  eleventyConfig.addFilter("crumbList", function (crumbs) {
    const l = lang(this.ctx);
    const c = this.ctx.texts;
    const home = c[l]?.ui?.nav?.home ?? c.en.ui.nav.home;
    const items = [["home", home], ...(crumbs || [])];
    return items.map(([key, name], i) => ({ "@type": "ListItem", position: i + 1, name, item: urlFor(key, l) }));
  });
  // "villa" | link  -> URL der Seite in der aktuellen Sprache;  "villa" | link("de") -> andere Sprache
  eleventyConfig.addFilter("link", function (key, target) {
    // gibt es die Seite in dieser Sprache nicht, wird auf die englische verlinkt
    return urlFor(key, target || lang(this.ctx), lang(this.ctx)) || urlFor(key, "en", lang(this.ctx)) || "#";
  });
  // absolute URL (canonical, hreflang, schema)
  eleventyConfig.addFilter("abs", (key, l) => urlFor(key, l));

  // Texte der aktuellen Sprache (fehlende Felder -> Englisch)
  eleventyConfig.addFilter("cx", function (file) {
    const c = this.ctx.texts;
    return merge(c.en?.[file] ?? {}, c[lang(this.ctx)]?.[file]);
  });
  // "nav.stay" | t  -> Menü-/Button-Text
  eleventyConfig.addFilter("t", function (p) {
    const c = this.ctx.texts;
    const get = (d) => p.split(".").reduce((o, k) => (o ? o[k] : undefined), d);
    return get(c[lang(this.ctx)]?.ui) ?? get(c.en?.ui) ?? p;
  });
  // 200000 -> "200K"
  eleventyConfig.addFilter("vndShort", (n) => (n >= 1000000 ? n / 1000000 + "M" : n / 1000 + "K"));
  eleventyConfig.addFilter("wa", function (text) {
    return `${this.ctx.site.whatsapp}?text=${encodeURIComponent(text)}`;
  });
  eleventyConfig.addFilter("zipGallery", (srcs, alts) => (srcs || []).map((src, i) => ({ src, alt: (alts || [])[i] || "" })));
  eleventyConfig.addFilter("offerList", (cats, base) => {
    let n = 0; const out = [];
    for (const c of cats || []) for (const i of c.items) out.push({ "@type": "ListItem", position: ++n, name: i.title, url: base + "#" + i.id });
    return out;
  });
  eleventyConfig.addFilter("faqSchema", (faq) => (faq || []).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })));
  // FAQ mit Gruppen -> schema.org (Antwort + Tipp)
  eleventyConfig.addFilter("faqGroupsSchema", (groups) => (groups || []).flatMap((g) => g.items || []).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.tip ? f.a + " " + f.tip : f.a } })));
  eleventyConfig.addFilter("offers", (prices, url, labels) =>
    (prices || []).map((p) => ({ "@type": "Offer", name: labels?.[p.id] ?? p.id, price: p.vnd, priceCurrency: "VND", url, availability: "https://schema.org/InStock" })));
  // Reisetipps, die auf ein Produkt/eine Seite verlinken (Frontmatter "related")
  eleventyConfig.addFilter("relatedTo", (arts, key) => (arts || []).filter((a) => (a.related || []).includes(key)));
  eleventyConfig.addFilter("year", () => new Date().getFullYear());
  eleventyConfig.addFilter("json", (v) => JSON.stringify(v));
  eleventyConfig.addFilter("pluck", (arr, k) => (arr || []).map((x) => x[k]));
  eleventyConfig.addFilter("find", (arr, key, val) => (arr || []).find((x) => x[key] === val));
  eleventyConfig.addFilter("where", (arr, key, val) => (arr || []).filter((x) => x[key] === val));
  // Events, die noch nicht vorbei sind ("until" = erster Tag, an dem sie verschwinden; Vietnam-Zeit)
  eleventyConfig.addFilter("upcoming", (evs) => (evs || []).filter((e) => !e.hidden && new Date(e.until + "T00:00:00+07:00") > new Date()));
  eleventyConfig.addFilter("isoDate", (d) => (d ? new Date(d).toISOString().slice(0, 10) : ""));

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    templateFormats: ["njk", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
