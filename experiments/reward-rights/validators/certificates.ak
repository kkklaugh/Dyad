use aiken/collection/list
use aiken/primitive/bytearray
use cardano/address.{Script, from_verification_key}
use cardano/assets.{from_lovelace, lovelace_of, zero}
use cardano/certificate.{
  AlwaysAbstain, AlwaysNoConfidence, Certificate, DelegateBoth,
  DelegateCredential, RegisterAndDelegateCredential, UnregisterCredential,
}
use cardano/transaction.{
  Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}

// Separate local certificate experiment. Never register this hash.
pub type Funding {
  member: ByteArray,
  pool: ByteArray,
  seed: OutputReference,
  deposit: Int,
}

fn coin(key: ByteArray, amount: Int) -> Output {
  Output {
    address: from_verification_key(key),
    value: from_lovelace(amount),
    datum: NoDatum,
    reference_script: None,
  }
}

fn isolated(f: Funding, cert: Certificate, tx: Transaction) -> Bool {
  and {
    bytearray.length(f.member) == 28,
    bytearray.length(f.pool) == 28,
    f.deposit > 0,
    list.has(tx.extra_signatories, f.member),
    tx.certificates == [cert],
    tx.withdrawals == [],
    tx.mint == zero,
    tx.votes == [],
    tx.proposal_procedures == [],
    tx.treasury_donation == None,
  }
}

fn enroll(f: Funding, cert: Certificate, tx: Transaction) -> Bool {
  when (cert, tx.inputs) is {
    (
      RegisterAndDelegateCredential { credential: Script(_), delegate, deposit },
      [input],
    ) -> {
      let amount = lovelace_of(input.output.value)
      let change = amount - deposit - tx.fee
      and {
        isolated(f, cert, tx),
        delegate == DelegateBoth {
          stake_pool: f.pool,
          delegate_representative: AlwaysAbstain,
        },
        deposit == f.deposit,
        input.output_reference == f.seed,
        input.output == coin(f.member, amount),
        change > 0,
        tx.outputs == [coin(f.member, change)],
      }
    }
    _ -> False
  }
}

validator certificates(f: Funding) {
  publish(_redeemer: Void, cert: Certificate, tx: Transaction) {
    enroll(f, cert, tx)
  }

  else(_) {
    fail
  }
}

// Test-only accounting lemma. Deliberately unreachable from publish.
// Assumes authenticated enrollment and complete settlement, neither proven here.
fn refund_shape(f: Funding, script: ByteArray, tx: Transaction) -> Bool {
  let cert = UnregisterCredential { credential: Script(script), refund: Never }
  when tx.inputs is {
    [input] -> {
      let amount = lovelace_of(input.output.value)
      and {
        isolated(f, cert, tx),
        input.output == coin(f.member, amount),
        amount > tx.fee,
        tx.outputs == [
          coin(f.member, f.deposit),
          coin(f.member, amount - tx.fee),
        ],
      }
    }
    _ -> False
  }
}

const fixture =
  Funding {
    member: #"11111111111111111111111111111111111111111111111111111111",
    pool: #"22222222222222222222222222222222222222222222222222222222",
    seed: OutputReference {
      transaction_id: #"3333333333333333333333333333333333333333333333333333333333333333",
      output_index: 0,
    },
    deposit: 2000000,
  }

const hash = #"44444444444444444444444444444444444444444444444444444444"

const delegation =
  DelegateBoth {
    stake_pool: fixture.pool,
    delegate_representative: AlwaysAbstain,
  }

const reg =
  RegisterAndDelegateCredential {
    credential: Script(hash),
    delegate: delegation,
    deposit: 2000000,
  }

const close = UnregisterCredential { credential: Script(hash), refund: Never }

fn opening() -> Transaction {
  Transaction {
    ..placeholder,
    fee: 300000,
    extra_signatories: [fixture.member],
    certificates: [reg],
    inputs: [
      Input {
        output_reference: fixture.seed,
        output: coin(fixture.member, 4000000),
      },
    ],
    outputs: [coin(fixture.member, 1700000)],
  }
}

test member_funds_once() {
  let tx = opening()
  expect [i] = tx.inputs
  and {
    certificates.publish(fixture, Void, reg, tx),
    !certificates.publish(
      fixture,
      Void,
      reg,
      Transaction { ..tx, extra_signatories: [hash] },
    ),
    !enroll(
      fixture,
      reg,
      Transaction { ..tx, inputs: [Input { ..i, output: coin(hash, 4000000) }] },
    ),
    !enroll(fixture, reg, Transaction { ..tx, inputs: [i, i] }),
    !enroll(fixture, reg, Transaction { ..tx, outputs: [coin(hash, 1700000)] }),
    !enroll(Funding { ..fixture, deposit: 1000000 }, reg, tx),
    !enroll(
      Funding {
        ..fixture,
        seed: OutputReference { ..fixture.seed, output_index: 1 },
      },
      reg,
      tx,
    ),
  }
}

test no_takeover_or_redelegation() {
  let tx = opening()
  let existing = DelegateCredential {
    credential: Script(hash),
    delegate: delegation,
  }
  let other = RegisterAndDelegateCredential {
    credential: Script(hash),
    deposit: 2000000,
    delegate: DelegateBoth {
      stake_pool: fixture.pool,
      delegate_representative: AlwaysNoConfidence,
    },
  }
  and {
    !enroll(Funding { ..fixture, pool: hash }, reg, tx),
    !enroll(fixture, other, Transaction { ..tx, certificates: [other] }),
    !certificates.publish(
      fixture,
      Void,
      existing,
      Transaction { ..tx, certificates: [existing] },
    ),
    !enroll(fixture, reg, Transaction { ..tx, certificates: [reg, existing] }),
  }
}

test accounting_does_not_authorize_closure() {
  let tx = Transaction {
    ..opening(),
    certificates: [close],
    inputs: [
      Input {
        output_reference: OutputReference { ..fixture.seed, output_index: 1 },
        output: coin(fixture.member, 4000000),
      },
    ],
    outputs: [coin(fixture.member, 2000000), coin(fixture.member, 3700000)],
  }
  expect [i] = tx.inputs
  and {
    refund_shape(fixture, hash, tx),
    !certificates.publish(fixture, Void, close, tx),
    !refund_shape(
      fixture,
      hash,
      Transaction { ..tx, certificates: [close, close] },
    ),
    !refund_shape(fixture, hash, Transaction { ..tx, inputs: [i, i] }),
    !refund_shape(
      fixture,
      hash,
      Transaction { ..tx, withdrawals: [Pair(Script(hash), 1)] },
    ),
    !refund_shape(
      fixture,
      hash,
      Transaction {
        ..tx,
        outputs: [coin(hash, 2000000), coin(fixture.member, 3700000)],
      },
    ),
    !refund_shape(
      fixture,
      hash,
      Transaction {
        ..tx,
        outputs: [coin(fixture.member, 1999999), coin(fixture.member, 3700001)],
      },
    ),
  }
}
