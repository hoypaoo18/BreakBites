import {useState} from "react"
import QRCode from "qrcode"
import {QrCode,Download,ExternalLink} from "lucide-react"
import {api,money,type Order} from "./menu"
import {printReceipt} from "./Receipt"

export default function DemoQr({order,storeId,authorization,staffDisplay=false}: {order:Order,storeId?:string,authorization:string,staffDisplay?:boolean}) {
  const [qr,setQr]=useState<{image:string,url:string,expires:string,amount:number}|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const parts=(order.fulfillments||[]).filter(part=>(!storeId||part.storeId===storeId)&&!part.payment&&!['cancelled','completed'].includes(part.status))
  if(!parts.length) return !storeId&&order.fulfillments?.some(part=>part.payment?.simulated)?<button type="button" className="secondary" onClick={()=>{try{printReceipt(order,undefined,"demo")}catch{setError("Could not open demo receipt printing.")}}}>Print test payment receipt</button>:null
  async function generate() {
    if(busy)return
    setBusy(true);setError("")
    try {
      const result=await api<{id:string,token:string,amountCents:number,expiresAt:string}>(`/orders/${order.id}/demo-qr`,{method:"POST",headers:{Authorization:`Bearer ${authorization}`},body:JSON.stringify(storeId?{storeId}:{})})
      const url=new URL(`/demo-pay/${result.id}`,location.origin)
      url.searchParams.set("amount",String(result.amountCents));url.searchParams.set("currency","PHP");url.hash=`token=${result.token}`
      const image=await QRCode.toDataURL(url.href,{width:320,margin:4,errorCorrectionLevel:"M",color:{dark:"#10243aff",light:"#ffffffff"}})
      setQr({image,url:url.href,expires:result.expiresAt,amount:result.amountCents/100})
    }catch(err){setError((err as Error).message)}finally{setBusy(false)}
  }
  return <section className="demo-qr-panel" aria-label={storeId?"Store demo QR payment":"Order demo QR payment"}>
    <h3>{staffDisplay?'Customer payment QR':'GCash QR payment'}</h3><small>BreakBite test wallet</small>
    <button type="button" className="primary" disabled={busy} onClick={()=>void generate()}><QrCode size={17}/>{busy?"Generating QR…":qr?"Refresh QR":"Generate payment QR"}</button>
    {error&&<p className="text-error" role="alert">{error}</p>}
    {qr&&<div className="demo-qr-result"><strong className="demo-qr-amount">{money(qr.amount)}</strong><img src={qr.image} alt="BreakBite test payment QR" width={320} height={320}/><small>Expires {new Date(qr.expires).toLocaleTimeString("en-PH")}</small>
      {staffDisplay?<p role="status">Waiting for customer payment confirmation…</p>:<a className="primary" href={qr.url} target="_blank" rel="noreferrer"><ExternalLink size={15}/>Open test wallet</a>}
      <a className="secondary" href={qr.image} download={`breakbite-demo-${order.id}.png`}><Download size={15}/>Download QR</a>
      {!staffDisplay&&<a className="secondary" href="/demo-scan" target="_blank" rel="noreferrer">Scan payment QR</a>}
    </div>}
  </section>
}
