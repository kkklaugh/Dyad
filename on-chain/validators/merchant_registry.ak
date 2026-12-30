use aiken/collection/dict
use aiken/collection/list
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey, from_script}
use cardano/assets.{PolicyId, add, from_asset, from_lovelace}
use cardano/transaction.{
  InlineDatum, Output, OutputReference, Transaction, placeholder,
}
use helpers.{
  mock_input, mock_output_reference, test_policy_id, test_settings_policy,
}

pub type Offer {
  id: ByteArray,
  minimum: Int,
  enabled: Bool,
}

pub type Registry {
  admin: ByteArray,
  payment: ByteArray,
  stake: ByteArray,
  pool: ByteArray,
  rules_version: Int,
  offers: List<Offer>,
  metadata_hash: ByteArray,
  uri: ByteArray,
  active: Bool,
  revision: Int,
}

// One token name per seed transaction. Only output zero may authorize mint.
fn successor(tx: Transaction, policy: PolicyId, name: ByteArray) -> Registry {
  expect [out] = list.filter(
    tx.outputs,
    fn(o) { assets.quantity_of(o.value, policy, name) == 1 },
  )
  expect out.address == from_script(policy)
  expect out.reference_script == None
  expect assets.without_lovelace(out.value) == from_asset(policy, name, 1)
  expect InlineDatum(raw) = out.datum
  expect r: Registry = raw
  let ids = list.map(r.offers, fn(o) { o.id })
  expect and {
      list.has(tx.extra_signatories, r.admin),
      list.all(
        [r.admin, r.payment, r.stake, r.pool],
        fn(h) { bytearray.length(h) == 28 },
      ),
      bytearray.length(r.metadata_hash) == 32,
      bytearray.length(r.uri) <= 256,
      r.rules_version == 1,
      list.length(ids) <= 24,
      list.unique(ids) == ids,
      !r.active || list.any(r.offers, fn(o) { o.enabled }),
      list.all(
        r.offers,
        fn(o) {
          bytearray.length(o.id) == 16 && o.minimum >= 2000000 && o.minimum <= 1000000000000
        },
      ),
    }
  r
}

validator merchant_registry {
  mint(_redeemer: Void, policy: PolicyId, tx: Transaction) {
    expect [Pair(name, 1)] = assets.tokens(tx.mint, policy) |> dict.to_pairs()
    let r = successor(tx, policy, name)
    and {
      r.revision == 0,
      r.active,
      list.has(tx.extra_signatories, r.stake),
      list.any(
        tx.inputs,
        fn(i) {
          i.output_reference.transaction_id == name && i.output_reference.output_index == 0 && i.output.address.payment_credential == VerificationKey(
            r.admin,
          )
        },
      ),
    }
  }

  spend(
    datum: Option<Registry>,
    _redeemer: Void,
    ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(old) = datum
    expect Some(i) = list.find(tx.inputs, fn(x) { x.output_reference == ref })
    expect Script(policy) = i.output.address.payment_credential
    expect [(p, name, 1)] = assets.flatten(
      assets.without_lovelace(i.output.value),
    )
    expect p == policy
    expect [] = assets.tokens(tx.mint, policy) |> dict.to_pairs()
    let next = successor(tx, policy, name)
    and {
      next.admin == old.admin,
      next.payment == old.payment,
      next.stake == old.stake,
      next.revision == old.revision + 1,
    }
  }

  else(_) {
    fail
  }
}

const fixture =
  Registry {
    admin: test_policy_id,
    payment: test_policy_id,
    stake: test_settings_policy,
    pool: test_settings_policy,
    rules_version: 1,
    offers: [
      Offer {
        id: #"11111111111111111111111111111111",
        minimum: 10000000,
        enabled: True,
      },
    ],
    metadata_hash: #"0000000000000000000000000000000000000000000000000000000000000000",
    uri: #"",
    active: True,
    revision: 0,
  }

fn output(r: Registry) -> Output {
  Output {
    address: from_script(test_settings_policy),
    value: from_lovelace(5000000)
      |> add(test_settings_policy, mock_output_reference(0).transaction_id, 1),
    datum: InlineDatum(r),
    reference_script: None,
  }
}

fn registration() -> Transaction {
  let ref = mock_output_reference(0)
  Transaction {
    ..placeholder,
    inputs: [mock_input(ref)],
    outputs: [output(fixture)],
    mint: from_asset(test_settings_policy, ref.transaction_id, 1),
    extra_signatories: [fixture.admin, fixture.stake],
  }
}

test seed_and_both_keys() {
  let tx = registration()
  and {
    merchant_registry.mint(Void, test_settings_policy, tx),
    !merchant_registry.mint(
      Void,
      test_settings_policy,
      Transaction { ..tx, inputs: [mock_input(mock_output_reference(1))] },
    ),
    !merchant_registry.mint(
      Void,
      test_settings_policy,
      Transaction { ..tx, extra_signatories: [fixture.admin] },
    ),
  }
}

fn edit() -> Transaction {
  let i = mock_input(mock_output_reference(1))
  Transaction {
    ..placeholder,
    inputs: [transaction.Input { ..i, output: output(fixture) }],
    outputs: [output(Registry { ..fixture, revision: 1, active: False })],
    extra_signatories: [fixture.admin],
  }
}

fn valid(tx: Transaction) -> Bool {
  merchant_registry.spend(Some(fixture), Void, mock_output_reference(1), tx)
}

test disable_or_update_without_replay_or_takeover() {
  let tx = edit()
  and {
    valid(tx),
    valid(
      Transaction {
        ..tx,
        outputs: [
          output(Registry { ..fixture, revision: 1, uri: "ipfs://example" }),
        ],
      },
    ),
    !valid(Transaction { ..tx, outputs: [output(fixture)] }),
    !valid(
      Transaction {
        ..tx,
        outputs: [
          output(
            Registry { ..fixture, revision: 1, admin: test_settings_policy },
          ),
        ],
        extra_signatories: [test_settings_policy],
      },
    ),
  }
}

test missing_admin() fail {
  valid(Transaction { ..edit(), extra_signatories: [] })
}

test fork() fail {
  valid(Transaction { ..edit(), outputs: [output(fixture), output(fixture)] })
}

test remint() fail {
  valid(Transaction { ..edit(), mint: registration().mint })
}
