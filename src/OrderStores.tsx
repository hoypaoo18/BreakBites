import { money, orderStores, statusLabel, type Order, type Status, type PaymentInput } from './menu'
import PaymentPanel from './PaymentPanel'
const next: Partial<Record<Status, {
  status: Status
  label: string
}>> = {
  queued: { status: 'preparing', label: 'Confirm & prepare' },
  preparing: { status: 'ready', label: 'Mark ready' },
  ready: { status: 'completed', label: 'Mark collected' },
}
export default function OrderStores({order, storeFilter = 'all', busy = false, compact = false, onStatus, onPayment}: {
  order: Order
  storeFilter?: string
  compact?: boolean
  busy?: boolean
  onStatus?: (storeId: string, status: Status) => void
  onPayment?: (order: Order, input: PaymentInput) => Promise<Order | undefined>
}) {
  return <div className="store-order-sections">{orderStores(order).filter(part => storeFilter === 'all' || part.storeId === storeFilter).map(part => <section className="store-order-section" key={part.storeId}>
    <div className="store-order-heading"><h3>{part.storeName}</h3><span className={`status status-${part.status}`}>{statusLabel[part.status]}</span></div>
    <div className="receipt-lines">{order.items.filter(item => (item.storeId || 'legacy-counter') === part.storeId).map(item => <div key={item.id}><span>{item.quantity} × {item.name}</span><strong>{money(item.price * item.quantity)}</strong></div>)}</div>
    <div className="store-order-total"><span>{part.status === 'cancelled' ? 'Cancelled · Nothing due' : part.status === 'completed' ? 'Collected order amount' : part.payment?.simulated ? 'Paid · Test mode' : part.payment ? 'Paid at this store' : 'Stall allocation'}</span><strong>{money(part.status === 'cancelled' ? 0 : part.total)}</strong></div>
    {!onStatus && part.status === 'ready' && <p className="store-pickup-note">Ready from {part.storeName}. Show order {order.id} at the central counter{part.payment ? ' to collect your paid items.' : ' and pay at the counter before collecting.'}</p>}

    {onStatus && <div className="staff-actions">{next[part.status] && <button type="button" className="primary" disabled={busy || (part.status === 'ready' && !!order.paymentRequired && !part.payment)} onClick={() => onStatus(part.storeId, next[part.status]!.status)}>{next[part.status]!.label}</button>}{['queued','preparing'].includes(part.status) && !part.payment && <button type="button" className="danger-button" disabled={busy} onClick={() => { if(window.confirm(`Cancel only the ${part.storeName} items in order ${order.id}?`)) onStatus(part.storeId,'cancelled') }}>Cancel this store order</button>}{part.status === 'ready' && order.paymentRequired && !part.payment && <p className="muted">Record payment before collection.</p>}</div>}
    {compact ? <details className="staff-payment-details" key={part.payment?.receiptNumber || "unpaid"} open={!!part.payment?.simulated}><summary>{part.payment?.simulated ? 'Paid · Test mode' : part.payment ? 'Paid · View receipt' : 'Unpaid · Open payment / POS'}<strong>{money(part.status === 'cancelled' ? 0 : part.total)}</strong></summary><PaymentPanel order={order} part={part} busy={busy} onPayment={onPayment}/></details> : <PaymentPanel order={order} part={part} busy={busy} onPayment={onPayment}/>}
  </section>)}</div>
}
