import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preparePayment,paymentView,cents} from './payments.mjs'
const ref = 'a'.repeat(64)
const order = () => ({total:60,fulfillments:[{storeId:'kitchen',storeName:'Kitchen',total:60,status:'queued'}]})

test('cash payment uses the stored store total, validates cents and records exact change',()=>{
  const o=order()
  const result=preparePayment(o,{storeId:'kitchen',requestId:ref,method:'cash',received:100,amount:1},[])
  assert.equal(result.payment.amount,60)
  assert.equal(result.payment.change,40)
  assert.equal(result.payment.received,100)
  assert.match(result.payment.receiptNumber,/^LC-R-/)
  for(const received of [undefined,null,59,-1,60.001,Infinity,10000001])
    assert.throws(()=>preparePayment(o,{storeId:'kitchen',requestId:ref,method:'cash',received},[]),err=>err.status===400)
  assert.equal(cents(60.01),6001)
  o.fulfillments[0].payment=result.payment
  const duplicate=preparePayment(o,{storeId:'kitchen',requestId:ref,method:'cash',received:100},[])
  assert.equal(duplicate.duplicate,true)
  assert.equal(duplicate.payment.receiptNumber,result.payment.receiptNumber)
  assert.throws(()=>preparePayment(o,{storeId:'kitchen',requestId:ref,method:'cash',received:101},[]),err=>err.status===409)
  assert.throws(()=>preparePayment(o,{storeId:'kitchen',requestId:'b'.repeat(64),method:'cash',received:100},[]),err=>err.status===409)
})
test('manual GCash requires confirmation, prevents reused references and redacts internal fields',()=>{
  const o=order(),input={storeId:'kitchen',requestId:ref,method:'gcash',reference:'DEMO-GCASH-1234',confirmed:true}
  assert.throws(()=>preparePayment(o,{...input,confirmed:false},[]),err=>err.status===400)
  assert.throws(()=>preparePayment(o,{...input,reference:'123'},[]),err=>err.status===400)
  const paid=preparePayment(o,input,[]).payment
  o.fulfillments[0].payment=paid
  assert.throws(()=>preparePayment(order(),{...input,reference:'demo gcash 1234'},[o]),err=>err.status===409)
  const customer=paymentView(paid)
  assert.equal(customer.reference,'••••1234')
  assert.equal(customer.requestId,undefined)
  assert.equal(customer.requestHash,undefined)
  assert.equal(paymentView(paid,true).reference,'DEMO-GCASH-1234')
})
test('cancelled and historical completed orders cannot be falsely marked newly paid',()=>{
  for(const status of ['cancelled','completed']) {
    const o=order();o.fulfillments[0].status=status
    assert.throws(()=>preparePayment(o,{storeId:'kitchen',requestId:ref,method:'cash',received:60},[]),err=>err.status===409)
    assert.equal(o.fulfillments[0].payment,undefined)
  }
})
test('receipt numbers use the Manila business date across UTC midnight boundaries',()=>{
  const result=preparePayment(order(),{storeId:'kitchen',requestId:ref,method:'cash',received:60},[],new Date('2026-12-09T16:30:00.000Z'))
  assert.match(result.payment.receiptNumber,/^LC-R-20261210-/)
  assert.equal(result.payment.paidAt,'2026-12-09T16:30:00.000Z')
})
