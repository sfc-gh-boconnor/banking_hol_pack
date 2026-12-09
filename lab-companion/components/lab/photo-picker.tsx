"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Camera, Download, ImagePlus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { PHOTO_PX, PHOTO_TARGET_BYTES, THUMB_PX, THUMB_TARGET_BYTES } from "@/lib/photo"
import { cn } from "@/lib/utils"

export type PhotoPair = { photo: string; thumb: string; previewUrl: string }

const MAX_SOURCE_BYTES = 15 * 1024 * 1024

/** Crops to a centred square and draws it at `px`, as a JPEG that steps its quality down until it fits `target` bytes. */
function squareJpeg(src: CanvasImageSource, w: number, h: number, px: number, quality: number, target: number): { base64: string; url: string } {
  const side = Math.min(w, h)
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = px
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingQuality = "high"
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, px, px)
  ctx.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, px, px)
  let q = quality
  let url = canvas.toDataURL("image/jpeg", q)
  while (Math.ceil(((url.length - url.indexOf(",") - 1) * 3) / 4) > target && q > 0.3) {
    q -= 0.05
    url = canvas.toDataURL("image/jpeg", q)
  }
  return { base64: url.slice(url.indexOf(",") + 1), url }
}

/** Makes the 256 px photo and the 64 px thumbnail in the browser, so the full-size image never leaves the device. */
async function shrink(source: Blob | HTMLVideoElement): Promise<PhotoPair> {
  let img: CanvasImageSource, w: number, h: number
  if (source instanceof HTMLVideoElement) {
    img = source; w = source.videoWidth; h = source.videoHeight
  } else {
    const bmp = await createImageBitmap(source)
    img = bmp; w = bmp.width; h = bmp.height
  }
  if (!w || !h) throw new Error("That image has no size")
  const big = squareJpeg(img, w, h, PHOTO_PX, 0.75, PHOTO_TARGET_BYTES)
  const small = squareJpeg(img, w, h, THUMB_PX, 0.7, THUMB_TARGET_BYTES)
  return { photo: big.base64, thumb: small.base64, previewUrl: big.url }
}

function CameraDialog({ open, onClose, onPhoto }: { open: boolean; onClose: () => void; onPhoto: (p: PhotoPair) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let stream: MediaStream | null = null
    let live = true
    setError(null)
    // a small stream: the full-resolution camera image is never captured
    navigator.mediaDevices?.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false })
      .then((s) => {
        if (!live) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}) }
      })
      .catch(() => live && setError("The camera isn't available. Allow camera access in your browser, or choose a photo instead."))
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()) } // the camera stops when the dialog closes
  }, [open])

  async function snap() {
    if (!video.current) return
    try {
      onPhoto(await shrink(video.current))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't take the photo")
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Take your photo</DialogTitle>
          <DialogDescription>Centre your face. The picture is cropped square and shrunk on your device.</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>
          : <video ref={video} muted playsInline className="aspect-[4/3] w-full rounded-md bg-black object-cover [transform:scaleX(-1)]" />}
        <Button onClick={snap} disabled={!!error}><Camera className="h-4 w-4" />Take photo</Button>
      </DialogContent>
    </Dialog>
  )
}

/** Drag and drop, a file picker or the camera. Calls onChange with the two small JPEGs (or null when removed). */
export function PhotoPicker({ currentUrl, onChange, fileName = "my-photo" }: { currentUrl?: string | null; onChange: (p: PhotoPair | null) => void; fileName?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shown = preview ?? currentUrl ?? null

  const take = useCallback(async (file: Blob | undefined | null) => {
    if (!file) return
    setError(null)
    if (!file.type.startsWith("image/")) return setError("Choose an image file")
    if (file.size > MAX_SOURCE_BYTES) return setError("That image is over 15 MB. Choose a smaller one")
    try {
      const p = await shrink(file)
      setPreview(p.previewUrl)
      onChange(p)
    } catch {
      setError("Couldn't read that image. Try a JPEG or PNG")
    }
  }, [onChange])

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]) }}
        className={cn("flex items-center gap-4 rounded-lg border-2 border-dashed p-3 transition-colors", drag ? "border-[var(--sf-blue)] bg-[var(--sf-blue)]/5" : "border-border")}
      >
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
          {shown ? <img src={shown} alt="Your photo" className="h-full w-full object-cover" /> : <ImagePlus className="h-8 w-8 text-muted-foreground" />}
        </div>
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">Drag a photo here, or:</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" />Choose a photo</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setCamera(true)}><Camera className="h-4 w-4" />Take photo</Button>
            {shown && <Button type="button" size="sm" variant="ghost" onClick={() => { setPreview(null); onChange(null) }}><Trash2 className="h-4 w-4" />Remove photo</Button>}
            {shown && <Button asChild size="sm" variant="ghost"><a href={shown} download={`${fileName}.jpg`}><Download className="h-4 w-4" />Download photo</a></Button>}
          </div>
        </div>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = "" }} />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Shrunk on your device to a small square. Download it to use the same picture on your Snowsight profile.</p>
      <CameraDialog open={camera} onClose={() => setCamera(false)} onPhoto={(p) => { setPreview(p.previewUrl); onChange(p) }} />
    </div>
  )
}
