// Draws every profile card twice (light and dark) into profile/cards/ and writes README.md.
// Edit profile/config.json, not this file, to change what the cards say.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import sharp from "sharp";
import * as icons from "simple-icons";
import subsetFont from "subset-font";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const config = JSON.parse(await readFile(join(here, "config.json"), "utf8"));
const cardsDir = join(here, "cards");
await mkdir(cardsDir, { recursive: true });

// ---------- data ----------

const dataFile = join(here, "data", "github.json");
const real = existsSync(dataFile) ? JSON.parse(await readFile(dataFile, "utf8")) : null;
const data = real ?? sampleData();
const isSample = !real;
if (isSample) console.log("No profile/data/github.json, so the cards use sample data and say so.");

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleData() {
  const rand = rng(7);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const days = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const r = rand();
    const count = r < 0.45 ? 0 : Math.floor(rand() * rand() * 14) + 1;
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  for (let i = 0; i < 16; i++) if (days[days.length - 60 + i].count === 0) days[days.length - 60 + i].count = 3;
  return {
    stats: { commits: 420, pullRequests: 36, issues: 12, stars: 9, repos: 15, followers: 20 },
    languages: { TypeScript: 520000, Python: 260000, JavaScript: 120000, "Jupyter Notebook": 60000, CSS: 30000, HTML: 10000 },
    calendar: { total: days.reduce((s, d) => s + d.count, 0), days },
  };
}

// ---------- helpers ----------

const MODES = ["light", "dark"];
const T = 12; // seconds per build, hold, clear loop

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r1 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => n.toLocaleString("en-US");

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
}
// n evenly spaced colours along a list of colours
function ramp(stops, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(t), stops.length - 2);
    const f = t - k;
    const a = hexToRgb(stops[k]);
    const b = hexToRgb(stops[k + 1]);
    out.push(rgbToHex(a.map((v, j) => v + (b[j] - v) * f)));
  }
  return out;
}

function theme(mode) {
  const c = config.colors[mode];
  const sq = c.squares;
  return {
    ...c,
    sq,
    // 7 shades of the accent, from faint to strong against this background
    shades: ramp(sq.slice(1), 7),
    accent: sq[3],
    strong: mode === "light" ? sq[4] : sq[4],
    glow: mode === "light" ? "#FFFFFF" : "#FFE3E0",
  };
}

// Animation classes. Each element gets its own start time inside the loop, and every
// element clears together at the end, so the card is finished for most of the loop.
function animator() {
  const frames = new Map();
  const hidden = {
    pop: "opacity:0;transform:scale(.25)",
    fade: "opacity:0",
    drop: "opacity:0;transform:translateY(-46px)",
    flip: "opacity:0;transform:scaleX(0)",
    rise: "opacity:0;transform:translateY(10px)",
  };
  const shown = {
    pop: "opacity:1;transform:none",
    fade: "opacity:1",
    drop: "opacity:1;transform:none",
    flip: "opacity:1;transform:none",
    rise: "opacity:1;transform:none",
  };
  const pct = (sec) => Math.max(0, Math.min(100, Math.round((sec / T) * 1000) / 10));
  return {
    // kind: pop | fade | drop | flip | rise. start and dur in seconds.
    in(kind, start, dur = 0.4, clear = 0.91) {
      const s = pct(start);
      const e = Math.min(pct(start + dur), clear * 100 - 1);
      const c = clear * 100;
      const key = `${kind}-${s}-${e}-${c}`;
      if (!frames.has(key)) {
        const name = `k${frames.size}`;
        frames.set(key, {
          name,
          css: `@keyframes ${name}{0%,${s}%{${hidden[kind]}}${e}%,${c}%{${shown[kind]}}${Math.min(c + 4, 100)}%,100%{${hidden[kind]}}}`,
        });
      }
      const name = frames.get(key).name;
      return `a ${name}`;
    },
    custom(name, body) {
      frames.set(name, { name, css: `@keyframes ${name}{${body}}` });
      return `a ${name}`;
    },
    css() {
      return [...frames.values()].map((f) => `${f.css}.${f.name}{animation-name:${f.name}}`).join("");
    },
  };
}

const fontFiles = {
  400: require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2"),
  700: require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2"),
};
const fontBuffers = {};
for (const [w, f] of Object.entries(fontFiles)) fontBuffers[w] = await readFile(f);

async function fontCss(markup) {
  const texts = [...markup.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
  );
  const chars = [...new Set(texts.join("") + " ")].join("");
  let css = "";
  for (const w of [400, 700]) {
    const sub = await subsetFont(fontBuffers[w], chars, { targetFormat: "woff2" });
    css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString("base64")}) format("woff2")}`;
  }
  return css;
}

async function svg({ w, h, t, body, anim, title, extraCss = "" }) {
  const base =
    `text{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,monospace;fill:${t.text}}` +
    `.m{fill:${t.muted}}.b{font-weight:700}` +
    `.a{animation-duration:${T}s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);transform-box:fill-box;transform-origin:center}` +
    extraCss +
    anim.css() +
    `@media (prefers-reduced-motion:reduce){.a{animation:none!important}}`;
  const inner = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>${body}`;
  const fonts = await fontCss(inner);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><style>${fonts}${base}</style>${inner}</svg>`;
}

function sampleTag(t, x, y, anchor = "end") {
  return isSample ? `<text data-sample="1" x="${x}" y="${y}" font-size="13" text-anchor="${anchor}" class="m">Sample data</text>` : "";
}

function prompt(t, x, y, cmd, size = 18) {
  return `<text x="${x}" y="${y}" font-size="${size}"><tspan fill="${t.accent}" class="b">$</tspan> ${esc(cmd)}</text>`;
}

function iconPath(name) {
  const key = "si" + name.charAt(0).toUpperCase() + name.slice(1);
  return icons[key]?.path ?? null;
}

// Simple line icons for anything simple-icons does not have. 24x24 box.
const lineIcons = {
  globe: `<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 12h19M12 2.5c3 3.2 3 15.8 0 19M12 2.5c-3 3.2-3 15.8 0 19" fill="none" stroke="currentColor" stroke-width="2"/>`,
  mail: `<rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 6.5 12 13l8.5-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
  linkedin: `<rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 10.5v6.5M7.5 7.2v.1M11.5 17v-6.5M11.5 13.2c0-1.6 1.1-2.8 2.6-2.8s2.4 1 2.4 2.8V17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  repo: `<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9h18M9 9v12" fill="none" stroke="currentColor" stroke-width="2"/>`,
};

function icon(name, x, y, size, color) {
  const p = lineIcons[name] ? null : iconPath(name);
  const s = size / 24;
  if (p) return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${p}" fill="${color}"/></g>`;
  return `<g transform="translate(${x} ${y}) scale(${s})" color="${color}">${lineIcons[name] ?? lineIcons.repo}</g>`;
}

const hash7 = (s) => createHash("sha1").update(s).digest("hex").slice(0, 7);

// ---------- 5x7 pixel font ----------

const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

// ---------- cards ----------

const cards = {};

// 1. Header
const crop = config.photo.crop;
const GRID = config.photo.grid ?? 40; // squares across the photo
const HALF = GRID / 2;
const photoRaw = await sharp(join(here, config.photo.file))
  .extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size })
  .resize(GRID, GRID, { kernel: "lanczos3" })
  .ensureAlpha()
  .raw()
  .toBuffer();
const px = [];
for (let i = 0; i < GRID * GRID; i++) {
  const [r, g, b, a] = photoRaw.subarray(i * 4, i * 4 + 4);
  px.push(a < 140 ? null : 0.2126 * r + 0.7152 * g + 0.0722 * b);
}
const inPhoto = (i) => config.photo.shape !== "circle" || Math.hypot((i % GRID) + 0.5 - HALF, Math.floor(i / GRID) + 0.5 - HALF) <= HALF;
const lums = px.filter((v, i) => v !== null && inPhoto(i)).sort((a, b) => a - b);
// Shade of each square: half its rank in the whole photo, half its rank among its
// neighbours, so a face in shadow still shows its features next to a bright shirt.
const rankIn = (list, v) => {
  let below = 0;
  for (const x of list) if (x < v) below++;
  return list.length > 1 ? below / (list.length - 1) : 0.5;
};
const levels = px.map((v, i) => {
  if (v === null || !inPhoto(i)) return null;
  const r = Math.floor(i / GRID), c = i % GRID;
  const k = Math.round(GRID / 8);
  const near = [];
  for (let dr = -k; dr <= k; dr++)
    for (let dc = -k; dc <= k; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= GRID || cc >= GRID) continue;
      const n = px[rr * GRID + cc];
      if (n !== null) near.push(n);
    }
  const t = 0.5 * rankIn(lums, v) + 0.5 * rankIn(near, v);
  return Math.min(6, Math.floor(t * 7)); // 0 dark .. 6 bright
});

cards.header = async (mode) => {
  const t = theme(mode);
  const an = animator();
  let body = "";
  // photo
  const cell = 360 / GRID, sq = r1(cell * 0.84), rx = r1(cell * 0.18), ox = 44, oy = 30;
  const circle = config.photo.shape === "circle";
  if (circle) body += `<circle cx="${r1(ox + HALF * cell - (cell - sq) / 2)}" cy="${r1(oy + HALF * cell - (cell - sq) / 2)}" r="${r1(HALF * cell + 6)}" fill="none" stroke="${t.border}" stroke-width="2"/>`;
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (circle && Math.hypot(c + 0.5 - HALF, r + 0.5 - HALF) > HALF) continue;
      const v = px[r * GRID + c];
      const x = r1(ox + c * cell), y = r1(oy + r * cell);
      if (v === null) {
        body += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="${rx}" fill="${t.sq[0]}"/>`;
        continue;
      }
      const l = levels[r * GRID + c];
      const fill = mode === "light" ? t.shades[6 - l] : t.shades[l];
      body += `<rect class="${an.in("pop", 0.15 + ((r + c) / (2 * GRID - 2)) * 1.5, 0.35)}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="${rx}" fill="${fill}"/>`;
    }
  }
  // name
  const letters = config.headerName.toUpperCase().slice(0, 8).split("");
  const nameCols = letters.length * 6 - 1;
  const cols = nameCols + 4, rows = 11;
  const nx = 440, ny = 44, ncell = Math.min(15.6, 800 / cols), nsq = ncell * 0.8;
  const on = new Set();
  letters.forEach((ch, li) => {
    const g = FONT[ch] ?? FONT[" "];
    g.forEach((row, ry) => [...row].forEach((bit, rx) => bit === "1" && on.add(`${2 + li * 6 + rx},${2 + ry}`)));
  });
  const rand = rng(11);
  let base = "", noise = "", lit = "", clip = "";
  const noiseFrames = (s, e) =>
    `0%,${s}%{opacity:0}${s + 2}%,${e}%{opacity:1}${e + 3}%,100%{opacity:0}`;
  for (let c = 0; c < cols; c++) {
    const ns = Math.round(((0.1 + c * 0.02) / T) * 1000) / 10;
    const ne = Math.round(((2.0 + c * 0.035) / T) * 1000) / 10;
    const noiseCls = an.custom(`n${c}`, noiseFrames(ns, ne));
    for (let r = 0; r < rows; r++) {
      const x = r1(nx + c * ncell), y = r1(ny + r * ncell), wq = r1(nsq);
      base += `<rect x="${x}" y="${y}" width="${wq}" height="${wq}" rx="2" fill="${t.sq[0]}"/>`;
      const v = rand();
      if (v > 0.45) {
        const shade = t.sq[1 + Math.floor(rand() * 4)];
        noise += `<rect class="${noiseCls}" x="${x}" y="${y}" width="${wq}" height="${wq}" rx="2" fill="${shade}" style="opacity:0"/>`;
      }
      if (on.has(`${c},${r}`)) {
        const fill = rand() < 0.7 ? t.sq[3] : t.sq[4];
        lit += `<rect class="${an.in("pop", 2.3 + c * 0.04, 0.3)}" x="${x}" y="${y}" width="${wq}" height="${wq}" rx="2" fill="${fill}"/>`;
        clip += `<rect x="${x}" y="${y}" width="${wq}" height="${wq}" rx="2"/>`;
      }
    }
  }
  const nw = cols * ncell;
  const sweepCls = an.custom(
    "sweep",
    `0%,${Math.round((3.6 / T) * 100)}%{opacity:0;transform:translateX(0)}${Math.round((3.8 / T) * 100)}%{opacity:1}${Math.round((5.4 / T) * 100)}%{opacity:1;transform:translateX(${r1(nw + 160)}px)}${Math.round((5.6 / T) * 100)}%,100%{opacity:0;transform:translateX(${r1(nw + 160)}px)}`,
  );
  const sweep =
    `<defs><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="${t.glow}" stop-opacity="0"/><stop offset=".5" stop-color="${t.glow}" stop-opacity=".75"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></linearGradient><clipPath id="nameclip">${clip}</clipPath></defs>` +
    `<g clip-path="url(#nameclip)"><rect class="${sweepCls}" x="${nx - 160}" y="${ny}" width="140" height="${rows * ncell}" fill="url(#sw)" style="opacity:0;transform-box:view-box;transform-origin:0 0"/></g>`;
  body += base + noise + lit + sweep;
  const ty = ny + rows * ncell + 46;
  body += `<g class="${an.in("rise", 3.0, 0.5)}"><text x="${nx}" y="${ty}" font-size="30" class="b">${esc(config.role)}</text></g>`;
  body += `<g class="${an.in("rise", 3.2, 0.5)}"><text x="${nx}" y="${ty + 40}" font-size="20" class="m">${esc(config.subtitle)}</text></g>`;
  body += `<g class="${an.in("rise", 3.4, 0.5)}"><rect x="${nx}" y="${ty + 64}" width="14" height="14" rx="3" fill="${t.accent}"/><text x="${nx + 26}" y="${ty + 77}" font-size="18" class="m">${esc(config.location)}</text></g>`;
  return svg({ w: 1280, h: 420, t, body, anim: an, title: `${config.fullName}: ${config.role}. ${config.location}` });
};

// 2. About
cards.about = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const items = config.about;
  const top = 108, gap = 52;
  const h = top + (items.length - 1) * gap + 52;
  let body = "";
  body += `<rect x="1" y="1" width="1278" height="56" rx="18" fill="${t.sq[0]}"/><rect x="1" y="40" width="1278" height="17" fill="${t.sq[0]}"/><line x1="1" y1="57" x2="1279" y2="57" stroke="${t.border}" stroke-width="2"/>`;
  [t.sq[2], t.sq[3], t.sq[4]].forEach((c, i) => (body += `<rect x="${28 + i * 24}" y="21" width="14" height="14" rx="3" fill="${c}"/>`));
  body += `<text x="118" y="34" font-size="16" class="m">${esc(config.username.toLowerCase())}@github: ~ $ git log --graph --oneline</text>`;
  const x = 56;
  const y0 = top - 6, y1 = top + (items.length - 1) * gap - 6;
  const L = y1 - y0;
  const lineCls = an.custom(
    "branch",
    `0%,${Math.round((0.3 / T) * 100)}%{stroke-dashoffset:${L}}${Math.round(((0.3 + items.length * 0.35) / T) * 100)}%,91%{stroke-dashoffset:0}95%,100%{stroke-dashoffset:${L}}`,
  );
  body += `<line class="${lineCls}" x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="${t.accent}" stroke-width="3" stroke-dasharray="${L}" style="transform-box:view-box"/>`;
  items.forEach((it, i) => {
    const y = top + i * gap;
    const s = 0.35 + i * 0.35;
    body += `<rect class="${an.in("pop", s, 0.3)}" x="${x - 8}" y="${y - 14}" width="16" height="16" rx="3" fill="${i === 0 ? t.strong : t.accent}"/>`;
    const head = i === 0 ? ` <tspan fill="${t.accent}" class="b">(HEAD -&gt; main)</tspan>` : "";
    body += `<g class="${an.in("rise", s + 0.05, 0.4)}"><text x="${x + 32}" y="${y}" font-size="18"><tspan fill="${t.accent}">${hash7(it.message)}</tspan>${head} ${esc(it.message)}</text><text x="1240" y="${y}" font-size="16" text-anchor="end" class="m">${esc(it.date)}</text></g>`;
  });
  return svg({ w: 1280, h, t, body, anim: an, title: "About: " + items.map((i) => `${i.message} (${i.date})`).join("; ") });
};

// 3. Stack
cards.stack = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const items = config.stack.slice(0, 16);
  const perRow = 8, tw = 137, th = 118, g = 14;
  const rowsN = Math.ceil(items.length / perRow);
  const x0 = (1280 - (perRow * tw + (perRow - 1) * g)) / 2, y0 = 76;
  const h = y0 + rowsN * th + (rowsN - 1) * g + 36;
  let body = prompt(t, 40, 46, "ls ~/stack");
  items.forEach((it, i) => {
    const c = i % perRow, r = Math.floor(i / perRow);
    const x = x0 + c * (tw + g), y = y0 + r * (th + g);
    const fs = it.name.length > 11 ? 13 : 15;
    body += `<g class="${an.in("flip", 0.3 + i * 0.12, 0.45)}"><rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="12" fill="${t.sq[0]}" stroke="${t.border}" stroke-width="1.5"/>${icon(it.icon, x + tw / 2 - 20, y + 22, 40, t.text)}<text x="${x + tw / 2}" y="${y + 94}" font-size="${fs}" text-anchor="middle">${esc(it.name)}</text></g>`;
  });
  return svg({ w: 1280, h, t, body, anim: an, title: "Stack: " + items.map((i) => i.name).join(", ") });
};

// 4. Stats
cards.stats = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const s = data.stats;
  const towers = [
    ["commits", s.commits],
    ["PRs", s.pullRequests],
    ["issues", s.issues],
    ["stars", s.stars],
    ["repos", s.repos],
  ];
  const maxV = Math.max(...towers.map((x) => x[1]), 1);
  const baseY = 300, bw = 54, bh = 14, bg = 4, colW = 110, x0 = 40;
  let body = prompt(t, 32, 46, "git stats") + `<text x="32" y="72" font-size="13" class="m">commits: last year · the rest: all time</text>` + sampleTag(t, 598, 46);
  towers.forEach(([label, v], ti) => {
    const blocks = v <= 0 ? 0 : Math.max(1, Math.round((10 * Math.log(v + 1)) / Math.log(maxV + 1)));
    const cx = x0 + ti * colW + colW / 2;
    for (let k = 0; k < blocks; k++) {
      const y = baseY - (k + 1) * (bh + bg);
      const fill = t.sq[1 + Math.min(3, Math.floor((k / 10) * 4))];
      body += `<rect class="${an.in("drop", 0.3 + ti * 0.22 + k * 0.07, 0.35)}" x="${cx - bw / 2}" y="${y}" width="${bw}" height="${bh}" rx="3" fill="${fill}"/>`;
    }
    const topY = baseY - blocks * (bh + bg) - 12;
    body += `<g class="${an.in("rise", 0.5 + ti * 0.22 + blocks * 0.07, 0.4)}"><text x="${cx}" y="${topY}" font-size="22" text-anchor="middle" class="b">${fmt(v)}</text></g>`;
    body += `<text x="${cx}" y="${baseY + 30}" font-size="15" text-anchor="middle" class="m">${label}</text>`;
  });
  body += `<line x1="40" y1="${baseY + 6}" x2="590" y2="${baseY + 6}" stroke="${t.border}" stroke-width="2"/>`;
  return svg({ w: 630, h: 360, t, body, anim: an, title: `GitHub stats${isSample ? " (sample data)" : ""}: ${towers.map(([l, v]) => `${v} ${l}`).join(", ")}` });
};

// 5. Languages
function languageShares() {
  const exclude = new Set(config.languages?.exclude ?? []);
  const entries = Object.entries(data.languages).filter(([n]) => !exclude.has(n)).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, e) => s + e[1], 0) || 1;
  const topN = config.languages?.top ?? 5;
  const list = entries.slice(0, topN).map(([n, v]) => ({ name: n, v }));
  const rest = entries.slice(topN).reduce((s, e) => s + e[1], 0);
  if (rest > 0) list.push({ name: "Other", v: rest });
  // largest remainder so the squares add up to exactly 100
  const raw = list.map((l) => (l.v / total) * 100);
  const floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - floor[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { floor[i]++; left--; } });
  return list.map((l, i) => ({ ...l, pct: floor[i] })).filter((l) => l.pct > 0);
}

cards.languages = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const langs = languageShares();
  const palette = [t.shades[3], t.shades[6], t.shades[1], t.shades[5], t.shades[2], t.shades[0], t.shades[4]];
  const colors = langs.map((l, i) => (l.name === "Other" ? (mode === "light" ? "#D9C2BB" : "#3A2426") : palette[i]));
  const cells = langs.flatMap((l, i) => Array(l.pct).fill(i));
  const cell = 24, sq = 20, gx = 32, gy = 82;
  let body = prompt(t, 32, 46, "git languages") + sampleTag(t, 598, 46);
  for (let k = 0; k < 100; k++) {
    const r = Math.floor(k / 10), c = k % 10;
    const x = gx + c * cell, y = gy + r * cell;
    body += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${t.sq[0]}"/>`;
    if (cells[k] !== undefined) body += `<rect class="${an.in("pop", 0.3 + k * 0.025, 0.3)}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${colors[cells[k]]}"/>`;
  }
  langs.forEach((l, i) => {
    const y = 104 + i * 36;
    const name = l.name.length > 16 ? l.name.slice(0, 15) + "…" : l.name;
    body += `<g class="${an.in("rise", 0.4 + i * 0.25, 0.4)}"><rect x="300" y="${y - 14}" width="16" height="16" rx="3" fill="${colors[i]}"/><text x="328" y="${y}" font-size="16">${esc(name)}</text><text x="598" y="${y}" font-size="16" text-anchor="end" class="m">${l.pct}%</text></g>`;
  });
  body += `<text x="300" y="330" font-size="13" class="m">1 square = 1% of my code</text>`;
  return svg({ w: 630, h: 360, t, body, anim: an, title: `Languages${isSample ? " (sample data)" : ""}: ${langs.map((l) => `${l.name} ${l.pct}%`).join(", ")}` });
};

// 6. Streak
function streaks(days) {
  let longest = { len: 0, start: -1, end: -1 };
  let run = 0;
  days.forEach((d, i) => {
    run = d.count > 0 ? run + 1 : 0;
    if (run > longest.len) longest = { len: run, start: i - run + 1, end: i };
  });
  let end = days.length - 1;
  if (days[end]?.count === 0) end--;
  let start = end;
  while (start >= 0 && days[start].count > 0) start--;
  const current = { len: end - start, start: start + 1, end };
  return { longest, current };
}

const fmtDay = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fmtDayY = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

cards.streak = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const days = data.calendar.days;
  const { longest, current } = streaks(days);
  const nonzero = days.map((d) => d.count).filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => nonzero[Math.floor(p * (nonzero.length - 1))] ?? 1;
  const qs = [q(0.25), q(0.5), q(0.75)];
  const lvl = (c) => (c === 0 ? 0 : 1 + qs.filter((v) => c > v).length);
  const cell = 15, sq = 12, gx = 40, gy = 100;
  const firstDow = new Date(days[0].date + "T00:00:00Z").getUTCDay();
  let body = prompt(t, 40, 46, "git log --since='1 year ago'") + sampleTag(t, 1240, 46);
  let lastMonth = -1;
  const pos = days.map((d, i) => {
    const k = i + firstDow;
    return { w: Math.floor(k / 7), d: k % 7 };
  });
  days.forEach((d, i) => {
    const { w, d: dow } = pos[i];
    const x = gx + w * cell, y = gy + dow * cell;
    const m = new Date(d.date + "T00:00:00Z").getUTCMonth();
    if (dow === 0 && m !== lastMonth && w < 52 && new Date(d.date + "T00:00:00Z").getUTCDate() <= 7) {
      lastMonth = m;
      body += `<text x="${x}" y="${gy - 12}" font-size="12" class="m">${new Date(d.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</text>`;
    }
    const l = lvl(d.count);
    body += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${t.sq[0]}"/>`;
    if (l > 0) body += `<rect class="${an.in("pop", 0.1 + w * 0.03, 0.3)}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${t.sq[l]}"/>`;
  });
  if (longest.len > 0) {
    const step = Math.min(0.12, 3.6 / longest.len);
    for (let i = longest.start; i <= longest.end; i++) {
      const { w, d: dow } = pos[i];
      const x = gx + w * cell, y = gy + dow * cell;
      body += `<rect class="${an.in("pop", 2.0 + (i - longest.start) * step, 0.25)}" x="${x - 1}" y="${y - 1}" width="${sq + 2}" height="${sq + 2}" rx="3" fill="${t.strong}" stroke="${t.text}" stroke-width="1.5"/>`;
    }
  }
  const legendY = gy + 7 * cell + 26;
  body += `<text x="${gx}" y="${legendY}" font-size="12" class="m">less</text>`;
  [0, 1, 2, 3, 4].forEach((l, i) => (body += `<rect x="${gx + 42 + i * 16}" y="${legendY - 11}" width="12" height="12" rx="2.5" fill="${t.sq[l]}"/>`));
  body += `<text x="${gx + 42 + 5 * 16 + 4}" y="${legendY}" font-size="12" class="m">more</text>`;
  body += `<rect x="${gx + 200}" y="${legendY - 12}" width="14" height="14" rx="3" fill="${t.strong}" stroke="${t.text}" stroke-width="1.5"/><text x="${gx + 222}" y="${legendY}" font-size="12" class="m">longest streak</text>`;
  const px0 = 900;
  const range = (s) => (s.len > 0 ? `${fmtDay(days[s.start].date)} – ${fmtDay(days[s.end].date)}` : "start one today");
  const blocks = [
    [fmt(data.calendar.total), "contributions", `${fmtDayY(days[0].date)} – today`],
    [`${current.len} ${current.len === 1 ? "day" : "days"}`, "current streak", range(current)],
    [`${longest.len} ${longest.len === 1 ? "day" : "days"}`, "longest streak", range(longest)],
  ];
  blocks.forEach(([big, label, sub], i) => {
    const y = 104 + i * 68;
    body += `<g class="${an.in("rise", 0.6 + i * 0.3, 0.4)}"><text x="${px0}" y="${y}" font-size="28" class="b"${i === 2 ? ` fill="${t.accent}"` : ""}>${esc(big)}</text><text x="${px0}" y="${y + 24}" font-size="14" class="m">${esc(label)} · ${esc(sub)}</text></g>`;
  });
  return svg({
    w: 1280, h: 300, t, body, anim: an,
    title: `Contributions${isSample ? " (sample data)" : ""}: ${data.calendar.total} in the last year, current streak ${current.len} days, longest streak ${longest.len} days`,
  });
};

// 7. Projects
cards.projects = async (mode) => {
  const t = theme(mode);
  const an = animator();
  let body = prompt(t, 40, 54, "ls ~/projects", 20) + `<text x="250" y="54" font-size="16" class="m">pinned work, newest first</text>`;
  for (let i = 0; i < 24; i++) body += `<rect class="${an.in("pop", 0.2 + i * 0.05, 0.3)}" x="${880 + i * 15}" y="36" width="12" height="24" rx="2.5" fill="${t.sq[1 + ((i * 7) % 4)]}"/>`;
  return svg({ w: 1280, h: 90, t, body, anim: an, title: "Projects" });
};

function wrap(text, max) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

config.projects.slice(0, 4).forEach((p, idx) => {
  cards[`project-${idx + 1}`] = async (mode) => {
    const t = theme(mode);
    const an = animator();
    let body = "";
    body += `<g class="${an.in("pop", 0.2, 0.35)}">${icon("repo", 32, 30, 26, t.accent)}</g>`;
    body += `<g class="${an.in("rise", 0.35, 0.4)}"><text x="70" y="52" font-size="24" class="b">${esc(p.title)}</text><text x="598" y="52" font-size="14" text-anchor="end" class="m">${esc(p.name)} ↗</text></g>`;
    const lines = wrap(p.description, 56).slice(0, 3);
    lines.forEach((l, i) => (body += `<g class="${an.in("rise", 0.55 + i * 0.12, 0.4)}"><text x="32" y="${94 + i * 24}" font-size="16" class="m">${esc(l)}</text></g>`));
    let x = 32;
    const y = 176;
    body += `<g class="${an.in("fade", 1.0, 0.4)}"><rect x="${x}" y="${y - 12}" width="14" height="14" rx="3" fill="${t.accent}"/><text x="${x + 22}" y="${y}" font-size="14">${esc(p.language)}</text></g>`;
    x += 22 + p.language.length * 8.4 + 22;
    (p.tags ?? []).slice(0, 3).forEach((tag, i) => {
      const w = tag.length * 7.8 + 20;
      body += `<g class="${an.in("pop", 1.15 + i * 0.12, 0.3)}"><rect x="${x}" y="${y - 17}" width="${w}" height="24" rx="6" fill="${t.sq[0]}" stroke="${t.border}" stroke-width="1.5"/><text x="${x + w / 2}" y="${y}" font-size="13" text-anchor="middle">${esc(tag)}</text></g>`;
      x += w + 10;
    });
    return svg({ w: 630, h: 200, t, body, anim: an, title: `${p.title}: ${p.description}` });
  };
});

// 8. Links
config.links.slice(0, 4).forEach((l, idx) => {
  cards[`link-${idx + 1}`] = async (mode) => {
    const t = theme(mode);
    const an = animator();
    let body = `<g class="${an.in("pop", 0.2 + idx * 0.15, 0.35)}">${icon(l.icon, 30, 26, 32, t.accent)}</g>`;
    body += `<g class="${an.in("rise", 0.35 + idx * 0.15, 0.4)}"><text x="80" y="51" font-size="21" class="b">${esc(l.label)}</text><text x="270" y="51" font-size="18" text-anchor="end" class="m">↗</text></g>`;
    return svg({ w: 300, h: 84, t, body, anim: an, title: l.label });
  };
});

// 9. Footer
cards.footer = async (mode) => {
  const t = theme(mode);
  const an = animator();
  const cmd = "git push origin main";
  const cw = 18 * 0.6;
  const tx = 40 + 2 * cw;
  const typeEnd = 0.3 + cmd.length * 0.06;
  const typeCls = an.custom(
    "type",
    `0%,${r1((0.3 / T) * 100)}%{transform:translateX(0)}${r1((typeEnd / T) * 100)}%,91%{transform:translateX(${r1(cmd.length * cw + 4)}px)}95%,100%{transform:translateX(0)}`,
  );
  let body = `<text x="40" y="52" font-size="18"><tspan fill="${t.accent}" class="b">$</tspan> ${cmd}</text>`;
  body += `<rect class="${typeCls}" x="${r1(tx)}" y="32" width="${r1(cmd.length * cw + 4)}" height="28" fill="${t.card}" style="animation-timing-function:steps(${cmd.length},end);transform-box:view-box;transform-origin:0 0"/>`;
  const n = 40;
  const barX = 40, barY = 84;
  body += `<g class="${an.in("fade", typeEnd + 0.1, 0.3)}"><text x="${barX}" y="${barY + 14}" font-size="15" class="m">Writing objects:</text></g>`;
  for (let i = 0; i < n; i++) {
    body += `<rect x="${barX + 190 + i * 18}" y="${barY}" width="14" height="14" rx="2.5" fill="${t.sq[0]}"/>`;
    body += `<rect class="${an.in("pop", typeEnd + 0.3 + i * 0.045, 0.2)}" x="${barX + 190 + i * 18}" y="${barY}" width="14" height="14" rx="2.5" fill="${t.sq[i < n - 6 ? 3 : 4]}"/>`;
  }
  const done = typeEnd + 0.4 + n * 0.045;
  body += `<g class="${an.in("fade", done, 0.3)}"><text x="${barX + 190 + n * 18 + 10}" y="${barY + 14}" font-size="15" class="m">100% (${n}/${n}), done.</text></g>`;
  body += `<g class="${an.in("rise", done + 0.3, 0.4)}"><text x="40" y="148" font-size="20" class="b" fill="${t.accent}">Everything up-to-date</text></g>`;
  const blink = an.custom("blink", `0%,49%{opacity:1}50%,100%{opacity:0}`);
  body += `<rect class="${blink}" x="${40 + 22 * 12 + 8}" y="132" width="11" height="20" fill="${t.accent}" style="animation-duration:1.1s;animation-timing-function:steps(1,end)"/>`;
  const stamp = isSample ? "sample data" : `numbers updated ${fmtDayY(data.fetchedAt.slice(0, 10))}`;
  body += `<text x="1240" y="148" font-size="13" text-anchor="end" class="m">${esc(stamp)}</text>`;
  return svg({ w: 1280, h: 190, t, body, anim: an, title: "git push origin main: Everything up-to-date" });
};

// ---------- write ----------

for (const [name, make] of Object.entries(cards)) {
  for (const mode of MODES) {
    await writeFile(join(cardsDir, `${name}-${mode}.svg`), await make(mode));
  }
}

const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;

const langs = languageShares();
const s = data.stats;
const readme = `<!-- Built by profile/render.mjs from profile/config.json. Edit config.json, not this file. -->
<div align="center">

${pic("header", `${config.fullName}, ${config.role}, ${config.location}`, "100%")}

${pic("about", "About: " + config.about.map((a) => a.message).join(". "), "100%")}

${pic("stack", "Stack: " + config.stack.map((x) => x.name).join(", "), "100%")}

${pic("stats", `${s.commits} commits in the last year, ${s.pullRequests} pull requests, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos`, "49%")} ${pic("languages", "Languages: " + langs.map((l) => `${l.name} ${l.pct}%`).join(", "), "49%")}

${pic("streak", `${data.calendar.total} contributions in the last year`, "100%")}

${pic("projects", "Projects", "100%")}

${config.projects.slice(0, 2).map((p, i) => `<a href="${p.link}">${pic(`project-${i + 1}`, `${p.title}: ${p.description}`, "49%")}</a>`).join(" ")}
${config.projects.slice(2, 4).map((p, i) => `<a href="${p.link}">${pic(`project-${i + 3}`, `${p.title}: ${p.description}`, "49%")}</a>`).join(" ")}

${config.links.slice(0, 4).map((l, i) => `<a href="${l.url}">${pic(`link-${i + 1}`, l.label, "23%")}</a>`).join(" ")}

${pic("footer", "git push origin main: Everything up-to-date", "100%")}

</div>
`;
await writeFile(join(root, "README.md"), readme);
console.log(`Rendered ${Object.keys(cards).length * 2} cards${isSample ? " with sample data" : ""} and README.md.`);
