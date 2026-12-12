export type StaffUser = { username: string, role: "staff" }
import orderLimits from "../shared/order-limits.json"
export const MAX_DISTINCT_ITEMS = orderLimits.maxDistinctItems

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

export type StudentSession = {
  token: string
  student: { srCode: string }
  expiresAt: string
}

export type IdCustomer = "teacher" | "guest"

export type FoodItem = {
  id: string
  name: string
  description: string
  storeId: string
  price: number
  category: string
  soldOut: boolean
  image?: string
  caloriesKcal?: number
  imageTile?: number
}

export type FoodStore = {
  id: string
  name: string
  description: string
  icon: string
}
export type Fulfillment = {
  storeId: string
  storeName: string
  status: Status
  total: number
  payment?: PaymentRecord
}
export type PaymentMethod = "cash" | "gcash"
export type PaymentRecord = {
  status: "paid"
  method: PaymentMethod
  amount: number
  received: number
  change: number
  reference?: string
  receiptNumber: string
  paidAt: string
  recordedBy: string
  simulated?: boolean
  collectionId?: string
  collectedAtCounter?: boolean
  demoQrId?: string
}
export type PaymentInput = {
  storeId: string
  requestId: string
  method: PaymentMethod
  received?: number
  reference?: string
  confirmed?: boolean
}
export type CartLine = {
  id: string
  quantity: number
}

export const seatingLabels = {
  available: "Seats available",
  limited: "Limited",
  full: "Full",
}
export type SeatingStatus = keyof typeof seatingLabels
export type PickupWindow = { start: string; end: string }
export type PickupSlot = PickupWindow & { remaining: number }

const pickupDay = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", month: "short", day: "numeric",
})
const pickupTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit",
})
export function pickupWindowLabel(window: PickupWindow) {
  return `${pickupDay.format(new Date(window.start))} · ${pickupTime.format(new Date(window.start))}–${pickupTime.format(new Date(window.end))}`
}

export type Status = "queued" | "preparing" | "ready" | "completed" | "cancelled"

export type CounterPayment = { id:string, storeIds:string[], method:PaymentMethod, amount:number, received:number, change:number, reference?:string, receiptNumber:string, paidAt:string, recordedBy:string }
export type CounterPaymentInput = { requestId:string, method:PaymentMethod, expectedTotal:number, received?:number, reference?:string, confirmed?:boolean }

export type Order = {
  counterPayments?: CounterPayment[]
  id: string
  pickupNumber?: string
  pickupSlot?: PickupWindow
  name: string
  studentSrCode?: string
  customerType?: "student" | "teacher" | "guest"
  type: "takeout" | "dine-in"
  notes: string

  items: {
    id: string
    name: string
    price: number
    quantity: number
    storeId?: string
    storeName?: string
  }[]

  total: number
  amountDue?: number
  fulfillments?: Fulfillment[]
  status: Status
  payment: string
  preferredPaymentMethod?: PaymentMethod
  paymentRequired?: boolean
  demoTransactionId?: string
  createdAt: string
  updatedAt: string
}

export function orderStores(order: Order): Fulfillment[] {
  return order.fulfillments || [{ storeId: 'legacy-counter', storeName: 'Cafeteria counter (earlier order)', status: order.status, total: order.total }]
}
export function paymentSummary(order: Order) {
  const active = orderStores(order).filter(part => part.status !== "cancelled")
  const total = active.reduce((sum,part) => sum + Math.round(part.total * 100), 0)
  const paid = active.reduce((sum,part) => sum + Math.round((part.payment?.amount || 0) * 100), 0)
  return { total: total / 100, paid: paid / 100, balance: Math.max(0,total-paid) / 100,
    unrecorded: !order.paymentRequired && active.some(part => !part.payment) }
}
export const money = (value: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    value,
  )

export const statusLabel: Record<Status, string> = {
  queued: "Awaiting confirmation",
  preparing: "Preparing",
  ready: "Ready for pickup",
  completed: "Completed",
  cancelled: "Cancelled",
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response

  try {
    response = await fetch("/api" + path, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", ...options.headers },
    })
  } catch {
    throw new Error("Cannot connect to the cafeteria. Please try again.")
  }

  let result

  try {
    result = await response.json()
  } catch {
    throw new Error(
      "The ordering service is unavailable. Please try again shortly.",
    )
  }

  if (!response.ok)
    throw new ApiError(result.error || "Something went wrong. Please try again.", response.status)

  return result
}
