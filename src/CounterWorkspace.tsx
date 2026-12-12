import {useRef,useState} from 'react'
import {money,orderStores,paymentSummary,pickupWindowLabel,statusLabel,type Order,type CounterPaymentInput} from './menu'
import {secureReference} from './order-reference'
import {printReceipt} from './Receipt'
import DemoQr from './DemoQr'
import GCashVerification from './GCashVerification'
import QrPaymentReference from './QrPaymentReference'

export default function CounterWorkspace({orders,busy,token,onPayment,onCollect}:{orders:Order[],busy:boolean,token:string,onPayment:(order:Order,input:CounterPaymentInput)=>Promise<Order|undefined>,onCollect:(order:Order)=>Promise<void>}) {
  const [search,setSearch]=useState('')
  const query = search.trim().toLowerCase()
  const visible = orders.filter(order =>
    orderStores(order).some(part => !['cancelled', 'completed'].includes(part.status))
    && [order.pickupNumber, order.id, order.name, order.studentSrCode]
      .some(value => value?.toLowerCase().includes(query))
  ).sort((first, second) =>
    (first.pickupSlot?.start ?? first.createdAt).localeCompare(second.pickupSlot?.start ?? second.createdAt)
  )
  const allocations=new Map<string,{name:string,cash:number,gcash:number,demo:number}>()
  for(const order of orders)for(const part of orderStores(order))if(part.payment){
    const row=allocations.get(part.storeId)||{name:part.storeName,cash:0,gcash:0,demo:0}
    row[part.payment.simulated?'demo':part.payment.method]+=Math.round(part.payment.amount*100)
    allocations.set(part.storeId,row)
  }
  return <section className="counter-workspace"><h2>Central cashier & pickup</h2>
    <label className="counter-search">Find order or customer<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Pickup number, order ID, name or SR code"/></label>
    <details className="counter-allocation-report"><summary>Stall allocation records</summary><div className="counter-table-scroll"><table aria-label="Stall payment allocations"><thead><tr><th>Stall</th><th>Cash</th><th>Manual GCash</th><th>Demo only</th></tr></thead><tbody>{[...allocations].map(([id,row])=><tr key={id}><th>{row.name}</th><td>{money(row.cash/100)}</td><td>{money(row.gcash/100)}</td><td>{money(row.demo/100)}</td></tr>)}</tbody></table></div>{!allocations.size&&<p>No payments recorded yet.</p>}</details>
    {!visible.length&&<div className="empty panel"><h3>No active orders in this view</h3><p>New orders appear automatically. Clear the search to view all active orders.</p></div>}
    <div className="staff-ticket-grid">{visible.map(order=><CounterTicket key={order.id} order={order} busy={busy} token={token} onPayment={onPayment} onCollect={onCollect}/>)}</div>
  </section>
}
function CounterTicket({order,busy,token,onPayment,onCollect}:{order:Order,busy:boolean,token:string,onPayment:(order:Order,input:CounterPaymentInput)=>Promise<Order|undefined>,onCollect:(order:Order)=>Promise<void>}) {
  const parts=orderStores(order),summary=paymentSummary(order)
  const unpaid=parts.filter(part=>!part.payment&&!['cancelled','completed'].includes(part.status))
  const due=Math.round(unpaid.reduce((sum,part)=>sum+Math.round(part.total*100),0))/100
  const [method,setMethod]=useState<'cash'|'gcash'>('cash'),[received,setReceived]=useState(''),[reference,setReference]=useState(''),[confirmed,setConfirmed]=useState(false),[printing,setPrinting]=useState(true),[error,setError]=useState('')
  const requestId=useRef(secureReference())
  const canCollect=parts.some(part=>part.status==='ready')&&parts.filter(part=>part.status!=='cancelled').every(part=>['ready','completed'].includes(part.status)&&(!order.paymentRequired||part.payment))
  function print(id:string){try{printReceipt(order,undefined,'counter',id)}catch{setError('Could not open receipt printing.')}}
  return <article className="staff-ticket counter-ticket"><div className="staff-ticket-heading"><div><span className="eyebrow">{order.id}</span><h3>{order.name}</h3></div><span className="staff-order-type">{order.type==='takeout'?'Takeout':'Dine in'}</span></div>
    {order.pickupNumber && <p className="pickup-number">Pickup {order.pickupNumber}</p>}
    {order.pickupSlot && <p className="pickup-hint">{pickupWindowLabel(order.pickupSlot)}</p>}
    <p className="staff-ticket-meta">{new Date(order.createdAt).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}{order.studentSrCode ? ` · SR ${order.studentSrCode}` : ""}</p>
    <div className={`counter-payment-status ${due === 0 ? 'is-paid' : ''}`} role="status">{due === 0 ? parts.some(part=>part.payment?.simulated) ? 'Test payment confirmed · Customer confirmation received' : 'Paid at counter' : `Awaiting payment · ${money(due)}`}</div>
    {order.notes&&<p className="staff-notes">Customer note: {order.notes}</p>}
    <div className="counter-allocations">{parts.map(part=><section key={part.storeId}><div><strong>{part.storeName}</strong><span>{statusLabel[part.status]}</span></div><p>{order.items.filter(item=>(item.storeId||'legacy-counter')===part.storeId).map(item=>`${item.quantity} × ${item.name}`).join(', ')}</p><div><span>{part.status==='cancelled'?'Cancelled':part.payment?.simulated?'Paid · Test mode':part.payment?'Allocated / paid':'Unpaid allocation'}</span><strong>{money(part.status==='cancelled'?0:part.total)}</strong></div>{part.payment&&<QrPaymentReference payment={part.payment} storeName={part.storeName}/>}</section>)}</div>
    <div className="pos-order-summary"><span>Order total <strong>{money(summary.total)}</strong></span><span>Balance <strong>{money(due)}</strong></span></div>
    {error&&<p className="text-error" role="alert">{error}</p>}
    {due>0&&<form className="counter-payment-form" onSubmit={async event=>{event.preventDefault();if(busy)return;setError('');const result=await onPayment(order,{requestId:requestId.current,method,expectedTotal:due,...(method==='cash'?{received:Number(received)}:{reference,confirmed})});if(!result)return;requestId.current=secureReference();setReceived('');setReference('');setConfirmed(false);const collection=result.counterPayments?.at(-1);if(printing&&collection){try{printReceipt(result,undefined,'counter',collection.id)}catch{setError('Payment saved. Use Print counter receipt to print again.')}}}}>
      <h4>Collect one payment · {money(due)}</h4><label>Counter payment method<select value={method} disabled={busy} onChange={event=>{setMethod(event.target.value as 'cash'|'gcash');setConfirmed(false);setReference('')}}><option value="cash">Cash</option><option value="gcash">GCash · Already paid outside BreakBite</option></select></label>
      {method==='cash'?<><label>Cash received at counter (₱)<input type="number" min={due} max="10000000" step="0.01" inputMode="decimal" required disabled={busy} value={received} onChange={event=>setReceived(event.target.value)}/></label><p>Change <strong>{money(Math.max(0,Math.round((Number(received||0)-due)*100)/100))}</strong></p></>:<><GCashVerification amount={due} busy={busy} confirmed={confirmed} reference={reference} onConfirmed={setConfirmed} onReference={setReference}/></>}

      <label className="check-label"><input type="checkbox" checked={printing} onChange={event=>setPrinting(event.target.checked)}/>Print counter receipt after payment</label><button className="primary full" disabled={busy||(method==='cash'? !received||Number(received)<due:!confirmed||reference.trim().length<6)}>{method==='cash'?`Collect ${money(due)} & allocate to stalls`:!confirmed?'Waiting for customer payment':reference.trim().length<6?'Enter the transaction reference':'Save GCash payment & allocate to stalls'}</button>
    </form>}
    {order.counterPayments?.map(collection=><button type="button" className="secondary" key={collection.id} onClick={()=>print(collection.id)}>Print counter receipt · {money(collection.amount)}</button>)}
    {(due>0||parts.some(part=>part.payment?.simulated))&&<details className="staff-demo-tools"><summary>Test QR payment / receipt</summary><DemoQr order={order} authorization={token} staffDisplay/></details>}
    <button type="button" className="primary full counter-collect" disabled={busy||!canCollect} title={!canCollect?"All active items must be ready and paid":undefined} onClick={()=>void onCollect(order)}>Mark order collected at counter</button>
  </article>
}
