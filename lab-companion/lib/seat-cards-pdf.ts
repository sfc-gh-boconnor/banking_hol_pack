/**
 * Spare seat cards as a PDF, made in the browser: eight to an A4 page, each with the QR code to the Lab
 * Companion, the user name, the one-time password and how to sign in. Nothing leaves the browser.
 * jsPDF is loaded only when the facilitator asks for the PDF.
 */
import type { Seat } from "@/lib/spare-seats"

// cards touch (no gap), so each dashed line between two cards is a single cut
const PAGE_W = 210, PAGE_H = 297, MARGIN = 10, COLS = 2, ROWS = 4, GAP = 0
const CARD_W = (PAGE_W - 2 * MARGIN - (COLS - 1) * GAP) / COLS
const CARD_H = (PAGE_H - 2 * MARGIN - (ROWS - 1) * GAP) / ROWS
const QR = 30

export const CARD_STEPS = [
  "1. On the laptop you'll use for the lab, scan the code or type the link below.",
  "2. Sign in with the user name and password above. For MFA pick Authenticator app.",
  "3. Enter your first name, last name and work email, then select Start the lab.",
]

/** qrPng: a PNG data URL of the QR code (every card points at the same link) */
export async function seatCardsPdf(seats: Seat[], link: string, qrPng: string | null): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "mm", format: "a4" })
  const perPage = COLS * ROWS
  seats.forEach((s, i) => {
    if (i && i % perPage === 0) doc.addPage()
    const slot = i % perPage
    const x = MARGIN + (slot % COLS) * (CARD_W + GAP)
    const y = MARGIN + Math.floor(slot / COLS) * (CARD_H + GAP)
    doc.setDrawColor(120)
    doc.setLineDashPattern([2, 1.5], 0)
    doc.rect(x, y, CARD_W, CARD_H)
    doc.setLineDashPattern([], 0)
    if (qrPng) doc.addImage(qrPng, "PNG", x + 4, y + 4, QR, QR)
    const tx = x + (qrPng ? QR + 8 : 4)
    doc.setTextColor(17, 86, 127)
    doc.setFont("helvetica", "bold").setFontSize(11)
    doc.text("Banking lab: your seat", tx, y + 9)
    doc.setTextColor(90)
    doc.setFont("helvetica", "normal").setFontSize(7.5)
    doc.text("User name", tx, y + 16)
    doc.text("Password", tx, y + 28)
    doc.setTextColor(0)
    doc.setFont("courier", "bold").setFontSize(11)
    doc.text(s.username, tx, y + 21.5)
    // word passwords run to about 29 characters: shrink to fit beside the QR code rather than off the card
    const room = x + CARD_W - 4 - tx
    let size = 11
    doc.setFontSize(size)
    while (size > 7 && doc.getTextWidth(s.password ?? "") > room) doc.setFontSize((size -= 0.5))
    doc.text(s.password ?? "", tx, y + 33.5)
    // the link, large enough to type from, always on the card's last line (shrunk only if a long link won't fit)
    const linkY = y + CARD_H - 5
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(60)
    // the steps start below whichever ends lower: the QR code or the password line
    let ly = y + Math.max(qrPng ? QR + 4 : 0, 33.5) + 5
    for (const step of CARD_STEPS) {
      const lines = doc.splitTextToSize(step, CARD_W - 8) as string[]
      doc.text(lines, x + 4, ly)
      ly += lines.length * 3 + 0.6
    }
    const shown = link.replace(/^https?:\/\//, "")
    let linkSize = 11
    doc.setFont("courier", "bold").setFontSize(linkSize).setTextColor(0)
    while (linkSize > 7 && doc.getTextWidth(shown) > CARD_W - 8) doc.setFontSize((linkSize -= 0.5))
    doc.text(shown, x + 4, linkY)
  })
  return doc.output("blob")
}
