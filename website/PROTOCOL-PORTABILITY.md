# Protocol portability inventory · v1

[繁體中文](../docs/zh-TW/README.md) · [Language sync](../docs/zh-TW/README.md#sync)

Dyad and Ouro Pass are intended as core modules of one open protocol.
This inventory covers the Dyad implementation visible here. Ouro Pass
interfaces, implementation choices and repository layout remain open for
joint review. Nothing has been moved or published as a standalone package.

## Current boundary

Paths below are relative to `website/`. [API guide](API-GUIDE.md) records
version status and Preprod evidence.

| Area | Current sources | Suggested destination and work |
| --- | --- | --- |
| Public interfaces | [Public reads](PROTOCOL-READ-API.md), [Merchant operations](MERCHANT-PROTOCOL.md), [Partner membership](PARTNER-MEMBERSHIP-API.md), [Subscriptions](API-GUIDE.md#stake-subscriptions) | `spec/` — extract versioned request and response schemas, status codes, signing payloads, network rules and examples. Keep deployment URLs configurable. |
| Policy | `core/scripts/evergreen-policy.mjs`, `evergreen-volume-core.mjs` | `core/` — reuse deterministic amount, marker, snapshot and single-position rules. Separate Preprod constants, demo tiers, merchant defaults and estimates from protocol invariants. |
| Transaction contract | `recovery/worker-beta/evergreen-preprod.ts`, `unsigned-preprod.ts`, `../off-chain/src/subscription.ts` | `contracts/` — describe metadata 674, credential pairing, exact output, withdrawal and witness invariants. Isolate Mesh and Cardano serialization behind chain adapters. This Stake flow uses a key-controlled output. No new validator or registry was deployed. |
| HTTP and orchestration | `core/scripts/protocol-api.mjs`, `evergreen-core.mjs`, `partner-api.mjs` | Split pure projections and offer checks from HTTP, session and ticket authentication, clock, catalog compare-and-swap, private state and other product routes. Inject dependencies. Keep issuer secrets server-side. |
| Ledger evidence | `core/scripts/evergreen-chain.mjs`, receipt lookup in `protocol-api.mjs`, reads in `unsigned-preprod.ts` | `adapters/cardano/` — isolate Koios transport, retries, freshness, epoch and pool reads from transaction parsing and evidence checks. Preserve provider failure as unavailable. |
| Browser clients | `extras/merchant.protocol.mjs`, `extras/v2.subscription.mjs`, `core/scripts/autopay-assemble-guard.mjs` | `sdk/` — retain caller-controlled CIP-30 signing and submission. Extract the Stake preview and assembly checks from the shared guard. Ship the matching bundled dependency and accept a configurable API origin. |
| Conformance | `checks/{protocol-api,merchant-protocol,subscription-protocol,partner-api,evergreen-chain,evergreen-volume}.mjs` | `tests/` — reuse synthetic addresses, transaction vectors, status expectations and two-merchant cases. Replace build-directory imports with package imports. Keep `checks/protocol-gateway.mjs` with hosting integration tests. |
| Hosting and persistence | `vercel.json`, `api/dyad.mjs`, `runtime/production.mjs`, `core/scripts/{live-entry,evergreen,shared-directory}.mjs`, `bootstrap.sh`, `git-build.sh` | `adapters/vercel/` or deployment repo — retain routing, matching rewrite parameters, CORS, freeze, Blob, OIDC, release guards and bundling here. |
| Product UX | `extras/v2.html`, `v2.css` and `v2.mjs` in `extras/`, `extras/slide-sign.mjs`, `client/wallet.mjs` | Keep UI, language, wallet choice, decimal entry, slide confirmation and receipt storage in the host application. |

## Handoff checklist

1. Agree on evidence and version semantics before moving files. Keep
   `minimumLovelace`, actual principal, activation payment and network fee
   distinct. Encode Lovelace as integer strings. Preserve historical markers.
2. For legacy above-minimum joins, the metadata message is
   `[scheme, network, merchantPayment, merchantStake, offerId, "instant-v3", epoch, deadline, activationLovelace, principalLovelace, minimumLovelace, mac]`.
   Deployed `instant-v4` uses the same field order with an opaque offer ID
   or a retained legacy ID. Bind even the minimum purchase to that ID.
   Port `customerStakeAmount` and marker fixtures with the Stake adapter.
   Keep mutable names and descriptions in catalog projections. The frozen
   native parser remains separate. The Preprod registry below keeps a separate identity namespace.
   Match the hybrid output to the member payment credential and merchant
   stake credential. Check the exact hash, index, value and unspent status.
   The issuer MAC supports instant access and depends on the current service.
   Independent implementations need an agreed trust model for that step.
3. Preserve separate checks for wallet control, catalog association, pool
   delegation, active Set epoch and access basis. Neither a public receipt
   nor an active snapshot proves an actual reward payment. Keep exact
   outpoints distinct and count each only once per subject and epoch.
4. Extract only reviewed functions. The unsigned worker also builds the
   frozen wallet runtime. Preserve its checksum and keep Stake funding
   filtering in the Evergreen caller. Keep native signing, Pay and Yield
   outside this migration.
5. Compare independent implementations with the same public vectors and
   failure cases before switching any adapter. Fixed-minimum isolation was
   verified on Preprod at `d19ddc1`. Custom principal and exact exit passed at `41b498c`.
   Ouro Pass active-member acceptance, shared-repository extraction,
   live multi-position snapshot verification and catalog migration remain pending.

## Two-level evidence

- **spec/** · [Wire schema](membership-evidence.schema.json) and [signing order, example and state definitions](API-GUIDE.md#two-level-evidence). This is a proposal for joint review.
- **core/** · `core/scripts/membership-evidence.mjs` uses only JavaScript and BigInt. Pass a single validated subject/network observation. No transport, catalog or hosting dependency. Deduplicate before checking account coverage and summing.
- **contracts/** · Direct outputs and assigned metadata 674 use the existing payment and stake credentials. No new on-chain code. The active account amount is a bound on selected outputs, never a second source of principal.
- **sdk/** and **tests/** · `extras/v2.evidence.mjs` accepts a wallet and API origin. `checks/membership-evidence.mjs` exercises it through the gateway with local keys, mock storage and a simulated provider. Use the worker build described in `checks/subscription-protocol.mjs` first.
- **adapters/** · `evergreen-chain.mjs` still owns Koios, hybrid parsing and snapshot checks. `evidence-api.mjs` binds signed requests to catalog rows. `evergreen-core.mjs` supplies nonce CAS and challenge sealing. Parent CIP-8 verification lives in `gate/dyad-preprod-gate/api/wallet-proof.mjs`. Keep gateway rewrites, CORS, freeze policy and Blob configuration in the hosting layer.

Joint decisions remain open on provider trust, finality, wallet address
discovery, historical or enterprise-only assignments, cross-request deduplication
and the rules that turn evidence into membership. A pair of signatures
shows joint control for this request, without proving a common derivation
path or identifying a person. No portable signed attestation or Ouro Pass
integration is implied.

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

## Merchant registry

- **spec/** · [Identity, datum schema and flow](../spec/merchant-registry.md).
- **contracts/** · `on-chain/validators/merchant_registry.ak` includes mint and spend tests. Export CIP-57 through `blueprint/plutus.json`.
- **sdk/adapters/** · `off-chain/scripts/merchant-registry.mjs` consumes that blueprint and emits Mesh actions. Node hashing and provider lookup are replaceable. Keep wallet signing, finality and actual delegation checks outside the datum codec.
- **tests/** · `off-chain/scripts/merchant-registry.test.mjs` exercises plan outputs using a simulated provider. No Vercel dependency, live mint or automatic catalog migration.
- **Directory** · [Self-host instructions and evidence](../spec/merchant-registry.md#rebuild-the-directory).
  Keep `registryDirectory` and the shared state decoder with the SDK.
  Replace `koiosRegistrySnapshot` with a complete magic-1 ledger snapshot.
  The optional metadata resolver supplies exact bytes. The reader checks SHA-256.
- **HTTP and UI** · `core/scripts/protocol-api.mjs#registryResponse` accepts a
  Fetch request and reader. `evergreen.mjs` mounts it ahead of private catalog
  access. `extras/merchant.protocol.mjs#readRegistry` and `extras/v2.mjs` consume
  the same public evidence. Keep signing, catalog migration and registry-bound
  subscriptions separate until their transaction flows are verified.
- **Verification** · `checks/registry-directory.mjs` exercises SDK and gateway
  with provider fixtures. The previously minted inactive Preprod state was
  read via the local bundle. See the later [six Preprod receipts](API-GUIDE.md#2026-12-31) for active and disabled reads, historical reference and exit. Live browser signing remains untested.

### Registry transactions

- `core/scripts/registry-tx.mjs` composes the Mesh plans, fresh Preprod
  reads, verified ordinary inputs, STP exit and witness assembly. A standalone
  Fetch handler is exported as `registryFetch`. The default adapter depends
  on Koios. Replace both snapshot and transaction/account/parameter reads
  together when switching providers.
- `core/scripts/registry-position.mjs` defines the CIP-31 reference and
  label 674 parser. `core/scripts/registry-guard.mjs` checks the browser
  preview against wallet CBOR. `extras/merchant.registry.mjs` exposes quote,
  assemble and receipt operations. Keep session state, submission and the
  receipt journal in the integrating client.
- `checks/registry-transactions.mjs` exercises the public gateway with
  simulated chain data, real script evaluation and disposable Ed25519
  fixtures. [Rebuild instructions](../spec/merchant-registry.md#transaction-adapter).
  Hosted dual-proof challenges still use the existing replay store. Registry
  transactions and independent output verification do not require that store.

## Reward Rights · local only

- **spec/** · [Scope and termination evidence](../spec/reward-rights.md) and
  [economic assumptions](../spec/reward-economics.md). No governance agreement.
- **contracts/ and tests/** · `experiments/reward-rights/validators/rights.ak`
  contains the withdrawal predicate and fixtures. Build inside that package.
  Its own handlers stay outside web bundles. Only terminal lifecycle and routing are extracted from the separate experimental blueprint.
- **Original rights.ak experiment** · Agree on attribution and closure evidence first.
  Verify network, delegation, spend authority, fee funding and output minima
  independently. Reuse the public API and existing wallet UI after review.
  No SDK or hosting dependency in the experiment.

- **Certificate experiment** · Adjacent `certificates.ak` is a separate
  validator with its own parameters and offline tests. Keep seed selection,
  live protocol parameters and CBOR serialization in wallet adapters.
  Enrollment receipts exist in terminal.ak. Final reward evidence remains unresolved.
  Never compose the two script hashes as one staking credential.

[Permanent closure and settlement choices](../spec/reward-settlement.md) · Preprod enrollment confirmed. No live reward collection or change to legacy rights.

### Settlement candidate

Build the isolated Aiken package before website assembly. Keep its compiled lifecycle and parameterized routing templates separate from the main Registry blueprint and frozen runtimes. Move enrollment verification and settlement construction in `core/scripts/reward-tx.mjs` with its Mesh dependencies. Replace the Koios query transport in `evergreen-chain.mjs`, parameter reads and ordinary input verification with equivalent full ledger reads. Preserve exact token, inline datum, outpoint, active Set and account semantics. The HTTP adapter is `registry-tx.mjs`, browser checks are in `registry-guard.mjs`, the SDK in `extras/merchant.registry.mjs` and UI in `extras/v2.mjs`. Run `checks/registry-transactions.mjs` after web assembly and gateway bundling. [API and fixtures](API-GUIDE.md#reward-rights).
