import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve, sep } from "node:path"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import {starterStores,starterMenu} from "./catalog.mjs"

test("customer and staff ordering workflow", async (t) => {
  const tempRoot = resolve(tmpdir()),
    dataDir = mkdtempSync(resolve(tempRoot, "lian-api-test-"))
  let processHandle, base
  const password = randomUUID()
  async function start() {
    processHandle = spawn(process.execPath, ["server/index.mjs"], {
      env: {
        ...process.env,
        DATA_DIR: dataDir,
        API_PORT: "0",
        STAFF_PASSWORD: password,
      },
      stdio: ["ignore", "pipe", "pipe"],
    })
    base = await new Promise((resolveBase, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Server startup timed out")),
        10000,
      )
      processHandle.stdout.on("data", (chunk) => {
        const match = chunk.toString().match(/ready on port (\d+)/)
        if (match) {
          clearTimeout(timeout)
          resolveBase(`http://127.0.0.1:${match[1]}`)
        }
      })
      processHandle.once("error", (err) => {
        clearTimeout(timeout)
        reject(err)
      })
      processHandle.once("exit", (code) => {
        clearTimeout(timeout)
        reject(new Error(`Server exited ${code}`))
      })
    })
  }
  async function stop() {
    if (processHandle && processHandle.exitCode === null) {
      const exited = once(processHandle, "exit")
      processHandle.kill()
      await exited
    }
  }
  t.after(async () => {
    await stop()
    if (
      !resolve(dataDir).startsWith(tempRoot + sep) ||
      !dataDir.includes("lian-api-test-")
    )
      throw new Error("Unsafe cleanup path")
    rmSync(dataDir, { recursive: true, force: true })
  })
  const legacySnapshot=JSON.stringify({schemaVersion:3,stores:starterStores,menu:starterMenu,orders:[]},null,2)
  writeFileSync(resolve(dataDir,"cafeteria.json"),legacySnapshot)
  await start()
  async function request(path, method = "GET", body, token) {
    if (path === "/staff/login" && body) body = { username: "staff", ...body }
    const response = await fetch(base + "/api" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    return { status: response.status, value: await response.json(), retryAfter: response.headers.get("retry-after") }
  }
  await t.test('legacy JSON is imported once, backed up, and replaced by SQLite persistence',()=>{
    assert.equal(readFileSync(resolve(dataDir,'cafeteria.json'),'utf8'),legacySnapshot)
    assert.equal(readFileSync(resolve(dataDir,'cafeteria.json.before-sqlite.json'),'utf8'),legacySnapshot)
    assert.ok(existsSync(resolve(dataDir,'breakbite.sqlite')))
    assert.equal(readFileSync(resolve(dataDir,'breakbite.sqlite')).subarray(0,16).toString(),'SQLite format 3\0')
  })
  const payload = {
    requestId: randomUUID(),
    retryKey: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
    name: "Workflow Check",
    type: "takeout",
    notes: "No utensils",
    items: [{ id: "adobo", quantity: 2, price: 1 }],
    expectedTotal: 120,
  }
  let receipt, staffToken, posReceipt, posCashReceiptNo
  await t.test(
    "menu is explicit sample data; staff data is protected",
    async () => {
      const menu = await request("/menu")
      assert.equal(menu.status, 200)
      assert.equal(menu.value.sample, true)
      assert.equal(menu.value.items.length, 36)
      assert.equal(menu.value.stores.length, 9)
      for (const store of menu.value.stores) {
        assert.equal(menu.value.items.filter(item => item.storeId === store.id).length, 4)
      }
      assert.equal((await request("/staff/orders")).status, 401)
      assert.equal(
        (await request("/staff/login", "POST", { password: "wrong" })).status,
        401,
      )
      const login = await request("/staff/login", "POST", { password })
      assert.equal(login.status, 200)
      staffToken = login.value.token
    },
  )
  await t.test(
    "empty, malformed, duplicate, excessive and sold-out items are rejected",
    async () => {
      for (const items of [
        [],
        [null],
        [{ id: "missing", quantity: 1 }],
        [{ id: "adobo", quantity: 0 }],
        [{ id: "adobo", quantity: 1.5 }],
        [{ id: "adobo", quantity: 21 }],
        [{ id: "bibingka", quantity: 1 }],
        [
          { id: "adobo", quantity: 1 },
          { id: "adobo", quantity: 1 },
        ],
      ]) {
        assert.equal(
          (await request("/orders", "POST", { ...payload, items })).status,
          400,
        )
      }
      assert.equal(
        (await request("/orders", "POST", { ...payload, name: " " })).status,
        400,
      )
      assert.equal(
        (await request("/orders", "POST", { ...payload, expectedTotal: 1 }))
          .status,
        409,
      )
      assert.equal((await request("/orders", "POST", null)).status, 400)
    },
  )
  await t.test(
    "server calculates totals, saves snapshot and deduplicates retries",
    async () => {
      const result = await request("/orders", "POST", payload)
      assert.equal(result.status, 201)
      receipt = result.value
      assert.equal(receipt.order.total, 120)
      assert.equal(receipt.order.items[0].price, 60)
      assert.equal(receipt.order.status, "queued")
      const duplicate = await request("/orders", "POST", payload)
      assert.equal(duplicate.status, 200)
      assert.equal(duplicate.value.order.id, receipt.order.id)
      assert.equal((await request("/orders/" + receipt.order.id)).status, 404)
      assert.equal(
        (
          await request(
            "/orders/" + receipt.order.id,
            "GET",
            undefined,
            "wrong",
          )
        ).status,
        404,
      )
      assert.equal(
        (
          await request(
            "/orders/" + receipt.order.id,
            "GET",
            undefined,
            receipt.token,
          )
        ).status,
        200,
      )
      const orders = await request(
        "/staff/orders",
        "GET",
        undefined,
        staffToken,
      )
      assert.equal(orders.value.orders.length, 1)
      assert.equal(orders.value.orders[0].token, undefined)
    },
  )
  await t.test('retry authorization blocks reference-only theft and changed payloads', async () => {
    for (const retryKey of [undefined, 'a'.repeat(64)]) {
      const result = await request('/orders', 'POST', { ...payload, retryKey })
      assert.equal(result.status, 403)
      assert.equal(result.value.token, undefined)
      assert.equal(result.value.order, undefined)
    }
    const changed = await request('/orders', 'POST', { ...payload, name: 'Someone else' })
    assert.equal(changed.status, 409)
    assert.equal(changed.value.token, undefined)
    const retry = await request('/orders', 'POST', payload)
    assert.equal(retry.status, 200)
    assert.equal(retry.value.token, receipt.token)
    for (const key of ['retryKeyHash', 'requestHash', 'retryKey', 'requestId'])
      assert.equal(retry.value.order[key], undefined)
    const staffOrders = await request('/staff/orders', 'GET', undefined, staffToken)
    assert.equal(staffOrders.value.orders[0].retryKeyHash, undefined)
    assert.equal(staffOrders.value.orders[0].requestHash, undefined)
  })
  await t.test('30 distinct items are accepted and 31 receive a precise limit error', async () => {
    const menu = await request('/menu')
    const available = menu.value.items.filter(item => !item.soldOut)
    for (const count of [31, 30]) {
      const selected = available.slice(0, count)
      const result = await request('/orders', 'POST', {
        ...payload, requestId: randomUUID(),
        items: selected.map(item => ({ id: item.id, quantity: 1 })),
        expectedTotal: selected.reduce((total, item) => total + item.price, 0),
      })
      assert.equal(result.status, count === 30 ? 201 : 400)
      if (count === 31) assert.match(result.value.error, /Maximum 30 different items/)
    }
  })
  await t.test(
    "staff menu edits persist and cannot change an existing order total",
    async () => {
      assert.equal(
        (
          await request("/staff/menu/adobo", "PATCH", {
            price: 90,
            soldOut: false,
          })
        ).status,
        401,
      )
      for (const price of [-1, 0, 90.001, 10001])
        assert.equal(
          (
            await request(
              "/staff/menu/adobo",
              "PATCH",
              { price, soldOut: false },
              staffToken,
            )
          ).status,
          400,
        )
      assert.equal(
        (
          await request(
            "/staff/menu/adobo",
            "PATCH",
            { price: 90, soldOut: false },
            staffToken,
          )
        ).status,
        200,
      )
      assert.equal(
        (
          await request("/orders", "POST", {
            ...payload,
            requestId: randomUUID(),
    retryKey: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
          })
        ).status,
        409,
      )
      assert.equal(
        (
          await request(
            "/orders/" + receipt.order.id,
            "GET",
            undefined,
            receipt.token,
          )
        ).value.order.total,
        120,
      )
      assert.equal(
        (
          await request(
            "/staff/menu/adobo",
            "PATCH",
            { price: 90, soldOut: true },
            staffToken,
          )
        ).status,
        200,
      )
      assert.equal(
        (
          await request("/orders", "POST", {
            ...payload,
            requestId: randomUUID(),
    retryKey: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
            expectedTotal: 180,
          })
        ).status,
        400,
      )
    },
  )
  await t.test(
    "staff drives status transitions; unauthorized and skipped transitions fail",
    async () => {
      const path = "/staff/orders/" + receipt.order.id
      assert.equal(
        (await request(path, "PATCH", { status: "preparing" })).status,
        401,
      )
      assert.equal(
        (await request(path, "PATCH", { status: "ready" }, staffToken)).status,
        400,
      )
      for (const status of ["preparing", "ready", "completed"]) {
        if (status === 'completed') {
          assert.equal((await request(path,'PATCH',{status},staffToken)).status,409)
          assert.equal((await request(path+'/payment','POST',{storeId:'kitchen',requestId:'1'.repeat(64),method:'cash',received:200},staffToken)).status,201)
        }
        assert.equal(
          (await request(path, "PATCH", { status }, staffToken)).status,
          200,
        )
        assert.equal(
          (
            await request(
              "/orders/" + receipt.order.id,
              "GET",
              undefined,
              receipt.token,
            )
          ).value.order.status,
          status,
        )
      }
      assert.equal(
        (await request(path, "PATCH", { status: "queued" }, staffToken)).status,
        400,
      )
    },
  )
  await t.test('mixed-store orders keep separate prices, identities and readiness', async () => {
    const result = await request('/orders','POST',{
      ...payload, requestId: randomUUID(), expectedTotal: 100,
      items: [{id:'tapsilog',quantity:1,storeId:'drinks'}, {id:'water',quantity:2}],
    })
    assert.equal(result.status,201)
    const mixed = result.value
    assert.equal(mixed.order.fulfillments.length,2)
    assert.equal(mixed.order.items[0].storeId,'silog')
    assert.equal(mixed.order.items[0].storeName,'Silog Station')
    assert.equal(mixed.order.items[1].storeId,'drinks')
    assert.equal(mixed.order.total,100)
    assert.equal(mixed.order.amountDue,100)
    const path='/staff/orders/'+mixed.order.id
    assert.equal((await request(path,'PATCH',{status:'preparing'},staffToken)).status,400)
    assert.equal((await request(path,'PATCH',{storeId:'kitchen',status:'preparing'},staffToken)).status,400)
    for(const status of ['preparing','ready']) {
      assert.equal((await request(path,'PATCH',{storeId:'silog',status},staffToken)).status,200)
      const current=(await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order
      assert.equal(current.status,'queued')
      assert.equal(current.fulfillments.find(part=>part.storeId==='drinks').status,'queued')
    }
    await request(path,'PATCH',{storeId:'drinks',status:'preparing'},staffToken)
    assert.equal((await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order.status,'preparing')
    await request(path,'PATCH',{storeId:'drinks',status:'ready'},staffToken)
    assert.equal((await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order.status,'ready')
    await request(path+'/payment','POST',{storeId:'silog',requestId:'2'.repeat(64),method:'cash',received:100},staffToken)
    await request(path+'/payment','POST',{storeId:'drinks',requestId:'3'.repeat(64),method:'gcash',reference:'DEMO-MIXED-0001',confirmed:true},staffToken)
    await request(path,'PATCH',{storeId:'silog',status:'completed'},staffToken)
    assert.equal((await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order.status,'ready')
    await request(path,'PATCH',{storeId:'drinks',status:'completed'},staffToken)
    assert.equal((await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order.status,'completed')
  })
  await t.test('cancelling one store preserves the other order and adjusts the payable total',async()=>{
    const result=await request('/orders','POST',{...payload,requestId:randomUUID(),expectedTotal:85,items:[{id:'tapsilog',quantity:1},{id:'water',quantity:1}]})
    const mixed=result.value
    const path='/staff/orders/'+mixed.order.id
    await request(path,'PATCH',{storeId:'drinks',status:'cancelled'},staffToken)
    let current=(await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order
    assert.equal(current.status,'queued')
    assert.equal(current.total,85)
    assert.equal(current.amountDue,70)
    assert.equal(current.fulfillments.find(part=>part.storeId==='silog').status,'queued')
    await request(path,'PATCH',{storeId:'silog',status:'cancelled'},staffToken)
    current=(await request('/orders/'+mixed.order.id,'GET',undefined,mixed.token)).value.order
    assert.equal(current.status,'cancelled')
    assert.equal(current.amountDue,0)
    assert.equal((await request(path,'PATCH',{storeId:'drinks',status:'preparing'},staffToken)).status,400)
  })
  await t.test('customer can cancel their own queued or preparing order with valid token',async()=>{
    const result=await request('/orders','POST',{...payload,requestId:randomUUID(),expectedTotal:85,items:[{id:'tapsilog',quantity:1},{id:'water',quantity:1}]})
    assert.equal(result.status,201)
    const created=result.value
    assert.equal((await request('/orders/'+created.order.id+'/cancel','POST',{})).status,404)
    assert.equal((await request('/orders/'+created.order.id+'/cancel','POST',{},'wrong')).status,404)
    const cancelled=await request('/orders/'+created.order.id+'/cancel','POST',{},created.token)
    assert.equal(cancelled.status,200)
    assert.equal(cancelled.value.order.status,'cancelled')
    assert.equal(cancelled.value.order.amountDue,0)
    assert.equal((await request('/orders/'+created.order.id+'/cancel','POST',{},created.token)).status,400)
  })
  await t.test('POS records independent Cash/GCash payments and blocks false or duplicate paid receipts',async()=>{
    const input={...payload,requestId:randomUUID(),paymentMethod:'gcash',items:[{id:'tapsilog',quantity:1},{id:'water',quantity:1}],expectedTotal:85}
    const created=await request('/orders','POST',input)
    assert.equal(created.status,201)
    posReceipt=created.value
    assert.equal(posReceipt.order.preferredPaymentMethod,'gcash')
    assert.equal(posReceipt.order.paymentRequired,true)
    assert.equal((await request('/orders','POST',{...input,paymentMethod:'cash'})).status,409)
    const path='/staff/orders/'+posReceipt.order.id
    const cash={storeId:'silog',requestId:'4'.repeat(64),method:'cash',received:100}
    assert.equal((await request(path+'/payment','POST',cash)).status,401)
    for(const received of [69,70.001,null]) assert.equal((await request(path+'/payment','POST',{...cash,received},staffToken)).status,400)
    for(const status of ['preparing','ready']) await request(path,'PATCH',{storeId:'silog',status},staffToken)
    assert.equal((await request(path,'PATCH',{storeId:'silog',status:'completed'},staffToken)).status,409)
    const paid=await request(path+'/payment','POST',cash,staffToken)
    assert.equal(paid.status,201)
    const record=paid.value.order.fulfillments.find(part=>part.storeId==='silog').payment
    assert.equal(record.amount,70)
    assert.equal(record.change,30)
    posCashReceiptNo=record.receiptNumber
    assert.equal(record.requestId,undefined)
    assert.equal(record.requestHash,undefined)
    const duplicate=await request(path+'/payment','POST',cash,staffToken)
    assert.equal(duplicate.status,200)
    assert.equal(duplicate.value.order.fulfillments.find(part=>part.storeId==='silog').payment.receiptNumber,posCashReceiptNo)
    assert.equal((await request(path+'/payment','POST',{...cash,received:101},staffToken)).status,409)
    const gcash={storeId:'drinks',requestId:'5'.repeat(64),method:'gcash',reference:'DEMO-POS-AB1234',confirmed:true}
    assert.equal((await request(path+'/payment','POST',{...gcash,confirmed:false},staffToken)).status,400)
    const digital=await request(path+'/payment','POST',gcash,staffToken)
    assert.equal(digital.status,201)
    const publicReceipt=await request('/orders/'+posReceipt.order.id,'GET',undefined,posReceipt.token)
    assert.equal(publicReceipt.value.order.fulfillments.find(part=>part.storeId==='drinks').payment.reference,'••••1234')
    assert.equal((await request(path,'PATCH',{storeId:'drinks',status:'cancelled'},staffToken)).status,409)
    assert.equal((await request('/orders/'+posReceipt.order.id+'/cancel','POST',{},posReceipt.token)).status,409)
    const another=await request('/orders','POST',{...payload,requestId:randomUUID(),items:[{id:'water',quantity:1}],expectedTotal:15})
    const otherPath='/staff/orders/'+another.value.order.id
    assert.equal((await request(otherPath+'/payment','POST',{...gcash,reference:'demo pos ab1234'},staffToken)).status,409)
    await request(otherPath,'PATCH',{storeId:'drinks',status:'cancelled'},staffToken)
    assert.equal((await request(otherPath+'/payment','POST',{storeId:'drinks',requestId:'6'.repeat(64),method:'cash',received:15},staffToken)).status,409)
    assert.equal((await request(path,'PATCH',{storeId:'silog',status:'completed'},staffToken)).status,200)
    for(const status of ['preparing','ready','completed']) assert.equal((await request(path,'PATCH',{storeId:'drinks',status},staffToken)).status,200)
  })
  await t.test(
    "logout revokes access and restart preserves orders and menu",
    async () => {
      assert.equal(
        (await request("/staff/logout", "POST", {}, staffToken)).status,
        200,
      )
      assert.equal(
        (await request("/staff/orders", "GET", undefined, staffToken)).status,
        401,
      )
      await stop()
      await start()
      const order = await request(
        "/orders/" + receipt.order.id,
        "GET",
        undefined,
        receipt.token,
      )
      assert.equal(order.value.order.status, "completed")
      assert.equal(order.value.order.total, 120)
      const pos=await request('/orders/'+posReceipt.order.id,'GET',undefined,posReceipt.token)
      assert.equal(pos.value.order.fulfillments.find(part=>part.storeId==='silog').payment.receiptNumber,posCashReceiptNo)
      assert.equal(pos.value.order.fulfillments.find(part=>part.storeId==='drinks').payment.amount,15)
      const menu = await request("/menu")
      const adobo = menu.value.items.find((item) => item.id === "adobo")
      assert.equal(adobo.price, 90)
      assert.equal(adobo.soldOut, true)
      assert.equal(
        (await request("/orders", "POST", payload)).value.order.id,
        receipt.order.id,
      )
    },
  )
  await t.test('SR sign-in scopes student orders while teachers and guests can still order', async () => {
    assert.equal((await request('/student/orders')).status,401)
    assert.equal((await request('/student/session')).status,401)
    for (const srCode of ['20-00001','29-00001','23-0000'])
      assert.equal((await request('/student/login','POST',{srCode})).status,400)
    const a=await request('/student/login','POST',{srCode:'21-00001'})
    const b=await request('/student/login','POST',{srCode:'28-00002'})
    assert.equal(a.status,200)
    assert.equal(b.status,200)
    assert.equal((await request('/staff/orders','GET',undefined,a.value.token)).status,401)
    const input={...payload,requestId:randomUUID(),name:'Student workflow',items:[{id:'water',quantity:1}],expectedTotal:15,studentSrCode:'28-00002',customerType:'teacher'}
    const created=await request('/orders','POST',input,a.value.token)
    assert.equal(created.status,201)
    assert.equal(created.value.order.studentSrCode,'21-00001')
    assert.equal(created.value.order.customerType,'student')
    const path='/orders/'+created.value.order.id
    assert.equal((await request(path,'GET',undefined,a.value.token)).status,200)
    assert.equal((await request(path,'GET',undefined,b.value.token)).status,404)
    assert.equal((await request(path+'/cancel','POST',{},b.value.token)).status,404)
    assert.equal((await request('/orders','POST',input,a.value.token)).status,200)
    assert.equal((await request('/orders','POST',input,b.value.token)).status,403)
    assert.equal((await request('/orders','POST',input)).status,403)
    const teacher=await request('/orders','POST',{...input,requestId:randomUUID(),name:'Teacher workflow',customerType:'teacher'})
    assert.equal(teacher.status,201)
    assert.equal(teacher.value.order.customerType,'teacher')
    assert.equal(teacher.value.order.studentSrCode,undefined)
    const own=await request('/student/orders','GET',undefined,a.value.token)
    assert.deepEqual(own.value.orders.map(order=>order.id),[created.value.order.id])
    assert.equal(own.value.orders[0].token,undefined)
    assert.deepEqual((await request('/student/orders','GET',undefined,b.value.token)).value.orders,[])
    assert.equal((await request('/student/logout','POST',{},a.value.token)).status,200)
    assert.equal((await request('/student/session','GET',undefined,a.value.token)).status,401)
    assert.equal((await request('/orders','POST',{...input,requestId:randomUUID()},a.value.token)).status,401)
    assert.equal((await request(path,'GET',undefined,a.value.token)).status,404)
    await stop()
    await start()
    assert.equal((await request('/student/session','GET',undefined,b.value.token)).status,401)
    const again=await request('/student/login','POST',{srCode:'21-00001'})
    assert.equal((await request(path,'GET',undefined,again.value.token)).status,200)
    assert.equal((await request('/student/orders','GET',undefined,again.value.token)).value.orders[0].id,created.value.order.id)
    assert.equal((await request('/orders/'+receipt.order.id,'GET',undefined,receipt.token)).status,200)
  })
  await t.test('demo QR confirms exact totals once, hides secrets and persists simulated receipts', async () => {
    const created=await request('/orders','POST',{...payload,requestId:randomUUID(),name:'Private name',notes:'Private notes',items:[{id:'water',quantity:1},{id:'buko',quantity:1}],expectedTotal:35})
    assert.equal(created.status,201)
    const path='/orders/'+created.value.order.id
    assert.equal((await request(path+'/demo-qr','POST',{})).status,404)
    const issued=await request(path+'/demo-qr','POST',{},created.value.token)
    assert.equal(issued.status,200)
    assert.equal(issued.value.amountCents,3500)
    const qr='/demo-qr/'+issued.value.id
    const input={token:issued.value.token,amountCents:3500}
    assert.equal((await request(qr+'/preview','POST',{...input,amountCents:1})).status,409)
    assert.equal((await request(qr+'/confirm','POST',input)).status,400)
    assert.equal((await request(qr+'/preview','POST',input)).value.order,undefined)
    const paid=await request(qr+'/confirm','POST',{...input,acknowledgeDemo:true})
    assert.equal(paid.status,200)
    assert.equal(paid.value.invoice.status,'paid')
    assert.equal(paid.value.order.name,'Demo QR payer')
    assert.equal(paid.value.order.notes,'')
    assert.equal(paid.value.order.demoQrSessions,undefined)
    assert.ok(paid.value.order.fulfillments.every(part=>part.payment.simulated))
    const again=await request(qr+'/confirm','POST',{...input,acknowledgeDemo:true})
    assert.deepEqual(again.value.order.fulfillments,paid.value.order.fulfillments)
    const own=await request(path,'GET',undefined,created.value.token)
    assert.equal(own.value.order.demoQrSessions,undefined)
    assert.equal((await request(path+'/demo-qr','POST',{},created.value.token)).status,409)
    await stop();await start()
    assert.equal((await request(qr+'/preview','POST',input)).value.invoice.status,'paid')
  })
  await t.test('central staff manages all stalls and one atomic payment allocates to each stall', async()=>{
    const login=await request('/staff/login','POST',{username:'staff',password,role:'admin'})
    assert.deepEqual(login.value.user,{username:'staff',role:'staff'})
    const staff=login.value.token
    assert.equal((await request('/staff/accounts','GET',undefined,staff)).status,404)
    assert.equal((await request('/staff/login','POST',{username:'admin',password})).status,401)
    assert.equal((await request('/staff/login','POST',{username:'silog',password})).status,401)
    const created=await request('/orders','POST',{...payload,requestId:randomUUID(),items:[{id:'tapsilog',quantity:1},{id:'water',quantity:1}],expectedTotal:85})
    assert.equal(created.status,201)
    const id=created.value.order.id,path='/staff/orders/'+id
    const list=await request('/staff/orders','GET',undefined,staff)
    assert.equal(list.value.orders.find(order=>order.id===id).fulfillments.length,2)
    assert.equal((await request(path+'/collect','POST',{},staff)).status,409)
    const input={requestId:'c'.repeat(64),method:'cash',received:100,expectedTotal:85}
    assert.equal((await request(path+'/counter-payment','POST',{...input,received:80},staff)).status,400)
    assert.equal((await request(path+'/counter-payment','POST',{...input,expectedTotal:1},staff)).status,409)
    const paid=await request(path+'/counter-payment','POST',input,staff)
    assert.equal(paid.status,201)
    assert.equal(paid.value.collection.amount,85);assert.equal(paid.value.collection.change,15)
    assert.deepEqual(paid.value.order.fulfillments.map(part=>part.payment.amount).sort((a,b)=>a-b),[15,70])
    assert.ok(paid.value.order.fulfillments.every(part=>part.payment.recordedBy==='staff'&&part.payment.collectionId===paid.value.collection.id))
    assert.equal(paid.value.order.counterPayments[0].requestHash,undefined)
    const retry=await request(path+'/counter-payment','POST',input,staff)
    assert.equal(retry.status,200);assert.equal(retry.value.collection.receiptNumber,paid.value.collection.receiptNumber)
    assert.equal(retry.value.order.counterPayments.length,1)
    assert.equal((await request(path+'/counter-payment','POST',{...input,received:200},staff)).status,409)
    for(const storeId of ['silog','drinks'])for(const status of ['preparing','ready'])assert.equal((await request(path,'PATCH',{storeId,status},staff)).status,200)
    const collected=await request(path+'/collect','POST',{},staff)
    assert.equal(collected.status,200);assert.ok(collected.value.order.fulfillments.every(part=>part.status==='completed'))
    assert.equal((await request('/staff/menu/water','PATCH',{price:15,soldOut:false},staff)).status,200)
    const gc=await request('/orders','POST',{...payload,requestId:randomUUID(),items:[{id:'tapsilog',quantity:1},{id:'water',quantity:1}],expectedTotal:85})
    const ginput={requestId:'d'.repeat(64),method:'gcash',reference:'CENTRAL-GCASH-123456',expectedTotal:85,confirmed:true}
    assert.equal((await request('/staff/orders/'+gc.value.order.id+'/counter-payment','POST',{...ginput,confirmed:false},staff)).status,400)
    const gpaid=await request('/staff/orders/'+gc.value.order.id+'/counter-payment','POST',ginput,staff)
    assert.equal(gpaid.status,201);assert.equal(gpaid.value.order.fulfillments.length,2)
    assert.ok(gpaid.value.order.fulfillments.every(part=>part.payment.reference===ginput.reference))
    const customer=await request('/orders/'+gc.value.order.id,'GET',undefined,gc.value.token)
    assert.equal(customer.value.order.total,85);assert.ok(customer.value.order.counterPayments[0].reference.startsWith('••••'))
    await stop();await start()
    const again=(await request('/staff/login','POST',{username:'staff',password})).value.token
    const saved=(await request('/staff/orders','GET',undefined,again)).value.orders.find(order=>order.id===id)
    assert.equal(saved.counterPayments[0].receiptNumber,paid.value.collection.receiptNumber)
  })
  await t.test('pickup windows limit concurrent bookings, preserve numbers on retry and persist staff seating', async () => {
    const login = await request('/staff/login', 'POST', { password })
    const staff = login.value.token
    assert.equal((await request('/staff/seating', 'PATCH', { seatingStatus: 'full' })).status, 401)
    assert.equal((await request('/staff/seating', 'PATCH', { seatingStatus: 'unknown' }, staff)).status, 400)
    for (const seatingStatus of ['available', 'limited', 'full']) {
      assert.equal((await request('/staff/seating', 'PATCH', { seatingStatus }, staff)).status, 200)
      assert.equal((await request('/menu')).value.seatingStatus, seatingStatus)
    }

    // Pick a later offered window to avoid a test crossing the booking cutoff.
    const slots = (await request('/menu')).value.pickupSlots
    const window = slots[2]
    const scheduled = { ...payload, items: [{ id: 'water', quantity: 1 }], expectedTotal: 15 }
    const inputs = Array.from({ length: window.remaining + 1 }, () => ({
      ...scheduled, pickupStart: window.start, requestId: randomUUID(),
    }))
    const results = await Promise.all(inputs.map(input => request('/orders', 'POST', input)))
    const booked = results.filter(result => result.status === 201)
    assert.equal(booked.length, window.remaining)
    assert.equal(results.filter(result => result.status === 409).length, 1)
    assert.equal(new Set(booked.map(result => result.value.order.pickupNumber)).size, booked.length)
    assert.equal((await request('/menu')).value.pickupSlots.find(slot => slot.start === window.start).remaining, 0)

    const firstIndex = results.findIndex(result => result.status === 201)
    const first = results[firstIndex].value
    assert.match(first.order.pickupNumber, /^P-\d{3,}$/)
    assert.deepEqual(first.order.pickupSlot, { start: window.start, end: window.end })
    const retry = await request('/orders', 'POST', inputs[firstIndex])
    assert.equal(retry.status, 200)
    assert.equal(retry.value.order.pickupNumber, first.order.pickupNumber)
    assert.equal((await request('/orders', 'POST', { ...inputs[firstIndex], pickupStart: slots[3].start })).status, 409)
    assert.equal((await request('/orders', 'POST', { ...scheduled, requestId: randomUUID(), pickupStart: '2020-01-01T00:00:00.000Z' })).status, 409)

    const path = '/orders/' + first.order.id
    assert.equal((await request(path + '/cancel', 'POST', {}, first.token)).status, 200)
    assert.equal((await request('/menu')).value.pickupSlots.find(slot => slot.start === window.start).remaining, 1)
    await stop()
    await start()
    assert.equal((await request('/menu')).value.seatingStatus, 'full')
    const saved = (await request(path, 'GET', undefined, first.token)).value.order
    assert.equal(saved.pickupNumber, first.order.pickupNumber)
    assert.deepEqual(saved.pickupSlot, first.order.pickupSlot)
    const next = await request('/orders', 'POST', { ...scheduled, requestId: randomUUID(), pickupStart: window.start })
    assert.equal(next.status, 201)
    assert.ok(!booked.some(result => result.value.order.pickupNumber === next.value.order.pickupNumber))
  })
  await t.test('rapid submissions are limited while authorized retries remain safe', async () => {
    await stop()
    await start()
    let firstPayload, firstReceipt
    for (let i = 0; i < 25; i++) {
      const input = { ...payload, requestId: randomUUID(), items: [{ id: 'water', quantity: 1 }], expectedTotal: 15 }
      const result = await request('/orders', 'POST', input)
      assert.equal(result.status, i < 10 ? 201 : 429)
      if (i === 0) { firstPayload = input; firstReceipt = result.value }
      if (i >= 10) {
        assert.ok(Number(result.retryAfter) >= 1)
        assert.match(result.value.error, /Too many order requests/)
      }
    }
    const retry = await request('/orders', 'POST', firstPayload)
    assert.equal(retry.status, 200)
    assert.equal(retry.value.order.id, firstReceipt.order.id)
    assert.equal(retry.value.token, firstReceipt.token)
    // The broader attempt limit also throttles malformed/replayed requests.
    let limited
    for (let i = 0; i < 60; i++) {
      limited = await request('/orders', 'POST', {})
      if (limited.status === 429) break
    }
    assert.equal(limited.status, 429)
    assert.ok(Number(limited.retryAfter) >= 1)
    assert.equal((await request('/menu')).status, 200)
    assert.equal((await request('/staff/login', 'POST', { password })).status, 200)
  })
})
