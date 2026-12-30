# Merchant API v1 · Cardano Preprod

Use a merchant's own HTTPS app and CIP-30 wallet. No Dyad page, API key,
Partner session, transaction or server-held wallet key is required. This
updates the existing **off-chain Dyad catalog**. A published shop appears in
the [public read API](PROTOCOL-READ-API.md). Membership checks remain separate.

## Before starting

- Select **Preprod** in the wallet. Network ID 0 alone also covers other testnets.
  Use a base address with payment and stake keys (`00` + 112 lowercase hex digits).
  Reuse the same account and payment address that registered the shop.
- For first registration the stake key must already be registered and delegated.
  One of its latest eight pool delegations must include a spending input from
  this payment key and the stake delegation certificate, with at least two
  subsequent blocks. The existing verifier excludes invalid, collateral and
  Plutus transactions. A message signature alone cannot establish this link.
  If missing, stop and resolve the wallet/delegation prerequisite separately.
  This API does not create a delegation or move funds.
- Copy [merchant.protocol.mjs](extras/merchant.protocol.mjs) into your site.
  Permit the API origin in your site's CSP `connect-src`. Call each action from
  an explicit merchant control. Show the intended changes before signing.
  Every action below except public GET needs one wallet approval.

## Minimal site integration

```js
import {merchantOperation,newStakeOfferId} from './merchant.protocol.mjs';

const wallet = await window.cardano[walletId].enable(); // walletId selected in your UI
const act = request => merchantOperation(wallet, request);
const ref = p => ({merchantId:p.merchantId, revision:p.revision});
// Flexible Stake candidate. Create an ID only when adding a new row.
const offers = [{id:newStakeOfferId(), name:'Studio access', lovelace:'10000000'}];

// Run separately on the corresponding button clicks. The registered name is locked.
let p = await act({operation:'register', name:'Sample Studio'});
// On return visits use this instead of register, even for a hidden shop.
// let p = await act({operation:'profile'}); // null if unregistered
p = await act({operation:'configure', ...ref(p), offers});
p = await act({operation:'publish', ...ref(p)});
const url = 'https://stake-to-perk-preprod.vercel.app/api/protocol/v1/merchants/' + p.merchantId;
const published = await (await fetch(url, {credentials:'omit'})).json();

offers[0].name = 'Studio membership';
offers[0].lovelace = '30000000';
p = await act({operation:'configure', ...ref(p), offers}); // immediately live
p = await act({operation:'unlist', ...ref(p)}); // keeps ID, name and tiers
```

`configure` replaces the entire Stake tier list and preserves visibility.
Keep at least one enabled row or use Stake unlist to disable all.
On resume, edit the profile list. Retain each ID across edits and send
`enabled:false` for a disabled row. New IDs are 32 lowercase hex characters.
Legacy sPlus/sPro/sUltra rows may keep their IDs and omit names.
Names for new offers require 1–64 trimmed NFC code points. Optional `perks`
defaults to empty (up to 200 code points). Render both as text.
Use decimal Lovelace strings from `"2000000"` through `"1000000000000"`,
without leading zeros. Equal minima and any order are valid. Keep up to 24 Stake rows
including disabled offers. The signed message and request byte limits below
may allow fewer rows. Use external CIP-30 for all joins on menus with named,
opaque or non-increasing enabled offers. Merchant names follow existing
rules (NFC, trimmed, single spaces, up to 40 characters, no rename).
Configuration and publication recheck current delegation. Publication requires
an enabled Stake tier. Neither operation changes Pay terms.

### Using the same controls as the official site

The existing Stake form at `/v2/merchant` uses the same two endpoints.
Each optional field below is part of the signed request.

- `publish` can include `offers` to replace the Stake list and publish in one
  approval. Omit the list to publish the saved tiers. Publishing makes any
  enabled Pay tiers visible too.
- `configure` and `publish` accept a boolean `activationFee`. Omit the field
  to keep the current setting. For example, use
  `{operation:'publish', ...ref(p), offers, activationFee:true}`.
- Plain `unlist` hides the entire shop and retains tier settings. The site's
  **Unlist this product** in Stake mode uses `{operation:'unlist', ...ref(p), scope:'stake'}`.
  This disables saved Stake tiers, keeps their amounts and descriptions, and
  leaves visible Pay offers up. Re-enable tiers explicitly to relist.
- Signed `profile` with `includePay:true` also returns the owner's Pay tier
  settings for the shared editor. This grants no Pay write permissions.
  Pay edits stay on V2. Load settings again if the revision is missing or stale.

Unlisting does not exit positions.

## HTTP contract

Use HTTPS at `https://stake-to-perk-preprod.vercel.app/api/protocol/v1`.
Send JSON with Content-Type application/json, no query, cookies, authorization
header or Dyad path parameter. Browser preflight allows POST and Content-Type.
The server accepts HTTPS browser origins or server requests without Origin.
Keep the same API origin and caller origin for both steps.
An Authorization header on either endpoint returns 403. A challenge only
validates the merchant ID format. The server checks the ID against the
wallet after verifying the signature. Merchant errors include `network`,
`apiVersion` and `code`. Servers can relay
both calls but must leave signing to the merchant wallet.

1. POST `/merchant/challenge` with the exact operation above plus `address`.
   Example values below are abbreviated.

```json
{"operation":"register","name":"Sample Studio","address":"00…"}
```

```json
{"network":"preprod","version":"dyad-evergreen-v1","apiVersion":"1","challenge":"…","nonce":"…","expires":1800000090000,"message":"5b22…"}
```

2. Verify the message before calling `wallet.signData(address, message)`.
   The hex message is UTF-8 JSON.stringify of the following array. Preserve
   the submitted request object's field order. The SDK checks it locally.

```js
['Dyad merchant v1 (shared Stake/Pay visibility)', 'preprod',
 apiOrigin, callerOriginOrNull, nonce, expires, requestIncludingAddress]
```

3. POST `/merchant/prove` with only the echoed challenge and CIP-8 proof.
   The 90-second challenge authenticates the request contents and cannot
   authorize anything by itself. Keep it in memory for this call only.
   Never log signed proofs, store bearer credentials or ask for a seed phrase.

```json
{"challenge":"…","signature":{"signature":"…","key":"…"}}
```

```json
{"network":"preprod","version":"dyad-evergreen-v1","apiVersion":"1","profile":{"merchantId":"…","name":"Sample Studio","public":false,"revision":"…","registrySource":"dyad-catalog","onChainRegistry":false,"activationFee":false,"offers":[],"metadataHash":"…"}}
```

Use the returned profile immediately. Public GET can lag for five seconds
and returns 404 for hidden shops. Signed profile reads consume a nonce too.
The catalog shares a 48-shop bound and 80 live nonces. On a lost response,
read the signed profile before retrying. Never auto-sign retries.

| HTTP | Handling |
| --- | --- |
| 400 | Correct fields, duplicate IDs or size (20,000 request bytes, 3,000 signed bytes). |
| 403 | Check wallet, origin and expiry. Request a fresh challenge. |
| 409 | For `used`, `changed`, `already-registered` or `busy`, refresh profile. For `merchant-proof`, `merchant-wallet` or `stake-registration`, check credentials and delegation. For `directory-full`, stop. |
| 429 / 503 | Wait for nonce capacity, maintenance or provider recovery. |

## Versioning and future registry

`merchantId` is the existing 32-hex catalog identifier derived from the
payment credential under this deployment's key. Treat it as opaque.
`revision` is the current catalog row's content hash, checked again within
each conditional write. It can repeat if the exact state is restored.
Use the pair (merchantId, tier ID) and metadataHash to distinguish offer terms.

To reproduce `metadataHash`, SHA-256 the UTF-8 bytes of JSON.stringify of
the following array, using the public merchant projection in API order.
Output lowercase hex. The commitment excludes hidden offers and private fields.

```js
['dyad-stp-v1', 'preprod', merchant.merchantId, merchant.name,
 merchant.activationFeeEnabled, merchant.offers.map(o => [o.offerId, o.minimumLovelace, o.perks, ...(o.name ? [o.name] : [])])]
```

A merchant may host these bytes at its own immutable URI. This API neither
fetches nor records that URI. A future registry could commit the URI, hash,
rules version and management, payment and stake credentials in a per-merchant
state UTxO identified by a unique token. No such token, on-chain registration
or migration is created here.

## Local verification

With Node 24 and the website's google-src dependencies installed, run
`node website/checks/merchant-protocol.mjs` from the repository root.
The fixture uses local Ed25519 keys, the real CIP-8 verifier and both gateway
wrappers with simulated Vercel rewrites, catalog and chain responses.
