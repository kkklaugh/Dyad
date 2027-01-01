# Permanent closure and reward settlement · decision note

[繁體中文](../docs/zh-TW/reward-settlement.md) · [Language sync](../docs/zh-TW/README.md#sync)

Preprod experiment. See the [deployed Preprod adapter](#settlement-adapter) and confirmed enrollment below. See [Reward Rights](reward-rights.md),
[economics](reward-economics.md), [API scope](../website/API-GUIDE.md)
and [portable components](../website/PROTOCOL-PORTABILITY.md).

**Proposed first release: A.** Jim's proposal awaits Leo and Martin's
agreement. C is future research. B is an optional dispute mechanism only.
Per-member countersigning does not scale. No change to existing contracts.

## What the ledger proves

Pinned upstream sources describe Conway semantics. Check the target node,
protocol version and decoder before implementation.

- [Plutus V3 TxInfo](https://github.com/IntersectMBO/plutus/blob/f239a9af8d18b67761e6092cad76672dc741652e/plutus-ledger-api/src/PlutusLedgerApi/V3/Contexts.hs#L436-L460)
  and [Conway translation](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/TxInfo.hs#L520-L546)
  expose transaction certificates, withdrawal amounts by credential and a
  POSIX validity interval. There is no general account lookup, history of
  registration, live pool state, exact inclusion slot or earning-epoch list.
  Require bounded intervals wholly on one side of a cutoff. An epoch mapping
  needs agreed network era parameters and cannot date the underlying rewards.
- [Conway LEDGER](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Ledger.hs#L395-L411)
  [rejects missing accounts and incomplete drains](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/shelley/impl/src/Cardano/Ledger/Shelley/Rules/Ledger.hs#L370-L388).
  In an accepted transaction a listed credential's W therefore witnesses
  its full available balance before draining. Omitting it proves nothing.
  A listed zero is different from omission. V1 rejects zero. The
  [DRep test](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Ledger.hs#L495-L510)
  selects key hashes. Do not generalize that check to script credentials.
- [Epoch processing](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/NewEpoch.hs#L168-L208)
  applies rewards separately. Snapshot, earning, credit and withdrawal can
  occur at different times. [Deregistration](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Deleg.hs#L255-L277)
  checks registration, refund and zero balance after drains. This does not
  prove no delayed credits remain or identify the original deposit payer.
  [Certificate translation](https://github.com/IntersectMBO/cardano-ledger/blob/ec31ecd33a8ae3cc6e1ec3b3f6170c7f62f5f15f/eras/conway/impl/src/Cardano/Ledger/Conway/TxInfo.hs#L586-L603)
  distinguishes legacy, bootstrap and explicit post-bootstrap amounts.

## Counterexample

Use ADA units, round in Lovelace. Suppose an earlier drain at closure
left zero. Before-cutoff earnings of 100 arrive late alongside 50 earned
after closure. Under exact earning attribution (C), a later W of 150 would pay merchant 97, treasury 3 and
member 50. A different history with all 150 earned later and the same
visible transaction pays member 150. A deterministic validator given
identical inputs cannot choose both. Waiting several epochs or reading
Koios does not authenticate the missing history. Even dedicated credentials
can receive stake from unrelated payment addresses.

Omitting a close-time drain also leaves earlier credits mixed. With 150
available, withdrawing just 100 fails. Draining 150 and paying only 100
requires an explicit conserved residual and unique claim accounting.
Reject partial evidence, duplicate credit IDs and reused settlement states.
A second 150 credit cannot reuse the first proof.

## Alternatives for new script positions

**A · Member-first cutoff (proposed).** Only for new, expressly accepted
terms. Service and ordinary unlisting preserve existing rights. Before
permanent closure a merchant may settle eligible available balances by
full drain under the current open state. At 300 bps the treasury takes
floor(W × 300 / 10000) Lovelace and the merchant receives the remainder.
The authorized terminal transaction consumes that state. Ledger ordering
decides: the drain must precede closure, even in the same block. A stale
pending drain cannot execute afterwards. No final drain in the close itself.
No per-member signature or successful batch is required to freeze all
merchant withdrawals in scope.

All unsettled value, including missed drains, dust, delayed pre-close
earnings and future credits, belongs to the member after closure without
protocol fee. The merchant expressly waives delayed and unpaid income.
Both histories above then pay 150 to the member. This is a contractual
cutoff, not exact earning attribution. Separate batches can fail independently.
Proposed funding: merchant funds its drains and closure, member or sponsor
funds later claims separately. No transfer happens until a transaction is
submitted. Decide fee sponsorship, notice and a public abandonment trigger
to prevent indefinite merchant delay. Never fund fees from member principal
without a separate member-authorized spend.

**B · Joint settlement.** Close independently of member signatures. Allow
anyone to submit a subsequent member-and-merchant signed allocation bound
to the terminal reference, credential, full W, immutable terms, destinations,
cursor and expiry. Independently replay credits before signing. This proves
consent, not ledger provenance. Either party can stall. Keep disputed sums
frozen, or explicitly agree in advance on a timeout to A or an arbitrator
with defined powers. No silent merchant default. Principal exit never waits.

**C · Authenticated history.** Require a finalized anchor trusted by the
validator, authenticated ledger transitions or a disclosed threshold of
independent checkpoint signers. Cover every credit and drain since the
previous cursor, including zero periods, earning pool, effective stake,
non-reward credits, rollback policy and late-credit finality. Reconcile
the full W and prove position attribution or reject ambiguity. Inclusion
of selected events alone cannot establish completeness. A signed committee
adds collusion and availability risk. Full replay plus verifiable proofs
requires an anchor, proof generation, on-chain verification budgets and
audit. No such verifier was established here. A can be modelled locally
first. C needs a separate feasibility benchmark before any delivery date.
No hosted API is a trusted oracle.

## Required state and decisions

- Distinguish reversible unlisting (stop new joins, honor existing terms)
  from irreversible termination. Bind network, Registry unit, stable offer
  ID, terms version, pool and unique enrollment credential. A merchant-wide
  closure needs an explicit scope covering each affected offer. Never
  invalidate unrelated pools or plans.
- A proposed authorized terminal transaction consumes the canonical open
  state once and preserves an unforgeable permanent tombstone. Every join
  and merchant withdrawal must check the current state, so stale open
  references fail. Never recreate that offer identity under a new revision.
  Reopening requires a fresh ID and new consent. The existing Registry
  cannot enforce this. Agree who may close and how abandoned merchants
  expire without member action. A declared shutdown alone changes nothing.
- Show unlisted, terminal/unsettled, disputed, settled and unknown
  separately. Keep a unique per-account settlement cursor alongside the
  tombstone. Advance atomically with conserved payouts, no overlapping
  ranges, duplicate outputs or replay. Keep late credits claimable under
  the agreed rule. Never infer finality from an empty balance.
- Apply the original fee only to eligible second-level merchant rewards
  (default 300 bps, cap 500, floor once per agreed settlement). No fee
  on member remainder, direct stake or principal. Decide dust carry,
  sponsor costs, treasury governance and final residual handling before
  launch. New fees require new terms. Existing key-key positions cannot
  be redirected by a script. Member payment keys alone control principal.

## Option A local experiment

[Source and fixtures](../experiments/reward-rights/validators/terminal.ak) ·
[繁體中文](../docs/zh-TW/reward-settlement.md#local-a)

**Never register or fund.** No production transaction path. This third
experiment is independent of the two earlier scripts. From
`experiments/reward-rights` with Aiken v1.1.24 and stdlib v4.0.0:

```sh
aiken check -m 'terminal.{..}'
aiken build
node -e "const v=require('./plutus.json').validators; for(const h of ['mint','spend'])require('node:assert').equal(v.find(x=>x.title==='terminal.lifecycle.'+h).hash,'18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f')"
```

1. **One new unit, one selected offer.** Co-mint exactly the existing
   [Registry](merchant-registry.md#identity-and-state) token and a lifecycle
   token with the same 32-byte seed transaction name. Both use input index
   zero. The pinned Registry policy independently enforces genesis and
   signatures. The lifecycle policy checks the Registry script output,
   enabled rule, minimum, payee, pool and admin. Only the unique lifecycle
   output at its own script holds the open inline terms. Version 1 pins
   300 bps (cap 500) and an immutable test vault co-signer. No later issue, burn, migration
   or second covered offer for that Registry. Existing units cannot opt in.
2. **Join.** Pin the network and the exact release code. Apply routing to
   the full terms, member payment key, optional base stake key hash and one-time funding outpoint. The resulting
   script hash identifies the enrollment. Require both live reference
   inputs, matching active listing and open lifecycle. Only combined fresh
   registration with pinned pool and Always Abstain passes. Require member
   signature, one enterprise or key/key base seed, 2 ADA fixture deposit, member change and
   a member-key principal output at or above minimum with that script stake
   hash. No standalone delegation or deregistration. A witnessless prior
   registration blocks opening. Never adopt it. The member can spend
   principal without either validator or a merchant signature.
3. **Close.** Only the original admin signs the state transition. Consume
   the token and recreate exactly the same output with closed=true. No
   withdrawal, certificate, mint, vote, proposal or treasury donation in that transaction. Closed cannot be
   spent, so its minimum ADA stays locked permanently. No per-member
   signature. Registry relisting cannot restore the open token.
4. **Drain.** Require the sole live lifecycle reference and exact terms.
   Ignore catalog visibility. Before closure require admin approval. With
   150000001 Lovelace gross, pay merchant 145500001 and treasury 4500000.
   After closure pay 150000001 to the bound member only, even for delayed
   credits. A separate key-controlled enterprise or key/key base input funds fees with
   exact change. The sponsor may be anyone. No principal input, mint,
   second withdrawal, certificate or extra payout. The ledger binds the
   executing script to the withdrawal credential. Reusing the terminal
   reference for later credits is intended. Full drains and spent sponsor
   inputs prevent replay of the same funds. No separate epoch cursor is
   claimed for this aggregate-only path.

**Trust boundary.** Pin both script identities independently. The routing
template hash before parameter application is not an enrollment ID.
Wrong or missing evidence must halt signing and display unknown. Stale
CIP-31 references fail ledger resolution after a close consumes open state,
even within a block. The script cannot check liveness of a fabricated
off-chain context. The member payment key is rechecked for length
and role separation at withdrawal. Seed, change and terminal payout bind
the same full address. Sponsor change preserves its input address. A base
address alone proves no stake key possession. Wallets must select ordinary
funds and exclude existing positions, including legacy key/key hybrids.

### Offline transaction check

With the root Registry blueprint built and locked dependencies installed
via `npm ci` in `off-chain`, run `node ledger.mjs` here on Node 24 after the
Aiken build above. [Fixture](../experiments/reward-rights/ledger.mjs)
uses synthetic UTxOs, a seeded pool, throwaway Ed25519 keys, Mesh and
Scalus 1.5.0 with local Preprod parameters. Signed CBOR passes emulator
fee, min-output and script checks for co-mint, combined enrollment,
ordinary drain, closure and terminal drain. Each state holds 5 ADA in
this fixture. Output floors use 4310 Lovelace per byte including 160 bytes
of overhead. Fees printed per run are illustrative. The 12345678 Lovelace
principal remains at the member payment key with script delegation.
Both token units and payout destinations are checked after application.

Closing first invalidates pending joins and ordinary drains (BadInputsUTxO).
Draining first still allows closure. A different sponsor can pay for the
next credit without admin or member signatures. Missing enrollment witnesses,
expired validity and replay are rejected. Credits are injected, not earned.
This is emulator evidence only. No node finality, CIP-30 wallet interaction,
source stake, continuous holding, exclusive funding or earning epoch proof.
No abandonment path, automatic dust rescue, deposit refund, governance agreement
or live treasury. Legacy key positions are unchanged.

### Small withdrawals and deposit safety

Local candidate only. The new routing template changes the stake script hash.
Pin the exact applied script before enrollment. No migration or live API.

- Prefer waiting for enough aggregate rewards when the parties accept delay.
  A close before withdrawal routes the entire unsettled balance to the member.
  Never round up the protocol share. Same-payee batching could reduce cost
  but needs per-credential accounting and unique allocation of each output.
  This experiment permits one reward account only.
- `Exact` (constructor 0, no fields) retains the existing fee-only sponsor.
  `TopUp(a,b)` (constructor 1, two Lovelace integers) opts into an
  irrevocable gift from a single ordinary ADA-only enterprise input whose
  payment key must also be a required signer. Both values are nonnegative
  with positive sum. Show the exact gift and fee before consent. Reject
  position inputs and collateral in wallet selection. Change returns to
  the sponsor as input minus fee minus a and b. No reimbursement.
- For full withdrawal W, F = floor(W × 300 / 10000). Pay the merchant
  W − F + a and treasury F + b. If F is zero omit treasury and require
  b = 0. After closure pay the member W + a only and require b = 0.
  The sponsor chooses the gift. The script enforces exact accounting,
  not minimality. Compute only the shortfall locally using current parameters
  and final output encoding, including change. Defer if no volunteer.
- Scalus example at `5ead449` with W = 100000 and fixture floors 849070 (enterprise)
  and 969750 (base). Before closure the shares are 97000 and 3000.
  Gifts of 752070 and 846070 plus fee 387064 cost the sponsor 1985204.
  After closure the gift is 869750 plus fee 378318, total 1248068.
  These separate injected credits demonstrate why automatic subsidy is
  uneconomic. No production budget or fee change is approved.

**Deregistration remains forbidden.** The signed enrollment checks one
member seed minus principal, receipt ADA, change and fee equals the 2000000 deposit.
Scalus checks the registered deposit and rejects an already registered
credential. That transaction identifies a payer locally. A later certificate
cannot infer registration history from script parameters or account balance.
A future refund would require an authenticated single-use enrollment receipt
created atomically with the witnessed certificate, binding credential,
payer, deposit and refund address. Reject pre-registration, require payer
consent and consume the receipt exactly once with an isolated refund.
Even that cannot prove final settlement. See [ledger rules](#what-the-ledger-proves).
The fixture rejects deregistration at script evaluation after closure and
a full drain, then injects another Lovelace. A cutoff by elapsed time or
indexer assertion would require a separate trust or loss policy. No such
policy is assumed. Keep funds off this script.

### Deposit receipt

Offline only. The enrollment script now also serves as its own minting
policy. Recompute H from the pinned routing build applied to the full terms,
member payment and optional stake key, and unique funding outpoint. Require
one unit H.H at script H with inline constructor 0 fields in this order:
`[1, 1, seed, H, member, member, base_stake, deposit]` (network magic,
schema version, enrollment ID, script stake credential, payer, refund payment
key, optional refund stake key and Lovelace). The intended refund address
is the full member seed address. Magic 1 is a domain label. Plutus cannot
authenticate the network from that integer. Independently pin the Preprod
chain and verify address network, unspent unit and datum. Never accept an
arbitrary self-issued policy or a datum alone.

Mint requires the same script's combined registration and delegation.
The certificate witness requires exactly this mint, signed seed and outputs
in order (principal, receipt, change). The deposit equals seed value less
those outputs and fee. The earlier `6b3e433` script locks 3 ADA
separately from the 2 ADA deposit. It has no spend path and cannot migrate.
The ledger rejects seed replay and prior registration. A third party can
still pre-register and block enrollment. Do not adopt that account.

Scalus checked the mint and certificate together, receipt persistence and
principal isolation. This proves issuance only in the emulator. A future
version needs a separately reviewed single-use redemption design, verified
final reward evidence or an agreed loss policy. No timeout is enabled.

### Receipt surplus

Local experiment only. Recompute the new applied routing hash. At issuance
use Mesh minCoin with the actual token, inline datum and emulator parameters.
Check the final serialized output again. At 4310 Lovelace per byte the
base-address fixture takes (160 + 284) × 4310 = 1913640 Lovelace. The
ledger enforces the floor. Plutus cannot read the current price per byte.
One Lovelace less failed with BabbageOutputTooSmallUTxO. Recalculate if
parameters or encoding change. Funding the floor initially avoids a second fee.

A separate simulated enrollment deliberately places 3000000 under this
new script. The payer signs a transaction spending exactly the current
receipt and one ordinary ADA-only enterprise or exact member base input covering
the fee. Require separate ordinary collateral. Recreate the same script
address, H.H token and inline datum with strictly less ADA. Pay the full
original member address the ordinary input plus surplus minus fee.
No other outputs, mint, burn, certificates, withdrawals or governance.
The new outpoint supersedes the old one. Recheck the unique live unit.
The script checks datum equality as Plutus Data. The fixture additionally
checks byte equality. Skip uneconomic recovery in the client.

Example in Lovelace: gross 1086360, fee 448029, net 638331. Change from
30000000 is 30638331. The receipt retains 1913640. The separate 2000000
stake deposit stays registered and the 12345678 principal stays unspent.
No deregistration, deposit refund or final reward proof. No live use.

### Unsigned Preprod preview

Historical plan before the four approved transactions. [Actual results](../website/API-GUIDE.md#2027-01-01) supersede its estimates and proof status. Do not replay.

Use Node 24, locked off-chain dependencies, the Registry blueprint and a fresh experimental Aiken build. From repo root run

```sh
NODE_PATH="$PWD/off-chain/node_modules" node experiments/reward-rights/preprod.mjs --illustrative --cbor
```

Never sign these envelopes. Illustrative role hashes have no known keys. For independent test roles replace --illustrative with `--admin=HASH --stake=HASH --vault=HASH --proofs=/external/public.json`. Use distinct lowercase hex payment, staking and vault key hashes (28 bytes). Each JSON property admin, stake and vault holds publicKey and signature (raw Ed25519 hex, 32 and 64 bytes) over UTF-8 `Dyad Preprod only|LIFECYCLE_POLICY|POOL_BECH32|ADMIN|STAKE|VAULT|ROLE` with actual values and lowercase role name. These reusable proofs show prior possession only. Co-mint requires fresh admin, stake and vault witnesses. No real proofs supplied, no shared treasury approval.

After each confirmed preparation or co-mint, append `--confirmed=ID1,ID2,ID3` with only the confirmed prefix in order. Koios must return matching included bodies, delegation and live next inputs. This path awaits real confirmations. Refresh tip, parameters and expiry each step. Stop on mismatch, uncertainty or excess costs. No retry of unknown submissions. Mesh evaluates locally. Only preparation inputs were observed, later references are projections. Positive receipt ADA required, recovery fee input accepts matching member base or enterprise, TopUp only enterprise.

ALFA (unchanged IOG3 delegation on the old credential), margin 0, epoch 332 had 509 blocks. New merchant registration includes pool delegation and AlwaysAbstain. Requires separate consent. Sample at epoch 334 slot 143060151 in Lovelace, fees can change.

`pool13la5erny3srx9u4fz9tujtl2490350f89r4w4qjhk0vdjmuv78v`

| Action | Fee | Collateral risk | Outputs / deposits |
|---|---:|---:|---|
| prepare-shop |186665|0|2000000 + 6500000 + 2354505 |
| prepare-user |168405|0|9800000 + 2211728 |
| pair |523533|785300|Registry 2021390 + lifecycle 2004150 + 1950927 |
| join |481582|722373|4000000 + receipt 1913640 + 2000000 + 1404778 |
| close |345480|518220|lifecycle 2004150 + 1605447 |
| exit |165545|0|3834455 |

First four fees 1360185. The last preparation outputs are independent collateral returned intact on success. Stop at first failure, maximum single exposure 785300. State, minimum receipt and script deposit tie up 7939180 with no recovery here. Budget the separate merchant registration deposit too, total 9939180 exceeds 8 tADA. Seek 10 tADA approval plus 4 principal, 2 fees and 1.5 collateral loss cap. No deregistration or refund. No signing, submission or public API.

Close and exact exit require later approval. Close preserves state and does not unlist Registry. Six fees 1871210 exclude withdrawals. Observe 3–4 epochs then reassess active Set and actual positive credit before ordinary settlement, then require new credit after closure for member settlement. No guaranteed rewards, automatic subsidies or withdrawal quotes. Unknown accounts stay blocked.

## Settlement adapter

[API usage](../website/API-GUIDE.md#reward-rights) · [Preprod receipts](../website/API-GUIDE.md#2027-01-01). The four confirmed transactions end at enrollment. No withdrawal, closure or principal exit was submitted for this enrollment.

The deployed API reads a base-address enrollment by Registry unit and exact join transaction. Output 0 carries the member payment key and script stake hash H. Output 1 must have issued H.H. Resolve its current unique receipt and the lifecycle policy plus Registry seed name at their script addresses. Re-encode both inline datums and reapply routing to the terms, member, base stake key and funding seed. Match H. Return both units, current outpoints, CBOR datums and balances in decimal Lovelace. Current Registry metadata and listing status do not override these terms. Validate results against a complete Preprod ledger source. A hosted response alone does not prove ownership or finality.

For creation epoch E, pending through E+1. Active requires the unspent output and matching Set history for the current epoch, pool and sufficient active stake. Exited refers to spent principal. Missing history stays unknown. Terminal is independent and irreversible. Only the registered account's actual rewards_available authorizes an amount, never an estimate from stake. The balance covers the whole script credential and cannot identify the earning epoch or exclude third-party credits. Missing account evidence yields null or HTTP 503. Missing canonical state blocks construction.

Rebuild at quote and assembly. A stale lifecycle reference, balance or body fails with 409. Closure consumes the unique state and preserves value and terms. Withdrawal references that state, so a closure mined first invalidates a pending open withdrawal. One ordinary fee input and separate collateral are required. Exact mode only. Floor the vault cut at 300 bps before closure, pay the remainder to the merchant, and pay the entire balance to the member after closure. Wait below minimum output (400 accumulate-rewards). No automatic sponsorship. Exit only spends the exact member output, independent of available rewards. No deregistration. Receipts check indexed block and CBOR validity, not permanent finality.
