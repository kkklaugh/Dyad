# Reward Rights v1 · isolated withdrawal experiment

[Economics and decisions](reward-economics.md) · [Aiken validator and fixtures](../experiments/reward-rights/validators/rights.ak)

Local tests only. **Do not register or fund this script.** Certificate
operations on the withdrawal validator are closed, the treasury is a dummy key hash and no end-to-end
reward path exists. From `experiments/reward-rights` run `aiken check` and
`aiken build` with v1.1.24. The experimental CIP-57 output stays there.
No production blueprint, wallet, endpoint, signer or subscription changes.

## Identity and custody

A future opt-in position would use a base address with the member's payment
key and the applied V3 script as its staking credential. Only the member
payment key can spend that output. A stake witness cannot move principal,
block exit or rewrite an existing output. Changing stake credentials takes
a new member-signed spend. Existing merchant-key positions keep their
current rules, including no automatic redirection of rewards.

Apply one immutable Terms constructor in field order (raw bytes):

| Field | Bytes | Meaning |
|---|---:|---|
| member | 28 | Member payment key hash |
| registry | 60 | Registry policy plus seed transaction hash |
| offer | 16 | Stable offer ID |
| pool | 28 | Intended pool key hash |
| merchant | 28 | Merchant enterprise payment key hash |

Pin network, script version, parameters, treasury and rate before accepting
any position. The V1 build fixes 300 bps and a test treasury. Changing either
requires a different script hash and new opt-in terms. No merchant, host or
redeemer can update a live rate. The test helper explores 0–500 bps.
Future implementations need an agreed version allowlist. A different
program can ignore this cap. Verify the canonical registry reference, offer,
payee, member payment address and actual delegation separately. Parameter
lengths and script identity alone do not establish these facts.

Identical parameters share a reward account. Anyone can construct another
address pointing to it. Even a dedicated account cannot prove exclusive
member funding or separate unrelated stake, transfers or reward credits.
Never treat a balance as proof of individual earned rewards. A production
design must resolve attribution before charging any protocol fee.

## Withdrawal predicate

The ledger supplies the script credential and one positive withdrawal W
in Lovelace. No amount comes from a redeemer or indexer. Use Void. Require
exactly one withdrawal for this credential and no certificates, votes or
proposals. The merchant receives W minus floor(W × 300 / 10000). The treasury
receives that floor. For 100000001 the ordered outputs are 97000001 and
3000000. Use distinct enterprise key addresses, pure ADA, no datum or
reference script. Omit a zero treasury output. Exact list equality rejects
extra outputs and reuse across withdrawals. This predicate is permissionless
and does not attest to payer identity. The ledger enforces spending keys.

The two outputs exhaust W. A separate authorized input must cover fees
exactly, with no ordinary change in this narrow model. This can require
preparation or overpayment, so never infer practical balancing from the
fixtures. Budget script size, execution, collateral and return separately.
The ledger enforces minimum coin on each output. At 4310 Lovelace per byte,
a 37-byte array output needs (160 + 37) × 4310 = 849070 Lovelace.
A 39-byte map needs 857690. At 3% the treasury thresholds are
28302334 and 28589667 Lovelace gross respectively. Recompute
using actual CBOR and current network parameters. The 33/34 Lovelace
fixtures test integer division only. Wait for sufficient accrual when
possible. Never round up or silently waive a small fee. Multi-account
batching would require a new version with unique input accounting and
aggregate payout checks.

## V1 withdrawal validator certificate and governance boundary

- Budget a 2 ADA stake deposit per new credential under the observed Preprod
  parameters. Query live parameters before any future trial. The deposit is
  separate from principal. This experiment has no refund path.
- Registration can be witnessless depending on certificate form. Anyone
  registering a hash gains no control. All script certificate purposes fail,
  including combined registration/delegation, pool changes and deregistration.
  A standalone registration could strand its deposit.
- Reject vote delegation, voting and proposals. A future design must handle
  Conway withdrawal eligibility for the actual credential type without
  giving a merchant unilateral governance authority.

## Certificate experiment · separate script, never fund

Run `aiken check -m 'certificates.{..}'` then `aiken build` inside the
experiment. [Certificate source](../experiments/reward-rights/validators/certificates.ak)
is a separate script hash. A ledger credential cannot combine these
two validators. This one denies withdrawals and deregistration. V1
remains unchanged with the 300 bps rate and 500 bps ceiling.

**Opening.** Pin the applied script hash to member payment key, pool,
one unused member enterprise outpoint and deposit. Only a combined
registration, stake and vote delegation to that pool and Always Abstain
is accepted. Always Abstain is a test policy requiring explicit member
approval. The ledger selects the script for the certificate credential.
The member must be a required signer. Exactly one pure ADA member input
funds deposit and fee with one pure ADA change output to the same key.
No principal UTxO participates. With 4000000 in, 2000000 deposit and
300000 illustrative fee, change is 1700000. The ledger must still check
the live deposit, output minimum, pool and script costs. No other
certificates, mint, withdrawal, governance actions or donation may mix
into this calculation. Collateral is a separate wallet check.

A witnessless legacy registration may front-run opening. The combined
certificate then fails the ledger's fresh-registration rule. Never adopt
that account, accept a separate delegation or infer its deposit payer.
Abandon the attempted identity and require a fresh seed and consent.
The script cannot prevent a third party from stranding their own deposit.

**Refund accounting only.** Conway CBOR can carry an explicit amount
and the pinned Conway translation passes explicit standalone amounts
after bootstrap. Legacy forms omit them. Aiken stdlib v4.0.0 models these
fields as Never. Do not assume that decoder handles a present amount.
Test the exact ledger translation and decoder before any integration. The combined certificate
exposes its deposit. Offline Cardano SDK round trips used hex prefixes
`850d8201581c` + 28 bytes of 44 + `581c` + 28 bytes of 22 +
`81021a001e8480` for opening and `83088201581c` + 28 bytes of 44 +
`1a001e8480` for closing. These are synthetic wire examples only.

The test-only refund predicate isolates one matching unregistration,
one ordinary member fee input and two exact member outputs. The first
returns the pinned deposit, the second returns the input less network
fee. Conservation implies refund = outputs + fee − input. Extra inputs,
certificates and withdrawals cannot subsidize a fake refund. Passing
this arithmetic check never authorizes a close. A zero withdrawal map
cannot prove accrued or delayed rewards have settled.

**Missing state proof.** A future integrated version could derive a
one-shot receipt policy from the member seed, pin its identity in the
stake terms and require a unique receipt minted at verified opening.
Bind the actual certificate credential, payer, deposit, refund address
and version in immutable state. Check the pinned validator independently
to avoid circular script hashes. Require the same unspent receipt and
credential at close, burn once and account separately for receipt
minimum ADA. Prove the ledger reward balance is empty and all delayed
credits are final under the evidence model below. No receipt, finality
proof or live refund capability exists here. Keep close disabled.

## Termination remains unsolved

See the [Conway evidence and settlement choices](reward-settlement.md).

Unlisting stops new joins. Existing terms continue. Registry active=false
can reverse and cannot establish permanent closure. A proposed terminal
record must consume the unique prior terms state, preserve its identity,
commit the immutable offer/version, last eligible earning epoch and member
refund key, prove the agreed closing authority and forbid reopening. Verify
a canonical continuation by token, validator, reference and monotonic state.
A transaction slot bounds publication time only.

Allocate by earning snapshot and pool, including delayed credits earned
through the cutoff under old terms. Later earnings belong entirely to the
member. The ledger withdrawal map exposes a total without epoch provenance.
A production verifier would need authenticated per-epoch credits, proof of
completeness, a consumed settlement cursor preventing replay and reconciliation
to W. An ordinary indexer response, elapsed epochs or snapshot membership
alone cannot prove this. No such proof or trusted checkpoint agreement exists
here. V1 has no terminal mode. Keep it offline. Prototype delayed, mixed and
missing-credit cases locally before choosing an evidence model. If attribution
is unknown, block settlement while keeping member principal freely spendable.
