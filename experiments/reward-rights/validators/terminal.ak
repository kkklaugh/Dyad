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
  test_vault: ByteArray,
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
    r.stake != t.test_vault,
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
      bytearray.length(t.test_vault) == 28,
      t.merchant != t.test_vault,
      t.admin != t.test_vault,
      list.has(tx.extra_signatories, t.test_vault),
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
const policy_id = #"18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f"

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
    e.member != e.terms.test_vault,
    e.base_stake != Some(e.terms.test_vault),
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

pub type Settlement {
  Exact
  TopUp(Int, Int)
}

fn payouts(
  e: Enrollment,
  w: Int,
  terminal: Bool,
  recipient: Int,
  protocol: Int,
) -> List<Output> {
  if terminal {
    [member_coin(e, w + recipient)]
  } else {
    let cut = w * e.terms.bps / 10000
    let due = coin(e.terms.merchant, w - cut + recipient)
    if cut == 0 {
      [due]
    } else {
      [due, coin(e.terms.test_vault, cut + protocol)]
    }
  }
}

pub type Receipt {
  magic: Int,
  version: Int,
  enrollment: OutputReference,
  stake_script: ByteArray,
  payer: ByteArray,
  refund_payment: ByteArray,
  refund_stake: Option<ByteArray>,
  deposit: Int,
}

fn receipt(e: Enrollment, hash: PolicyId, deposit: Int, locked: Int) -> Output {
  Output {
    address: from_script(hash),
    value: assets.add(from_lovelace(locked), hash, hash, 1),
    datum: InlineDatum(
      Receipt {
        magic: 1,
        version: 1,
        enrollment: e.seed,
        stake_script: hash,
        payer: e.member,
        refund_payment: e.member,
        refund_stake: e.base_stake,
        deposit,
      },
    ),
    reference_script: None,
  }
}

validator routing(e: Enrollment) {
  // A combined certificate for this very policy forces the publish witness.
  mint(_redeemer: Void, policy: PolicyId, tx: Transaction) {
    expect [RegisterAndDelegateCredential { credential: Script(hash), .. }] = tx.certificates
    hash == policy && tx.mint == from_asset(policy, policy, 1)
  }

  // Phase one enforces the current output floor. Only reduce the ADA field.
  spend(
    _datum: Option<Receipt>,
    _redeemer: Void,
    ref: OutputReference,
    tx: Transaction,
  ) {
    expect [a, b] = tx.inputs
    let (proof, funds) = if a.output_reference == ref {
      (a, b)
    } else {
      (b, a)
    }
    expect Script(h) = proof.output.address.payment_credential
    expect [next, change] = tx.outputs
    let old = lovelace_of(proof.output.value)
    let keep = lovelace_of(next.value)
    let cash = lovelace_of(funds.output.value)
    and {
      proof.output_reference == ref,
      proof.output == receipt(e, h, 2000000, old),
      clean(tx),
      tx.withdrawals == [],
      tx.certificates == [],
      list.has(tx.extra_signatories, e.member),
      funds.output == coin(e.member, cash) || funds.output == member_coin(
        e,
        cash,
      ),
      cash >= tx.fee,
      old > keep,
      keep > 0,
      next == receipt(e, h, 2000000, keep),
      change == member_coin(e, cash - tx.fee + old - keep),
    }
  }

  publish(_redeemer: Void, cert: Certificate, tx: Transaction) {
    expect
        RegisterAndDelegateCredential {
          credential: Script(hash),
          delegate,
          deposit,
        }
      = cert
    expect [seed] = tx.inputs
    expect [position, proof, change] = tx.outputs
    expect [a, b] = tx.reference_inputs
    let (state, shop) = if a.output.address == from_script(policy_id) {
      (a.output, b.output)
    } else {
      (b.output, a.output)
    }
    let funds = lovelace_of(seed.output.value)
    let principal = lovelace_of(position.value)
    let left = funds - principal - deposit - tx.fee - lovelace_of(proof.value)
    and {
      clean(Transaction { ..tx, mint: zero }),
      tx.mint == from_asset(hash, hash, 1),
      proof == receipt(e, hash, deposit, lovelace_of(proof.value)),
      lovelace_of(proof.value) > 0,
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

  withdraw(mode: Settlement, account: Credential, tx: Transaction) {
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
    let (recipient, protocol) = when mode is {
      Exact -> (0, 0)
      TopUp(a, b) -> (a, b)
    }
    let left = funds - tx.fee - recipient - protocol
    and {
      clean(tx),
      tx.certificates == [],
      valid_member(e),
      key == account,
      terminal || list.has(tx.extra_signatories, e.terms.admin),
      w > 0,
      sponsor.output == change,
      recipient >= 0,
      protocol >= 0,
      protocol == 0 || !terminal && w * e.terms.bps / 10000 > 0,
      mode == Exact || and {
        recipient + protocol > 0,
        sponsor.output.address.stake_credential == None,
        list.has(tx.extra_signatories, payer),
      },
      left > 0,
      tx.outputs == list.concat(
        payouts(e, w, terminal, recipient, protocol),
        [Output { ..change, value: from_lovelace(left) }],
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
    test_vault: treasury,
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
    extra_signatories: [terms.admin, stake, treasury],
  }
  and {
    lifecycle.mint(Void, policy_id, tx),
    !lifecycle.mint(
      Void,
      policy_id,
      Transaction { ..tx, extra_signatories: [terms.admin, stake] },
    ),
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
      Input { output_reference: seed_ref, output: coin(member, 18000000) },
    ],
    outputs: [
      Output {
        ..coin(member, 10000000),
        address: with_delegation_script(from_verification_key(member), stake),
      },
      receipt(e1, stake, 2000000, 3000000),
      coin(member, 2700000),
    ],
    mint: from_asset(stake, stake, 1),
    certificates: [cert],
    extra_signatories: [member],
    fee: 300000,
  }
}

test enrollment_requires_both_open_and_listed() {
  let tx = join()
  and {
    routing.publish(e1, Void, cert, tx),
    routing.mint(e1, Void, stake, tx),
    !routing.mint(e1, Void, member, tx),
    !routing.publish(e1, Void, cert, Transaction { ..tx, mint: zero }),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction {
        ..tx,
        outputs: [
          join_position(),
          receipt(
            Enrollment { ..e1, member: treasury },
            stake,
            2000000,
            3000000,
          ),
          coin(member, 2700000),
        ],
      },
    ),
    !routing.publish(
      e1,
      Void,
      cert,
      Transaction {
        ..tx,
        outputs: [
          join_position(),
          receipt(e1, stake, 2000001, 3000000),
          coin(member, 2700000),
        ],
      },
    ),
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
        outputs: [
          coin(terms.merchant, 10000000),
          receipt(e1, stake, 2000000, 3000000),
          coin(member, 2700000),
        ],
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
    routing.withdraw(e1, Exact, Script(stake), ordinary),
    !routing.withdraw(
      Enrollment { ..e1, member: treasury },
      Exact,
      Script(stake),
      ordinary,
    ),
    !routing.withdraw(
      e1,
      Exact,
      Script(stake),
      Transaction { ..ordinary, extra_signatories: [] },
    ),
    routing.withdraw(e1, Exact, Script(stake), final),
    !routing.withdraw(
      e1,
      Exact,
      Script(stake),
      Transaction { ..final, outputs: ordinary.outputs },
    ),
    !routing.withdraw(
      e1,
      Exact,
      Script(stake),
      Transaction { ..ordinary, outputs: final.outputs },
    ),
    !routing.withdraw(
      e1,
      Exact,
      Script(stake),
      Transaction {
        ..final,
        outputs: list.concat(final.outputs, [coin(treasury, 1)]),
      },
    ),
    !routing.withdraw(
      e1,
      Exact,
      Script(stake),
      Transaction { ..final, inputs: [at(join_position(), 2)] },
    ),
  }
}

fn join_position() -> Output {
  expect [o, _, _] = join().outputs
  o
}

test missing_reference_is_unknown() fail {
  routing.withdraw(
    e1,
    Exact,
    Script(stake),
    Transaction { ..drain(False), reference_inputs: [] },
  )
}

test wrong_version() fail {
  routing.withdraw(
    Enrollment { ..e1, terms: Terms { ..terms, version: 2 } },
    Exact,
    Script(stake),
    drain(True),
  )
}

test counterfeit_state() fail {
  let fake = token(stake, State { terms, closed: True })
  routing.withdraw(
    e1,
    Exact,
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
    Exact,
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
    Exact,
    Script(stake),
    drain(True),
  )
}

test supplement_is_separate() {
  let tx = Transaction {
    ..drain(False),
    extra_signatories: [terms.admin, member],
    withdrawals: [Pair(Script(stake), 1000000)],
    outputs: [
      coin(terms.merchant, 970000),
      coin(treasury, 850000),
      coin(member, 880000),
    ],
  }
  let mode = TopUp(0, 820000)
  and {
    routing.withdraw(e1, mode, Script(stake), tx),
    !routing.withdraw(e1, Exact, Script(stake), tx),
    !routing.withdraw(e1, TopUp(-1, 820001), Script(stake), tx),
    !routing.withdraw(
      e1,
      mode,
      Script(stake),
      Transaction { ..tx, extra_signatories: [terms.admin] },
    ),
    !routing.withdraw(
      e1,
      mode,
      Script(stake),
      Transaction {
        ..tx,
        outputs: [
          coin(terms.merchant, 969999),
          coin(treasury, 850000),
          coin(member, 880001),
        ],
      },
    ),
    !routing.withdraw(
      e1,
      mode,
      Script(stake),
      Transaction { ..tx, reference_inputs: [at(status(True), 1)] },
    ),
  }
}

test deny_refund() fail {
  routing.publish(
    e1,
    Void,
    certificate.UnregisterCredential {
      credential: Script(stake),
      refund: Never,
    },
    join(),
  )
}

test sponsor_edges() {
  let tx = Transaction {
    ..drain(False),
    extra_signatories: [terms.admin, member],
  }
  let base = member_coin(Enrollment { ..e1, base_stake: Some(stake) }, 2000000)
  and {
    !routing.withdraw(e1, TopUp(0, 0), Script(stake), tx),
    !routing.withdraw(
      e1,
      TopUp(0, 1),
      Script(stake),
      Transaction {
        ..tx,
        withdrawals: [Pair(Script(stake), 1)],
        outputs: [coin(terms.merchant, 1), coin(member, 1699999)],
      },
    ),
    !routing.withdraw(
      e1,
      TopUp(1, 0),
      Script(stake),
      Transaction {
        ..tx,
        inputs: [at(base, 2)],
        outputs: [
          coin(terms.merchant, 145500002),
          coin(treasury, 4500000),
          Output { ..base, value: from_lovelace(1699999) },
        ],
      },
    ),
  }
}

test only_surplus_to_payer() {
  let proof = at(receipt(e1, stake, 2000000, 3000000), 1)
  let next = receipt(e1, stake, 2000000, 2200000)
  let change = coin(member, 2300000)
  let tx = Transaction {
    ..placeholder,
    inputs: [proof, at(coin(member, 2000000), 2)],
    outputs: [next, change],
    fee: 500000,
    extra_signatories: [member],
  }
  let ref = proof.output_reference
  expect InlineDatum(raw) = proof.output.datum
  expect d: Receipt = raw
  and {
    routing.spend(e1, Some(d), Void, ref, tx),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction { ..tx, extra_signatories: [terms.admin] },
    ),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction {
        ..tx,
        outputs: [receipt(e1, stake, 2000001, 2200000), change],
      },
    ),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction {
        ..tx,
        outputs: [receipt(e1, member, 2000000, 2200000), change],
      },
    ),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction { ..tx, outputs: [next, coin(terms.admin, 2300000)] },
    ),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction { ..tx, inputs: [proof, at(join_position(), 2)] },
    ),
    !routing.spend(
      e1,
      Some(d),
      Void,
      ref,
      Transaction { ..tx, mint: from_asset(stake, stake, -1) },
    ),
  }
}
