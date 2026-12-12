import {money} from './menu'

export default function GCashVerification({amount,busy,confirmed,reference,onConfirmed,onReference}:{amount:number,busy:boolean,confirmed:boolean,reference:string,onConfirmed:(value:boolean)=>void,onReference:(value:string)=>void}) {
  return <section className="gcash-verification">
    <h4>{confirmed?'Record the received GCash payment':'Waiting for customer payment'}</h4>
    <label className="check-label"><input type="checkbox" required disabled={busy} checked={confirmed} onChange={event=>{onConfirmed(event.target.checked);if(!event.target.checked)onReference('')}}/>I checked the counter’s GCash transaction history and verified receipt of {money(amount)}.</label>
    <label>Reference from successful payment<input type="text" autoComplete="off" required minLength={6} maxLength={40} disabled={busy||!confirmed} value={reference} placeholder={confirmed?'Enter the received transaction reference':'Available after received payment is verified'} onChange={event=>onReference(event.target.value)}/></label>
  </section>
}
