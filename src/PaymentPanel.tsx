import { useRef, useState } from "react"
import { CreditCard, Printer } from "lucide-react"
import { money, type Fulfillment, type Order, type PaymentInput, type PaymentMethod } from "./menu"
import { secureReference } from "./order-reference"
import { printReceipt } from "./Receipt"
import GCashVerification from "./GCashVerification"
import QrPaymentReference from './QrPaymentReference'

export default function PaymentPanel({ order, part, busy, onPayment }: {
  order: Order, part: Fulfillment, busy: boolean,
  onPayment?: (order: Order, input: PaymentInput) => Promise<Order | undefined>
}) {
  const [method, setMethod] = useState<PaymentMethod>(order.preferredPaymentMethod || "cash")
  const [received, setReceived] = useState("")
  const [reference, setReference] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [autoPrint, setAutoPrint] = useState(true)
  const [error, setError] = useState("")
  const requestId = useRef(secureReference())
  const paid = part.payment
  function printPaid() {
    try { printReceipt(order,part.storeId,"paid") } catch { setError("Could not open printing. Please try again.") }
  }
  if (part.status === "cancelled") return null
  return <div className={`pos-payment ${paid ? "pos-paid" : ""} ${paid?.method === 'gcash' ? 'pos-gcash-confirmed' : ''}`}>
    <div className="pos-payment-heading"><strong><CreditCard size={17} />{paid ? paid.method === 'gcash' ? "GCash payment confirmed" : "Payment recorded" : "Payment / POS"}</strong><span>{paid ? paid.simulated ? "Test mode" : "Paid" : order.paymentRequired ? "Unpaid" : "Not recorded"}</span></div>
    {error && <p className="text-error" role="alert">{error}</p>}
    {paid ? <><div className="pos-confirmed-amount"><span>Amount paid</span><strong>{money(paid.amount)}</strong></div><dl className="pos-payment-details"><div><dt>Payment method</dt><dd>{paid.method === "cash" ? "Cash" : "GCash"}</dd></div>
      {paid.method === "cash" ? <><div><dt>{paid.collectedAtCounter ? "Allocated cash" : "Cash received"}</dt><dd>{money(paid.received)}</dd></div><div><dt>Change</dt><dd>{money(paid.change)}</dd></div></> : <div><dt>{paid.simulated ? 'Test reference' : 'GCash reference'}</dt><dd>{paid.reference}</dd></div>}
      <div><dt>Receipt number</dt><dd>{paid.receiptNumber}</dd></div><div><dt>Confirmed at</dt><dd>{new Date(paid.paidAt).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}</dd></div></dl>
      {paid.method === 'gcash' && !paid.simulated && <p className="muted">Received payment manually verified by counter staff.</p>}
      {onPayment && <QrPaymentReference payment={paid} storeName={part.storeName}/>}
      <button type="button" className="secondary" onClick={printPaid}><Printer size={15} />{paid.simulated ? "Print test receipt" : "Print paid receipt"}</button>
      {onPayment && ["queued","preparing"].includes(part.status) && <p className="muted">A recorded payment cannot be cancelled here. Contact the counter for refund assistance.</p>}
    </> : onPayment && part.status !== "completed" ? <form onSubmit={async event => {
      event.preventDefault(); if (busy) return; setError("")
      const result = await onPayment(order,{ storeId:part.storeId, requestId:requestId.current, method,
        ...(method === "cash" ? { received:Number(received) } : { reference, confirmed }) })
      if (!result) { setError("Payment was not confirmed. Check the error message and try again."); return }
      if (autoPrint) { try { printReceipt(result,part.storeId,"paid") } catch { setError("Payment is saved. Use Print paid receipt to print again.") } }
    }}>
      <p className="pos-amount-due">Store total <strong>{money(part.total)}</strong></p>
      <label>Payment method<select disabled={busy} value={method} onChange={event => { setMethod(event.target.value as PaymentMethod); setConfirmed(false); setReference(""); setError("") }}><option value="cash">Cash</option><option value="gcash">GCash · Already paid outside BreakBite</option></select></label>
      {method === "cash" ? <><label>Cash received (₱)<input type="number" inputMode="decimal" min={part.total} max="10000000" step="0.01" required value={received} disabled={busy} onChange={event => setReceived(event.target.value)} /></label>
        <p className="pos-change">Change <strong>{money(Math.max(0,Math.round((Number(received || 0)-part.total)*100)/100))}</strong></p></>
        : <GCashVerification amount={part.total} busy={busy} confirmed={confirmed} reference={reference} onConfirmed={setConfirmed} onReference={setReference}/>}

      <label className="check-label"><input type="checkbox" checked={autoPrint} disabled={busy} onChange={event => setAutoPrint(event.target.checked)} />Open print dialog after recording payment</label>
      <button type="submit" className="primary" disabled={busy || (method === "cash" ? !received || Number(received)<part.total : !confirmed || reference.trim().length<6)}>{busy ? "Saving payment…" : method === "cash" ? "Record cash payment" : !confirmed ? "Waiting for customer payment" : reference.trim().length<6 ? "Enter the transaction reference" : "Save verified GCash payment"}</button>
    </form> : <p className="muted">{part.status === "completed" ? "Historical payment was not recorded in this version." : `Pay at the central counter using ${order.preferredPaymentMethod === "gcash" ? "GCash or cash" : "cash or GCash"}. Staff confirms payment.`}</p>}
  </div>
}
