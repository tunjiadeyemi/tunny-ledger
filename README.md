# Tunji Ledger

A small payments dashboard. You sign in, see a balance and a long activity list, and send money. The API runs in the same process and misbehaves on purpose: some reads are slow, some return 500, and the access token expires during the session.

## Run

```bash
npm start
```

Open [http://localhost:4200/](http://localhost:4200/).

Sign in with `ada@ledger.test` and `ledger-demo` (email & password respectively). The name Ada Okonkwo and the mask •••• 4412 show up after sign-in.

```bash
npm test
npm run lint
```

## Expired token

The access token lasts 45 seconds and lives in memory. Reloading the page signs you out.

`ledgerInterceptor` adds the token to each API call. If several calls come back 401 at once, they share one refresh and then go out again with the new token. The refresh call does not pass through the interceptor, so it cannot refresh itself. A second 401 sends you back to sign-in. A 500 after a successful refresh does not.

Reads retry a 500 or a dropped connection, after 300ms and then 900ms. A transfer is never retried.

## The activity list

The wallet loads 2,000 transactions. Typing in the filter updates the search text only. The rows change when the new page arrives, and each row is tracked by its id, so a keystroke does not rebuild the list.

A new search cancels the previous one. A slow response for an old filter cannot replace a newer one.

Wallet, send, and sign-in are separate downloads. The 2,000 rows come from the API, not from the JavaScript bundle.

The header and the wallet page read one `WalletStore`. That is the balance both of them show.

## Sending money

Amounts are whole cents. `25.50` is `2550` before it is sent.

Submit disables the button until the request finishes. The request carries an `Idempotency-Key`. The same key and the same recipient and amount return the original transfer. A different body with that key is rejected and does not move money. The key changes after a success. It stays the same after a network error, so a retry is the same transfer.

While the request is in flight, the screen says the money is sending and the balance stays where it was. The balance updates from the receipt the server returns. A balance read that started before that receipt is ignored.

## What is not stored in the browser

Tokens are not written to `localStorage`. Account numbers in the list are already masked. Wallet and send are rendered in the browser, so a prerendered page does not include the balance.
