import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {openDatabase} from './database.mjs'
import {migrateCatalog,starterMenu} from './catalog.mjs'

function fixture(t) {
  const dataDir=mkdtempSync(resolve(tmpdir(),'breakbite-sqlite-'))
  const handles=[]
  const open=()=>{const handle=openDatabase({dataDir});handles.push(handle);return handle}
  t.after(()=>{for(const handle of handles)try{handle.close()}catch{};rmSync(dataDir,{recursive:true,force:true})})
  const state={menu:structuredClone(starterMenu),orders:[]};migrateCatalog(state)
  state.orders.push({id:'storage-order',name:'Storage check',token:'private-owner-token',studentSrCode:'23-00001',status:'queued',total:60,items:[{id:'adobo',storeId:'kitchen',name:'Historical name',quantity:1,price:60}],fulfillments:[{storeId:'kitchen',storeName:'Historical stall',status:'queued',total:60,payment:{status:'paid',method:'gcash',amount:60,received:60,change:0,simulated:true,reference:'DEMOQR-storage-1',receiptNumber:'STORAGE-RECEIPT',paidAt:'2026-12-10T00:00:00Z',demoQrId:'storage-qr'}}],demoQrSessions:[{id:'storage-qr',token:'private-qr-token',expiresAt:123456,amountCents:6000,storeIds:['kitchen']}],counterPayments:[]})
  return {dataDir,open,state}
}
test('SQLite round-trip preserves order snapshots, references, private tokens and QR sessions',t=>{
  const {open,state}=fixture(t),db=open()
  assert.equal(db.load(),null);db.save(state);assert.deepEqual(db.load(),state)
  const restarted=open();assert.deepEqual(restarted.load(),state)
  const reader=new DatabaseSync(db.filename,{readOnly:true})
  try{assert.equal(reader.prepare('SELECT amount_cents FROM payments').get().amount_cents,6000);assert.equal(reader.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(reader.prepare('SELECT COUNT(*) count FROM qr_sessions').get().count,1)}finally{reader.close()}
})
test('failed database writes roll back all rows and retain the previous committed state',t=>{
  const {open,state}=fixture(t),db=open();db.save(state)
  const bad=structuredClone(state);bad.menu[0].price=99;bad.orders.push({...structuredClone(state.orders[0]),id:'duplicate-receipt'})
  assert.throws(()=>db.save(bad));assert.deepEqual(db.load(),state)
  state.menu[0].price=65;db.save(state);assert.deepEqual(db.load(),state)
})
test('a second stale API state cannot overwrite committed database changes',t=>{
  const {open,state}=fixture(t),first=open();first.save(state)
  const second=open();second.load();state.menu[0].price=66;first.save(state)
  assert.throws(()=>second.save({...state,orders:[]}),{status:409})
  assert.deepEqual(first.load(),state)
})
