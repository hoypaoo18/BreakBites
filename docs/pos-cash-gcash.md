# Current central-counter workflow

Central staff serves all nine stalls. Use Cashier & pickup for one combined payment and receipt, automatic per-stall accounting allocations, and combined pickup after every active stall is ready and paid. The per-store POS described below remains for individual adjustments and historical records. See [current workflow and verification](staff-access-control.md).

# Cash / manual GCash POS and receipts

Implemented December 10, 2026 (Asia/Manila). Changes are local and not pushed to GitHub.

## Customer workflow

Choose Cash or GCash at checkout. This is a preferred payment method; each store records the actual method it receives. A mixed-store cart still shows one combined total and separate store subtotals. Payment and pickup happen separately at each stall.

Print order slip after placing order is enabled by default and can be unchecked. It opens the browser print dialog after the server saves the order. Canceling that dialog does not cancel the order. My Orders also has Print order slip for reprinting.

The order slip lists items, quantities, prices, stores, total, recorded paid and balance. It says Not proof of payment. An unpaid order never receives a paid-receipt label simply because it was submitted.

## Cashier workflow

1. Open Staff sign in using your stall username and password. Only your stall is available; staff can choose any store. Expand Unpaid / Open payment / POS on the order card.
2. Under the store order's Payment / POS section, choose the actual payment method.
3. **Cash:** enter the cash received. The screen shows change. Insufficient cash and invalid centavo amounts cannot be recorded.
4. **GCash:** check the actual received payment outside this app, enter its reference, and tick the acknowledgment that this store received the correct total. Then select Confirm GCash received.
5. The payment is saved before the paid receipt is printed. Open print dialog after recording payment is checked by default; staff can uncheck it or reprint later.
6. For new orders, Mark collected remains disabled until payment is recorded for that specific store. Payment does not automatically mark food prepared, ready or collected.

GCash is manual confirmation, not a payment gateway. No transfer is performed by this app and no demo account/QR is used to receive money. Customers must ask the actual stall for its payment details. Staff must check the actual transaction rather than assume a typed reference proves payment.

## Receipt and payment records

- Each paid store receipt has a unique receipt number, store items, paid amount, actual method, timestamp and recording-counter label.
- Cash receipts show received amount and change; GCash receipts show the transaction reference and manual-confirmation note.
- Customer API views mask GCash references to the last four characters; authenticated staff sees the full reference only for stalls their account can access. Internal payment request IDs and hashes are not returned.
- Receipt-number dates and printed times use Asia/Manila; stored paidAt timestamps use ISO UTC.
- Payment attempts are idempotent for the same request ID and details. An already-paid store cannot accept a different second payment. A normalized GCash reference cannot be reused on another store order.
- Reprinting uses the saved receipt number and does not create another payment.
- Paid items cannot be cancelled through the existing cancellation actions. Refund/void accounting is not implemented; these cases require counter assistance and a future reconciliation workflow.
- Existing orders are not rewritten or silently marked paid. Completed historical orders without payment records are labeled unrecorded and cannot produce a new paid receipt. Existing menu edits and order snapshots are preserved.

## Verification

- **24 automated tests passed**, including cash/change accuracy, invalid amounts, manual GCash acknowledgment, duplicate-reference protection, payment idempotency, authorization, cancellation/collection guards, receipt privacy, persistence after restart and Manila-date boundaries.
- TypeScript checking, production build and diff checks passed.
- Browser: placed a two-store PHP 80 order and captured exactly one automatic order-slip print request. The slip explicitly showed unpaid status and PHP 80 balance.
- Browser: Home-style Kitchen PHP 60 paid with PHP 100 cash, PHP 40 change, correct store-only cash receipt.
- Browser: Fresh Drinks PHP 20 paid using manually confirmed test GCash reference, correct store-only GCash receipt. Combined recorded paid PHP 80; balance PHP 0.
- Browser: unpaid collection blocked, insufficient cash blocked, both paid store orders could be collected, and the customer saw updated payments with a masked GCash reference.
- Browser: reprint retained the same receipt content and issued zero payment POST requests.
- Mobile paid-POS screenshot inspected at 390 x 844. Three print-layout test PDFs (order slip, cash, GCash) were exported at 80 mm width and rendered for visual inspection; each used one page, with readable totals and no clipping.

The printer function was intercepted in browser tests, so no real printer or real GCash transaction was used. Hardware printing remains to be tested with the actual printer and its paper settings. Receipt content is designed at 72 mm width for 80 mm paper, but the user must choose the printer/paper in the browser dialog.

All test payments/orders used an isolated temporary DATA_DIR. The primary data file remained unchanged during verification. Browser/PDF test artifacts are under ignored output/playwright/ and contain demonstration data only.

## Manual GCash before a reference exists

For a customer who has not yet paid, staff leaves the order unpaid or selects Cash if the customer pays cash instead. The manual GCash form now explains the sequence, requires staff to verify the received transaction in the counter's GCash history, and keeps the reference input disabled until that acknowledgment. The reference is copied from the successful transaction; staff does not invent or generate it. Clearing acknowledgment also clears the typed reference. Saving remains disabled until both verification and a valid reference are supplied. This form does not connect to or verify the GCash service automatically. The BreakBite simulated QR confirmation remains a separate flow.

Browser checked both the per-stall POS and combined counter form: reference initially disabled, enabled after acknowledgment, cleared/disabled on uncheck, and no payment POST sent during the UI check. TypeScript, build and mobile overflow checks passed.
