import {randomBytes,timingSafeEqual,createHash} from 'node:crypto'
import {cents,preparePayment} from './payments.mjs'
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})}
const eligible=part=>!part.payment&&!['cancelled','completed'].includes(part.status)

export function issueDemoQr(order,storeId,now=Date.now()) {
  const parts=order.fulfillments?.filter(part=>(!storeId||part.storeId===storeId)&&eligible(part))||[]
  if(!parts.length)fail('There are no unpaid items available for this demo QR.',409)
  const storeIds=parts.map(part=>part.storeId).sort()
  const amountCents=parts.reduce((sum,part)=>sum+cents(part.total),0)
  const previous=order.demoQrSessions?.find(qr=>qr.expiresAt>now&&qr.amountCents===amountCents&&JSON.stringify(qr.storeIds)===JSON.stringify(storeIds))
  if(previous)return {session:previous,existing:true}
  return {existing:false,session:{id:randomBytes(12).toString('hex'),token:randomBytes(32).toString('hex'),storeIds,amountCents,currency:'PHP',createdAt:now,expiresAt:now+15*60*1000}}
}
export function findDemoQr(orders,id,input,now=Date.now()) {
  const order=orders.find(order=>order.demoQrSessions?.some(qr=>qr.id===id))
  const session=order?.demoQrSessions.find(qr=>qr.id===id)
  if(!session||typeof input.token!=='string'||!/^[a-f0-9]{64}$/.test(input.token)||!timingSafeEqual(Buffer.from(session.token,'hex'),Buffer.from(input.token,'hex')))fail('Demo QR not found or invalid.',404)
  if(input.amountCents!==session.amountCents)fail('The QR amount does not match the saved order. Generate a new QR.',409)
  const parts=session.storeIds.map(id=>order.fulfillments.find(part=>part.storeId===id))
  const paid=parts.every(part=>part?.payment?.simulated===true&&part.payment.demoQrId===session.id)
  if(paid)return {order,session,parts,paid:true}
  if(session.expiresAt<=now)fail('This demo QR expired. Generate a new QR from the order.',410)
  if(parts.some(part=>!part||!eligible(part))||parts.reduce((sum,part)=>sum+cents(part.total),0)!==session.amountCents)
    fail('This order changed or was paid elsewhere. Generate a new QR for the remaining balance.',409)
  return {order,session,parts,paid:false}
}
export function prepareDemoConfirmation(found,orders) {
  if(found.paid)return []
  return found.parts.map((part,index)=>{
    const result=preparePayment(found.order,{storeId:part.storeId,requestId:createHash('sha256').update(`demo:${found.session.id}:${part.storeId}`).digest('hex'),method:'gcash',reference:`DEMOQR-${found.session.id}-${index+1}`,confirmed:true},orders)
    return {part,payment:{...result.payment,simulated:true,demoQrId:found.session.id,recordedBy:'Demo QR simulator'}}
  })
}
export function demoInvoice(found) {
  return {demo:true,id:found.session.id,orderId:found.order.id,amountCents:found.session.amountCents,currency:'PHP',expiresAt:new Date(found.session.expiresAt).toISOString(),status:found.paid?'paid':'pending',stores:found.parts.map(part=>({id:part.storeId,name:part.storeName,total:part.total})),reference:`DEMOQR-${found.session.id}`}
}
