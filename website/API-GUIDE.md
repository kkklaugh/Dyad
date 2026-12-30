# Dyad API guide and daily changelog

Cardano **Preprod only** · [Daily changelog](#daily-changelog) · [Protocol portability](PROTOCOL-PORTABILITY.md)

| Goal | Who calls | Reference |
| --- | --- | --- |
| Browse shops or inspect an output | Anyone, including browsers | [Public reads](PROTOCOL-READ-API.md) |
| Manage a shop from your own site | Merchant with a CIP-30 wallet | [Merchant guide](MERCHANT-PROTOCOL.md) · [JavaScript SDK](extras/merchant.protocol.mjs) |
| Subscribe or exit | Member with a CIP-30 wallet | [Stake subscriptions](#stake-subscriptions) · [SDK](extras/v2.subscription.mjs) |
| Decide whether to unlock a perk | Provisioned partner backend | [Membership guide](PARTNER-MEMBERSHIP-API.md) |

## First request

```sh
BASE=https://stake-to-perk-preprod.vercel.app
curl -fsS "$BASE/api/protocol/v1/merchants"
```

Expect HTTP 200 with `network: "preprod"`, `apiVersion: "1"` and a
`merchants` array. Copy a `merchantId` into the detail route. All paths
below are relative to `BASE`. Send no query parameters. Use JSON for POST.

### Public reads

| GET path | HTTP 200 payload |
| --- | --- |
| `/api/protocol/v1/merchants` | `merchants[]` with enabled offers |
| `/api/protocol/v1/merchants/{merchantId}` | `merchant` with `offers[].minimumLovelace` |
| `/api/protocol/v1/positions/{txHash}/{outputIndex}` | `position` with principal, status and snapshot evidence |

Amounts are decimal Lovelace strings. A missing or hidden listing returns 404.
Public results can be cached for five seconds. A position's `offerId` and
`declaredOfferId` preserve the original declaration. `currentOfferId` and
`meetsCurrentOffer` compare the amount to today's catalog, even for spent
outputs. Public reads prove neither wallet ownership nor entitlement.

### Merchant operations

Copy the SDK into your HTTPS site. Select Preprod, enable the merchant's
CIP-30 wallet and use its original base address. First registration requires
a registered, delegated stake key with qualifying on-chain evidence linking
both credentials. The [merchant guide](MERCHANT-PROTOCOL.md) covers prerequisites and examples.

```js
import {merchantOperation} from './merchant.protocol.mjs';
const wallet = await window.cardano[walletId].enable(); // user-selected wallet
const profile = await merchantOperation(wallet, {operation: 'profile'});
```

Each operation needs a new approval. The SDK posts the operation and address
to `/api/protocol/v1/merchant/challenge`, checks the returned message, then
calls `signData`. Within **90 seconds**, it posts `{challenge, signature}`
to `/api/protocol/v1/merchant/prove` from the same origin. No API key,
Authorization header or cookies are needed. HTTP 200 returns `profile`,
which is `null` for an unregistered wallet.

1. Use `register` with a permanent `name`, or `profile` to resume.
2. Pass the latest `merchantId` and `revision` on every edit. Use `configure`
   to replace the full Stake list with one to three tiers (`sPlus`, `sPro`,
   `sUltra`). Example tier: `{"id":"sPlus","lovelace":"10000000","perks":"Monthly pass"}`.
3. Use `publish` to list, then GET the public detail. Later `configure`
   changes take effect immediately on a listed shop. Use `unlist` to hide it.
   Plain unlist hides both Stake and Pay. Use `scope: "stake"` to disable only
   Stake tiers. The catalog is off-chain
   (`onChainRegistry: false`). These calls submit no transactions.

On 400 correct the input. On 403 check wallet, origin and expiry. On 409
inspect `code` and refresh the signed profile before retrying a stale or
replayed edit. On 429 or 503 wait and recheck state before signing again.

### Stake subscriptions

Fixed and custom principal quotes are deployed on Preprod. Live custom settlement remains unverified. Serve the built `public/v2.subscription.mjs` and
`public/autopay-assemble-guard.mjs` together in the same directory on your HTTPS site.
Copy both files from the same website build after `bootstrap.sh`. The raw
`core/scripts/autopay-assemble-guard.mjs` imports `@cardano-sdk/core`
and will fail in a browser without bundling. The
[SDK](extras/v2.subscription.mjs) defaults to the API host above. No redirect,
account, API key or server signer. Use a CIP-30 wallet set to **Preprod**
(network ID 0 alone cannot distinguish Preview). The API receives wallet
addresses and, on join, the selected UTxO snapshot. Never log tickets or
send seed phrases, tokens, cookies or private keys.

All routes below use `/api/protocol/v1/subscriptions`. POST JSON with
`network: "preprod"` from the same HTTPS origin for both steps.

| Route | Request | HTTP 200 |
| --- | --- | --- |
| POST `/quote` | `wallet` plus join or exit intent below | `unsignedCbor`, `ticket`, `txHash`, `expiresAtSlot`, `merchantId`, `offerId`, `position`, principal and fees |
| POST `/assemble` | Echo `ticket`, `txHash`, `merchantId`, `position` plus CIP-30 `witness` | `signedCbor`, `txHash` and bound position |
| GET `/receipts/{txHash}/{expiresAtSlot}` | Transaction hash and slot from quote | `txHash`, `status`, `block` when included |

Use the selected merchant and offer from public reads. Lovelace values are
decimal strings. Pass the current `offer.minimumLovelace` unchanged as
`lovelace` to detect price changes. Omit `principalLovelace` to use that
minimum, including with the original SDK. The SDK checks transaction
inputs, outputs and fees against the preview and compares the assembled body.

```js
import {quoteSubscription, assembleSubscription, subscriptionReceipt} from './v2.subscription.mjs';

const api = await window.cardano.utxos.enable(); // or selected CIP-30 provider
const identity = {networkId: await api.getNetworkId(),
                  changeAddress: (await api.getChangeAddress()).toLowerCase()};
const q = await quoteSubscription({...identity, utxos: await api.getUtxos() ?? []},
  {action: 'join', merchantId: merchant.merchantId, offerId: offer.offerId,
   lovelace: offer.minimumLovelace});

// Call only after showing the quote and obtaining explicit confirmation.
async function confirmQuote(q) {
  const witness = await api.signTx(q.unsignedCbor, true);
  const tx = await assembleSubscription(q, witness);
  const receipt = {txHash: q.txHash, expiresAtSlot: q.expiresAtSlot,
                   merchantId: q.merchantId, position: q.position};
  saveReceipt(receipt); // your durable storage, before submission
  void Promise.resolve().then(() => api.submitTx(tx.signedCbor)).catch(showSubmitWarning);
  return receipt; // close preview, poll subscriptionReceipt(receipt) in background
}

// Later, using a saved, included join and a fresh snapshot of the same identity
const exitQuote = await quoteSubscription(identity,
  {action: 'exit', merchantId: savedJoin.merchantId, ...savedJoin.position});
// Review again, then use confirmQuote(exitQuote).
```

#### Member-selected principal

On Stake, select a merchant and tier. Edit the tADA amount in the existing
review dialog and choose **Update preview**. Signing stays disabled until
the input matches the quoted principal. Check the refreshed fees, slide
to sign and watch the background receipt. Use the same v1 quote endpoint
and SDK from an external site. For a 10 tADA offer, request 12.345678 tADA
with the following intent, then call `confirmQuote(custom)` after review.

```js
const custom = await quoteSubscription({...identity, utxos: await api.getUtxos() ?? []},
  {action: 'join', merchantId: merchant.merchantId, offerId: offer.offerId,
   lovelace: offer.minimumLovelace, principalLovelace: '12345678'});
// custom.minimumLovelace === '10000000'
// custom.principalLovelace === '12345678'
```

- Use the matching API and SDK together. V2 retains the fixed flow.
- Use integer Lovelace strings without leading zeros. The UI accepts up to
  six decimals and converts with BigInt. The existing range is 2–1,000,000
  tADA. Invalid encoding or range returns 400 `invalid-principal`. A valid
  amount below the selected minimum returns 409 `below-minimum`.
- The builder uses current chain parameters and checks the exact output.
  Fund principal, any activation payment and the network fee from ordinary
  funds, leaving enough for valid change. Activation uses the actual principal.
  Requote after any change. Assembly checks the catalog minimum again.
- Above-minimum joins use label 674 `instant-v3`. The marker binds the selected
  offer, principal and quoted minimum. Only that enabled offer may qualify
  under current rules. Extra principal cannot buy a higher tier. Existing
  fixed markers retain their previous threshold policy. An existing position
  cannot be topped up through this flow.
- Check the exact outpoint and merchant binding. Public reads do not prove
  wallet ownership. Partner access, snapshot participation and reward payment
  are separate. Pending or snapshot-verified status never proves a payout.

#### Fees and recovery

Display `principalLovelace`, network `feeLovelace` and join
`activationLovelace` (zero when disabled or waived). A join uses confirmed
plain tADA at the wallet's ordinary base change address or the same payment
key's enterprise address. Supply at most 32 CIP-30 CBOR hex UTxOs (64,000
bytes total). Another merchant's stake credential is excluded even when the
payment key matches. An exit spends only the named `position` (`txHash`
and integer `outputIndex`) and returns principal less network fee. Recovery
can omit merchantId when only the outpoint is known. The server resolves
both merchant credentials against listed Stake offers. For an unlisted
merchant the ID is null unless you supplied the correct ID. Exit remains available. The exit
transaction has its own hash for receipt polling.

A ticket expires after 120 seconds or at the quoted slot, whichever comes
first. On 409 `no-funds`, refresh ordinary funds. On `price-changed`,
`quote-mismatch`, `preview-expired` or a failed signature, stop and review
a new quote. Do not submit on wallet refusal. After submission, poll about
every 12 seconds. Keep waiting on `awaiting-index`, provider failure (503)
or uncertain submission. Never automatically resubmit. `included` means
indexed in a block. `expired` requires an empty lookup and a fresh tip at
least 120 slots beyond the supplied expiry. Use the original slot. Receipts
alone do not prove ownership, current membership or rewards.

### Partner access

Use HTTPS POST under `/api/partner/v1` with a provisioned server-side bearer
key and no browser Origin. Send `subject` and wallet `address` to `/challenge`,
then `subject`, `challenge` and the wallet's CIP-8 `signature` to `/verify`.
Keep the returned session on the server. Send `subject` and `session` to
`/check` before granting access. Require the same subject, `status: "active"`,
`eligible: true` and an unexpired `validUntil`. For high-value perks allow
only `snapshot` or `activation-paid` as `accessBasis`. Deny new access on
errors or missing evidence. HTTP 200 alone does not grant membership.

## Daily changelog

### 2026-12-30

- [STP slot fix candidate](https://github.com/kkklaugh/Dyad/compare/83a03ae...fix/stp-preprod-slot) · Ordinary join and exit quotes use the latest validated block slot plus elapsed whole seconds on Preprod, then the existing 120-slot validity window. Assembly checks the same clock. Receipt expiry still requires indexed chain evidence. On expiry, check the original receipt before requesting a new quote and signature. Local gateway and CBOR fixtures only.
- [Deployed 83a03ae](https://github.com/kkklaugh/Dyad/commit/83a03aec58c8c5ee984a0c5e32d6a41bf43008f9) · The 12.345678 tADA join was rejected outside its validity interval (expiry slot 142949555). Receipt reached `expired`. No inclusion, fee or exit.
- [Custom principal implementation](https://github.com/kkklaugh/Dyad/compare/d19ddc1...feat/member-stake-amount) · [Usage](#member-selected-principal) and [portability inventory](PROTOCOL-PORTABILITY.md). Local CBOR and gateway fixtures covered 12.345678 tADA, exact exit, stale prices, insufficient funds and tier isolation. Chromium used a simulated wallet and API.
- [Deployed d19ddc1](https://github.com/kkklaugh/Dyad/commit/d19ddc137f6ea68e5cbdc53e0cf01b91aac0921e) · Real Preprod, fixed minimum, external SDK and an isolated test signer. All three receipts reached `included`. The second join used only the first join's change at index 1. The exit spent only the second position, returning 9,834,455 Lovelace. Bob remained unspent at verification. This confirms isolation, with Ouro Pass active membership still unverified.

| Action | Public transaction or outpoint | Block | Fee (Lovelace) |
| --- | --- | ---: | ---: |
| Bob Studio 10 tADA | `c211bab8e08eacee8e06feb4c054307299e2e807dfa66b8151f2c06c288b7a6c#0` | 5590239 | 181165 |
| JIM shop 10 tADA | `fd07dd1183e85a95d2f497204eacf58311291f29507c0e181a0242a3a2399ff1#0` | 5590240 | 181165 |
| Exit JIM | `ac5cae9997c00be0f66f1093f048efd4d110f131793c8db3772d4a88fa0b26ae` | 5590242 | 165545 |

- Review follow-up to [671fe3f](https://github.com/kkklaugh/Dyad/commit/671fe3f) · Unsigned recovery hides unlisted IDs. The SDK checks plain inputs, merchant credentials and activation output count. Receipt polls skip catalog authentication. Only included receipts allow five seconds of caching. Malformed references return HTTP 400 `invalid-receipt-ref`. The website build now runs the two-merchant regression.

- [Original subscription changes](https://github.com/kkklaugh/Dyad/compare/cd16b89...d19ddc1) · [Stake subscriptions](#stake-subscriptions) adds v1 quote, assemble and receipt routes. The existing Stake page uses the same SDK for ordinary CIP-30 wallets. Legacy V2 routes remain available. Pay, Yield and native wallet flows retain their existing APIs.
- Local gateway fixtures used matching Vercel rewrite parameters, two merchants and real transaction construction. Joining B used only A's change. Exiting B preserved A. Invalid witnesses were rejected. Chromium exercised both sliders, refusal, expiry and a separate HTTPS origin with a simulated wallet and API. Positive signatures, submission and chain inclusion were simulated. The live verification is recorded separately above.

### 2026-12-29

- [`e29e4ea`](https://github.com/kkklaugh/Dyad/commit/e29e4ea622f76f7f273dd0d906842b684f018d9d) · Deployed public GETs with CORS and the Vercel rewrite fix. Preserved historical `offerId`, added current threshold fields and exposed Partner `accessBasis` to distinguish snapshot, paid and waived access.
- [`439501f`](https://github.com/kkklaugh/Dyad/commit/439501f12636be544f99f2ec0cfd30b749b759b4) · Deployed merchant challenge/prove and the SDK flow above. Merchant ID matching follows signature verification. Existing GET routes and the catalog remain compatible.
- **Live Preprod** · All three public GET routes passed. The catalog returned five shops. Stake and Pay checks returned 200. External-origin preflight returned 204. An ephemeral key signed a CIP-8 profile request, returning 200 with `profile: null`. Replaying that proof returned 409.
- **Local fixtures only** · Registration, configuration, publication, readback, update and unlisting passed through both gateway wrappers. No qualifying live merchant record was created or edited in these checks.

**Official site integration · [candidate changes from 99f0a9f](https://github.com/kkklaugh/Dyad/compare/99f0a9f...feat/official-merchant-v1)**

- On `/v2`, browse Stake offers from Protocol v1. On `/v2/merchant`, connect
  a Preprod CIP-30 wallet, register or **Load merchant settings**, then edit
  and sign. The [same SDK operations](MERCHANT-PROTOCOL.md#using-the-same-controls-as-the-official-site)
  cover publishing with offers, updating activation fees and Stake-only unlisting.
- The site retains V2 for wallet-to-shop discovery, Pay edits and transactions.
  No new endpoints. Signed changes require the current revision.
- Local verification used Chromium with a simulated wallet and API, plus
  separate CIP-8 gateway fixtures for both rewrite modes and Pay coexistence.
  This entry records no live merchant changes or deployment.

### Maintaining this guide

For each day with API changes, update the relevant instructions above and
add a dated entry here, newest first. Link the commit and record affected
routes, usage, compatibility, authorization boundaries and verification.
Separate deployed checks, local fixtures and unverified behavior. Keep
plans, secrets, signed payloads and private infrastructure details out of the log.
