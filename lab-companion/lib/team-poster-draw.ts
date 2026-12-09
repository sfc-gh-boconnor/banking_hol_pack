// Draws the Team poster on a canvas (browser only). It is the same design for every theme: Snowflake brand colours, Texta Black
// capitals, Lato, the real Snowflake logo, and each person's profile photo in a Snowflake Blue ring. Only the
// background and the words change with the theme.
import type { PosterPerson, PosterText, PosterTheme } from "@/lib/team-poster-text"

export const POSTER_W = 1920
export const POSTER_H = 1080

const BLUE = "#29B5E8", MID = "#11567F", MIDNIGHT = "#000000", WHITE = "#FFFFFF", STAR = "#71D3DC"

export type PosterAssets = { photos: (HTMLImageElement | null)[]; logo: HTMLImageElement | null }

/** The brand fonts are loaded by the app's CSS; the canvas needs them loaded before it draws. */
export async function loadPosterFonts(): Promise<void> {
  await Promise.all(["900 40px Texta", "800 30px Texta", "700 30px Texta", "400 30px Lato"].map((f) => document.fonts.load(f).catch(() => [])))
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

type Ctx = CanvasRenderingContext2D

function spaced(ctx: Ctx, s: string, cx: number, y: number, tracking: number) {
  const widths = [...s].map((c) => ctx.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (widths.length - 1)
  let x = cx - total / 2
  ctx.textAlign = "left"
  ;[...s].forEach((c, i) => { ctx.fillText(c, x, y); x += widths[i] + tracking })
}

function centred(ctx: Ctx, s: string, cx: number, y: number, font: string, fill: string, tracking = 0) {
  ctx.font = font
  ctx.fillStyle = fill
  ctx.textBaseline = "top"
  if (tracking) return spaced(ctx, s, cx, y, tracking)
  ctx.textAlign = "center"
  ctx.fillText(s, cx, y)
}

function wrapLines(ctx: Ctx, s: string, font: string, width: number): string[] {
  ctx.font = font
  const out: string[] = []
  let cur = ""
  for (const w of s.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w
    if (ctx.measureText(t).width <= width) cur = t
    else { if (cur) out.push(cur); cur = w }
  }
  if (cur) out.push(cur)
  return out
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function background(ctx: Ctx, theme: PosterTheme) {
  ctx.fillStyle = MIDNIGHT
  ctx.fillRect(0, 0, POSTER_W, POSTER_H)
  const cx = POSTER_W / 2, cy = POSTER_H / 2 + 40
  if (theme === "heist") {
    ctx.strokeStyle = "rgba(17,86,127,0.6)"
    ;[[560, 26], [480, 10], [330, 8]].forEach(([r, w]) => { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke() })
    ctx.fillStyle = "rgba(17,86,127,0.7)"
    for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6; ctx.beginPath(); ctx.arc(cx + 520 * Math.cos(a), cy + 520 * Math.sin(a), 22, 0, Math.PI * 2); ctx.fill() }
    ctx.strokeStyle = "rgba(17,86,127,0.4)"; ctx.lineWidth = 14
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 330 * Math.cos(a), cy + 330 * Math.sin(a)); ctx.stroke() }
  } else if (theme === "movie") {
    const g = ctx.createRadialGradient(cx, 120, 40, cx, 120, 1100)
    g.addColorStop(0, "rgba(41,181,232,0.45)"); g.addColorStop(0.5, "rgba(17,86,127,0.28)"); g.addColorStop(1, "rgba(0,0,0,0)")
    ctx.fillStyle = g; ctx.fillRect(0, 0, POSTER_W, POSTER_H)
    ctx.fillStyle = "rgba(17,86,127,0.55)"   // film-strip holes along the edges
    for (let y = 40; y < POSTER_H; y += 64) { roundRect(ctx, 22, y, 26, 36, 6); ctx.fill(); roundRect(ctx, POSTER_W - 48, y, 26, 36, 6); ctx.fill() }
  } else {
    ctx.save(); ctx.translate(cx, cy)
    for (let k = 0; k < 24; k++) {
      ctx.rotate((Math.PI * 2) / 24)
      ctx.fillStyle = k % 2 ? "rgba(17,86,127,0.38)" : "rgba(41,181,232,0.12)"
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1500, -150); ctx.lineTo(1500, 150); ctx.closePath(); ctx.fill()
    }
    ctx.restore()
  }
  ctx.fillStyle = BLUE
  ctx.fillRect(0, 0, POSTER_W, 14)
  ctx.fillRect(0, POSTER_H - 14, POSTER_W, 14)
}

function initialsOf(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?"
}

/** Draws the whole poster. `people`, `text.lines` and `assets.photos` are in the same order. */
export function drawPoster(canvas: HTMLCanvasElement, theme: PosterTheme, people: PosterPerson[], text: PosterText, assets: PosterAssets) {
  canvas.width = POSTER_W
  canvas.height = POSTER_H
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingQuality = "high"
  background(ctx, theme)

  const mid = POSTER_W / 2
  centred(ctx, text.overline, mid, 46, "900 30px Texta, Arial", BLUE, 8)
  centred(ctx, text.titleTop, mid, 92, "900 74px Texta, Arial", WHITE, 4)
  const mainFont = text.titleMain.length > 18 ? "900 96px Texta, Arial" : "900 118px Texta, Arial"
  centred(ctx, text.titleMain, mid, 172, mainFont, WHITE, 2)
  centred(ctx, text.subtitle, mid, 306, "400 32px Lato, Arial", WHITE)

  const n = Math.max(1, Math.min(people.length, 6))
  const colW = Math.min(420, (POSTER_W - 160) / n)
  const D = n <= 4 ? 280 : 210
  const x0 = (POSTER_W - colW * n) / 2
  const top = 432
  for (let i = 0; i < n; i++) {
    const cx = x0 + colW * i + colW / 2
    const photo = assets.photos[i]
    // Snowflake Blue ring around the photo
    ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(cx, top + D / 2, D / 2 + 35, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = MIDNIGHT; ctx.beginPath(); ctx.arc(cx, top + D / 2, D / 2 + 21, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(cx, top + D / 2, D / 2 + 13, 0, Math.PI * 2); ctx.fill()
    ctx.save()
    ctx.beginPath(); ctx.arc(cx, top + D / 2, D / 2, 0, Math.PI * 2); ctx.clip()
    if (photo) {
      const side = Math.min(photo.naturalWidth, photo.naturalHeight)
      ctx.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, cx - D / 2, top, D, D)
    } else {
      ctx.fillStyle = MID; ctx.fillRect(cx - D / 2, top, D, D)
      centred(ctx, initialsOf(people[i].name), cx, top + D / 2 - 40, "900 80px Texta, Arial", WHITE)
    }
    ctx.restore()

    const line = text.lines[i] ?? { role: "", quip: "" }
    const py = top + D + 50
    const plateW = Math.min(360, colW - 24)
    ctx.fillStyle = BLUE; roundRect(ctx, cx - plateW / 2, py, plateW, 52, 26); ctx.fill()
    const roleFont = line.role.length > 16 ? "900 24px Texta, Arial" : "900 28px Texta, Arial"
    centred(ctx, line.role, cx, py + 12, roleFont, MIDNIGHT, 2)
    centred(ctx, people[i].name.toUpperCase(), cx, py + 66, "800 30px Texta, Arial", WHITE, 1)
    const qf = "400 26px Lato, Arial"
    wrapLines(ctx, line.quip, qf, colW - 50).slice(0, 3).forEach((l, j) => centred(ctx, l, cx, py + 114 + j * 34, qf, WHITE))
  }

  centred(ctx, text.footer, mid, 972, "900 36px Texta, Arial", WHITE, 2)
  centred(ctx, text.footerSmall, mid, 1020, "400 26px Lato, Arial", STAR)
  if (assets.logo) {
    const h = 56, w = (assets.logo.naturalWidth / assets.logo.naturalHeight || 5) * h
    ctx.drawImage(assets.logo, POSTER_W - w - 70, POSTER_H - h - 40, w, h)
  }
}
