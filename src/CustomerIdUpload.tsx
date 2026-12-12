import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { Camera, ImagePlus, LoaderCircle } from "lucide-react"
import type { IdCustomer } from "./menu"

const acceptedPhotos = "image/*,.heic,.heif"
const maxBytes = 20 * 1024 * 1024

export default function CustomerIdUpload({ initialRole, onSuccess }: {
  initialRole: IdCustomer
  onSuccess: (role: IdCustomer) => void
}) {
  const [role, setRole] = useState(initialRole)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const photoUrl = useRef<string | null>(null)

  useEffect(() => () => {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current)
    photoUrl.current = null
  }, [])

  async function signInWithPhoto(file?: File) {
    if (!file || photoUrl.current) return
    setError("")
    if (!file.size || file.size > maxBytes) {
      setError("Choose an ID photo up to 20 MB.")
      return
    }
    setBusy(true)
    const url = URL.createObjectURL(file)
    photoUrl.current = url
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      if (photoUrl.current === url) onSuccess(role)
    } catch {
      if (photoUrl.current === url) setError("This photo could not be opened. Try a new photo or choose a JPG from your device.")
    } finally {
      if (photoUrl.current === url) {
        URL.revokeObjectURL(url)
        photoUrl.current = null
        setBusy(false)
      }
    }
  }

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    void signInWithPhoto(file)
  }

  return <div className="teacher-id-panel id-photo-panel">
    <label>Sign in as
      <select value={role} disabled={busy} onChange={event => setRole(event.target.value as IdCustomer)}>
        <option value="teacher">Teacher</option>
        <option value="guest">Guest</option>
      </select>
    </label>
    <p>Use a photo of the front of your ID to sign in.</p>
    <input ref={cameraInput} type="file" hidden accept="image/*" capture="environment"
      aria-label="Take a photo of the front of your ID" disabled={busy} onChange={handlePhoto} />
    <input ref={fileInput} type="file" hidden accept={acceptedPhotos}
      aria-label="Choose a photo of the front of your ID" disabled={busy} onChange={handlePhoto} />
    <div className="teacher-id-actions">
      <button type="button" className="primary id-photo-camera" disabled={busy} onClick={() => cameraInput.current?.click()}>
        <Camera size={17} />Take ID photo
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={() => fileInput.current?.click()}>
        <ImagePlus size={17} />Upload ID photo
      </button>
    </div>
    {busy && <div className="teacher-id-progress" role="status"><LoaderCircle className="spin" size={17} />Opening photo…</div>}
    {error && <p className="text-error" role="alert">{error}</p>}
    <p className="teacher-id-privacy">The photo stays on your device. This sign-in does not verify your identity.</p>
  </div>
}
