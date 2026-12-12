# SQLite storage and QR scan guide

## Where to scan

The generated QR is a BreakBite test-payment URL, not a merchant GCash receiving QR. In My orders:

1. Choose Generate payment QR, then Download QR.
2. Choose Scan payment QR. Upload the downloaded PNG using Upload QR image.
3. The scanner automatically opens the saved amount. Choose Confirm payment once. No extra review link or checkboxes are required.
4. Staff's Orders and Cashier & pickup update automatically with paid status and the saved reference. The receipt appears immediately in the wallet and can be printed using Print receipt.

Open test wallet is a shortcut to the same payment page. Scanning alone does not pay or confirm anything. This process does not transfer real money.

For another phone, open BreakBite using this computer's Wi-Fi address before generating the QR, and use the same address on the phone. A localhost QR points to the scanning phone itself, not this computer. Both devices must reach the same app/server. The in-app scanner accepts only its own origin. A live camera requires localhost/HTTPS; other HTTP origins offer camera/photo upload where supported.

## Database

The API now uses `data/breakbite.sqlite`, with SQLite foreign keys, WAL journaling, FULL synchronization and atomic transactions. Node.js 24.14 or newer is required; this installed runtime provides node:sqlite and currently prints its experimental-API notice. No separate MySQL/XAMPP service is needed.

The schema is in `server/schema.sql`:

| Table | Stored data |
| --- | --- |
| stores | Store identities and sample descriptions |
| menu_items | Store assignment, prices, availability and photo metadata |
| orders | Customer order headers, SR attribution, status and totals |
| order_items | Historical item names, quantities, prices and stall snapshots |
| fulfillments | Separate stall preparation and collection statuses |
| payments | Paid amounts, methods, simulated flags, references and receipts |
| counter_payments | Combined collections, tender/change and allocation grouping |
| qr_sessions | QR tokens, expiry and order association |
| metadata | Catalog version, initialization and write revision |

Indexed relational columns support status/amount queries. JSON payload columns preserve additional record attributes, private retry hashes and historical snapshots without inventing missing fields. The API still hides internal tokens/hashes from ordinary responses. The database and its WAL/SHM files are private under the ignored data directory; do not publish or commit them.

Staff credentials still come from the local password file/environment. Staff and SR-code sessions remain memory-based and end on restart. A database does not verify BSU enrollment or connect to GCash.

## Migration and recovery

On first startup, the API creates the database schema. If the database is not yet initialized and cafeteria.json exists, it makes a byte-identical cafeteria.json.before-sqlite.json backup, loads the original records, applies existing catalog migrations if needed and saves everything in one SQL transaction. Subsequent starts use SQLite, not the legacy JSON. Do not edit the old JSON expecting live changes.

The primary migration preserved 9 stores, 36 menu items, 8 orders, 9 item/fulfillment records, 2 payment records and 5 QR sessions. A full reconstructed-state comparison matched the original JSON exactly, including references and private authorization fields. SQLite integrity_check returned ok and foreign_key_check returned zero errors.

Run `npm run db:status` to inspect current row counts and integrity without displaying personal records. For backups, use a SQLite-aware backup tool, or shut down all connections and checkpoint WAL before copying; do not copy only the .sqlite file while writes may still be in WAL. Keep the original JSON backup until the new database has been backed up separately. Removing the database can lose new post-migration records, so it is not a normal recovery step.

The current local app uses one API process with an in-memory working state. Each commit saves related rows in one database transaction; failures roll back and restore the prior working state. A revision check rejects stale writes from another API process. This is not a multi-server repository or production payment gateway. Scaling would require changing the service to query/update SQLite or a server database directly per operation.

## Verification

40 tests passed, including JSON import/backup, complete database round trips, SQL rollback on constraint failure, stale-writer protection, ordering, combined Cash/GCash allocations, QR confirmation, references and restart persistence. TypeScript and production build passed.

An isolated SQLite browser test created a two-stall PHP 80 order, generated and downloaded its QR, decoded it through the customer scanner, confirmed the test payment, observed automatic staff paid/reference updates from a separate browser context, and retained paid status after reload. SQL queries found the order, two item/fulfillment rows, two payments and one QR session; integrity and foreign-key checks passed. No physical printer or real GCash transfer was used.
