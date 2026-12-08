/**
 * Spare seat cards as a PDF, made in the browser: eight to an A4 page, each with the QR code to the Lab
 * Companion, the user name, the one-time password and how to sign in. Nothing leaves the browser.
 * jsPDF is loaded only when the facilitator asks for the PDF.
 */
import type { Seat } from "@/lib/spare-seats"

const PAGE_W = 210, PAGE_H = 297, MARGIN = 10, COLS = 2, ROWS = 4, GAP = 4
const CARD_W = (PAGE_W - 2 * MARGIN - (COLS - 1) * GAP) / COLS
const CARD_H = (PAGE_H - 2 * MARGIN - (ROWS - 1) * GAP) / ROWS
const QR = 34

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
    doc.setDrawColor(160)
    doc.setLineDashPattern([1.5, 1.5], 0)
    doc.roundedRect(x, y, CARD_W, CARD_H, 2, 2)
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
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(60)
    let ly = y + QR + 8
    for (const step of CARD_STEPS) {
      const lines = doc.splitTextToSize(step, CARD_W - 8) as string[]
      doc.text(lines, x + 4, ly)
      ly += lines.length * 3.4 + 0.8
    }
    doc.setFont("courier", "normal").setFontSize(6.5).setTextColor(90)
    doc.text(doc.splitTextToSize(link, CARD_W - 8) as string[], x + 4, ly + 1)
  })
  return doc.output("blob")
}
