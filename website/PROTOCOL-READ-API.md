# Dyad Protocol v1 — STP public read API (Preprod)

This is the public fact/query interface. The existing [partner membership API](PARTNER-MEMBERSHIP-API.md) remains the separately authenticated entitlement interface. These endpoints never register a merchant, sign or submit a transaction, consume a nonce or change a wallet.

For wallet-signed registration, private profiles, tier changes and listing controls, see the [merchant API](MERCHANT-PROTOCOL.md).

## Base URL and calls

`https://stake-to-perk-preprod.vercel.app/api/protocol/v1`

All calls: GET, no token, no request body, no query parameters. JSON response includes `network: "preprod"`, `apiVersion: "1"` and `scheme: "dyad-evergreen-v1"`. Public browser GETs may use CORS (`OPTIONS` preflight returns `204` with `Access-Control-Allow-Methods: GET, OPTIONS`). Successful responses may be cached for at most 5 seconds; do not use them to authorize access, spend or release funds.

| Route | Response |
| --- | --- |
| GET /merchants | `merchants[]`: published STP merchants and enabled offers |
| GET /merchants/{merchantId} | `merchant`: single published STP merchant |
| GET /positions/{txHash}/{outputIndex} | `position`: explicitly referenced STP output, including spent historical positions if indexed |

```sh
BASE=https://stake-to-perk-preprod.vercel.app/api/protocol/v1
curl -fsS "$BASE/merchants"
ID=$(curl -fsS "$BASE/merchants" | jq -r '.merchants[0].merchantId')
curl -fsS "$BASE/merchants/$ID"
# Replace with the actual confirmed STP transaction hash and output index
curl -fsS "$BASE/positions/$TX_HASH/$OUTPUT_INDEX"
```

In JavaScript (server or public browser):

```js
const base = 'https://stake-to-perk-preprod.vercel.app/api/protocol/v1';
async function read(path) {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error('Dyad query: ' + response.status);
  return response.json();
}
const { merchants } = await read('/merchants');
const { merchant } = await read('/merchants/' + merchants[0].merchantId);
```

## Unified field definitions

- `merchantId`: existing Dyad 32-character lowercase hexadecimal ID, stable within the current registry. This legacy catalog is off-chain. Chain-bound positions use the 120-hex Registry unit instead.
- `poolId`: currently observed bech32 pool ID for the merchant's stake credential, or null if not known/currently delegated. This is not a reward/stake address. `registrySource: "dyad-catalog"`, `onChainRegistry: false` distinguish catalog registration from chain evidence.
- Candidate offers expose `offerId` (32 lowercase hex or legacy sPlus/sPro/sUltra), optional display `name`, decimal-string `minimumLovelace` and possibly empty `perks`. Key by merchant and ID.
- `activationFeeEnabled`: current shop policy, not a transaction quote.
- `txHash` (64 lowercase hex), `outputIndex` (0..65535 integer) are the exact position reference. `principalLovelace` is the amount of ADA held in that output; 1 ADA = 1,000,000 lovelace. Always parse as bigint or arbitrary precision.
- `offerId` and `declaredOfferId` on positions both preserve the original metadata label 674 tier for V1 compatibility. The declaration alone proves neither historical terms nor membership.
- `currentOfferId` is the highest enabled tier of the matched public merchant whose minimum is covered by the principal, or `null` if none matches. Catalog changes can change this value. For `instant-v3` and candidate `instant-v4`, `declaredMinimumLovelace` records the original marker minimum and only the declared tier is considered. It must still be enabled and meet its current minimum.
- `meetsCurrentOffer` means only `currentOfferId !== null`. Even pending or spent positions can meet the amount threshold. Spent positions confer no access. Use the authenticated Partner API for eligibility.
- `creationEpoch`, `currentEpoch`, `snapshotEpoch`: integer epoch IDs; `snapshotEpoch` identifies the active Set epoch, distinct from the earlier capture boundary. Count each (txHash, outputIndex) once per active epoch. A null snapshot means no proven active distribution. `confirmedBlock` is the inclusion block; `observedTipBlock` is the tip height read; `confirmations` counts subsequent blocks (tip minus inclusion height).
- `status`: pending (<2 subsequent blocks), unspent (>=2), spent. `rewardStatus`: pending before the eligible snapshot, snapshot-verified after independent ledger/boundary and pool checks, unverified when snapshot evidence cannot establish the amount, or spent. `snapshotPoolId` is null without snapshot evidence. None of these states grants membership.
- `merchantBinding`: dyad-catalog if a published merchant matches the on-chain marker and credential pair, unlisted-or-unknown otherwise. A null merchantId does not negate the chain facts or reveal a private/unlisted entry.
- `evidenceSource: "cardano-ledger"` means a structurally verified STP transaction and exact output, checked against the indexer. Minting transactions and self-staked inputs belonging to the merchant's own stake credential are rejected as `404`. A matching marker is not a merchant registration certificate or proof of who currently controls a wallet. `ownershipVerified:false` is deliberate.
- `observedAt`: UTC ISO timestamp when the response was generated. Merchant pool lookups may reuse a result for 5 seconds before HTTP caching. This timestamp does not date the underlying provider observation. Dynamic observations may change as new blocks or epochs arrive. `snapshot-verified` is not a payment receipt, payout guarantee, or proof of a user's identity.

For a [reward enrollment](API-GUIDE.md#two-level-evidence), query join output 0.
The verified historical Registry unit and offer come from the reference inputs
and committed terms. The only permitted mint here is the verified script receipt.
`terminal` describes permanent closure independently of spent and snapshot status.
A public observation never proves control. The following marker rules apply to
ordinary key-key positions only.

The output uses the same existing STP hybrid-address and marker checks as the ordinary wallet path. For independent verification, read the transaction on Preprod, check metadata label 674, match the output value and payment/stake credentials, verify no input uses the merchant's stake credential or mints assets, then check the output is unspent and the merchant stake delegation. The public interface does not publish member addresses, merchant credential mappings beyond a supplied public outpoint, account balances, secrets or authentication tokens.

## Errors and compatibility

400 malformed identifier or unsupported query; 404 no published merchant or no structurally verifiable STP position at the given reference; 405 not GET or OPTIONS; 503 temporary catalog/indexer failure. A 404 on a just-submitted transaction can mean it is not indexed yet. A 503 must not be interpreted as inactive, and a pending result must not trigger repeat submission. The same exclusions apply to ordinary key-key membership observations.

## Future two-layer integration (not an implemented response)

The authenticated aggregate will distinguish `directStakeLovelace`, `assignedStakeLovelace`, `totalEligibleLovelace`, `poolId`, `snapshotEpoch`, and `positionRefs`. For 10,000 ADA split 5,000 ordinary + 5,000 assigned, the same-epoch verified total is 10,000, not 15,000. Ouro Pass's reward-key proof and Dyad's payment-key proof must be linked; use current and snapshot stake separately, verify historical positions and deduplicate exact output references. Unknown historical exposure is null, never guessed. Today this API does not provide aggregate or ownership authentication; use the existing authenticated check for current V2 entitlement.

## Validation

`node website/checks/protocol-api.mjs`: fixture tests the three routes, CORS preflight, zero-catalog-read rejection paths, declared tier vs current amount threshold, fields, private-data filtering, method/identifier errors, pending/spent and service failure. Existing build also retains partner API tests. A real Preprod smoke check must compare the deployed response with an existing chain transaction; no signature or new payment is needed.
