import { useEffect, useRef, useState } from "react"
import { Camera, ImagePlus, LoaderCircle, Trash2 } from "lucide-react"

type Preview = { url: string, name: string }
const maxBytes = 8 * 1024 * 1024
const types = ["image/jpeg", "image/png", "image/webp"]

export default function TeacherIdScan({ disabled = false }: { disabled?: boolean }) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const video = useRef<HTMLVideoElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const mobileCapture = useRef<HTMLInputElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const previewUrl = useRef("")
  const operation = useRef(0)

  function stopCamera() {
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    setReady(false)
    setCameraOpen(false)
  }
  function cancelCamera() {
    operation.current++
    stopCamera()
    setWorking(false)
  }
  useEffect(() => () => {
    operation.current++
    stream.current?.getTracks().forEach(track => track.stop())
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
  }, [])
  useEffect(() => {
    if (!cameraOpen || !video.current || !stream.current) return
    video.current.srcObject = stream.current
    void video.current.play().catch(() => setError("Camera playback could not start. Stop the camera and try again, or upload a photo."))
  }, [cameraOpen])
  useEffect(() => { if (disabled) cancelCamera() }, [disabled])

  async function acceptPhoto(file?: File) {
    if (!file || disabled) return
    const current = ++operation.current
    setError(""); setNotice("")
    if (!types.includes(file.type)) { setError("Choose a JPG, PNG or WebP image."); return }
    if (!file.size || file.size > maxBytes) { setError("Choose an image smaller than 8 MB."); return }
    setWorking(true)
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => image.naturalWidth && image.naturalHeight ? resolve() : reject(new Error())
        image.onerror = () => reject(new Error())
        image.src = url
      })
      if (current !== operation.current) { URL.revokeObjectURL(url); return }
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
      previewUrl.current = url
      setPreview({ url, name: file.name })
      stopCamera()
    } catch {
      URL.revokeObjectURL(url)
      if (current === operation.current) setError("This image could not be opened. Try another JPG, PNG or WebP photo.")
    } finally { if (current === operation.current) setWorking(false) }
  }
  async function openCamera() {
    if (disabled || working) return
    setError(""); setNotice("")
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setNotice("Use your phone’s camera or choose a photo. Live video needs localhost or HTTPS.")
      mobileCapture.current?.click()
      return
    }
    const current = ++operation.current
    setWorking(true)
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } }, audio: false })
      if (current !== operation.current) { media.getTracks().forEach(track => track.stop()); return }
      stream.current?.getTracks().forEach(track => track.stop())
      stream.current = media
      setReady(false); setCameraOpen(true)
    } catch (err) {
      if (current === operation.current) setError((err as Error).name === "NotAllowedError"
        ? "Camera permission was denied. You can allow camera access or upload an ID photo."
        : "No camera is available. Please upload an ID photo instead.")
    } finally { if (current === operation.current) setWorking(false) }
  }
  async function capture() {
    if (!video.current || !ready || disabled || working) return
    const source = video.current
    if (!source.videoWidth || !source.videoHeight) { setError("Wait for the camera image before capturing."); return }
    const canvas = document.createElement("canvas")
    const scale = Math.min(1, 1600 / source.videoWidth)
    canvas.width = Math.round(source.videoWidth * scale)
    canvas.height = Math.round(source.videoHeight * scale)
    const context = canvas.getContext("2d")
    if (!context) { setError("Could not capture the image. Please upload a photo instead."); return }
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    const current = operation.current
    setWorking(true)
    canvas.toBlob(blob => {
      if (current !== operation.current) return
      if (!blob) { setWorking(false); setError("Capture failed. Please try again."); return }
      void acceptPhoto(new File([blob], "teacher-id-camera.jpg", { type: "image/jpeg" }))
    }, "image/jpeg", .9)
  }
  function removePhoto() {
    operation.current++
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = ""
    setPreview(null); setError(""); setNotice(""); setWorking(false)
  }
  return <section className="teacher-id-panel" aria-labelledby="teacher-id-title">
    <div className="teacher-id-heading"><h3 id="teacher-id-title">Teacher ID</h3><span>Optional · Preview only</span></div>
    <p>Scan your ID with a camera or choose an ID photo. Verification will be added when a sample ID is available.</p>
    <input ref={upload} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Upload teacher ID photo" disabled={disabled || working}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void acceptPhoto(file) }} />
    <input ref={mobileCapture} type="file" hidden accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Take teacher ID photo" disabled={disabled || working}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void acceptPhoto(file) }} />
    <div className="teacher-id-actions">
      <button type="button" className="secondary" disabled={disabled || working || cameraOpen} onClick={() => void openCamera()}><Camera size={17} />Scan Teacher ID</button>
      <button type="button" className="secondary" disabled={disabled || working} onClick={() => upload.current?.click()}><ImagePlus size={17} />Upload ID Photo</button>
    </div>
    <small className="teacher-id-formats">JPG, PNG or WebP · Up to 8 MB</small>
    {working && <div className="teacher-id-progress" role="status"><LoaderCircle className="spin" size={17} />Opening camera or reading photo…<button type="button" className="back-link" onClick={cancelCamera}>Cancel</button></div>}
    {notice && <p className="teacher-id-notice" role="status">{notice}</p>}
    {error && <p className="text-error" role="alert">{error}</p>}
    {cameraOpen && <div className="teacher-id-camera">
      <video ref={video} autoPlay muted playsInline aria-label="Teacher ID camera preview" onCanPlay={() => setReady(true)} />
      <p>Keep the whole ID inside the camera view.</p>
      <div className="teacher-id-actions"><button type="button" className="primary" disabled={!ready || disabled || working} onClick={() => void capture()}><Camera size={16} />Capture ID</button>
        <button type="button" className="secondary" onClick={cancelCamera}>Stop camera</button></div>
    </div>}
    {preview && <div className="teacher-id-preview">
      <img src={preview.url} alt="Your selected teacher ID preview" />
      <div><strong>Photo ready · Not verified</strong><span>{preview.name}</span></div>
      <button type="button" className="secondary" disabled={disabled || working} onClick={removePhoto}><Trash2 size={15} />Remove photo</button>
    </div>}
    <p className="teacher-id-privacy">Photos stay on this page and are cleared when you leave checkout. They are not saved or sent to staff. Please show your physical ID at pickup.</p>
  </section>
}
