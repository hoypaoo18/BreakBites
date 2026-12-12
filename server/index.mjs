import http from "node:http"
import {openDatabase} from "./database.mjs"
import { openCloudDatabase } from './cloud-database.mjs'
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  statSync,
  copyFileSync,
} from "node:fs"
import { dirname, resolve, extname, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { randomBytes, timingSafeEqual, createHash } from "node:crypto"
import { starterMenu, migrateCatalog, groupItems, aggregateStatus, amountDue } from './catalog.mjs'
import { createStaffAuth, requireStoreAccess, staffOrder } from './staff-auth.mjs'
import { createStudentAuth } from './student-auth.mjs'
import { preparePayment, prepareCounterPayment, paymentView } from './payments.mjs'
import { issueDemoQr,findDemoQr,prepareDemoConfirmation,demoInvoice } from './demo-qr.mjs'
import { pickupSlots, seatingStatuses } from './pickup.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dataDir = resolve(process.env.DATA_DIR || resolve(root, "data"))
mkdirSync(dataDir, { recursive: true })
const file = resolve(dataDir, "cafeteria.json")
const passwordFile = resolve(dataDir, "staff-password.txt")
if (!process.env.STAFF_PASSWORD && !existsSync(passwordFile))
  writeFileSync(passwordFile, randomBytes(18).toString("base64url"), {
    mode: 0o600,
  })
const password =
  process.env.STAFF_PASSWORD || readFileSync(passwordFile, "utf8").trim()
const orderLimits = JSON.parse(readFileSync(new URL('../shared/order-limits.json', import.meta.url), 'utf8'))
const orderAttempts = new Map()
const newOrders = new Map()
const studentLogins = new Map()
const demoRequests = new Map()
const studentAuth = createStudentAuth()
function throttle(map, key, limit, res, label = 'order requests') {
  const now = Date.now()
  for (const [address, entry] of map) if (entry.until <= now) map.delete(address)
  let entry = map.get(key)
  if (!entry) {
    if (map.size >= 10000) {
      res.setHeader('Retry-After', '60')
      error('Ordering is busy. Please try again in a minute.', 429)
    }
    entry = { count: 0, until: now + 60000 }
    map.set(key, entry)
  }
  if (entry.count >= limit) {
    const seconds = Math.max(1, Math.ceil((entry.until - now) / 1000))
    res.setHeader('Retry-After', String(seconds))
    error(`Too many ${label}. Please try again in ${seconds} seconds.`, 429)
  }
  entry.count++
}
const digest = value => createHash('sha256').update(value).digest('hex')
function fingerprint(input, version=1) {
  const value = {
    name: typeof input.name === 'string' ? input.name.trim() : input.name,
    type: input.type,
    notes: typeof input.notes === 'string' ? input.notes.trim() : input.notes,
    items: Array.isArray(input.items) ? input.items.map(item => ({ id: item?.id, quantity: item?.quantity })) : input.items,
    expectedTotal: input.expectedTotal,
  }
  if (version >= 2) value.paymentMethod = input.paymentMethod || 'cash'
  if (version >= 3) value.pickupStart = input.pickupStart ?? null
  return digest(JSON.stringify(value))
}
const attempts = new Map()
const cloudStorage = Boolean(process.env.TURSO_DATABASE_URL || process.env.TURSO_AUTH_TOKEN)
const database = cloudStorage
  ? openCloudDatabase({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN })
  : openDatabase({ dataDir })
await database.initialize?.()
const storedState = await database.load()
const hasLegacyFile = !cloudStorage && existsSync(file)
if (!storedState && hasLegacyFile && !existsSync(file+".before-sqlite.json"))
  copyFileSync(file,file+".before-sqlite.json")
let db = storedState || (hasLegacyFile
  ? JSON.parse(readFileSync(file, "utf8"))
  : {
      menu: starterMenu.map(item => ({ ...item })),
      orders: [],
    })
let writeQueue = Promise.resolve()
let reloadState = false

async function commit(change) {
  const previous = structuredClone(db)
  let updated
  try {
    change()
    updated = db
  } finally {
    // Reads continue to see the previous committed state during a cloud write.
    db = previous
  }
  try {
    await database.save(updated)
  } catch (err) {
    reloadState = cloudStorage
    throw err
  }
  db = updated
}
if (hasLegacyFile && (db.schemaVersion || 1) < 2 && !existsSync(file + '.before-stores-v2.json'))
  copyFileSync(file, file + '.before-stores-v2.json')
if (hasLegacyFile && (db.schemaVersion || 1) < 3 && !existsSync(file + '.before-affordable-menu-v3.json'))
  copyFileSync(file, file + '.before-affordable-menu-v3.json')
const catalogChanged = migrateCatalog(db)
if (!storedState || catalogChanged) await database.save(db)
const staffAuth = createStaffAuth({ password })
const staffView = (order, user) => {
  const scoped = staffOrder(order, user, { aggregateStatus, amountDue })
  return scoped ? publicOrder(scoped, true) : null
}
function send(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  })
  res.end(JSON.stringify(value))
}
function error(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json'))
    error('Use a JSON request.', 415)
  let content = ""
  for await (const chunk of req) {
    content += chunk
    if (content.length > 20000) error("Request too large.", 413)
  }
  try {
    const value = JSON.parse(content)
    if (!value || typeof value !== "object" || Array.isArray(value))
      error("Invalid request.")
    return value
  } catch {
    error("Invalid request.")
  }
}
function staff(req) {
  const user = staffAuth.get(req.headers.authorization?.replace(/^Bearer /, ''))
  if (!user) error('Please sign in again.', 401)
  return user
}

const bearer = req => req.headers.authorization?.replace(/^Bearer /, '')
function requireStudent(req) {
  const student = studentAuth.get(bearer(req))
  if (!student) error('Your student session ended. Please sign in again.', 401)
  return student
}
function ownsOrder(req, order) {
  return order && (req.headers.authorization === `Bearer ${order.token}` ||
    (order.studentSrCode && studentAuth.get(bearer(req))?.srCode === order.studentSrCode))
}
function publicOrder(order, staffView=false) {
  const { token, requestId, retryKeyHash, requestHash, requestHashVersion, demoQrSessions, ...result } = order
  return { ...result, ...(result.counterPayments ? {counterPayments:result.counterPayments.map(payment=>paymentView(payment,staffView===true))} : {}), fulfillments: result.fulfillments?.map(part=>({ ...part, ...(part.payment ? { payment: paymentView(part.payment,staffView===true) } : {}) })) }
}
const transitions = {
  queued: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed"],
  completed: [],
  cancelled: [],
}
const server = http.createServer(async (req, res) => {
  let unlock
  async function lockForWrite() {
    const previousWrite = writeQueue
    writeQueue = new Promise(resolve => { unlock = resolve })
    await previousWrite
    if (reloadState) {
      const saved = await database.load()
      if (!saved) error('Order storage is temporarily unavailable. Try again shortly.', 503)
      db = saved
      reloadState = false
    }
  }
  async function writeBody() {
    const input = await body(req)
    await lockForWrite()
    return input
  }
  try {
    const path = new URL(req.url, "http://localhost").pathname
    if (req.method === "GET" && path === "/api/menu")
      return send(res, 200, {
        items: db.menu,
        stores: db.stores,
        sample: true,
        seatingStatus: db.seatingStatus ?? null,
        pickupSlots: pickupSlots(db.orders),
      })
    if(req.method==='POST'&&/^\/api\/orders\/[^/]+\/demo-qr$/.test(path)) {
      throttle(demoRequests,req.socket.remoteAddress,90,res,'demo QR requests')
      const input=await writeBody()
      const order=db.orders.find(order=>order.id===path.split('/').at(-2))
      const staffSession=staffAuth.get(bearer(req))
      if(!order||(!ownsOrder(req,order)&&!staffSession))error('Order not found.',404)
      if (staffSession) requireStoreAccess(staffSession, input.storeId || staffSession.storeId)
      const issued=issueDemoQr(order,input.storeId)
      if(!issued.existing) await commit(()=>{
        order.demoQrSessions=(order.demoQrSessions||[]).filter(qr=>qr.expiresAt>Date.now()||order.fulfillments.some(part=>part.payment?.demoQrId===qr.id))
        const confirmed=order.demoQrSessions.filter(qr=>order.fulfillments.some(part=>part.payment?.demoQrId===qr.id))
        const pending=order.demoQrSessions.filter(qr=>!confirmed.includes(qr)).slice(-10)
        order.demoQrSessions=[...confirmed,...pending]
        order.demoQrSessions.push(issued.session)
      })
      return send(res,200,{demo:true,...issued.session,expiresAt:new Date(issued.session.expiresAt).toISOString(),stores:issued.session.storeIds.map(id=>order.fulfillments.find(part=>part.storeId===id)).map(part=>({id:part.storeId,name:part.storeName,total:part.total}))})
    }
    if(req.method==='POST'&&/^\/api\/demo-qr\/[a-f0-9]{24}\/(preview|confirm)$/.test(path)) {
      throttle(demoRequests,req.socket.remoteAddress,90,res,'demo QR requests')
      const input=await body(req)
      const confirm=path.endsWith('/confirm')
      if (confirm) await lockForWrite()
      const found=findDemoQr(db.orders,path.split('/').at(-2),input)
      if(confirm) {
        if(input.acknowledgeDemo!==true)error('Acknowledge that this is a simulation with no real money.')
        const changes=prepareDemoConfirmation(found,db.orders)
        if(changes.length) await commit(()=>{
          for(const change of changes)change.part.payment=change.payment
          found.order.updatedAt=new Date().toISOString()
        })
        found.paid=true
      }
      const invoice=demoInvoice(found)
      const view=publicOrder(found.order)
      // QR holders receive only the selected store items, with no student identity.
      const receiptOrder=found.paid?{...view,counterPayments:undefined,name:'Demo QR payer',notes:'',customerType:'guest',studentSrCode:undefined,demoTransactionId:found.session.id,items:view.items.filter(item=>found.session.storeIds.includes(item.storeId||'legacy-counter')),fulfillments:view.fulfillments.filter(part=>found.session.storeIds.includes(part.storeId)),total:found.session.amountCents/100,amountDue:found.session.amountCents/100}:undefined
      return send(res,200,{invoice,...(receiptOrder?{order:receiptOrder}:{})})
    }
    if (req.method === 'POST' && path === '/api/student/login') {
      throttle(studentLogins, req.socket.remoteAddress, 30, res, 'sign-in attempts')
      const input = await body(req)
      return send(res, 200, studentAuth.login(input.srCode))
    }
    if (req.method === 'GET' && path === '/api/student/session')
      return send(res, 200, { student: requireStudent(req) })
    if (req.method === 'POST' && path === '/api/student/logout') {
      studentAuth.logout(bearer(req))
      return send(res, 200, { ok: true })
    }
    if (req.method === 'GET' && path === '/api/student/orders') {
      const student = requireStudent(req)
      return send(res, 200, { orders: db.orders.filter(order => order.studentSrCode === student.srCode).map(publicOrder) })
    }
    if (req.method === "POST" && path === "/api/staff/login") {
      const key = req.socket.remoteAddress,
        attempt = attempts.get(key)
      if (attempt && attempt.until > Date.now() && attempt.count >= 10)
        error("Too many attempts. Try again in 10 minutes.", 429)
      const input = await body(req)
      try {
        const result = staffAuth.login(input.username, input.password)
        attempts.delete(key)
        return send(res, 200, result)
      } catch (err) {
        if (err.status === 401) attempts.set(key, { count: attempt?.until > Date.now() ? attempt.count + 1 : 1, until: Date.now() + 600000 })
        throw err
      }
    }
    if (req.method === "POST" && path === "/api/staff/logout") {
      staffAuth.logout(bearer(req))
      return send(res, 200, { ok: true })
    }

    if (req.method === "POST" && path === "/api/orders") {
      // Trust the socket address, never client-supplied forwarding headers.
      const client = req.socket.remoteAddress
      throttle(orderAttempts, client, 60, res)
      const input = await writeBody()
      const student = req.headers.authorization ? requireStudent(req) : null
      const customerType = student ? 'student' : input.customerType === 'teacher' ? 'teacher' : 'guest'
      if (input.paymentMethod !== undefined && !['cash','gcash'].includes(input.paymentMethod))
        error('Choose Cash or GCash.')
      if (
        typeof input.requestId !== "string" ||
        !/^[a-zA-Z0-9-]{16,80}$/.test(input.requestId)
      )
        error("Invalid order reference.")
      if (typeof input.retryKey !== "string" || !/^[a-f0-9]{64}$/.test(input.retryKey))
        error("Invalid retry authorization.", 403)
      const previous = db.orders.find(
        (order) => order.requestId === input.requestId,
      )
      if (previous) {
        if ((previous.studentSrCode || null) !== (student?.srCode || null))
          error('This order belongs to a different ordering session.', 403)
        if ((previous.customerType || 'guest') !== customerType)
          error('This order reference was already used for a different customer type.', 409)
        const supplied = digest(input.retryKey)
        if (!previous.retryKeyHash || !timingSafeEqual(Buffer.from(previous.retryKeyHash, 'hex'), Buffer.from(supplied, 'hex')))
          error('Invalid retry authorization.', 403)
        if (previous.requestHash !== fingerprint(input, previous.requestHashVersion || 1)
          || (input.pickupStart !== undefined && input.pickupStart !== previous.pickupSlot?.start))
          error('This order reference was already used for different details. Restore the original details or start a new order.', 409)
        return send(res, 200, { order: publicOrder(previous), token: previous.token })
      }
      const name = typeof input.name === "string" ? input.name.trim() : ""
      if (name.length < 2 || name.length > 80)
        error("Enter your name (2–80 characters).")
      if (!["takeout", "dine-in"].includes(input.type))
        error("Choose an order type.")
      if (typeof input.notes !== "string" || input.notes.length > 300)
        error("Notes must be 300 characters or fewer.")
      if (
        !Array.isArray(input.items) ||
        !input.items.length
      )
        error("Add items to your order.")
      if (input.items.length > orderLimits.maxDistinctItems)
        error(`Maximum ${orderLimits.maxDistinctItems} different items per order. Remove an item and try again.`)
      const ids = new Set()
      const items = input.items.map((entry) => {
        if (!entry || typeof entry !== "object") error("Invalid item.")
        const item = db.menu.find((item) => item.id === entry.id)
        if (!item || item.soldOut)
          error(
            `${item?.name || "Item"} is unavailable. Please update your cart.`,
          )
        if (
          ids.has(entry.id) ||
          !Number.isInteger(entry.quantity) ||
          entry.quantity < 1 ||
          entry.quantity > 20
        )
          error("Invalid quantity. Maximum 20 per item.")
        ids.add(entry.id)
        const store = db.stores.find(store => store.id === item.storeId)
        if (!store) error('This item has no active store. Please contact staff.')
        return {
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: entry.quantity,
          storeId: store.id,
          storeName: store.name,
        }
      })
      const slot = input.pickupStart === undefined ? undefined
        : pickupSlots(db.orders).find(slot => slot.start === input.pickupStart)
      if (input.pickupStart !== undefined && (!slot || !slot.remaining))
        error('That pickup window is full or has closed. Choose another time.', 409)
      const pickupSequence = (db.pickupSequence ?? 0) + 1
      const order = {
        id: "LC-" + randomBytes(6).toString("hex").toUpperCase(),
        token: randomBytes(32).toString("hex"),
        requestId: input.requestId,
        retryKeyHash: digest(input.retryKey),
        requestHash: fingerprint(input, 3),
        requestHashVersion: 3,
        pickupNumber: 'P-' + String(pickupSequence).padStart(3, '0'),
        ...(slot ? { pickupSlot: { start: slot.start, end: slot.end } } : {}),
        name,
        customerType,
        ...(student ? { studentSrCode: student.srCode } : {}),
        type: input.type,
        notes: input.notes.trim(),
        items,
        fulfillments: groupItems(items),
        total:
          items.reduce(
            (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
            0,
          ) / 100,
        status: "queued",
        payment: "Pay at counter",
        preferredPaymentMethod: input.paymentMethod || 'cash',
        paymentRequired: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      order.amountDue = amountDue(order.fulfillments)
      if (input.expectedTotal !== order.total)
        error(
          "Menu prices changed. Review the updated total and submit again.",
          409,
        )
      throttle(newOrders, client, 10, res)
      await commit(() => {
        db.pickupSequence = pickupSequence
        db.orders.unshift(order)
      })
      return send(res, 201, { order: publicOrder(order), token: order.token })
    }
    if (req.method === "GET" && /^\/api\/orders\/[^/]+$/.test(path)) {
      const order = db.orders.find(
        (order) => order.id === path.split("/").at(-1),
      )
      if (!ownsOrder(req, order))
        error("Order not found.", 404)
      return send(res, 200, { order: publicOrder(order) })
    }
    if (
      req.method === "POST" &&
      /^\/api\/orders\/[^/]+\/cancel$/.test(path)
    ) {
      await lockForWrite()
      const id = path.split("/").at(-2)
      const order = db.orders.find((order) => order.id === id)
      if (!ownsOrder(req, order))
        error("Order not found.", 404)
      const parts = order.fulfillments || []
      if (parts.some(part => ['queued','preparing'].includes(part.status) && part.payment))
        error('Paid items require staff assistance before cancellation.',409)
      if (!parts.some((part) => ["queued", "preparing"].includes(part.status)))
        error("This order can no longer be cancelled.")
      await commit(() => {
        for (const part of parts) {
          if (["queued", "preparing"].includes(part.status)) {
            part.status = "cancelled"
          }
        }
        order.status = aggregateStatus(parts)
        order.amountDue = amountDue(parts)
        order.updatedAt = new Date().toISOString()
      })
      return send(res, 200, { order: publicOrder(order) })
    }
    if (path.startsWith("/api/staff/")) {
      const user = staff(req)
      if (req.method === 'GET' && path === '/api/staff/session') return send(res, 200, { user })
      if (req.method === 'PATCH' && path === '/api/staff/seating') {
        const input = await writeBody()
        if (!seatingStatuses.includes(input.seatingStatus)) error('Choose a seating status.')
        await commit(() => { db.seatingStatus = input.seatingStatus })
        return send(res, 200, { seatingStatus: db.seatingStatus })
      }
      if (req.method === 'POST' && /^\/api\/staff\/orders\/[^/]+\/counter-payment$/.test(path)) {
        const input = await writeBody()
        const order = db.orders.find(order => order.id === path.split('/').at(-2))
        if (!order) error('Order not found.',404)
        const prepared = prepareCounterPayment(order,input,db.orders,user.username)
        if (!prepared.duplicate) await commit(() => {
          for (const change of prepared.changes) change.part.payment = change.payment
          ;(order.counterPayments ||= []).push(prepared.collection)
          order.updatedAt = new Date().toISOString()
        })
        return send(res,prepared.duplicate?200:201,{order:staffView(order,user),collection:paymentView(prepared.collection,true)})
      }
      if (req.method === 'POST' && /^\/api\/staff\/orders\/[^/]+\/collect$/.test(path)) {
        await lockForWrite()
        const order = db.orders.find(order => order.id === path.split('/').at(-2))
        if (!order) error('Order not found.',404)
        const parts=order.fulfillments.filter(part=>part.status!=='cancelled')
        if (!parts.some(part=>part.status==='ready') || parts.some(part=>!['ready','completed'].includes(part.status) || (order.paymentRequired&&!part.payment))) error('All active stall items must be ready and paid before central pickup.',409)
        await commit(()=>{for(const part of parts)part.status='completed';order.status=aggregateStatus(order.fulfillments);order.updatedAt=new Date().toISOString()})
        return send(res,200,{order:staffView(order,user)})
      }
      if (req.method === 'POST' && /^\/api\/staff\/orders\/[^/]+\/payment$/.test(path)) {
        const input = await writeBody()
        const order = db.orders.find(order => order.id === path.split('/').at(-2))
        if (!order) error('Order not found.',404)
        requireStoreAccess(user, input.storeId)
        const prepared = preparePayment(order,input,db.orders)
        if (!prepared.duplicate) prepared.payment.recordedBy = user.username
        if (!prepared.duplicate) await commit(() => { prepared.part.payment = prepared.payment })
        return send(res,prepared.duplicate ? 200 : 201,{order:staffView(order,user)})
      }
      if (req.method === "GET" && path === "/api/staff/orders")
        return send(res, 200, { user, orders: db.orders.map(order=>staffView(order,user)).filter(Boolean) })
      if (
        req.method === "PATCH" &&
        /^\/api\/staff\/orders\/[^/]+$/.test(path)
      ) {
        const input = await writeBody(),
          order = db.orders.find((order) => order.id === path.split("/").at(-1))
        if (!order) error("Order not found.", 404)
        const fulfillment = order.fulfillments.find(part => part.storeId === input.storeId)
          || (!input.storeId && order.fulfillments.length === 1 ? order.fulfillments[0] : null)
        if (!fulfillment) error('Choose the store to update.')
        requireStoreAccess(user, fulfillment.storeId)
        if (!transitions[fulfillment.status].includes(input.status))
          error("That status change is not allowed.")
        if (input.status === 'completed' && order.paymentRequired && !fulfillment.payment)
          error('Record payment for this store before marking it collected.',409)
        if (input.status === 'cancelled' && fulfillment.payment)
          error('This store has a recorded payment. Refund assistance is required before cancellation.',409)
        await commit(() => {
          fulfillment.status = input.status
          order.status = aggregateStatus(order.fulfillments)
          order.amountDue = amountDue(order.fulfillments)
          order.updatedAt = new Date().toISOString()
        })
        return send(res, 200, { order: staffView(order,user) })
      }
      if (req.method === "PATCH" && /^\/api\/staff\/menu\/[^/]+$/.test(path)) {
        const input = await writeBody(),
          item = db.menu.find((item) => item.id === path.split("/").at(-1))
        if (!item) error("Item not found.", 404)
        requireStoreAccess(user, item.storeId)
        if (
          typeof input.soldOut !== "boolean" ||
          !Number.isFinite(input.price) ||
          input.price <= 0 ||
          input.price > 10000 ||
          Math.abs(input.price * 100 - Math.round(input.price * 100)) > 0.000001
        )
          error("Enter a valid peso price and availability.")
        await commit(() => {
          item.soldOut = input.soldOut
          item.price = input.price
        })
        return send(res, 200, { item })
      }
    }
    if (path.startsWith("/api/")) error("Endpoint not found.", 404)
    if (!["GET", "HEAD"].includes(req.method)) error("Method not allowed.", 405)
    const dist = resolve(root, "dist")
    let target = resolve(dist, "." + decodeURIComponent(path))
    if (!target.startsWith(dist + sep) && target !== dist)
      error("Not found.", 404)
    if (!existsSync(target) || statSync(target).isDirectory())
      target = resolve(dist, "index.html")
    if (!existsSync(target))
      return send(res, 503, { error: "Build the app or run npm run dev." })
    const mime = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".webp": "image/webp",
    }
    res.writeHead(200, {
      "Content-Type": mime[extname(target)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    })
    res.end(req.method === "HEAD" ? undefined : readFileSync(target))
  } catch (err) {
    if (!err.status) console.error(err.message)
    send(res, err.status || 500, {
      error: err.status
        ? err.message
        : "Could not save your changes. Please try again.",
    })
  } finally {
    unlock?.()
  }
})
server.listen(
  Number(process.env.API_PORT || 3001),
  process.env.API_HOST || "127.0.0.1",
  () => {
    console.log(`Cafeteria server ready on port ${server.address().port}.`)
    console.log(cloudStorage ? "Database: Turso cloud SQLite" : `Database: SQLite (${database.filename})`)
    console.log(
      process.env.STAFF_PASSWORD
        ? "Staff password configured from environment."
        : "Staff password is in data/staff-password.txt. Keep this file private.",
    )
  },
)
