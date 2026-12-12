import { useEffect, useRef, useState } from "react"
import { GraduationCap, LoaderCircle, LogOut, X } from "lucide-react"
import ModernApp from "./ModernApp"
import { api, type IdCustomer, type StudentSession } from "./menu"
import CustomerIdUpload from "./CustomerIdUpload"
import rules from "../shared/student-login.json"

const valid = (value: string) => new RegExp(rules.pattern).test(value)
const idSessionKey = "lian.customer.id-session"

function savedIdSession(): IdCustomer | null {
  try {
    const role = sessionStorage.getItem(idSessionKey)
    return role === "teacher" || role === "guest" ? role : null
  } catch { return null }
}

function savedSession(): StudentSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem("lian.student.session") || "null")
    return value && valid(value.student?.srCode || "") && /^[a-f0-9]{64}$/.test(value.token || "") ? value : null
  } catch { return null }
}

export default function StudentAccess() {
  const [session, setSession] = useState<StudentSession | null>(null)
  const [idCustomer, setIdCustomer] = useState(savedIdSession)
  const [checking, setChecking] = useState(true)
  const [open, setOpen] = useState(false)
  const [idRole, setIdRole] = useState<IdCustomer | null>(null)
  const [message, setMessage] = useState("")
  const [signingOut, setSigningOut] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    let active = true
    const stored = savedSession()
    if (!stored) { setChecking(false); return }
    api<{ student: { srCode: string } }>("/student/session", { headers: { Authorization: `Bearer ${stored.token}` } })
      .then(result => { if (active) setSession({ ...stored, student: result.student }) })
      .catch(() => { if (active) { try { sessionStorage.removeItem("lian.student.session") } catch {} } })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (open || idRole) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open, idRole])
  function closeSignIn() {
    setOpen(false)
    setIdRole(null)
  }
  function openIdSignIn(role: IdCustomer) {
    setMessage("")
    setIdRole(role)
  }
  function clearIdCustomer() {
    try { sessionStorage.removeItem(idSessionKey) } catch {}
    setIdCustomer(null)
  }
  function expire() {
    try { sessionStorage.removeItem("lian.student.session") } catch {}
    setSession(null)
    setMessage("Your student session ended. Sign in again with your SR code.")
  }
  async function signOut() {
    if (!session && idCustomer) {
      clearIdCustomer()
      setMessage("Signed out.")
      return
    }
    if (!session || signingOut) return
    setSigningOut(true)
    try {
      await api("/student/logout", { method: "POST", headers: { Authorization: `Bearer ${session.token}` } })
      try { sessionStorage.removeItem("lian.student.session") } catch {}
      setSession(null)
      setMessage("Signed out. You can continue as a teacher or guest.")
    } catch (err) { setMessage((err as Error).message) }
    finally { setSigningOut(false) }
  }
  const controls = <div className="container student-access-bar">
    <div><GraduationCap size={19} /><span>{session ? `Signed in · SR ${session.student.srCode}`
      : idCustomer ? `Signed in as ${idCustomer === "teacher" ? "Teacher" : "Guest"}` : "Order as a guest or sign in"}</span></div>
    {session || idCustomer ? <button className="secondary" onClick={() => void signOut()} disabled={signingOut}><LogOut size={15} />{signingOut ? "Signing out…" : "Sign out"}</button>
      : <div className="student-access-actions">
        <button className="secondary" onClick={() => { setMessage(""); setOpen(true) }}>Student sign in</button>
        <button className="secondary" onClick={() => openIdSignIn("teacher")}>Sign in with ID</button>
      </div>}
    {message && <p className="student-session-message" role="status">{message}</p>}
  </div>
  return <>
    {checking ? <div className="student-session-loading" role="status"><LoaderCircle className="spin" size={22} />Loading BreakBite…</div>
      : <ModernApp key={session?.student.srCode || "guest"} student={session} idCustomer={idCustomer}
        onIdSignIn={openIdSignIn} onStudentExpired={expire} studentControls={controls} />}
    <dialog ref={dialog} className="food-dialog student-login-dialog" onCancel={closeSignIn} onClick={event => { if (event.target === event.currentTarget) closeSignIn() }} aria-labelledby="student-login-title">
      {open && <StudentLogin onCancel={() => setOpen(false)} onSuccess={value => {
        try { sessionStorage.setItem("lian.student.session", JSON.stringify(value)) } catch {}
        setSession(value); setMessage(""); setOpen(false)
      }} />}
      {idRole && <>
        <button className="dialog-close icon-button" aria-label="Close ID sign in" onClick={closeSignIn}><X size={20} /></button>
        <h2 id="student-login-title">Sign in with an ID photo</h2>
        <CustomerIdUpload initialRole={idRole} onSuccess={role => {
          try { sessionStorage.setItem(idSessionKey, role) } catch {}
          setIdCustomer(role)
          closeSignIn()
        }} />
      </>}
    </dialog>
  </>
}

function StudentLogin({ onSuccess, onCancel }: { onSuccess: (value: StudentSession) => void, onCancel: () => void }) {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!valid(code)) return
    let active = true
    const controller = new AbortController()
    let requestTimeout: ReturnType<typeof setTimeout> | undefined
    const timer = setTimeout(async () => {
      setBusy(true); setError("")
      requestTimeout = setTimeout(() => controller.abort(), 10000)
      try {
        const result = await api<StudentSession>("/student/login", { method: "POST", body: JSON.stringify({ srCode: code }), signal: controller.signal })
        if (active) onSuccess(result)
      } catch (err) { if (active) setError((err as Error).message) }
      finally { clearTimeout(requestTimeout); if (active) setBusy(false) }
    }, 400)
    return () => { active = false; clearTimeout(timer); clearTimeout(requestTimeout); controller.abort() }
    // Parent success callback changes only on parent renders; typing controls requests.
  }, [code, retry])
  function update(raw: string) {
    setBusy(false); setError("")
    if (/^[0-9]{0,7}$/.test(raw) || /^[0-9]{2}-[0-9]{0,5}$/.test(raw)) {
      const digits = raw.replace(/-/g, "")
      if (digits.length <= 7) { setCode(digits.length > 2 ? `${digits.slice(0, 2)}-${digits.slice(2)}` : digits); return }
    }
    setCode(raw)
  }
  const formatError = code.length >= 2 && (!/^2[1-8]/.test(code) || (code.length >= 8 && !valid(code)))
  return <>
    <button className="dialog-close icon-button" aria-label="Close student sign in" onClick={onCancel}><X size={20} /></button>
    <GraduationCap size={32} className="student-login-icon" />
    <span className="eyebrow">Student access</span><h2 id="student-login-title">Sign in with your SR code</h2>
    <p>No password needed. You will sign in automatically when your complete SR code is entered.</p>
    <form onSubmit={event => { event.preventDefault(); if (valid(code) && !busy) setRetry(value => value + 1) }}>
      <label>BSU SR code<input autoFocus type="text" inputMode="numeric" autoComplete="off" value={code} placeholder="YY-XXXXX" aria-describedby="student-code-hint student-code-error" aria-invalid={formatError || !!error}
        onChange={event => update(event.target.value)} onPaste={event => { event.preventDefault(); update(event.clipboardData.getData("text").trim()) }} /></label>
      <p className="muted" id="student-code-hint">Batch prefix 21–28, followed by five digits.</p>
      <p id="student-code-error" className="text-error" role={error || formatError ? "alert" : undefined}>{error || (formatError ? "Use YY-XXXXX with a prefix from 21 to 28." : "")}</p>
      <div className="student-login-progress" role="status">{busy ? <><LoaderCircle className="spin" size={17} />Signing in…</> : valid(code) && !error ? "SR code complete. Signing in…" : "Enter your complete SR code to continue."}</div>
      {error && valid(code) && <button className="primary full" type="submit" disabled={busy}>Try sign in again</button>}
      <button type="button" className="secondary full" onClick={onCancel}>Continue as teacher or guest</button>
    </form>
    <p className="student-login-note">This demo checks the SR-code format. It is not connected to the university student records.</p>
  </>
}
