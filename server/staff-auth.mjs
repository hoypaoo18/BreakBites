import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const fail = (message, status = 403) => { throw Object.assign(new Error(message), { status }) }
const hashPassword = password => {
  const salt = randomBytes(16).toString('hex')
  return { salt, passwordHash: scryptSync(password, salt, 64).toString('hex') }
}
const identity = account => ({ username: account.username, role: account.role, ...(account.storeId ? { storeId: account.storeId } : {}) })
export function requireStoreAccess(user, storeId) {
  if (user.role !== 'staff') fail('Please use a central cashier account.')
}
export function createStaffAuth({ password, now = Date.now }) {
  const sessions = new Map()
  const account = { username: 'staff', role: 'staff', ...hashPassword(password) }
  const dummy = hashPassword(randomBytes(12).toString('hex'))
  return {
    login(username, password) {
      if (typeof username !== 'string' || typeof password !== 'string' || username.length > 80 || password.length > 200) fail('Incorrect username or password.', 401)
      const validUser = username === 'staff'
      const target = validUser ? account : dummy
      const valid = timingSafeEqual(scryptSync(password, target.salt, 64), Buffer.from(target.passwordHash, 'hex'))
      if (!validUser || !valid) fail('Incorrect username or password.', 401)
      for (const [token, session] of sessions) if (session.expires <= now()) sessions.delete(token)
      if (sessions.size >= 5000) fail('Sign-in is busy. Please try again later.', 503)
      const token = randomBytes(32).toString('hex'), expires = now() + 8 * 60 * 60 * 1000
      sessions.set(token, { user: identity(account), expires })
      return { token, user: identity(account), expiresAt: new Date(expires).toISOString() }
    },
    get(token) {
      const session = sessions.get(token)
      if (!session || session.expires <= now()) { sessions.delete(token); return null }
      return { ...session.user }
    },
    logout(token) { sessions.delete(token) },

  }
}

// All authorized central cashiers serve every stall.
export function staffOrder(order, user) {
  requireStoreAccess(user)
  return order
}
