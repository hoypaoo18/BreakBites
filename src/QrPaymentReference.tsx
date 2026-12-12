import type { PaymentRecord } from './menu'

export default function QrPaymentReference({payment,storeName}:{payment:PaymentRecord,storeName:string}) {
  if(!payment.simulated||!payment.reference)return null
  return <div className="qr-saved-reference"><label>{storeName} automatic QR reference<input type="text" value={payment.reference} readOnly autoComplete="off"/></label></div>
}
