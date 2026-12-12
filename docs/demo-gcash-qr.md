# Demo GCash-style QR payments

This is a BreakBite simulator, not a GCash payment integration. No merchant account, credentials, MPIN, real wallet or money transfer is used. The QR opens the BreakBite demo wallet; it is not payable in the real GCash app.

1. Place an order and open My orders.
2. Choose Generate demo GCash QR. The server calculates the unpaid amount across stores. Central staff can generate a combined demo QR from Cashier & pickup, or a store-only QR from the Orders view.
3. Open the demo wallet directly, or download the PNG and upload it in the demo QR scanner. Camera scanning is supported on localhost/HTTPS. Other HTTP addresses offer the device camera/photo picker.
4. Review the amount, acknowledge the simulation and choose Simulate paying.
5. Print the demo receipt. Each store receives a separate persisted simulated payment record, and the order balance updates. Repeating confirmation keeps the same receipt numbers.

For a separate phone, first open the app using the computer's Wi-Fi address, then generate the QR there. Phone and computer must use the same reachable origin and network. A QR generated using localhost points to the scanning device itself. The in-app scanner rejects different origins.

QRs expire after 15 minutes. Tokens are random, held in the URL fragment, and omitted from normal order responses. Amount changes, expired unpaid QRs, cancelled orders, and payments made elsewhere are rejected. Confirmed QR sessions remain viewable after expiry. QR holders see selected-store items and a generic payer identity, not the student's name, SR code or notes. Anyone holding a valid QR can complete its simulation; this is intended for the demo only.

Simulated records are labeled DEMO / NO REAL MONEY in the wallet, POS and receipt. They satisfy the demo collection workflow but do not represent real revenue. Cash and manually confirmed GCash can also be collected once at the central counter and allocated across stalls. There is no refund/void workflow.

Validation: 28 automated tests; TypeScript check; production build; browser-generated PHP 80 QR decoded through image upload; simulated confirmation; repeat loading; order balance updates; demo print content; mobile layout and denied-camera fallback. Browser printing was intercepted for testing; no physical printer or real payment was used. Actual phone-camera hardware still needs a device check.

## Customer confirmation to staff status

The staff QR panel displays the QR for the customer; it no longer offers a staff-side Open demo wallet or scanner link. The customer scans the QR and reviews the amount, then confirms the simulated payment in their demo wallet. Scanning alone does not record payment.

After the confirmation API saves the simulated payments, the staff screen fetches the saved payment state automatically every second, and on focus or a same-origin cross-tab payment hint. The hint contains no payment authority; the server response controls the paid status. Cashier & pickup shows Demo paid / Customer confirmation received / No real money, removes the additional collection form, and leaves fulfillment pending until food is ready. Separate-phone sessions use polling and do not require shared browser storage.

Verified with isolated data and two separate browser contexts: generated PHP 80 QR, downloaded and decoded through the customer scanner, unpaid after scan, customer confirmation, staff paid status without refresh or a staff payment action, no second collection form, and saved status retained after reload. 36 automated tests, TypeScript and build also passed. No real GCash transfer was performed.

Automatic staff reference display: after a customer confirms a BreakBite QR transaction, Orders opens the paid details automatically and shows the server-saved reference in a read-only Automatic QR reference field. Cashier & pickup shows the same reference under each stall allocation. No manual reference entry or extra staff payment confirmation is needed for this flow. Manual external GCash still requires verification and entry of the actual transaction reference. Browser checks used separate staff/customer sessions and confirmed exact equality with saved server references, no reference before confirmation, automatic details opening, and persistence after reload.


## Current single-confirmation flow

A valid scan opens the payment amount automatically. The customer chooses Confirm payment once; there are no extra acknowledgment or auto-print checkboxes. The payment page remains clearly identified as a test wallet. Only that explicit confirmation sends the existing acknowledgment to the simulator API. Double-clicks are guarded and the API remains idempotent. The reference and receipt are saved, staff updates automatically, and the receipt renders immediately below the confirmation. Print receipt is optional and does not submit payment again. Foreign QR origins are rejected before navigation.

Verified in separate customer and staff browser contexts against isolated SQLite data: scan did not pay; a double-click sent one confirmation POST; paid status and both store references appeared automatically; inline receipt showed the PHP 80 total; reload preserved receipt; reprint made no extra confirmation; mobile layout had no overflow. 40 automated tests, TypeScript and build passed. Physical camera and printer hardware were not exercised.
