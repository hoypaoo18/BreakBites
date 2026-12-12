import {test} from 'node:test'
import assert from 'node:assert/strict'
import {migrateCatalog,starterMenu} from './catalog.mjs'
import {readFileSync,existsSync} from 'node:fs'

test('store migration preserves edited prices and historical orders and runs once',()=>{
  const old={menu:[{...starterMenu.find(item=>item.id==='adobo'),price:92,soldOut:true}],orders:[{
    id:'earlier-order',status:'completed',total:184,token:'existing-customer-key',
    items:[{id:'adobo',name:'Chicken Adobo',price:92,quantity:2}],
  }]}
  delete old.menu[0].storeId
  assert.equal(migrateCatalog(old),true)
  assert.equal(old.stores.length,9)
  assert.equal(old.menu.length,36)
  assert.equal(old.menu[0].price,92)
  assert.equal(old.menu[0].soldOut,true)
  assert.equal(old.orders[0].token,'existing-customer-key')
  assert.equal(old.orders[0].total,184)
  assert.equal(old.orders[0].fulfillments[0].storeId,'legacy-counter')
  assert.equal(old.orders[0].fulfillments[0].status,'completed')
  assert.equal(old.orders[0].items[0].price,92)
  const snapshot=JSON.stringify(old)
  assert.equal(migrateCatalog(old),false)
  assert.equal(JSON.stringify(old),snapshot)
})

test('affordable menu migration changes starter prices but preserves staff edits and historical orders', () => {
  const previous = JSON.parse(readFileSync(new URL('./menu-v2.json', import.meta.url), 'utf8'))
  const db = { schemaVersion: 2, stores: [{id:'custom-store', name:'Custom store'}], menu: structuredClone(previous), orders: [{
    id:'saved-order',token:'keep-token',requestId:'keep-reference',status:'completed',total:170,
    items:[{id:'adobo', name:'Chicken Adobo', price:85, quantity:2,storeId:'kitchen'}],
    fulfillments:[{storeId:'kitchen',storeName:'Home-style Kitchen',total:170,status:'completed'}],amountDue:170,
  }] }
  db.menu.find(item => item.id === 'menudo').price = 57
  db.menu.find(item => item.id === 'menudo').description = 'Staff description'
  db.menu.find(item => item.id === 'adobo').soldOut = true
  const history = JSON.stringify(db.orders)
  assert.equal(migrateCatalog(db),true)
  assert.equal(db.schemaVersion,3)
  assert.equal(db.menu.find(item=>item.id==='adobo').price,60)
  assert.equal(db.menu.find(item=>item.id==='adobo').soldOut,true)
  assert.equal(db.menu.find(item=>item.id==='menudo').price,57)
  assert.equal(db.menu.find(item=>item.id==='menudo').description,'Staff description')
  assert.equal(db.stores[0].name,'Custom store')
  assert.equal(JSON.stringify(db.orders),history)
  for (const item of db.menu) {
    assert.match(item.image,/^\/food\/[a-z-]+\.webp$/)
    assert.ok(existsSync(new URL('../public' + item.image, import.meta.url)))
    assert.ok(Number.isInteger(item.imageTile) && item.imageTile >= 0 && item.imageTile <= 3)
  }
  db.menu[0].price=62
  const snapshot=JSON.stringify(db)
  assert.equal(migrateCatalog(db),false)
  assert.equal(JSON.stringify(db),snapshot)
})


test('nutrition backfill preserves staff changes, zero calories, custom items and order history',()=>{
  const db={schemaVersion:3,menu:[{id:'adobo',price:99,soldOut:true,description:'Staff portion'},{id:'water',caloriesKcal:0},{id:'custom'}],orders:[{items:[{id:'adobo',price:85}]}]}
  const history=JSON.stringify(db.orders)
  assert.equal(migrateCatalog(db),true)
  assert.equal(db.menu[0].caloriesKcal,starterMenu.find(i=>i.id==='adobo').caloriesKcal)
  assert.equal(db.menu[0].price,99)
  assert.equal(db.menu[0].description,'Staff portion')
  assert.equal(db.menu[0].soldOut,true)
  assert.equal(db.menu[1].caloriesKcal,0)
  assert.equal(db.menu[2].caloriesKcal,undefined)
  assert.equal(JSON.stringify(db.orders),history)
  assert.equal(migrateCatalog(db),false)
})
