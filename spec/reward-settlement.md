# Permanent closure and reward settlement · decision note

Research only. No new terms, endpoint or authority. See [Reward Rights](reward-rights.md),
[economics](reward-economics.md), [API scope](../website/API-GUIDE.md)
and [portable components](../website/PROTOCOL-PORTABILITY.md).

**Recommendation:** preserve earning-period rights as the target. Prototype
independent reconciliation and bilateral confirmation (B) offline. Keep
disputed or unproved rewards unsettled. If guaranteed unilateral finality is
essential, obtain explicit consent to a different rule (A) for new positions
or agree a proof trust model (C) before accepting funds.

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
after closure. A later W of 150 should pay merchant 97, treasury 3 and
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

**A · Credit cutoff.** Pre-authorize a public boundary and permissionless
full drain with independent fee funding. If closing and draining together,
require the exact credential, unique current state and old split, including
a separately designed zero-balance path. A missing drain must never count
as paid. For many accounts a single atomic close may exceed transaction
limits. Freeze merchant draws at the terminal transition even if no drain
fits. A member-first fallback gives unresolved credits to the member,
including late historical rewards. A fixed grace window instead risks
paying the merchant post-close earnings. A merchant choosing the boundary
could delay closure to capture more. Precommit notice, bounds and fallback.
This changes economics and requires prior agreement. No automatic settlement
occurs without someone funding and submitting a transaction.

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
audit. No such verifier was established here. A/B can be modelled locally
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
