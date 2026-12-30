# Protocol portability inventory · v1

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
2. For candidate above-minimum joins, the metadata message is
   `[scheme, network, merchantPayment, merchantStake, offerId, "instant-v3", epoch, deadline, activationLovelace, principalLovelace, minimumLovelace, mac]`.
   Match the hybrid output to the member payment credential and merchant
   stake credential. Check the exact hash, index, value and unspent status.
   The issuer MAC supports instant access and depends on the current service.
   Independent implementations need an agreed trust model for that step.
3. Preserve separate checks for wallet control, catalog association, pool
   delegation, active Set epoch and access basis. Neither a public receipt
   nor an active snapshot proves an actual reward payment. Do not combine
   outpoints or count one twice within an epoch.
4. Extract only reviewed functions. The unsigned worker also builds the
   frozen wallet runtime. Preserve its checksum and keep Stake funding
   filtering in the Evergreen caller. Keep native signing, Pay and Yield
   outside this migration.
5. Compare independent implementations with the same public vectors and
   failure cases before switching any adapter. Fixed-minimum isolation was
   verified on Preprod at `d19ddc1`. Custom principal has local coverage only.
   Ouro Pass active-member acceptance, shared-repository extraction,
   multi-position aggregation and an on-chain registry remain pending.
