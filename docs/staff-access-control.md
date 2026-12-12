# Central cashier, pickup and stall allocations

The chosen operating model is one central cafeteria counter. Staff can manage all nine stalls. Students queue at this counter to pay and collect their orders; staff coordinates preparation and collection from the stalls.

## Staff sign-in

The `staff` account manages all nine stalls, payments, menu and central pickup. The admin login, account management screen and account-reset API have been removed. Former vendor logins are also disabled. Earlier account files are retained as inactive history and are no longer used for authentication.

The password source is `data/staff-password.txt`, or `STAFF_PASSWORD` if set before launch. Password changes apply after restarting the server. Login verification uses a salted scrypt hash in memory. Sessions expire after eight hours and end on logout or restart. The restored default screen uses stall buttons, queue counts and grouped order cards; **Orders** opens first. **Cashier & pickup** remains a separate tab for combined payment and collection.

## Payment and pickup

1. The customer places a mixed-stall order, with one total and separate stall preparation statuses.
2. Staff opens **Cashier & pickup** and finds the order by number, name or SR code.
3. Staff collects the entire remaining balance once. Cash includes tender and change; manual GCash requires the counter's received-payment reference and explicit confirmation.
4. The server uses saved unpaid stall totals, checks the displayed expected balance, prepares every allocation, and saves one counter collection plus all stall allocations atomically. Cancelled or already-paid stalls are excluded. If a validation or save fails, no partial collection is recorded.
5. One counter receipt shows the allocated stall totals, total paid, cash tender/change or GCash reference, receipt number, time and cashier. Reprints use the saved record.
6. Staff manages each stall's preparation in **Orders**. Combined pickup becomes available only when every active stall is ready and paid. It marks all active ready parts collected together.
7. **Stall allocation records** shows totals across all saved payment records, split into Cash, manual GCash and demo. It is not a bank balance or a settlement report. No date-filtered reconciliation or remittance confirmation is implemented.

Example: Kitchen PHP 60 + Drinks PHP 20 = PHP 80. Cashier receives PHP 100 and returns PHP 20. The server records one PHP 80 collection, a PHP 60 kitchen allocation and a PHP 20 drinks allocation. Tender and change belong to the counter receipt; store payment records describe allocations, not separate cash handovers.

One GCash reference can cover all parts of the same central collection. It cannot be reused for another collection. Payment retries are idempotent: the same request and details retain the original receipt without adding allocations. A changed balance or reused request with different details is rejected. Legacy individual-stall payments remain usable; combined checkout collects only the remaining unpaid parts.

## Meaning of automatic allocation

The app automatically attributes the payment amount to the appropriate stall in its persistent records. It does **not** move real funds to stall owners, send bank payouts, or split a live GCash transfer. Physical cash remittance and actual GCash settlement are handled outside the app. A production fund-transfer workflow would require merchant/payment-provider support. Demo QR confirmation remains explicitly simulated, with no real money, and is shown separately from recorded Cash/manual GCash allocations.

## Answer for the panel

> Our cafeteria uses a central cashier and pickup counter, so authorized counter staff needs access to all stalls to coordinate the complete order. Students pay once and collect at one counter. The system automatically records each stall's share based on its ordered items. The staff account handles preparation, payment and pickup. Allocation is recorded in the system; actual settlement with stall owners is handled separately.

## Verification

36 automated tests passed, including staff access to all stalls, rejected admin/former vendor logins, session expiry, exact allocations, cancelled/already-paid exclusions, insufficient cash, changed balances, GCash reference reuse protection, payment retry safety, persistence and pickup guards. TypeScript and production build passed.

Browser checks used an isolated temporary data directory: staff saw all nine stalls; a two-stall PHP 80 order was paid with PHP 100 cash, allocated PHP 60/20, and produced one combined receipt with PHP 20 change. Staff prepared both stalls through the UI, then collected the full order. A second PHP 80 order used one manually confirmed test GCash reference for both allocations and its receipt. Mobile layout was checked at 390 pixels. Print calls were intercepted; no real payment or physical printer was used. Operational orders and menus were preserved.
