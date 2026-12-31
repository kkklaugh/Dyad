// Local only. Never register or fund. Mirror the deployed Registry v1 datum.
use aiken/collection/list
use aiken/primitive/bytearray
use cardano/address.{
  Credential, Script, from_script, from_verification_key, with_delegation_script,
}
use cardano/assets.{
  PolicyId, from_asset, from_lovelace, lovelace_of, merge, quantity_of,
  without_lovelace, zero,
}
use cardano/certificate.{
  AlwaysAbstain, Certificate, DelegateBoth, RegisterAndDelegateCredential,
}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}

const registry = #"9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993"

const treasury = #"33333333333333333333333333333333333333333333333333333333"

const rate = 300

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

pub type Terms {
  name: ByteArray,
  offer: ByteArray,
  version: Int,
  pool: ByteArray,
  minimum: Int,
  admin: ByteArray,
  merchant: ByteArray,
  bps: Int,
}

pub type State {
  terms: Terms,
  closed: Bool,
}

fn tagged(o: Output, p: PolicyId, name: ByteArray) -> Bool {
  and {
    o.address == from_script(p),
    o.reference_script == None,
    without_lovelace(o.value) == from_asset(p, name, 1),
  }
}

fn unique(outputs: List<Output>, p: PolicyId, name: ByteArray) -> Output {
  expect [o] = list.filter(
    outputs,
    fn(x) { quantity_of(x.value, p, name) != 0 },
  )
  expect tagged(o, p, name)
  o
}

fn listed(o: Output, t: Terms) -> Bool {
  expect InlineDatum(raw) = o.datum
  expect r: Registry = raw
  and {
    tagged(o, registry, t.name),
    r.active,
    r.rules_version == 1,
    r.admin == t.admin,
    r.payment == t.merchant,
    r.pool == t.pool,
    list.has(r.offers, Offer { id: t.offer, minimum: t.minimum, enabled: True }),
  }
}

validator lifecycle {
  mint(_redeemer: Void, policy: PolicyId, tx: Transaction) {
    expect [(_, name, 1), (_, _, 1)] = assets.flatten(tx.mint)
    let state = unique(tx.outputs, policy, name)
    expect InlineDatum(raw) = state.datum
    expect s: State = raw
    let t = s.terms
    and {
      tx.mint == merge(
        from_asset(registry, name, 1),
        from_asset(policy, name, 1),
      ),
      !s.closed,
      t.name == name,
      t.version == 1,
      t.bps == rate,
      rate >= 0,
      rate <= 500,
      t.merchant != treasury,
      listed(unique(tx.outputs, registry, name), t),
      list.has(tx.extra_signatories, t.admin),
      list.any(
        tx.inputs,
        fn(i) {
          i.output_reference == OutputReference {
            transaction_id: name,
            output_index: 0,
          }
        },
      ),
    }
  }

  spend(
    datum: Option<State>,
    _redeemer: Void,
    ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(s) = datum
    expect Some(i) = list.find(tx.inputs, fn(x) { x.output_reference == ref })
    expect Script(policy) = i.output.address.payment_credential
    let next = unique(tx.outputs, policy, s.terms.name)
    and {
      !s.closed,
      tagged(i.output, policy, s.terms.name),
      list.has(tx.extra_signatories, s.terms.admin),
      tx.withdrawals == [],
      tx.certificates == [],
      clean(tx),
      next == Output {
        ..i.output,
        datum: InlineDatum(State { ..s, closed: True }),
      },
    }
  }

  else(_) {
    fail
  }
}

// Pin the unparameterized lifecycle script from this package's release blueprint.
const policy_id = #"301f01562e687c235761f29bf369972c98292108770b9ce3be81b594"

pub type Enrollment {
  terms: Terms,
  member: ByteArray,
  base_stake: Option<ByteArray>,
  seed: OutputReference,
}

fn valid_member(e: Enrollment) -> Bool {
  and {
    bytearray.length(e.member) == 28,
    e.member != e.terms.admin,
    e.member != e.terms.merchant,
    e.member != treasury,
    when e.base_stake is {
      None -> True
      Some(k) -> bytearray.length(k) == 28
    },
  }
}

fn member_coin(e: Enrollment, n: Int) -> Output {
  let o = coin(e.member, n)
  when e.base_stake is {
    None -> o
    Some(k) ->
      Output { ..o, address: address.with_delegation_key(o.address, k) }
  }
}

fn closed(o: Output, e: Enrollment) -> Bool {
  expect tagged(o, policy_id, e.terms.name)
  expect InlineDatum(raw) = o.datum
  expect s: State = raw
  expect s.terms == e.terms
  s.closed
}

fn coin(key: ByteArray, n: Int) -> Output {
  Output {
    address: from_verification_key(key),
    value: from_lovelace(n),
    datum: NoDatum,
    reference_script: None,
  }
}

fn clean(tx: Transaction) -> Bool {
  and {
    tx.mint == zero,
    tx.votes == [],
    tx.proposal_procedures == [],
    tx.treasury_donation == None,
  }
}

fn payouts(e: Enrollment, w: Int, terminal: Bool) -> List<Output> {
  if terminal {
    [member_coin(e, w)]
  } else {
    let cut = w * e.terms.bps / 10000
    let due = coin(e.terms.merchant, w - cut)
    if cut == 0 {
      [due]
    } else {
      [due, coin(treasury, cut)]
    }
  }
}

validator routing(e: Enrollment) {
  publish(_redeemer: Void, cert: Certificate, tx: Transaction) {
    expect
        RegisterAndDelegateCredential {
          credential: Script(hash),
          delegate,
          deposit,
        }
      = cert
    expect [seed] = tx.inputs
    expect [position, change] = tx.outputs
    expect [a, b] = tx.reference_inputs
    let (state, shop) = if a.output.address == from_script(policy_id) {
      (a.output, b.output)
    } else {
      (b.output, a.output)
    }
    let funds = lovelace_of(seed.output.value)
    let principal = lovelace_of(position.value)
    let left = funds - principal - deposit - tx.fee
    and {
      clean(tx),
      tx.certificates == [cert],
      tx.withdrawals == [],
      !closed(state, e),
      listed(shop, e.terms),
      valid_member(e),
      list.has(tx.extra_signatories, e.member),
      seed.output_reference == e.seed,
      seed.output == member_coin(e, funds),
      deposit == 2000000,
      delegate == DelegateBoth {
        stake_pool: e.terms.pool,
        delegate_representative: AlwaysAbstain,
      },
      principal >= e.terms.minimum,
      position == Output {
        ..coin(e.member, principal),
        address: with_delegation_script(from_verification_key(e.member), hash),
      },
      left > 0,
      change == member_coin(e, left),
    }
  }

  withdraw(_redeemer: Void, account: Credential, tx: Transaction) {
    expect Script(_) = account
    expect [Pair(key, w)] = tx.withdrawals
    expect [state] = tx.reference_inputs
    expect [sponsor] = tx.inputs
    expect address.VerificationKey(payer) = sponsor.output.address.payment_credential
    let funds = lovelace_of(sponsor.output.value)
    let change = when sponsor.output.address.stake_credential is {
      None -> coin(payer, funds)
      Some(address.Inline(address.VerificationKey(k))) ->
        Output {
          ..coin(payer, funds),
          address: address.with_delegation_key(from_verification_key(payer), k),
        }
      _ -> coin(payer, funds)
    }
    let terminal = closed(state.output, e)
    and {
      clean(tx),
      tx.certificates == [],
      valid_member(e),
      key == account,
      terminal || list.has(tx.extra_signatories, e.terms.admin),
      w > 0,
      sponsor.output == change,
      funds > tx.fee,
      tx.outputs == list.concat(
        payouts(e, w, terminal),
        [Output { ..change, value: from_lovelace(funds - tx.fee) }],
      ),
    }
  }

  else(_) {
    fail
  }
}

const terms =
  Terms {
    name: #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    offer: #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    version: 1,
    pool: #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
    admin: #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
    merchant: #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    minimum: 10000000,
    bps: 300,
  }

const member = #"11111111111111111111111111111111111111111111111111111111"

const stake = #"22222222222222222222222222222222222222222222222222222222"

const seed_ref =
  OutputReference {
    transaction_id: #"4444444444444444444444444444444444444444444444444444444444444444",
    output_index: 0,
  }

const e1 = Enrollment { terms, member, base_stake: None, seed: seed_ref }

fn at(o: Output, index: Int) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: terms.name,
      output_index: index,
    },
    output: o,
  }
}

fn token(p: PolicyId, data: Data) -> Output {
  Output {
    address: from_script(p),
    value: assets.add(from_lovelace(4000000), p, terms.name, 1),
    datum: InlineDatum(data),
    reference_script: None,
  }
}

fn record(active: Bool) -> Output {
  token(
    registry,
    Registry {
      admin: terms.admin,
      payment: terms.merchant,
      stake,
      pool: terms.pool,
      rules_version: 1,
      offers: [Offer { id: terms.offer, minimum: terms.minimum, enabled: True }],
      metadata_hash: terms.name,
      uri: #"",
      active,
      revision: 0,
    },
  )
}

fn status(done: Bool) -> Output {
  token(policy_id, State { terms, closed: done })
}

test paired_issue_only() {
  let tx = Transaction {
    ..placeholder,
    mint: merge(
      from_asset(registry, terms.name, 1),
      from_asset(policy_id, terms.name, 1),
    ),
    inputs: [at(coin(terms.admin, 9000000), 0)],
    outputs: [record(True), status(False)],
    extra_signatories: [terms.admin, stake],
  }
  and {
    lifecycle.mint(Void, policy_id, tx),
    !lifecycle.mint(Void, policy_id, Transaction { ..tx, inputs: [] }),
    !lifecycle.mint(
      Void,
      policy_id,
      Transaction { ..tx, outputs: [record(False), status(False)] },
    ),
    !lifecycle.mint(
      Void,
      policy_id,
      Transaction {
        ..tx,
        outputs: [
          record(True),
          token(
            policy_id,
            State { terms: Terms { ..terms, bps: 501 }, closed: False },
          ),
        ],
      },
    ),
  }
}

test close_once_without_member() {
  let start = at(status(False), 1)
  let tx = Transaction {
    ..placeholder,
    inputs: [start],
    outputs: [status(True)],
    extra_signatories: [terms.admin],
  }
  let open = Some(State { terms, closed: False })
  and {
    lifecycle.spend(open, Void, start.output_reference, tx),
    !lifecycle.spend(
      open,
      Void,
      start.output_reference,
      Transaction { ..tx, treasury_donation: Some(1) },
    ),
    !lifecycle.spend(
      open,
      Void,
      start.output_reference,
      Transaction { ..tx, extra_signatories: [member] },
    ),
    !lifecycle.spend(
      open,
      Void,
      start.output_reference,
      Transaction { ..tx, outputs: [status(False)] },
    ),
    !lifecycle.spend(
      open,
      Void,
      start.output_reference,
      Transaction { ..tx, withdrawals: [Pair(Script(stake), 100)] },
    ),
    !lifecycle.spend(
      Some(State { terms, closed: True }),
      Void,
      start.output_reference,
      Transaction {
        ..tx,
        inputs: [at(status(True), 1)],
        outputs: [status(False)],
      },
    ),
  }
}

const cert =
  RegisterAndDelegateCredential {
    credential: Script(stake),
    delegate: DelegateBoth {
      stake_pool: terms.pool,
      delegate_representative: AlwaysAbstain,
    },
    deposit: 2000000,
  }

fn join() -> Transaction {
  Transaction {
    ..placeholder,
    reference_inputs: [at(record(True), 0), at(status(False), 1)],
    inputs: [
      Input { output_reference: seed_ref, output: coin(member, 15000000) },
    ],
    outputs: [
      Output {
        ..coin(member, 10000000),
        address: with_delegation_script(from_verification_key(member), stake),
      },
      coin(member, 2700000),
    ],
    certificates: [cert],
    extra_signatories: [member],
    fee: 300000,
  }
}

test enrollment_requires_both_open_and_listed() {
  let tx = join()
  and {
    routing.publish(e1, Void, cert, tx),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction { ..tx, extra_signatories: [] },
    ),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction {
        ..tx,
        reference_inputs: [at(record(False), 0), at(status(False), 1)],
      },
    ),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction {
        ..tx,
        reference_inputs: [at(record(True), 0), at(status(True), 1)],
      },
    ),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction {
        ..tx,
        outputs: [coin(terms.merchant, 10000000), coin(member, 2700000)],
      },
    ),
    !routing.publish(
      Enrollment { ..e1, seed: OutputReference { ..seed_ref, output_index: 1 } },
      Void,
      cert,
      tx,
    ),
  }
}

fn drain(done: Bool) -> Transaction {
  let due = if done {
    [coin(member, 150000001)]
  } else {
    [coin(terms.merchant, 145500001), coin(treasury, 4500000)]
  }
  Transaction {
    ..placeholder,
    extra_signatories: if done {
      []
    } else {
      [terms.admin]
    },
    withdrawals: [Pair(Script(stake), 150000001)],
    reference_inputs: [at(status(done), 1)],
    inputs: [at(coin(member, 2000000), 2)],
    fee: 300000,
    outputs: list.concat(due, [coin(member, 1700000)]),
  }
}

test unlist_keeps_split_terminal_returns_everything() {
  let ordinary = drain(False)
  let final = drain(True)
  and {
    routing.withdraw(e1, Void, Script(stake), ordinary),
    !routing.withdraw(
      Enrollment { ..e1, member: treasury },
      Void,
      Script(stake),
      ordinary,
    ),
    !routing.withdraw(
      e1,
      Void,
      Script(stake),
      Transaction { ..ordinary, extra_signatories: [] },
    ),
    routing.withdraw(e1, Void, Script(stake), final),
    !routing.withdraw(
      e1,
      Void,
      Script(stake),
      Transaction { ..final, outputs: ordinary.outputs },
    ),
    !routing.withdraw(
      e1,
      Void,
      Script(stake),
      Transaction { ..ordinary, outputs: final.outputs },
    ),
    !routing.withdraw(
      e1,
      Void,
      Script(stake),
      Transaction {
        ..final,
        outputs: list.concat(final.outputs, [coin(treasury, 1)]),
      },
    ),
    !routing.withdraw(
      e1,
      Void,
      Script(stake),
      Transaction { ..final, inputs: [at(join_position(), 2)] },
    ),
  }
}

fn join_position() -> Output {
  expect [o, _] = join().outputs
  o
}

test missing_reference_is_unknown() fail {
  routing.withdraw(
    e1,
    Void,
    Script(stake),
    Transaction { ..drain(False), reference_inputs: [] },
  )
}

test wrong_version() fail {
  routing.withdraw(
    Enrollment { ..e1, terms: Terms { ..terms, version: 2 } },
    Void,
    Script(stake),
    drain(True),
  )
}

test counterfeit_state() fail {
  let fake = token(stake, State { terms, closed: True })
  routing.withdraw(
    e1,
    Void,
    Script(stake),
    Transaction {
      ..drain(False),
      reference_inputs: [
        at(Output { ..fake, address: from_script(policy_id) }, 1),
      ],
    },
  )
}

test duplicate_withdrawal() fail {
  routing.withdraw(
    e1,
    Void,
    Script(stake),
    Transaction {
      ..drain(True),
      withdrawals: [Pair(Script(stake), 150000001), Pair(Script(member), 1)],
    },
  )
}

test reissue_without_registry() fail {
  lifecycle.mint(
    Void,
    policy_id,
    Transaction { ..placeholder, mint: from_asset(policy_id, terms.name, 1) },
  )
}

test cross_offer() fail {
  routing.withdraw(
    Enrollment {
      ..e1,
      terms: Terms { ..terms, offer: #"99999999999999999999999999999999" },
    },
    Void,
    Script(stake),
    drain(True),
  )
}
