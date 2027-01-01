# Dyad API guide and daily changelog

[繁體中文](../docs/zh-TW/API.md) · [Language sync](../docs/zh-TW/README.md#sync)

Cardano **Preprod only** · [Daily changelog](#daily-changelog) · [Protocol portability](PROTOCOL-PORTABILITY.md)

| Goal | Who calls | Reference |
| --- | --- | --- |
| Inspect and settle script rewards | Public read, role-specific CIP-30 actions | [Reward rights](#reward-rights) |
| Verify on-chain merchants | Public readers | [Registry directory](#registry-directory) |
| Browse shops or inspect an output | Anyone, including browsers | [Public reads](PROTOCOL-READ-API.md) |
| Register or subscribe on-chain | External CIP-30 wallet | [Operations](#registry-transactions) |
| Manage a shop from your own site | Merchant with a CIP-30 wallet | [Merchant guide](MERCHANT-PROTOCOL.md) · [JavaScript SDK](extras/merchant.protocol.mjs) |
| Subscribe or exit | Member with a CIP-30 wallet | [Stake subscriptions](#stake-subscriptions) · [SDK](extras/v2.subscription.mjs) |
| Inspect selected active stake | Holder of payment and stake keys | [Two-level evidence](#two-level-evidence) |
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
   to replace the full Stake list. The [flexible offers](MERCHANT-PROTOCOL.md#minimal-site-integration)
   accepts `{id:newStakeOfferId(),name:'Studio access',lovelace:'10000000'}`.
   Generate the ID once, retain it on rename and send `enabled:false` to disable.
   In /v2/merchant add a row, enter a name and minimum, optionally describe it,
   then sign publication. Equal or descending minima are allowed. Up to 24 rows including disabled offers fit the catalog policy, subject to the signed byte limit. Legacy IDs still work.
3. Use `publish` to list, then GET the public detail. Later `configure`
   changes take effect immediately on a listed shop. Use `unlist` to hide it.
   Plain unlist hides both Stake and Pay. Use `scope: "stake"` to disable only
   Stake tiers. The catalog is off-chain
   (`onChainRegistry: false`). These calls submit no transactions.

On 400 correct the input. On 403 check wallet, origin and expiry. On 409
inspect `code` and refresh the signed profile before retrying a stale or
replayed edit. On 429 or 503 wait and recheck state before signing again.

### Stake subscriptions

Fixed and custom principal quotes are deployed on Preprod. A custom join and exit were included at `41b498c`. Serve the built `public/v2.subscription.mjs` and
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
- Legacy above-minimum joins use label 674 `instant-v3`. Flexible offers use `instant-v4` even at the minimum. The marker binds the selected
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

## Two-level evidence

[JSON Schema](membership-evidence.schema.json) · [Browser SDK](extras/v2.evidence.mjs) · [Local fixture](checks/membership-evidence.mjs)

This is a selected-outpoint observation for one Preprod base address, one
requested pool and one listed merchant. It provides no access token or
membership decision. Partner v1 remains server-only. Public position GET
still returns `ownershipVerified: false`.

Serve the SDK with the calling app. Supply the Preprod HTTPS origin. Use an enabled CIP-30 wallet that supports
`signData` for both the base address and its reward address. The wallet
must control two distinct keys. Neither signature is a transaction.

```js
import {membershipEvidence} from './v2.evidence.mjs';

const result = await membershipEvidence(wallet, {
  address: (await wallet.getChangeAddress()).toLowerCase(), // hex 00 + payment hash + stake hash
  poolId: merchant.poolId, merchantId: merchant.merchantId,
  outpoints: [directRef, assignedRef] // each {txHash, outputIndex}
}, apiOrigin);
if (result.status !== 'verified') throw Error('Incomplete evidence');
console.log(result.epoch, result.totals);
```

1. POST JSON to `/api/protocol/v1/evidence/challenge` with the four
   fields above and `network: "preprod"`. Supply 1–12 references. The
   server keeps the first occurrence of each hash and index. Amounts,
   types and claimed owners are not accepted as outpoint fields.
2. Verify the returned hex `message` before signing. It encodes compact
   UTF-8 JSON `["membership-evidence-v1",claim]` with ordered fields
   `origin, caller, network, address, poolId, merchantId, outpoints, nonce, expires`.
   Origin is the API origin, caller is the HTTPS Origin header or null.
   References use txHash then outputIndex. Expiry is Unix ms, 90 seconds
   from issue. Sign the same bytes at the base and `e0 + stake hash` addresses.
3. POST `{challenge,paymentProof,stakeProof}` to
   `/api/protocol/v1/evidence/verify` with the same caller origin. Each
   proof is a CIP-8 COSE key and signature in hex. Both POST bodies are limited to
   20,000 bytes. After proof and listing checks, a separate evidence quota
   (80 live nonces) records the nonce before any ledger reads. Obtain a new
   challenge and signatures after an upstream failure. Keep proofs and credential hashes private.
   Responses are no-store. Do not trust forwarded browser JSON for
   authorization. A relying backend must obtain its own response directly
   and bind the expected subject, nonce, pool and merchant to its session.

Successful example, totals only, in decimal Lovelace strings:

```json
{"directLovelace":"5000000000","assignedLovelace":"5000000000",
 "level1Lovelace":"10000000000","level2Lovelace":"5000000000"}
```

- `direct` is a plain ADA output to the proved base address. `assigned`
  is a validated hybrid position with the same payment key, funding linked
  to the proved base address and a listed catalog merchant's stake key.
  At least one input must use the proved base address. Other inputs may
  use only that address or its payment key's enterprise address. No whole-account balance is
  added. This excludes rewards, other addresses and omitted outputs.
- For a script-stake enrollment select `joinHash#0`, never the receipt or change.
  The adapter verifies the original Registry and open lifecycle references, selected
  offer, pool, exact base-address seed, receipt mint and current unique assets,
  then reconstructs the routing script. The signed flow binds both credentials.
  Public GET and portable observation always return `ownershipVerified:false`.
  A positive reward balance is neither required nor sufficient for Set evidence.
- For this enrollment `terminal:true` ends the merchant's share immediately.
  Active unspent stake still contributes to assigned and level 1 pool weight,
  never level 2 after closure. This does not grant a benefit or reclassify it
  as direct delegation. Missing canonical proof must not authorize access.
- `active` requires an unspent outpoint with at least two blocks of depth,
  created before the start of epoch E−1, where E is the current active
  Set epoch. The adapter checks that the current pool matches that Set,
  its epoch window covers the observation and the account's active stake
  covers all selected mature outputs for that stake credential. This is
  an inference from indexed ledger history, not a reward payout proof.
- `level1Lovelace` sums active direct and assigned outputs in the requested
  pool at E. `level2Lovelace` is the assigned subset for the requested
  merchant. Never add the two levels, whole-account history or results of
  overlapping requests. Another listed merchant can contribute only to
  level 1. Other pools contribute to neither. No tier upgrades are inferred.
- `pending` means immature or insufficient depth. `exited` means spent.
  Both are excluded even if activation was paid or waived. A verified
  total of zero applies only to the selected set. `ownershipVerified`
  refers to the two signed credentials, never an unknown reference.
- Unresolved references, missing or inconsistent snapshot evidence,
  ambiguous catalog matches or unverifiable ownership yield `unknown`
  with `totals: null`. Transport failures return 503. Reject errors and
  unknown states. Other errors include malformed input (400), proof or
  caller mismatch (403), replay or unlisted target (409), capacity (429).

### Selected-output examples for a Leo pool merchant

Use the same proved payment and stake key pair, Preprod pool and active
Set epoch for all counted outputs. Values below are ADA after activation.

| Case | Direct at Leo | Assigned to this merchant at Leo | L1 | L2 |
| --- | ---: | ---: | ---: | ---: |
| A · Split 5,000 from an original 10,000 | 5,000 | 5,000 | 10,000 | 5,000 |
| B · Keep 5,000 direct and add 5,000 | 5,000 | 5,000 | 10,000 | 5,000 |
| C · Direct stake delegated elsewhere | 0 | 5,000 | 5,000 | 5,000 |

The merchant decides whether direct delegation is a prerequisite.
Only selected outpoints count. `creationEpoch` dates the output. For
`active`, `snapshotEpoch` identifies the active Set epoch and
`snapshotPoolId` identifies its pool. Exclude `pending` and `exited`.
`unknown` leaves totals unavailable. There is no guaranteed countdown.
A split spends the old output while replacements may remain pending.
L1 continuity during this gap requires joint specification and acceptance
with Martin. Google identity and multi-wallet linking are future options.

## Registry directory

Use `GET /api/protocol/v1/registry/merchants` or append `/<registryId>`.
Public GET and OPTIONS support cross-origin reads. No login or wallet required.
The hosted reader coalesces concurrent reads and caches successful snapshots for five seconds. HTTP 200 responses may be cached another five seconds. Errors are uncached. `observedAt` is the original read time and `observedTipBlock` the parallel Koios tip, without an atomic snapshot guarantee. Tips older than 180 seconds or over 15 seconds ahead fail closed.
The list includes inactive entries. HTTP 400 indicates invalid path/query,
404 an absent unit and 503 an unavailable or inconsistent snapshot. Keep the
legacy list usable and show a separate error. Never infer deactivation from 503.

```js
import {readRegistry} from './merchant.protocol.mjs';
const {entries} = await readRegistry(location.origin); // HTTPS host serving this API
for (const {registryId, state, metadata} of entries) {
  if (!state.active) continue;
  console.log(metadata.name || registryId, state.offers.filter(o => o.enabled));
  const {entry} = await readRegistry(location.origin, registryId);
  console.log(entry.txHash, entry.outputIndex, entry.state.revision);
}
```

[Rebuild and verify independently](../spec/merchant-registry.md#rebuild-the-directory).
Registry rows carry `onChainRegistry:true` and `registrySource:cardano-registry`.
The existing /merchants catalog retains 32-hex IDs and `onChainRegistry:false`.
Do not match by name or reuse a catalog ID. Scope stable offer IDs to their
registry unit. The 24-rule encoding limit includes disabled offers. Use the
datum minimum in Lovelace and display committed labels only when verified.

V2 Stake lets visitors expand active plans. Merchant settings show records
matching the connected admin and stake keys, including inactive records.
This comparison is for display only. Existing v1–v4 receipts and exact exits retain their original semantics.

### Registry transactions

Use the existing **Stake** section on `/v2/merchant`. Connect an external
CIP-30 wallet on Preprod. Expand **Register on-chain**, enter the public name
and 1–24 plans, save the JSON and preview. Use a delegated key/key account,
a plain funding output at index 0 and separate plain collateral of at least
5 tADA. Include confirmed ordinary change from the same address in the
wallet inputs. The builder can rebalance fragmented funds using evaluated
script fees. Collateral stays separate and change must meet the ledger minimum.
Review locked ADA, minimum, fees, pool, commitment and collateral
risk. Slide to request payment **and stake** witnesses. Wallets that cannot
produce both cannot register. On the same account expand a matching record
to edit or disable it. Disable retains the deposit. Editing reactivates it.
Legacy controls remain independent. Preserve `depositLovelace` from
`registryRef(entry)` for edits. The browser checks the exact wallet debit
and the serialized output minimum at 4,310 Lovelace per byte on Preprod.
The minimum cannot exceed 25 tADA. Only the greater of that minimum and
the previous deposit may be locked. Refresh the SDK if parameters change.
Keep your own outpoint records beyond the 20 most recent local receipts.

On `/v2` expand an active registry plan and set tADA to at least the minimum
(up to six decimal places). Preview and sign. Retain the registry ID and
join outpoint. **Registry positions and exit** accepts those two values,
even when the current directory is unavailable. Local receipts are specific
to this browser and address. Each exit spends one position and returns its
principal less the network fee. Registry v1 has no activation fee.

Third-party HTTPS clients can serve the [SDK](extras/merchant.registry.mjs)
and sibling modules from the same build. The following example assumes an
enabled CIP-30 `api`, a configured HTTPS `base` and explicit user actions.

```js
import {readRegistry, registryMenu, registryRef, quoteRegistry,
        assembleRegistry, subscriptionReceipt} from './merchant.registry.mjs';
import {newStakeOfferId} from './merchant.protocol.mjs';

async function preview(intent) {
  const wallet = {networkId: await api.getNetworkId(),
    changeAddress: (await api.getChangeAddress()).toLowerCase()};
  if (intent.action !== 'exit') wallet.utxos = await api.getUtxos();
  return quoteRegistry(wallet, intent, base);
}
// Call only after displaying and approving the preview.
async function approve(q) {
  const same = async () => (await api.getNetworkId()) === 0 &&
    (await api.getChangeAddress()).toLowerCase() === q.request.wallet.changeAddress;
  if (!await same()) throw Error('Account changed');
  const result = await assembleRegistry(q, await api.signTx(q.unsignedCbor, true));
  if (!await same()) throw Error('Account changed');
  // Persist q.txHash, q.expiresAtSlot and q.position before this one attempt.
  await api.submitTx(result.signedCbor);
}

const plans = [{offerId:newStakeOfferId(), name:'Studio', minimumLovelace:'10000000'}];
const menu = await registryMenu('Club', plans); // retain menu.manifest exactly
const registration = await preview({action:'register', ...menu});
// After approval and inclusion, refresh until the expected state is visible.
const {entry} = await readRegistry(base, registration.registryId);
const ref = registryRef(entry);
const edit = {action:'update', ...ref, ...await registryMenu('Club', plans)};
const disable = {action:'deactivate', ...ref};
// Use a separate member account and the latest entry for this operation.
const offer = entry.state.offers.find(o => o.enabled);
const join = await preview({action:'join', ...ref, offerId:offer.offerId,
  minimumLovelace:offer.minimumLovelace, principalLovelace:'12345678'});
// After inclusion, using the same member payment key
const exit = {action:'exit', registryId:entry.registryId, ...join.position};
```

Call `subscriptionReceipt(q, base)` in the background for each submitted
preview, including ambiguous wallet responses. Never automatically resubmit.
`awaiting-index` is inconclusive. `included` means observed in a block. For
writes also verify the resulting state. Inclusion does not imply an active
stake snapshot. Refresh the entry after every edit before preparing another.

`POST /api/protocol/v1/registry/quote` accepts JSON `{network:"preprod", wallet,
intent}` and returns unsigned CBOR, transaction hash, expiry slot, fee and
operation-specific deposit/collateral or position fields. `POST .../registry/assemble`
takes the same request plus `txHash`, `expiresAtSlot` and CIP-30 `witness`.
It returns `signedCbor` for local submission. Use a trusted HTTPS host since
assembly receives valid witnesses. No signing keys are transmitted. HTTP 400
covers invalid rules, missing collateral, mismatched delegation or incomplete
witnesses. Refresh on 409 stale references or changed quotes. HTTP 503 leaves
the outcome unverified. See [wire format and self-hosting](../spec/merchant-registry.md#transaction-adapter).

## Reward rights

Available on Preprod in the merchant and subscription views. Use the [Registry SDK](extras/merchant.registry.mjs) with a compatible HTTPS origin. Public POST `/api/protocol/v1/registry/rewards` accepts `{network:"preprod",registryId,joinHash}`. No wallet required. The example reads a confirmed enrollment with `origin` set to `https://stake-to-perk-preprod.vercel.app`. Cross-epoch rewards, real payouts, permanent closure and principal exit for this enrollment remain unverified.

```js
import {readRewards, rewardIntent, quoteRegistry, assembleRegistry, rewardReceipt}
  from './merchant.registry.mjs'
const registryId = '9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a99931f810d565424b15d1b2735809589525ba59b973458a97ac750392386e229c5d3'
const joinHash = '7b4a89f8f3704f8803bec365e1e45bea6258a27f593fc2895a229268a46cfc25'
const e = await readRewards(registryId, joinHash, origin)
console.log(e.terminal, e.stakeStatus, e.snapshotEpoch, e.availableLovelace)

// Separate user-approved actions only. No automatic signing or retries.
async function preview(action, wallet, evidence) {
  return quoteRegistry(wallet, rewardIntent(action, evidence), origin)
}
async function assemble(q, cip30WitnessHex) {
  return (await assembleRegistry(q, cip30WitnessHex)).signedCbor
}
async function checkSubmission(q) {
  return rewardReceipt(q, origin)
}
```

The merchant and subscriptions views use these same two identifiers. Supply a CIP-30 snapshot with networkId 0, base changeAddress hex and utxos in CBOR hex. Only exit can omit utxos. POST `/api/protocol/v1/registry/quote` with network, wallet and intent from rewardIntent. The server reconstructs the enrollment. Wallet funding for script actions needs a plain fee input plus independent plain collateral at the change address. Review the exact outputs, risk and fee. After explicit consent use wallet signTx(unsignedCbor, true), POST to the sibling `assemble` with the same request plus txHash, expiresAtSlot and witness. Only the wallet submits signedCbor. Poll `reward-receipt` with network, txHash and expiresAtSlot for awaiting-index, included, failed or expired. Never resubmit on uncertainty. Refresh the enrollment after inclusion.

- `reward-withdraw` requires a positive balance and exact lifecycle reference. Open terms pay merchant and test vault. After closure the enrolled member receives all rewards. Wait on `accumulate-rewards`. No automatic TopUp.
- `reward-close` requires the original admin. Irreversible for **all** enrollments of the lifecycle. It redirects even unsettled prior credits and does not unlist Registry.
- `reward-exit` spends only joinHash#0, returning principal less fee to the original member base address. It does not deregister, refund deposits or erase later reward rights.

See [evidence and failure semantics](../spec/reward-settlement.md#settlement-adapter). Never use this flow for legacy key-key positions.

## Daily changelog

### 2027-01-01 · Script-stake evidence candidate

The existing position GET and selected evidence readers now recognize reward
enrollments. Read-only ALFA observation at epoch 335 matched the hosted rewards
API (4 tADA pending, zero available). Active, terminal and spent script cases
use synthetic rows. No live dual signature, settlement, exit or Go integration.


### 2027-01-01 · Portable v1 candidate

[Export, install, start and verify](PROTOCOL-PORTABILITY.md#portable-preprod-kit).
Same Registry HTTP paths, explicit SDK origin, no new hosted route. The evidence
schema now also accepts the pinned Registry policy plus a 32-byte asset name.
Local unsigned Registry quote and seven [Go comparison cases](../portable/vectors.json)
passed. Independent Koios reads at epoch 335 showed revision 0, a pending
4 tADA enrollment with zero withdrawable rewards, a live legacy 10 tADA output
and an exited 12.345678 tADA Registry output. No signatures, submissions,
reward collection or cross-epoch integration were tested in this check.


### 2027-01-01

Reward receipts verify the indexed block, hash, expiry and CBOR validity bit. A confirmed Phase-2 failure returns HTTP 200 with `failed` and ends polling. Missing CBOR or a conflicting explicit `valid_contract` returns 503. Recheck without resubmitting. Legacy receipt routes are unchanged.

- [e5cd95b](https://github.com/kkklaugh/Dyad/commit/e5cd95b8e26247d38c68a5b2ae5905b87e3e8a5b) · Four confirmed ALFA transactions. Independent test vault, no collateral loss. Fees 1359940, principal 4000000, state and deposits 9939180 Lovelace. No confirmed withdrawal, terminal closure, exit or active snapshot for this enrollment.
- [Settlement candidate](#reward-rights) · Local API, signed fixture CBOR and simulated wallet only. Read-only Preprod check at epoch 335 returned pending and zero available.

| Preprod · Epoch 334 | Transaction | Block | Fee (Lovelace) |
|---|---|---:|---:|
| Merchant + ALFA | [1f810d565424b15d1b2735809589525ba59b973458a97ac750392386e229c5d3](https://preprod.cardanoscan.io/transaction/1f810d565424b15d1b2735809589525ba59b973458a97ac750392386e229c5d3) | 5596376 | 186665 |
| Member funding | [4d3bee54ff8445e91907c9eafafb8977c8fe1635bd6506ab180e845860177a37](https://preprod.cardanoscan.io/transaction/4d3bee54ff8445e91907c9eafafb8977c8fe1635bd6506ab180e845860177a37) | 5596378 | 168405 |
| Registry #0 + lifecycle #1 | [b4c4627bc00560d28b6a500459832e4ab7801f097a8afec76441f10e8950efc9](https://preprod.cardanoscan.io/transaction/b4c4627bc00560d28b6a500459832e4ab7801f097a8afec76441f10e8950efc9) | 5596379 | 523288 |
| Principal #0 + receipt #1 | [7b4a89f8f3704f8803bec365e1e45bea6258a27f593fc2895a229268a46cfc25](https://preprod.cardanoscan.io/transaction/7b4a89f8f3704f8803bec365e1e45bea6258a27f593fc2895a229268a46cfc25) | 5596382 | 481582 |

- [ALFA unsigned preview](../spec/reward-settlement.md#unsigned-preprod-preview) · Four live ordinary inputs. First four actions project 1.360185 tADA fees and 9.939180 unavailable including new merchant registration. Historical estimate. See confirmed fees above. No live withdrawal.

### 2026-12-31

- [Terminal routing](../spec/reward-settlement.md#option-a-local-experiment) · Local Aiken and [signed CBOR emulator checks](../spec/reward-settlement.md#offline-transaction-check) only. Synthetic rewards, no live wallet or chain validation. No API changes. Never infer closure from Registry deactivation.
- [Small withdrawals](../spec/reward-settlement.md#small-withdrawals-and-deposit-safety) · Offline only. Defer or explicitly sponsor shortfalls. No deregistration or deposit refund.
- [Deposit receipt](../spec/reward-settlement.md#deposit-receipt) · [Offline surplus recovery](../spec/reward-settlement.md#receipt-surplus) leaves 1.913640 ADA in the new fixture. The 2 ADA stake deposit remains separate. No refund API.

- Bilingual review draft · [Option A](../spec/reward-settlement.md) proposed for new terms only. No runtime changes. Keep translations and wire examples in the same commit.

- [c82626d](https://github.com/kkklaugh/Dyad/commit/c82626de99aaf716d5cf59b775be57106461ac45) · Isolated certificate experiment merged. [Permanent closure and settlement choices](../spec/reward-settlement.md) · Research only. No live reward collection or change to existing rights.

- [a2a296e](https://github.com/kkklaugh/Dyad/commit/a2a296ed21aa18d91d3ef98e76ec5cb3d092dd7b) · Isolated withdrawal tests and specs merged. Existing HTTP routes unchanged.
- [Certificate experiment](../spec/reward-rights.md#certificate-experiment--separate-script-never-fund) · Local member-funded enrollment and refund accounting tests only. Deregistration remains denied. No endpoint or live registration.

- Review update · Registry position, evidence and exit reads request Koios script bytecode for historical inline datums. Confirmed writes also clear when a later revision has replaced them.
- [Reward Rights](../spec/reward-rights.md) and [economics](../spec/reward-economics.md) · Local Aiken experiment only. No reward API, fee collection or changes to existing positions.
- [8b77ba3](https://github.com/kkklaugh/Dyad/commit/8b77ba39e2502353e200068a9024787f50f41d35) · Registry writes and subscriptions deployed. Preprod setup preceded the fragmented-input fix. The five remaining transactions used the reviewed local API and SDK with dedicated test keys. Deployed HTTP reads confirmed the disabled record and spent position. Browser wallet interaction was simulated.

| Step | Preprod hash and output | Block | Fee (Lovelace) |
|---|---|---:|---:|
| Register stake, delegate, fund member | `ad284b56b4ee7c40c61f3a9ed587f5e4d9b2acbb19d91596253c82319dc6b700#1` | 5594492 | 180549 |
| Register rev0 | `529d5145dd2ab7f90ad561f96a8fe572916e2a38f7c3663cc18fea49a7a613c6#0` | 5594597 | 330820 |
| Update rev1 | `b37c09d89521ab4740e6fd4274df6ac8d8948bf67baa18ce47d42bcb9b3070a4#0` | 5594600 | 325345 |
| Subscribe | `d21740ef43425db056df2129a2177e83fab240324a7f674077c50fbf7298cc4a#0` | 5594603 | 186753 |
| Disable rev2 | `00e83e61fd973d9ff0072b35bfb80d870933972f1f86a5d1f62346208959d962#0` | 5594607 | 325093 |
| Exit after disable | `5931734875b9601a68a796b429290f370c5ab77e7b85f0f8407b45ab21f1e64d#0` | 5594609 | 165545 |

All figures in Lovelace. Fees total 1514105. Stake deposit 2000000,
Registry locked 2784260, collateral lost 0. The 12345678 position kept its
rev1 reference and returned 12180133. Bob's 10 tADA and the earlier 2.5 tADA
Registry remained unspent. Epoch 334 only, no active snapshot or reward claim.

- [ac9f4bd](https://github.com/kkklaugh/Dyad/commit/ac9f4bd3900c9a3e11c63c3bb4cc9b78dced9021) · Registry reads deployed. Canonical SDK returned the inactive revision 2 below. Five legacy shops remained separate and the Utxos Club v4 exit remained spent.

- [Registry PoC](../spec/merchant-registry.md) · Preprod lifecycle verified on [cd84679](https://github.com/kkklaugh/Dyad/commit/cd84679caaceea90ddde771c13e78de2f34e53fa). No change to deployed routes or catalog IDs. See [Leo pool examples](#selected-output-examples-for-a-leo-pool-merchant).

| Operation | State output | Block | Fee (Lovelace) | Revision | Active |
| --- | --- | ---: | ---: | ---: | --- |
| Register at 10 tADA | [`27bd818a163dae414a77092299695d589989fc41c9a90f9bb20181ed97dbe246#0`](https://preprod.cardanoscan.io/transaction/27bd818a163dae414a77092299695d589989fc41c9a90f9bb20181ed97dbe246) | 5592331 | 323032 | 0 | true |
| Update to 12 tADA | [`61a260bf580e9989e24e444d84c9e59a4b11f9dd9acf80e90c83c0db532de2c0#0`](https://preprod.cardanoscan.io/transaction/61a260bf580e9989e24e444d84c9e59a4b11f9dd9acf80e90c83c0db532de2c0) | 5592332 | 317557 | 1 | true |
| Disable | [`e93bbf503a414508504506e8a3be08893e8cc8a125fd46d8d92bf610434771c0#0`](https://preprod.cardanoscan.io/transaction/e93bbf503a414508504506e8a3be08893e8cc8a125fd46d8d92bf610434771c0) | 5592333 | 316895 | 2 | false |

All three transactions confirmed on Preprod. Total fees were 957,484 Lovelace.
The disabled state still holds 2,500,000 Lovelace. Collateral loss was zero
and Bob’s separate 10 tADA position remained unspent. The website catalog
has not migrated. The fixture does not establish pool delegation or KYB.

- [Deployed dd36c13](https://github.com/kkklaugh/Dyad/commit/dd36c1306f3be26638334de44ddc615b635bbdd2) · Flexible Stake offers via merchant SDK and original UI. Use external CIP-30 for flexible menus. Preprod Utxos Club **API test mode**, offer `52bde119682f63f9a301a657ef950918`, instant-v4 minimum 10,000,000 and principal 12,345,678 Lovelace. Activation waived (0).
- Join `cd2466b53f6ae14dd1269807d39c76e3786d6aa564ef4bf25aff50dc0bc8cd65#0` in block 5592234 cost 183,189 Lovelace. Exit `56867171c9d734d7ee52d219a650ecfcc106eb23355cc529519108ca9afe747c` in block 5592237 cost 165,545 and returned 12,180,133 Lovelace. Both included. Bob’s 10 tADA remained unspent. Position moved from pending to spent without an active snapshot.

### 2026-12-30

- [Deployed 34b3a75](https://github.com/kkklaugh/Dyad/commit/34b3a7556605745f4d6c1d56c9b10b5cbeed4fd0) · [Challenge, verification and SDK](#two-level-evidence). Public HTTP smoke and local CIP-8 with simulated providers. Live active snapshots and Ouro Pass remain unverified. Partner v1 and public GET contracts unchanged. Evidence nonces are isolated and the SDK checks the exact ordered, deduplicated references.
- [Deployed 41b498c](https://github.com/kkklaugh/Dyad/commit/41b498c50bb3d772ef2ae403d9415a04c1b54e97) · JIM sPlus, minimum 10 tADA, principal 12,345,678 Lovelace. Join `5209146b007ca5d77b69785222a89173f414ee3727df5190c75f3b87c021e566#0` in block 5591662 cost 181,957. Exit `70e048801fef211025dc3fe38e3570548d3d9c0a984317ff917fe16fe4bcd1ac` in block 5591668 spent only that output, cost 165,545 and returned 12,180,133 Lovelace. Both receipts reached `included` in epoch 334. Bob's 10 tADA remained unspent. No active snapshot or reward acceptance was tested.
- [STP slot fix](https://github.com/kkklaugh/Dyad/compare/83a03ae...41b498c) · Ordinary join and exit quotes use the latest validated block slot plus elapsed whole seconds on Preprod, then the existing 120-slot validity window. Assembly checks the same clock. Receipt expiry still requires indexed chain evidence. On expiry, check the original receipt before requesting a new quote and signature.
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
