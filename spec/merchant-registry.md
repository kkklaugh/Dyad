# Merchant Registry v1 · Preprod PoC

[繁體中文](../docs/zh-TW/API.md) · [Language sync](../docs/zh-TW/README.md#sync)

A merchant can publish without a shared writer, database secret or approval.
The registry authenticates control of keys and declared rules. Brand rights,
KYB, actual pool delegation, membership and rewards require separate evidence.

## Identity and state

Pin network magic 1 and a trusted build of the V3 validator. Both handlers
share one script hash. The ID is the tuple (network, policy ID, asset name).
The asset name is the 32-byte transaction hash of an ordinary merchant seed
at index **0**. Only that output can authorize minting exactly one unit.
No seed reuse, burn or common mutable root. One operator can register
multiple identities with distinct seeds. A catalog merchantId cannot be
converted to this ID. Never accept a policy supplied by the merchant.

Use the enterprise script address derived from that hash. Each state has
only ADA and one identity token, an inline datum and no reference script.
The ledger enforces minimum ADA. The state stays funded when disabled.
The script does not custody subscription principal. Never send unrelated
assets to this address. There is no rescue path.

### Ordered Plutus Data schema

Both records use constructor 0. Booleans use constructors 0/1 with no
fields for false/true. Both redeemers are Void. Hex below is lowercase.
The SDK maps records to the following fields in order.

| Field | Encoding and meaning |
| --- | --- |
| admin, payment, stake | Three immutable 28-byte key hashes. Management, declared payout and delegation respectively. Payment may differ and carries no proof of possession. |
| pool | Declared 28-byte pool operator key hash. Decode Bech32 pool IDs before comparison. |
| rulesVersion | Integer 1, threshold rules only. |
| offers | Up to 24 records (offerId bytes16, minimumLovelace integer 2,000,000–1,000,000,000,000, enabled boolean). Decimal strings in JS. Unique IDs within a revision, no price order. |
| metadataHash | SHA-256 of exact merchant-hosted file bytes, 32 bytes. |
| uriHex | Optional locator as up to 256 bytes, empty for none. Encode UTF-8 to hex. |
| active | Boolean. Active requires at least one enabled offer. |
| revision | Integer starting at 0 and incrementing by one per spend. SDK accepts safe integers. |

Keep offer IDs stable on rename, price changes and disable. Clients must
retain historical revisions and never reuse retired IDs for unrelated terms.
The validator cannot determine semantic reuse. Pin the unit, revision and
outpoint for historical terms. Store full metadata off-chain, use inline labels only for public content,
key descriptions by offer ID and include image digests for integrity.
Verify the original bytes before parsing. Missing metadata leaves rules
readable. Treat content and links as untrusted. The SDK does not fetch URIs.

## Local exercise

From the root with Aiken 1.1.24 and the locked off-chain dependencies installed:

```sh
(cd on-chain && aiken check -m 'merchant_registry.{..}')
just -f on-chain/Justfile build
node off-chain/scripts/merchant-registry.test.mjs
```

Use the existing Mesh integration in a merchant-controlled Node app. Pass
the trusted local blueprint and a synced Preprod provider. A missing
blueprint returns null. Use the existing merchant SDK's newStakeOfferId()
once for each new offer. The following is a transaction plan, with the
same merchant controls as register, configure and unlist.

```js
import {merchantRegistry, metadataHash} from './off-chain/scripts/merchant-registry.mjs';
const api = merchantRegistry(blueprint, provider);
if (!api) throw Error('Build the registry blueprint first');
const state = {admin, payment:admin, stake, pool, rulesVersion:1,
  offers:[{offerId, minimumLovelace:'10000000', enabled:true}],
  metadataHash:metadataHash(fileBytes), uriHex:'', active:true, revision:0};
const registration = api.register(seed, state, deposit);
// After independent confirmation of that transaction
const current = await api.read(seed.txHash, fileBytes);
const edit = await api.update(seed.txHash, current.state.revision, {
  offers:[{...state.offers[0], minimumLovelace:'12000000'}]
}, deposit);
// Only after that edit confirms
const disable = await api.update(seed.txHash, 1, {active:false}, deposit);
```

1. Choose a fresh key/key ordinary Mesh seed (txHash, outputIndex 0,
   address, value) or standard Mesh UTxO (input, output). Both must match
   the exact testnet base address for admin and stake. Network ID zero
   alone cannot distinguish Preprod from Preview. Supply deposit in Lovelace as bigint sized for the
   output. Register requires admin and stake hashes in required signers
   and both ledger witnesses. The seed must spend the admin payment key.
2. For each plan use a Preprod Mesh TxBuilder with the same provider and
   `builder.build(plan.actions, {payer})`. Restrict payer and collateral to
   approved ordinary merchant funds. Evaluate scripts, balance, review
   inputs, outputs, deposit, collateral and fees, then obtain wallet
   transaction signatures. CIP-8 alone cannot authorize ledger changes.
   Wallet support for a stake witness must be verified. Submit once and
   confirm before rereading. No signing or submission in this module.
3. Edits require the old admin, consume the exact current output, mint
   nothing under this policy and recreate one state with the same keys
   and token. Concurrent edits conflict on the spent input. Reload before
   retrying. Disable preserves identity and history. Reactivation is possible.
4. Independent indexers can enumerate unspent outputs at api.address,
   filter by api.policyId and 32-byte name, then call api.read per seed.
   The provider must implement asset-filtered fetchAddressUTxOs(address, unit).
   The reader requires exactly one row, a valid outpoint, the exact script
   address, positive ADA, one token, inline datum and no reference script.
   It rejects extra rows even if one appears correct.
   Use a trusted, complete ledger view with rollback handling. A single
   provider is a trust boundary. Missing, duplicate or unavailable results
   cannot authorize access. Verify actual delegation separately against
   ledger stake records and the active snapshot pool before counting stake.

Local tests exercise Aiken transaction contexts and real Mesh plan CBOR
with simulated UTxOs. The read directory shipped in ac9f4bd. Live maximum-size budgets, catalog migration
and the transaction adapter release remain pending. Existing
catalog APIs, activation rules, v1–v4 markers and exact exits remain separate.
A future link needs explicit merchant authorization and historical binding.

## Preprod acceptance · 2026-12-31

The full CIP-57 blueprint includes the registry. Frozen website runtimes
use a separate legacy projection. Verify this fixture using magic 1 and:

- Policy ID `9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993`
- Asset name (seed transaction hash) `56867171c9d734d7ee52d219a650ecfcc106eb23355cc529519108ca9afe747c`
- Metadata SHA-256 `4f1c52613e860bbc6f6d0ae678f4ea7f15a95d06c84a01ac941123115915a0be`

| Operation | State output | Block | Fee (Lovelace) | Revision | Active |
| --- | --- | ---: | ---: | ---: | --- |
| Register at 10 tADA | [`27bd818a163dae414a77092299695d589989fc41c9a90f9bb20181ed97dbe246#0`](https://preprod.cardanoscan.io/transaction/27bd818a163dae414a77092299695d589989fc41c9a90f9bb20181ed97dbe246) | 5592331 | 323032 | 0 | true |
| Update to 12 tADA | [`61a260bf580e9989e24e444d84c9e59a4b11f9dd9acf80e90c83c0db532de2c0#0`](https://preprod.cardanoscan.io/transaction/61a260bf580e9989e24e444d84c9e59a4b11f9dd9acf80e90c83c0db532de2c0) | 5592332 | 317557 | 1 | true |
| Disable | [`e93bbf503a414508504506e8a3be08893e8cc8a125fd46d8d92bf610434771c0#0`](https://preprod.cardanoscan.io/transaction/e93bbf503a414508504506e8a3be08893e8cc8a125fd46d8d92bf610434771c0) | 5592333 | 316895 | 2 | false |

All three transactions confirmed on Preprod. Total fees were 957,484 Lovelace.
The disabled state still holds 2,500,000 Lovelace. Collateral loss was zero
and Bob’s separate 10 tADA position remained unspent. The website catalog
has not migrated. The fixture does not establish pool delegation or KYB.

## Rebuild the directory

From the repository root, install Node 24 dependencies with
`npm ci --prefix off-chain --ignore-scripts`. In a root-level ES module run

```js
import {registryDirectory, koiosRegistrySnapshot, registryPolicy} from './off-chain/scripts/merchant-registry.mjs';
import {registryResponse} from './website/core/scripts/protocol-api.mjs';
const read = () => registryDirectory(koiosRegistrySnapshot);
const snapshot = await read();
console.log(snapshot.entries.map(e => [e.registryId, e.state.revision, e.state.active]));
// Mount in a Fetch-compatible router at /api/protocol/v1/registry/merchants[/<registryId>].
export const handle = request => registryResponse(request, read, registryPolicy);
```

No catalog, wallet, API key or Vercel runtime is needed. Pin the script hash
and address against the trusted build above. To replace Koios pass an async
function accepting the script address and returning `{networkMagic:1,utxos}`
from a synchronized Preprod node. Supply complete, current unspent Mesh rows
with `input.{txHash,outputIndex}` and `output.{address,amount,plutusData,scriptRef}`.
Include every policy token. Amounts use decimal strings. The ledger enforces
the unique mint and revision transitions. The reader checks the current output.
An HTTP response alone cannot prove ledger inclusion, completeness or freshness.
Re-read from your own node at the same tip to compare evidence. Handle rollbacks
before relying on membership or preparing an update.

The Preprod adapter checks genesis and queries policy-filtered address UTxOs.
It rejects over 100 rows instead of publishing a partial page. Larger deployments
need a complete snapshot adapter. Since this policy already minted and cannot
burn, zero records also signal an error. A disabled record stays discoverable.
The list contains all validated entries. Detail returns one `entry` by the
120-hex policy + seed unit. Both include network, magic, policy and address.
Each entry includes the unit as `registryId`, exact `txHash` and `outputIndex`,
`depositLovelace`, `inlineDatum` hex, decoded `state` and `metadata`.
Check active and enabled separately. The declared pool needs ledger verification.

Optional UTF-8 JSON metadata example

```json
{"name":"Studio","offers":[{"offerId":"cacacacacacacacacacacacacacacaca","name":"Club","description":"Newsletter"}]}
```

Hash exact bytes before decoding. Pass an optional second argument to
`registryDirectory`, a trusted `(hash, uri) => Uint8Array` resolver backed by
your content store. The default supports only inline
`data:application/json;base64,` within the 256-byte URI limit. It never requests
merchant-controlled URLs. Reject Unicode controls and format characters. Trim and normalize to NFC. Metadata is limited to 32 KiB. Names allow 1–100 code points, optional descriptions
up to 500. Only existing offer IDs may be labelled. Status is `verified`,
`unavailable`, `invalid` or `mismatch`. Use IDs alone on failure. Metadata cannot
override prices, keys, revision or visibility. Keep labels as plain text.

## Transaction adapter

Use Node 24 and Aiken 1.1.24. From `website/` run `bash bootstrap.sh` to
assemble the existing workspace and extract only the registry validators
from the complete CIP-57 artifact. Then run

```sh
google-src/node_modules/.bin/esbuild .work/off-chain/scripts/registry-tx.mjs \
  --bundle --platform=node --packages=external --format=esm \
  --outfile=.work/off-chain/registry-tx.mjs
```

Mount the resulting `registryFetch(request)` under HTTPS for
`/api/protocol/v1/registry/{merchants,merchants/:id,quote,assemble}` and
`/api/protocol/v1/subscriptions/receipts/:hash/:expiry`. Keep the pinned
off-chain dependencies alongside the bundle. Serve the built
`merchant.registry.mjs`, `merchant.protocol.mjs`, `registry-guard.mjs`,
`autopay-assemble-guard.mjs` and `v2.subscription.mjs` together.
[Wallet examples](../website/API-GUIDE.md#registry-transactions).
The deployment adapter adds host and freeze admission. No server key,
catalog approval or Registry database participates in building a transaction.

- Register selects an ordinary admin base-address seed at index zero and
  independent collateral. This client sets payment equal to admin. Edits
  require the same admin and stake address and preserve the original payment.
  Min-ADA is computed using the current output. Edits retain at least the
  previous deposit. No burn or withdrawal is offered.
- Keep stable 16-byte IDs on edit. Disable obsolete rules. The UI creates
  a new ID only when adding a row. Enabled rules need at least 2000000 and
  at most 1000000000000 Lovelace. Disabled rows count toward 24.
  The SDK commits exact UTF-8 JSON. Up to 168 bytes may be inline and
  permanently public. Retain longer manifests and publish them through
  your own content store. The default reader shows IDs when unavailable.
  Never send private content. Metadata is submitted to the quote host.
- Joining requires an enabled rule, an active record, a matching live
  delegation, and a separate member. Spend only verified plain ADA inputs
  at the supplied base address. The first output combines member payment
  and merchant stake. The sole reference input is the registry outpoint.
  Spending that state invalidates outstanding joins. Pool delegation can
  change independently after assembly and needs separate snapshot checks.
- Metadata 674 `msg` is a string array in this order
  `["registry-v1","preprod",policy,seedHash,stateTxHash,stateIndex,revision,metadataHash,offerId,minimumLovelace,principalLovelace]`.
  A reader validates the historical reference output, token, inline datum,
  marker, inputs and actual hybrid output. A marker alone proves nothing.
  Current eligibility remains separate. Public position fields
  `currentOfferId` and `meetsCurrentOffer` are null for these historical
  bindings. Use the current directory for current rules. Evidence requests
  can target the 120-hex unit. Count only active selected outputs in the
  requested pool and epoch. No Partner access is granted by this marker.
- Exact exit uses the historical transaction and current unspent hybrid
  output. Providers must return complete reference input data, including
  assets and inline datum. Deactivation, metadata loss or price changes
  never require a merchant signature to spend a member output.
- Both phases rebuild the transaction with the same absolute expiry and
  verify its hash before assembling witnesses. A quote is valid for up to
  180 slots. Local tests exercise a 24-rule quote and a smaller lifecycle.
  The [Preprod lifecycle](../website/API-GUIDE.md#2026-12-31) verified live
  reference indexing. Physical wallet signing and cross-epoch evidence remain open.
