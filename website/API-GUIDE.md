# Dyad API guide and daily changelog

Cardano **Preprod only** · [Daily changelog](#daily-changelog)

| Goal | Who calls | Reference |
| --- | --- | --- |
| Browse shops or inspect an output | Anyone, including browsers | [Public reads](PROTOCOL-READ-API.md) |
| Manage a shop from your own site | Merchant with a CIP-30 wallet | [Merchant guide](MERCHANT-PROTOCOL.md) · [JavaScript SDK](extras/merchant.protocol.mjs) |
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
