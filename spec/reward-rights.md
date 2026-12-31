# Reward Rights v1 · isolated withdrawal experiment

[Economics and decisions](reward-economics.md) · [Aiken validator and fixtures](../experiments/reward-rights/validators/rights.ak)

Local tests only. **Do not register or fund this script.** Certificate
operations are closed, the treasury is a dummy key hash and no end-to-end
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
a 36-byte output needs (160 + 36) × 4310 = 844760 Lovelace. At 3% that
treasury output alone needs at least 28158667 Lovelace gross. Recompute
using actual CBOR and current network parameters. The 33/34 Lovelace
fixtures test integer division only. Wait for sufficient accrual when
possible. Never round up or silently waive a small fee. Multi-account
batching would require a new version with unique input accounting and
aggregate payout checks.

## Certificate and governance boundary

- Budget a 2 ADA stake deposit per new credential under the observed Preprod
  parameters. Query live parameters before any future trial. The deposit is
  separate from principal. This experiment has no refund path.
- Registration can be witnessless depending on certificate form. Anyone
  registering a hash gains no control. All script certificate purposes fail,
  including combined registration/delegation, pool changes and deregistration.
  A standalone registration could strand its deposit.
- Reject vote delegation, voting and proposals. A future design must handle
  Conway withdrawal eligibility, including required vote delegation, without
  giving a merchant unilateral governance authority.
- Next local milestone: require member consent for a pinned pool and agreed
  vote policy, track the deposit payer in unique state, and prove exact refund
  after outstanding rewards settle. Test unauthorized redelegation, withdrawal
  balancing and deregistration with ledger rules before considering live use.

## Termination remains unsolved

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
