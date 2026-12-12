export const seatingStatuses = ['available', 'limited', 'full']

const minutes = 60_000
const windowMs = 10 * minutes
const leadMs = 5 * minutes
const slotCapacity = 5

export function pickupSlots(orders, now = Date.now()) {
  const first = Math.ceil((now + leadMs) / windowMs) * windowMs
  const counts = new Map()
  for (const order of orders) {
    if (order.status === 'cancelled' || !order.pickupSlot) continue
    const start = order.pickupSlot.start
    counts.set(start, (counts.get(start) || 0) + 1)
  }
  return Array.from({ length: 6 }, (_, index) => {
    const time = first + index * windowMs
    const start = new Date(time).toISOString()
    return {
      start,
      end: new Date(time + windowMs).toISOString(),
      remaining: Math.max(0, slotCapacity - (counts.get(start) || 0)),
    }
  })
}
