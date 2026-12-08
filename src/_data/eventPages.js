// Eine Seite pro Event und Sprache (Daten: events.json, Texte: texts/<sprache>/events.yml)
import fs from "node:fs";
import { liveLanguages } from "../_lib/helpers.js";
export default () => {
  const events = JSON.parse(fs.readFileSync("src/_data/events.json", "utf8"));
  const out = [];
  for (const e of events) if (!e.hidden) for (const L of liveLanguages()) if (e.slug[L.code]) out.push({ key: e.key, L });
  return out;
};
