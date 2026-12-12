import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
const rules = JSON.parse(readFileSync(new URL('../shared/student-login.json', import.meta.url), 'utf8'))
export const validSrCode = value => typeof value === 'string' && new RegExp(rules.pattern).test(value)

export function createStudentAuth({ now = Date.now } = {}) {
  const sessions = new Map()
  return {
    login(srCode) {
      if (!validSrCode(srCode)) throw Object.assign(new Error('Enter an SR code in YY-XXXXX format, starting with 21 to 28.'), { status: 400 })
      for (const [key, session] of sessions) if (session.expires <= now()) sessions.delete(key)
      if (sessions.size >= 5000) throw Object.assign(new Error('Sign-in is busy. Please try again later.'), { status: 503 })
      const token = randomBytes(32).toString('hex')
      const expires = now() + rules.sessionHours * 60 * 60 * 1000
      sessions.set(token, { srCode, expires })
      return { token, student: { srCode }, expiresAt: new Date(expires).toISOString() }
    },
    get(token) {
      const session = sessions.get(token)
      if (!session || session.expires <= now()) { sessions.delete(token); return null }
      return { srCode: session.srCode }
    },
    logout(token) { sessions.delete(token) },
  }
}
