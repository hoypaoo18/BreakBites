import { createHash, randomBytes } from 'node:crypto'

function fail(message, status=400) { throw Object.assign(new Error(message), {status}) }
export function cents(value) {
  if (typeof value!=='number' || !Number.isFinite(value) || value<0 || value>10000000 || Math.abs(value*100-Math.round(value*100))>0.000001)
    fail('Enter a valid peso amount with at most two decimal places.')
  return Math.round(value*100)
}
const referenceKey = value => value.replace(/[\s-]/g,'').toUpperCase()
const businessDate = date => {
  const parts = new Intl.DateTimeFormat('en', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
  return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('')
}
export function preparePayment(order, input, orders, now=new Date()) {
  const part=order.fulfillments?.find(part=>part.storeId===input.storeId)
  if (!part) fail('Choose the store receiving this payment.')
  if (typeof input.requestId!=='string' || !/^[a-f0-9]{64}$/.test(input.requestId)) fail('Invalid payment reference.')
  if (!['cash','gcash'].includes(input.method)) fail('Choose Cash or GCash.')
  const amount=cents(part.total)
  let received=amount,reference=''
  if(input.method==='cash') {
    received=cents(input.received)
    if(received<amount) fail('Cash received is less than the store total.')
  } else {
    reference=typeof input.reference==='string'?input.reference.trim():''
    if(!/^[A-Za-z0-9 -]{6,40}$/.test(reference) || referenceKey(reference).length<6) fail('Enter the GCash transaction reference (6–40 letters or digits).')
    if(input.confirmed!==true) fail('Confirm that this store received the correct GCash amount.')
  }
  const hash=createHash('sha256').update(JSON.stringify({storeId:part.storeId,method:input.method,received,reference:referenceKey(reference)})).digest('hex')
  if(part.payment) {
    if(part.payment.requestId===input.requestId && part.payment.requestHash===hash) return {payment:part.payment,duplicate:true,part}
    fail('This store order already has a payment. Refresh to view its receipt.',409)
  }
  if(part.status==='cancelled') fail('A cancelled store order cannot receive payment.',409)
  if(part.status==='completed') fail('This completed order has no recorded payment. It needs manual reconciliation.',409)
  if(input.method==='gcash' && orders.some(order=>order.fulfillments?.some(part=>part.payment?.method==='gcash' && referenceKey(part.payment.reference)===referenceKey(reference))))
    fail('This GCash reference has already been recorded. Check the transaction before continuing.',409)
  return {duplicate:false,part,payment:{
    status:'paid',method:input.method,amount:amount/100,received:received/100,change:(received-amount)/100,
    ...(reference?{reference}:{}),
    receiptNumber:`LC-R-${businessDate(now)}-${randomBytes(6).toString('hex').toUpperCase()}`,
    paidAt:now.toISOString(),recordedBy:'Staff counter',requestId:input.requestId,requestHash:hash,
  }}
}
export function paymentView(payment, staff=false) {
  if(!payment) return undefined
  const {requestId,requestHash,...result}=payment
  if(result.reference && !staff) result.reference=`••••${referenceKey(result.reference).slice(-4)}`
  return result
}

export function prepareCounterPayment(order, input, orders, recordedBy, now = new Date()) {
  if (typeof input.requestId !== 'string' || !/^[a-f0-9]{64}$/.test(input.requestId)) fail('Invalid payment reference.')
  if (!['cash','gcash'].includes(input.method)) fail('Choose Cash or GCash.')
  const reference = typeof input.reference === 'string' ? input.reference.trim() : ''
  const requestHash = createHash('sha256').update(JSON.stringify({method:input.method,received:input.received,reference:referenceKey(reference),expectedTotal:input.expectedTotal})).digest('hex')
  const previous = order.counterPayments?.find(payment => payment.requestId === input.requestId)
  if (previous) {
    if (previous.requestHash !== requestHash) fail('This payment reference was already used for different details.',409)
    return { duplicate:true, collection:previous, changes:[] }
  }
  const parts = order.fulfillments.filter(part => !part.payment && !['cancelled','completed'].includes(part.status))
  const amount = parts.reduce((sum,part) => sum + cents(part.total),0)
  if (!amount) fail('There is no unpaid balance to collect.',409)
  if (input.expectedTotal !== amount/100) fail('The unpaid balance changed. Refresh before collecting payment.',409)
  const received = input.method === 'cash' ? cents(input.received) : amount
  if (received < amount) fail('Cash received is less than the order balance.')
  const id = randomBytes(12).toString('hex')
  // Prepare every allocation before committing any: one GCash reference belongs to this one collection.
  const changes = parts.map(part => {
    const result = preparePayment(order,{...input,storeId:part.storeId,requestId:createHash('sha256').update(input.requestId+':'+part.storeId).digest('hex'),received:part.total},orders,now)
    return { part, payment:{...result.payment,recordedBy,collectionId:id,collectedAtCounter:true} }
  })
  const collection = { id, requestId:input.requestId, requestHash, storeIds:parts.map(part=>part.storeId), method:input.method,
    amount:amount/100,received:received/100,change:(received-amount)/100,...(input.method==='gcash'?{reference}:{}),
    receiptNumber:`LC-C-${businessDate(now)}-${randomBytes(6).toString('hex').toUpperCase()}`,paidAt:now.toISOString(),recordedBy }
  return { duplicate:false,collection,changes }
}
