export const paymentUpdateKey = 'breakbite.payment-update.v1'

// A local hint for other tabs; the server remains the source of payment truth.
export function notifyPaymentUpdate() {
  try { localStorage.setItem(paymentUpdateKey, `${Date.now()}-${Math.random()}`) } catch {}
}
