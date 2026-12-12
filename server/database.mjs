import {DatabaseSync} from 'node:sqlite'
import {readFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

// One API process owns the in-memory working state; SQLite is durable storage.
export function openDatabase({dataDir}) {
  mkdirSync(dataDir,{recursive:true})
  const filename=resolve(dataDir,'breakbite.sqlite')
  const sql=new DatabaseSync(filename,{timeout:5000})
  sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
  const meta=key=>sql.prepare('SELECT value FROM metadata WHERE key=?').get(key)?.value
  let revision=Number(meta('revision')||0)
  const parse=row=>JSON.parse(row.payload)
  const rows=table=>sql.prepare(`SELECT * FROM ${table} ORDER BY position`).all()
  return {
    filename,
    load() {
      sql.exec('BEGIN')
      try {
      revision=Number(meta('revision')||0)
      if(!meta('initialized')) { sql.exec('COMMIT'); return null }
      const state=JSON.parse(meta('state'))
      state.stores=rows('stores').map(parse)
      state.menu=rows('menu_items').map(parse)
      state.orders=rows('orders').map(row=>({...parse(row),items:[],fulfillments:[]}))
      const orders=new Map(state.orders.map(order=>[order.id,order]))
      const parts=new Map()
      for(const row of rows('order_items'))orders.get(row.order_id).items.push(parse(row))
      for(const row of rows('fulfillments')) {
        const part=parse(row)
        orders.get(row.order_id).fulfillments.push(part)
        parts.set(JSON.stringify([row.order_id,row.store_id]),part)
      }
      for(const row of sql.prepare('SELECT * FROM payments').all())parts.get(JSON.stringify([row.order_id,row.store_id])).payment=parse(row)
      for(const row of rows('counter_payments'))(orders.get(row.order_id).counterPayments ||= []).push(parse(row))
      for(const row of rows('qr_sessions'))(orders.get(row.order_id).demoQrSessions ||= []).push(parse(row))
      sql.exec('COMMIT')
      return state
      } catch(error) { sql.exec('ROLLBACK'); throw error }
    },
    save(state) {
      sql.exec('BEGIN IMMEDIATE')
      try {
        if(Number(meta('revision')||0)!==revision)throw Object.assign(new Error('Database changed in another server. Restart this API before saving.'),{status:409})
        // All rows change within one transaction; historical item snapshots stay intact.
        sql.exec('DELETE FROM orders; DELETE FROM menu_items; DELETE FROM stores;')
        const store=sql.prepare('INSERT INTO stores VALUES(?,?,?)')
        state.stores.forEach((row,i)=>store.run(row.id,i,JSON.stringify(row)))
        const menuInsert=sql.prepare('INSERT INTO menu_items VALUES(?,?,?,?,?)')
        state.menu.forEach((row,i)=>menuInsert.run(row.id,row.storeId,Math.round(row.price*100),i,JSON.stringify(row)))
        const orderInsert=sql.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?)')
        const itemInsert=sql.prepare('INSERT INTO order_items VALUES(?,?,?,?,?)')
        const partInsert=sql.prepare('INSERT INTO fulfillments VALUES(?,?,?,?,?,?)')
        const paymentInsert=sql.prepare('INSERT INTO payments VALUES(?,?,?,?,?,?,?,?)')
        const collectionInsert=sql.prepare('INSERT INTO counter_payments VALUES(?,?,?,?,?)')
        const qrInsert=sql.prepare('INSERT INTO qr_sessions VALUES(?,?,?,?,?)')
        state.orders.forEach((order,i)=>{
          const {items,fulfillments,counterPayments,demoQrSessions,...header}=order
          if(counterPayments)header.counterPayments=[]
          if(demoQrSessions)header.demoQrSessions=[]
          orderInsert.run(order.id,order.studentSrCode||null,order.status,Math.round(order.total*100),i,JSON.stringify(header))
          items.forEach((item,j)=>itemInsert.run(order.id,item.id,item.storeId||'legacy-counter',j,JSON.stringify(item)))
          fulfillments.forEach((part,j)=>{
            const {payment,...row}=part
            partInsert.run(order.id,part.storeId,part.status,Math.round(part.total*100),j,JSON.stringify(row))
            if(payment)paymentInsert.run(order.id,part.storeId,Math.round(payment.amount*100),payment.method,payment.simulated?1:0,payment.reference||null,payment.receiptNumber,JSON.stringify(payment))
          })
          counterPayments?.forEach((payment,j)=>collectionInsert.run(payment.id,order.id,Math.round(payment.amount*100),j,JSON.stringify(payment)))
          demoQrSessions?.forEach((qr,j)=>qrInsert.run(qr.id,order.id,qr.expiresAt,j,JSON.stringify(qr)))
        })
        const {stores,menu,orders,...metadata}=state
        const upsert=sql.prepare('INSERT INTO metadata VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
        upsert.run('state',JSON.stringify(metadata));upsert.run('initialized','1');upsert.run('schema_version','1');upsert.run('revision',String(revision+1))
        sql.exec('COMMIT');revision++
      }catch(error){sql.exec('ROLLBACK');throw error}
    },
    close(){sql.close()},
  }
}
