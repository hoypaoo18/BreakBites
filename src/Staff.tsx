import { useEffect, useState } from "react"
import { ChefHat, LoaderCircle, LogOut, RefreshCw } from "lucide-react"
import {
  api,
  ApiError,
  money,
  orderStores,
  pickupWindowLabel,
  seatingLabels,
  type CounterPaymentInput,
  type PaymentInput,
  type FoodStore,
  type FoodItem,
  type Order,
  type Status,
  type SeatingStatus,
} from "./menu"
import OrderStores from './OrderStores'
import DemoQr from './DemoQr'
import CounterWorkspace from './CounterWorkspace'
import { type StaffUser } from './menu'
import {paymentUpdateKey} from './payment-updates'

export default function Staff({
  menu,
  stores,
  onMenuChange,
  seatingStatus,
  onSeatingChange,
}: {
  menu: FoodItem[]
  stores: FoodStore[]
  onMenuChange: () => Promise<void>
  seatingStatus: SeatingStatus | null
  onSeatingChange: (status: SeatingStatus) => void
}) {
  const [token, setToken] = useState(() => {
    try {
      return sessionStorage.getItem("lian.staff") || ""
    } catch {
      return ""
    }
  })
  const [user, setUser] = useState<StaffUser | null>(null)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [orders, setOrders] = useState<Order[]>([])
  const [tab, setTab] = useState("orders")
  const [filter, setFilter] = useState("active")
  const [chosenStore, setStoreFilter] = useState('all')
  const storeFilter = tab === 'cashier' ? 'all' : chosenStore
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const [updated, setUpdated] = useState("")
  const [savingSeating, setSavingSeating] = useState(false)
  const auth = { Authorization: `Bearer ${token}` }
  function handleError(err: unknown) {
    if (err instanceof ApiError && err.status === 401) {
      setToken("")
      setUser(null)
      setOrders([])
      setUpdated("")
      try { sessionStorage.removeItem("lian.staff") } catch {}
    }
    setError((err as Error).message)
  }
  async function refresh() {
    try {
      const result = await api<{ orders: Order[], user: StaffUser }>("/staff/orders", {
        headers: auth,
      })
      setOrders(result.orders)
      setUser(result.user)
      setUpdated(new Date().toLocaleTimeString("en-PH"))
      setError("")
    } catch (err) {
      handleError(err)
    }
  }
  async function updateSeating(status: SeatingStatus) {
    setSavingSeating(true)
    setError("")
    try {
      const result = await api<{ seatingStatus: SeatingStatus }>("/staff/seating", {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ seatingStatus: status }),
      })
      onSeatingChange(result.seatingStatus)
    } catch (err) {
      handleError(err)
    } finally {
      setSavingSeating(false)
    }
  }
  useEffect(() => {
    if (!token) return
    let active = true, inFlight = false
    async function poll() {
      if (!active || inFlight) return
      inFlight = true
      try {
        const result = await api<{ orders: Order[], user: StaffUser }>("/staff/orders", {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (active) {
          setOrders(result.orders)
          setUser(result.user)
          setUpdated(new Date().toLocaleTimeString("en-PH"))
        }
      } catch (err) {
        if (active) handleError(err)
      } finally { inFlight = false }
    }
    const onPayment = (event: StorageEvent) => { if (event.key === paymentUpdateKey) void poll() }
    const onFocus = () => { void poll() }
    window.addEventListener("storage",onPayment)
    window.addEventListener("focus",onFocus)
    void poll()
    const timer = setInterval(() => void poll(), 1000)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener("storage",onPayment)
      window.removeEventListener("focus",onFocus)
    }
  }, [token])
  async function login(event: React.FormEvent) {
    event.preventDefault()
    setBusy("login")
    setError("")
    try {
      const result = await api<{ token: string, user: StaffUser }>("/staff/login", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password }),
      })
      setUser(result.user)
      setStoreFilter('all')
      setTab("orders")
      setToken(result.token)
      setPassword("")
      try {
        sessionStorage.setItem("lian.staff", result.token)
      } catch {}
    } catch (err) {
      handleError(err)
    } finally {
      setBusy("")
    }
  }
  async function changeStatus(order: Order, storeId: string, status: Status) {
    if (busy) return
    setBusy(order.id)
    setError("")
    try {
      await api(`/staff/orders/${order.id}`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ status, storeId }),
      })
      await refresh()
    } catch (err) {
      handleError(err)
    } finally {
      setBusy("")
    }
  }
  async function recordPayment(order: Order, input: PaymentInput): Promise<Order | undefined> {
    if (busy) return
    setBusy(`${order.id}:${input.storeId}:payment`)
    setError("")
    try {
      const result = await api<{order:Order}>(`/staff/orders/${order.id}/payment`, {method:"POST",headers:auth,body:JSON.stringify(input)})
      setOrders(current => current.map(item => item.id === result.order.id ? result.order : item))
      return result.order
    } catch(err) { handleError(err) }
    finally { setBusy("") }
  }
  async function recordCounterPayment(order: Order, input: CounterPaymentInput) {
    if (busy) return
    setBusy(order.id);setError('')
    try {
      const result=await api<{order:Order}>(`/staff/orders/${order.id}/counter-payment`,{method:'POST',headers:auth,body:JSON.stringify(input)})
      setOrders(current=>current.map(item=>item.id===order.id?result.order:item))
      return result.order
    }catch(err){handleError(err)}finally{setBusy('')}
  }
  async function collectOrder(order: Order) {
    if (busy) return
    setBusy(order.id);setError('')
    try{await api(`/staff/orders/${order.id}/collect`,{method:'POST',headers:auth,body:JSON.stringify({})});await refresh()}catch(err){handleError(err)}finally{setBusy('')}
  }
  async function updateItem(item: FoodItem, price: number, soldOut: boolean) {
    if (busy) return
    setBusy(item.id)
    setError("")
    try {
      await api(`/staff/menu/${item.id}`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ price, soldOut }),
      })
      await onMenuChange()
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      setBusy("")
    }
  }
  if (!token)
    return (
      <div className="staff-login panel">
        <ChefHat size={36} />
        <h1>Staff sign in</h1>
        <p>Staff can manage all stalls, collect payment and release orders.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <form onSubmit={login}>
          <label>Username<input type="text" autoComplete="username" required maxLength={80} value={username} onChange={event => setUsername(event.target.value)} placeholder="staff"/></label>
          <label>
            Staff password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button disabled={!!busy} className="primary full">
            {busy ? <LoaderCircle className="spin" size={17} /> : "Sign in"}
          </button>
        </form>
      </div>
    )
  if (!user) return <div className="panel staff-login"><p role="status">Checking staff access…</p>{error && <p className="error" role="alert">{error}</p>}</div>
  const legacyStore = orders.some(order => orderStores(order).some(part => part.storeId === 'legacy-counter'))
  const stallList = [...stores, ...(legacyStore ? [{id:'legacy-counter',name:'Earlier counter orders'}] : [])]
  const matchesStatus = (status: Status) => filter === 'all' || (filter === 'active' ? !['completed','cancelled'].includes(status) : status === filter)
  const count = (id: string, status?: Status) => orders.reduce((sum,order) => sum + orderStores(order).filter(part => (id === 'all' || part.storeId === id) && (status ? part.status === status : !['completed','cancelled'].includes(part.status))).length,0)
  const groups = stallList.filter(stall => storeFilter === 'all' || stall.id === storeFilter).map(stall => ({...stall, orders:orders.filter(order => orderStores(order).some(part => part.storeId === stall.id && matchesStatus(part.status)))}))
  const selectedName = storeFilter === 'all' ? 'All stalls' : stallList.find(stall => stall.id === storeFilter)?.name || 'Selected stall'
  return (
    <section className="staff-workspace">
      <div className="section-heading">
        <div>
          <h1>Staff counter</h1>
          <p>All stalls · Manage orders, preparation and central pickup.</p>
        </div>
        <button
          className="secondary"
          onClick={async () => {
            try {
              await api("/staff/logout", { method: "POST", headers: auth })
            } catch {}
            setToken("")
            setUser(null)
            setOrders([])
            try {
              sessionStorage.removeItem("lian.staff")
            } catch {}
          }}
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="seating-status staff-seating">
        <label htmlFor="staff-seating"><strong>Dining room status</strong>
          <small>Customers see this before choosing dine-in or takeout.</small>
        </label>
        <select id="staff-seating" value={seatingStatus ?? ""} disabled={savingSeating}
          onChange={event => void updateSeating(event.target.value as SeatingStatus)}>
          <option value="" disabled>Awaiting staff update</option>
          {Object.entries(seatingLabels).map(([status, label]) =>
            <option key={status} value={status}>{label}</option>
          )}
        </select>
      </div>
      {tab !== "cashier" && <nav className="staff-stall-picker" aria-label="Choose staff stall">
        {<button className={storeFilter === 'all' ? 'selected' : ''} aria-pressed={storeFilter === 'all'} onClick={() => setStoreFilter('all')}><strong>All stalls</strong><span>{count('all')} active store orders</span></button>}
        {stallList.map(stall => <button key={stall.id} className={storeFilter === stall.id ? 'selected' : ''} aria-pressed={storeFilter === stall.id} onClick={() => setStoreFilter(stall.id)}><strong>{stall.name}</strong><span>{count(stall.id)} active · {count(stall.id,'ready')} ready</span></button>)}
      </nav>}
      <div className="staff-scope"><div><span className="eyebrow">Current workspace</span><h2>{tab === "cashier" ? "Pay once. Collect at the counter." : selectedName}</h2></div><span className="staff-live">Payments sync automatically · Every second</span></div>
      <div className="staff-queue-stats" aria-label="Stall queue counts">{([['queued','Needs confirmation'],['preparing','Preparing'],['ready','Ready for pickup']] as const).map(([status,label]) => <button key={status} aria-pressed={filter === status} className={filter === status ? 'selected' : ''} onClick={() => {if(tab==='cashier')setStoreFilter('all');setFilter(status);setTab('orders')}}><strong>{count(storeFilter,status)}</strong><span>{label}</span></button>)}</div>
      <div className="categories">
        <button
          className={tab === "orders" ? "selected" : ""}
          onClick={() => setTab("orders")}
        >
          Orders
        </button>
        <button
          className={tab === "menu" ? "selected" : ""}
          onClick={() => setTab("menu")}
        >
          Menu & prices
        </button>
        <button className={tab === "cashier" ? "selected" : ""} onClick={()=>setTab("cashier")}>Cashier & pickup</button>
      </div>
      {tab === 'cashier' ? <CounterWorkspace orders={orders} busy={!!busy} token={token} onPayment={recordCounterPayment} onCollect={collectOrder}/> : tab === "orders" ? (
        <>
          <div className="staff-toolbar">
            <label>
              Show{" "}
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="active">Active orders</option>
                <option value="all">All orders</option>
                <option value="queued">Needs confirmation</option><option value="preparing">Preparing</option><option value="ready">Ready for pickup</option><option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <button className="secondary" onClick={refresh}>
              <RefreshCw size={15} />
              Refresh
            </button>
            <span className="muted">
              {updated ? `Updated ${updated}` : "Loading orders…"}
            </span>
          </div>
          {!groups.some(group => group.orders.length) ? <div className="empty panel"><ReceiptIcon/><h2>No orders in {selectedName.toLowerCase()}</h2><p>No orders match this status. New orders appear automatically.</p></div> :
            <div className="staff-stall-groups">{groups.filter(group => group.orders.length).map(group => <section className="staff-stall-group" key={group.id} aria-label={`${group.name} orders`}>
              <header className="staff-group-heading"><div><span className="eyebrow">Food stall</span><h2>{group.name}</h2></div><span>{group.orders.length} store order{group.orders.length === 1 ? '' : 's'}</span></header>
              <div className="staff-ticket-grid">{group.orders.map(order => <article className="staff-ticket" key={`${group.id}:${order.id}`}>
                <div className="staff-ticket-heading"><div><span className="eyebrow">{order.id}</span><h3>{order.name}</h3></div><span className="staff-order-type">{order.type === 'takeout' ? 'Takeout' : 'Dine in'}</span></div>
                {order.pickupNumber && <p className="pickup-number">Pickup {order.pickupNumber}</p>}
                {order.pickupSlot && <p className="pickup-hint">{pickupWindowLabel(order.pickupSlot)}</p>}
                <p className="staff-ticket-meta">{new Date(order.createdAt).toLocaleString('en-PH',{timeZone:'Asia/Manila'})} · {order.studentSrCode ? `Student · SR ${order.studentSrCode}` : order.customerType === 'teacher' ? 'Teacher' : 'Guest'}</p>
                {order.notes && <p className="staff-notes">Customer note: {order.notes}</p>}
                <OrderStores order={order} storeFilter={group.id} compact busy={!!busy} onStatus={(storeId,status) => void changeStatus(order,storeId,status)} onPayment={recordPayment}/>
                {orderStores(order).some(part => part.storeId === group.id && !part.payment && !['cancelled','completed'].includes(part.status)) && <details className="staff-demo-tools"><summary>Demo payment QR</summary><DemoQr order={order} authorization={token} storeId={group.id} staffDisplay/></details>}
              </article>)}</div>
            </section>)}</div>}

        </>
      ) : (
        <section className="panel staff-menu">
          <h2>Menu & prices</h2>
          <p className="muted">
            These are starter prices. Update them to match the cafeteria’s
            actual menu.
          </p>
          {menu.filter(item => storeFilter === 'all' || item.storeId === storeFilter).map((item) => (
            <MenuEditor
              key={`${item.id}-${item.price}-${item.soldOut}`}
              item={item}
              storeName={stores.find(store => store.id === item.storeId)?.name || 'Cafeteria counter'}
              disabled={!!busy}
              onSave={updateItem}
            />
          ))}
        </section>
      )}
    </section>
  )
}
function ReceiptIcon() {
  return <ChefHat size={36} />
}
function MenuEditor({
  item,
  storeName,
  disabled,
  onSave,
}: {
  item: FoodItem
  storeName: string
  disabled: boolean
  onSave: (
    item: FoodItem,
    price: number,
    soldOut: boolean,
  ) => Promise<boolean | undefined>
}) {
  const [price, setPrice] = useState(String(item.price))
  const [soldOut, setSoldOut] = useState(item.soldOut)
  const [saved, setSaved] = useState(false)
  return (
    <form
      className="menu-editor"
      onSubmit={async (event) => {
        event.preventDefault()
        setSaved((await onSave(item, Number(price), soldOut)) === true)
      }}
    >
      <strong>{item.name}<small className="summary-store-name">{storeName}</small></strong>
      <label>
        Price (₱)
        <input
          type="number"
          min="0.01"
          max="10000"
          step="0.01"
          required
          disabled={disabled}
          value={price}
          onChange={(event) => {
            setPrice(event.target.value)
            setSaved(false)
          }}
        />
      </label>
      <label className="check-label">
        <input
          type="checkbox"
          disabled={disabled}
          checked={soldOut}
          onChange={(event) => {
            setSoldOut(event.target.checked)
            setSaved(false)
          }}
        />
        Sold out
      </label>
      <button className="secondary" disabled={disabled}>
        {saved ? "Saved" : "Save"}
      </button>
    </form>
  )
}
