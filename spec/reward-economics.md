# Reward economics · discussion draft

[繁體中文](../docs/zh-TW/reward-economics.md) · [Language sync](../docs/zh-TW/README.md#sync)

[Reward Rights experiment](reward-rights.md). Only actual attributable
second-level merchant-assigned rewards are in scope. Principal and ordinary
first-level delegation pay no protocol fee. Proposed default 300 bps, ceiling
500 bps, 0 for tests. New rates apply only to new subscriptions. Treasury
address, joint governance and production pricing remain undecided.

## Planning costs in USD

| Monthly item | Low | High |
|---|---:|---:|
| Vercel | 20 | 40 |
| Koios | 0 | 30 |
| Database / index | 0 | 25 |
| Monitoring / backup | 30 | 80 |
| Extra usage | 30 | 75 |
| Total | 80 | 250 |

Allow $300/month for production redundancy or $1,000/month including
limited staff time. Audit is a separate one-time item. These are planning
assumptions, not vendor quotes or bills. Check [Vercel](https://vercel.com/pricing),
[Koios](https://koios.rest/tiers.html), [Supabase](https://supabase.com/pricing)
and the [Cardano staking calculator](https://docs.cardano.org/about-cardano/new-to-cardano/staking-calculator)
when revisiting assumptions.

## Sensitivity

Illustrative gross monthly USD = effective second-level ADA × annual
reward rate × fee fraction × USD per ADA / 12. Assume 2.5% and $0.30.
Exclude inactive stake and avoid counting the same ADA twice.

| Effective ADA | 3% | 5% |
|---:|---:|---:|
| 1,000,000 | $18.75 | $31.25 |
| 5,000,000 | $93.75 | $156.25 |
| 10,000,000 | $187.50 | $312.50 |
| 20,000,000 | $375.00 | $625.00 |
| 50,000,000 | $937.50 | $1,562.50 |

At $300/month the arithmetic break-even is 16 million ADA at 3% or
9.6 million at 5%. At $1,000/month and 5% it is 32 million. At 1.5%
and $0.15, even 10 million ADA at 5% yields only $93.75/month in this model.
Timing, rounding, minimum outputs, network costs, price and actual rewards
can reduce collections. No payout or break-even is guaranteed.

## Joint decisions

Agree on treasury control, transparent receipts and spending reports,
review cadence, rate versioning, terminal evidence, who funds deposits
and fees, and whether batching can safely lower costs. Consider a Catalyst
application for development, audit and at least 12 months of maintenance.
No round is confirmed and funding is uncertain. Hosted API service could
be optional. Keep public verification and self-hosting independent of
a paid subscription.

## Per-credential capital

At the example 2 ADA registration deposit, 1,000 distinct credentials
tie up 2,000 ADA before transaction fees and any state output minimum.
This capital is separate from operating expenses and member principal.
Refunds depend on valid deregistration. The local certificate experiment
does not enable refunds. Recheck the network parameter before modelling
a rollout. Small payouts can require long accumulation periods as shown
in the [output calculations](reward-rights.md#withdrawal-predicate).

[Permanent closure and settlement choices](reward-settlement.md) · Research only. No live reward collection or change to existing rights.

Under proposed [A](reward-settlement.md), only eligible pre-close settlements generate fees. Unsettled and late credits go entirely to members. Model that collection shortfall before budgeting.
