# Lian Cafeteria

A cafeteria with **9 sample food stores and 36 menu items**. Students can choose a stall, compare menus, and order items from different stores in one cart. Checkout shows store subtotals, and each store has its own preparation and pickup status. The supplied store names, food names, prices, and availability are **samples**, not verified cafeteria data. Staff can update prices and sold-out flags.

## Run

```sh
npm install
npm run dev
```

Use Node.js 24.14 or later. Open http://localhost:8443. This starts Vite and the ordering server together. If Vite is already running, start only the API with `npm run server`.

Click the header logo or **Staff sign in**. The staff username is `staff`. Set the password with `STAFF_PASSWORD` or use the password stored locally in `data/staff-password.txt`. Staff serves all stalls from **Orders**, **Menu & prices**, and **Cashier & pickup**.

**Cashier & pickup** collects one payment for the remaining order balance, calculates change, saves exact stall allocations atomically and prints one counter receipt. **Stall allocation records** separates Cash/manual GCash from simulated payments. Students pay and collect centrally; staff coordinates all stalls. Combined pickup requires every active stall to be ready and paid. Automatic allocation is a system record, not a real transfer to stall owners. See [current counter workflow](docs/staff-access-control.md).

## Affordable sample menu and photos

The December 9 menu update keeps all nine stores and 36 items, with sample meals from ₱30 to ₱75, snacks and sandwiches from ₱15 to ₱40, drinks from ₱15 to ₱20, and extra rice at ₱10. These are suggested demo prices, not verified cafeteria prices. Serving descriptions explain the intended sample portions.

Food photos are AI-generated representative images stored locally under `public/food/`; actual servings may differ. Nine optimized WebP atlases contain 36 individual food views and total about 1.6 MB. No third-party image host is needed. Menu cards, item details, add confirmation and cart use the same photo mapping. Failed photos show a neutral fallback and do not block ordering.

Existing installations back up `data/cafeteria.json` to `data/cafeteria.json.before-affordable-menu-v3.json` before migrating. Untouched starter prices update once; differing staff prices, availability, custom descriptions and existing order snapshots stay intact. [Menu table and verification](docs/affordable-menu-update.md). [Image prompts and assets](docs/food-photo-prompts.md).

## Student sign-in and teacher/guest access

Students can select **Student sign in** and enter an SR code in `YY-XXXXX` format with a prefix from `21` through `28`. Complete valid input signs in automatically, with no password. This demo validates only the format and batch range; it does not verify enrollment or connect to official BSU records.

Teachers and guests can order without an SR code. Select **Teacher** or **Guest** at checkout and enter the pickup name. Counter staff uses a separate username and password. Pay-at-counter and the nine-store menu remain unchanged. See [SR login behavior and test results](docs/sr-code-login.md).

Teachers also have optional **Scan Teacher ID** and **Upload ID Photo** controls at checkout. Camera capture/file preview works locally; recognition and verification are pending a sample ID. Photos are not saved or sent to the server. See [teacher ID scan behavior and checks](docs/teacher-id-scan.md).

## Cash / GCash POS and receipts

Checkout offers **Cash** or **GCash** and a combined order total. An **order slip** opens for printing after order placement by default; it is explicitly not proof of payment. The cashier can collect one combined payment, or record a stall-specific payment for reconciliation: Cash includes amount received and change, while GCash requires a reference and acknowledgment of the actual received amount. A **paid receipt** is available only after payment is saved. New orders must be paid before collection. Existing historical payments are not invented or backfilled. See [POS workflow, printing and verification](docs/pos-cash-gcash.md).

## Sample stores

1. Home-style Kitchen
2. Silog Station
3. Noodle House
4. Soup Corner
5. Merienda Stall
6. Fresh Drinks
7. Campus Grill
8. Sandwich Stop
9. Baked Treats

Each store starts with four menu items. Choose a store on the customer screen to see its menu, or select All stores to compare everything. Store selection works together with search, category filters, saved favorites, and price sorting. Cart contents remain when switching stores.

Example using sample prices: order Chicken Adobo from Home-style Kitchen for ₱60 and Buko Juice from Fresh Drinks for ₱20. Checkout shows two store subtotals and a ₱80 combined total. Each store confirms and prepares its own items.

Central staff can manage all stores. Stall filters organize preparation; payment and pickup happen at the central counter. Each store keeps its own item totals and preparation status, and payment allocations use those saved totals.

## Pickup windows and seating

Staff sets the dining room status to **Seats available**, **Limited**, or **Full**. Customers see it at checkout before choosing dine-in or takeout. Checkout offers 10-minute pickup windows with up to five orders per window. Each successful order receives a pickup number shown in My Orders, on the order slip and paid receipt, and in the staff cashier search.

## Build and check

```sh
npx tsc --noEmit
npm test
npm run build
npm start
```

`npm start` serves the built app and API at http://localhost:3001. `npm run preview` needs `npm run server` running alongside it.

## Online demo and public rollout

The app uses Node.js 24.14 or newer and SQLite. XAMPP is unnecessary for this stack. On Render Free, a separate Turso Free database can retain demo orders when the Render instance sleeps or restarts.

- Build with `npm ci && npm run build` and start with `npm start`.
- Behind a managed HTTPS proxy, configure `API_HOST=0.0.0.0` and set `API_PORT` to the port the host routes to. Use a unique `STAFF_PASSWORD` stored as a host secret.
- For Render Free, create a dedicated Turso demo database and store its URL and database-scoped read/write token as Render environment secrets named `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Redeploy with both variables set. On the first connection, BreakBites creates its storage and fills an empty database with the sample menu.
- Run one API instance per database. With Turso enabled, an order, payment, or status change is confirmed only after the cloud write succeeds. The cloud database starts separately from the local SQLite file. Existing records on Render's temporary disk are not imported automatically.
- Without Turso, use a writable persistent disk for `DATA_DIR` if the host provides one. Local development keeps using `data/breakbite.sqlite` by default.
- Use sample orders and restricted access for the online demo. For public student use, verify student identity before granting access to order history. The current SR sign-in checks code format only. Keep simulated QR payments in the demo environment and use verified cash or manual GCash at a real counter.

## Data and limits

- Starter stores: `server/stores.json`. Starter menu: `server/menu.json`. Live data is stored in `data/breakbite.sqlite`. On first database startup, the previous `data/cafeteria.json` is imported and copied to `data/cafeteria.json.before-sqlite.json`; later edits persist only in SQLite. The original JSON is retained as historical backup.
- Existing installations migrate automatically to the nine-store catalog. Edited prices, availability and earlier orders remain. A pre-migration backup is saved as `data/cafeteria.json.before-stores-v2.json`. Earlier orders keep their original central counter rather than being attributed to new stores.
- Each new order records the store ID and name alongside item prices. Store subtotals and statuses persist. Cancelling one store’s items leaves the other stores untouched and excludes cancelled items from the payable total while retaining the original order total for history.
- Orders and price snapshots persist across server restarts. Back up the `data` folder. Use one server process per data folder.
- Cart, favorites, checkout details and customer order access keys are stored in the browser. Clearing browser data removes access to that browser's order history; server records remain available to staff.
- Staff can change prices and availability; order totals always use server prices. Prices refresh on the customer screen every 15 seconds. Each item is limited to 20 units per order.
- The local server binds to loopback by default. This is a working local starter, not a deployed ordering service. For public use, verify the menu and campus details, deploy behind HTTPS, use appropriate persistent storage, and configure staff access and retention for customer data.
- Estimated 3–5 minute preparation starts after staff confirmation and is not guaranteed.

Demo QR payment guide: [docs/demo-gcash-qr.md](docs/demo-gcash-qr.md). Simulation only; no real money.

## Database

Run `npm run db:status` to check table counts, foreign keys and database integrity. [Schema](server/schema.sql) · [storage, migration and scan guide](docs/database.md). QR payments use the BreakBite scanner/test wallet; a database does not make the QR payable in the actual GCash app.
