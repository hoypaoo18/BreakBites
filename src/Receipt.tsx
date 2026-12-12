import { createRoot } from "react-dom/client"
import { flushSync } from "react-dom"
import { money, orderStores, paymentSummary, pickupWindowLabel, type Order } from "./menu"

export function printReceipt(order: Order, storeId?: string, kind: "order" | "paid" | "demo" | "counter" = "order", collectionId?: string) {
  const part = storeId ? orderStores(order).find(part => part.storeId === storeId) : undefined
  if (kind === "paid" && !part?.payment) throw new Error("Payment has not been recorded for this store.")
  if (kind === "demo" && !orderStores(order).some(part => part.payment?.simulated)) throw new Error("No simulated payment recorded.")
  if (kind === "counter" && !order.counterPayments?.some(payment => payment.id === collectionId)) throw new Error("Counter payment not found.")
  const host = document.createElement("section")
  host.className = "pos-print-root"
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(<Receipt order={order} storeId={storeId} kind={kind} collectionId={collectionId} />))
    window.print()
  } finally { root.unmount(); host.remove() }
}

export function Receipt({ order, storeId, kind, collectionId }: { order: Order, storeId?: string, kind: "order" | "paid" | "demo" | "counter", collectionId?: string }) {
  const collection = kind === "counter" ? order.counterPayments?.find(payment => payment.id === collectionId) : undefined
  const parts = orderStores(order).filter(part => (!storeId || part.storeId === storeId) && (kind !== "demo" || part.payment?.simulated) && (!collection || collection.storeIds.includes(part.storeId)))
  const payment = kind === "paid" ? parts[0]?.payment : undefined
  const summary = paymentSummary(order)
  const includesDemo = parts.some(part => part.payment?.simulated)
  const demo = kind === "demo" || !!payment?.simulated
  return <article className="pos-receipt">
    <h1>Lian Cafeteria</h1><p>BSU Nasugbu Campus · BreakBite</p>
    <h2>{demo ? "DEMO PAYMENT RECEIPT" : collection ? "CENTRAL COUNTER RECEIPT" : payment ? "PAYMENT RECEIPT" : "ORDER SLIP"}</h2>
    {(demo || includesDemo) && <p><strong>SIMULATION ONLY · NO REAL MONEY</strong></p>}
    <p>{collection ? collection.receiptNumber : payment ? payment.receiptNumber : "Not proof of payment"}</p>
    <dl><div><dt>Order</dt><dd>{order.id}</dd></div>
      {order.pickupNumber && <div><dt>Pickup number</dt><dd>{order.pickupNumber}</dd></div>}
      {order.pickupSlot && <div><dt>Pickup window</dt><dd>{pickupWindowLabel(order.pickupSlot)}</dd></div>}
      <div><dt>Customer</dt><dd>{order.name}</dd></div>
      {order.studentSrCode && <div><dt>SR code</dt><dd>{order.studentSrCode}</dd></div>}
      <div><dt>Type</dt><dd>{order.type === "dine-in" ? "Dine in" : "Takeout"}</dd></div>
      <div><dt>Date</dt><dd>{new Date(collection?.paidAt || payment?.paidAt || (kind === "demo" ? parts[0]?.payment?.paidAt : undefined) || order.createdAt).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</dd></div></dl>
    {parts.map(part => <section key={part.storeId}>
      <h3>{part.storeName}</h3>
      {part.status === "cancelled" && <p>CANCELLED · Nothing due</p>}
      <table><thead><tr><th>Qty / item</th><th>Amount</th></tr></thead><tbody>
        {order.items.filter(item => (item.storeId || "legacy-counter") === part.storeId).map(item => <tr key={item.id}><td>{item.quantity} × {item.name}<small>{money(item.price)} each</small></td><td>{money(item.price*item.quantity)}</td></tr>)}
      </tbody></table><div className="receipt-total"><span>Store total</span><strong>{money(part.status === "cancelled" ? 0 : part.total)}</strong></div>
      {demo && part.payment && <p>Demo receipt: {part.payment.receiptNumber}<br/>Simulated amount: {money(part.payment.amount)}</p>}
      {!payment && !demo && !collection && <p>{part.payment ? ` ${part.payment.simulated ? "Demo paid (no real money)" : "Paid"} · ${part.payment.method === "cash" ? "Cash" : "GCash"}` : part.status === "cancelled" ? "Cancelled" : "Payment not recorded"}</p>}
    </section>)}
    {collection ? <><div className="receipt-total"><span>PAID AT COUNTER</span><strong>{money(collection.amount)}</strong></div><dl><div><dt>Method</dt><dd>{collection.method === 'cash' ? 'Cash' : 'GCash (manual)'}</dd></div>{collection.method === 'cash' ? <><div><dt>Cash received</dt><dd>{money(collection.received)}</dd></div><div><dt>Change</dt><dd>{money(collection.change)}</dd></div></> : <div><dt>Reference</dt><dd>{collection.reference}</dd></div>}<div><dt>Cashier</dt><dd>{collection.recordedBy}</dd></div></dl><p>Store totals above are recorded allocations. No automatic bank or wallet transfer.</p></> : kind === "demo" ? <><div className="receipt-total"><span>SIMULATED PAID</span><strong>{money(parts.reduce((sum,part)=>sum+(part.payment?.amount||0),0))}</strong></div><p>GCash-style demo. No money transferred.</p></> : payment ? <><div className="receipt-total"><span>{demo ? "SIMULATED PAID" : "PAID"}</span><strong>{money(payment.amount)}</strong></div>
      <dl><div><dt>Method</dt><dd>{demo ? "GCash demo" : payment.method === "cash" ? "Cash" : "GCash (manual)"}</dd></div>
        {payment.method === "cash" ? <><div><dt>{payment.collectedAtCounter ? "Allocated cash" : "Cash received"}</dt><dd>{money(payment.received)}</dd></div><div><dt>Change</dt><dd>{money(payment.change)}</dd></div></>
          : <div><dt>GCash reference</dt><dd>{payment.reference}</dd></div>}
        <div><dt>Recorded by</dt><dd>{payment.recordedBy}</dd></div></dl>
      {payment.method === "gcash" && <p>{demo ? "Simulation only. No money transferred." : "Payment manually confirmed by staff."}</p>}
    </> : <><div className="receipt-total"><span>ORDER TOTAL</span><strong>{money(summary.total)}</strong></div>
      <div className="receipt-total"><span>Recorded paid</span><strong>{money(summary.paid)}</strong></div>
      <div className="receipt-total"><span>{summary.unrecorded ? "Payment record" : "BALANCE"}</span><strong>{summary.unrecorded ? "Unrecorded" : money(summary.balance)}</strong></div>
      <p>Preferred payment: {order.preferredPaymentMethod === "gcash" ? "GCash (manual)" : "Cash"}</p>
      <p>Pay and collect at the central counter. Staff coordinates with each stall.</p></>}
    {order.notes && <p className="receipt-note">Note: {order.notes}</p>}
    <footer>Thank you. Keep this system receipt for your records.</footer>
  </article>
}
