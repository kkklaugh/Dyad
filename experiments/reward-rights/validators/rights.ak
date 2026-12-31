use aiken/primitive/bytearray
use cardano/address.{Credential, Script, from_verification_key}
use cardano/assets.{from_lovelace}
use cardano/transaction.{NoDatum, Output, Transaction, placeholder}

// V1 experimental build constants. No live treasury or rate setter.
const rate = 300

const treasury = #"33333333333333333333333333333333333333333333333333333333"

pub type Terms {
  member: ByteArray,
  registry: ByteArray,
  offer: ByteArray,
  pool: ByteArray,
  merchant: ByteArray,
}

fn payout(key: ByteArray, amount: Int) -> Output {
  Output {
    address: from_verification_key(key),
    value: from_lovelace(amount),
    datum: NoDatum,
    reference_script: None,
  }
}

fn split(t: Terms, bps: Int, gross: Int, outputs: List<Output>) -> Bool {
  let cut = gross * bps / 10000
  let due = payout(t.merchant, gross - cut)
  let fees = payout(treasury, cut)
  and {
    bps >= 0,
    bps <= 500,
    gross > 0,
    t.merchant != treasury,
    t.member != t.merchant,
    t.member != treasury,
    bytearray.length(t.member) == 28,
    bytearray.length(t.merchant) == 28,
    bytearray.length(t.pool) == 28,
    bytearray.length(t.registry) == 60,
    bytearray.length(t.offer) == 16,
    if cut == 0 {
      outputs == [due]
    } else {
      outputs == [due, fees]
    },
  }
}

validator rights(t: Terms) {
  withdraw(_redeemer: Void, account: Credential, tx: Transaction) {
    expect Script(_) = account
    when tx.withdrawals is {
      [Pair(key, gross)] -> and {
          key == account,
          tx.certificates == [],
          tx.votes == [],
          tx.proposal_procedures == [],
          split(t, rate, gross, tx.outputs),
        }
      _ -> False
    }
  }

  else(_) {
    fail
  }
}

const sample =
  Terms {
    member: #"11111111111111111111111111111111111111111111111111111111",
    merchant: #"22222222222222222222222222222222222222222222222222222222",
    registry: #"444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444444",
    offer: #"55555555555555555555555555555555",
    pool: #"66666666666666666666666666666666666666666666666666666666",
  }

const account_key =
  Script(#"77777777777777777777777777777777777777777777777777777777")

fn settlement() -> Transaction {
  Transaction {
    ..placeholder,
    withdrawals: [Pair(account_key, 100000001)],
    outputs: [payout(sample.merchant, 97000001), payout(treasury, 3000000)],
  }
}

test ledger_amount_and_rounding() {
  let tx = settlement()
  and {
    rights.withdraw(sample, Void, account_key, tx),
    !rights.withdraw(
      sample,
      Void,
      account_key,
      Transaction { ..tx, withdrawals: [Pair(account_key, 100000000)] },
    ),
    !rights.withdraw(
      sample,
      Void,
      account_key,
      Transaction {
        ..tx,
        outputs: [payout(sample.merchant, 97000000), payout(treasury, 3000001)],
      },
    ),
  }
}

test version_bounds() {
  let capped = [payout(sample.merchant, 95000000), payout(treasury, 5000000)]
  and {
    split(sample, 0, 100000000, [payout(sample.merchant, 100000000)]),
    split(sample, 500, 100000000, capped),
    !split(
      sample,
      501,
      100000000,
      [payout(sample.merchant, 94990000), payout(treasury, 5010000)],
    ),
    !split(sample, -1, 100000000, capped),
  }
}

test dust_math_only() {
  and {
    !split(sample, 300, 0, []),
    split(sample, 300, 33, [payout(sample.merchant, 33)]),
    split(sample, 300, 34, [payout(sample.merchant, 33), payout(treasury, 1)]),
  }
}

test no_double_satisfaction() {
  let tx = settlement()
  let merchant = payout(sample.merchant, 97000001)
  let fee = payout(treasury, 3000000)
  and {
    !rights.withdraw(
      sample,
      Void,
      account_key,
      Transaction { ..tx, outputs: [merchant, fee, fee] },
    ),
    !rights.withdraw(
      sample,
      Void,
      account_key,
      Transaction { ..tx, outputs: [merchant, merchant] },
    ),
    !rights.withdraw(
      sample,
      Void,
      account_key,
      Transaction {
        ..tx,
        withdrawals: [
          Pair(account_key, 100000001),
          Pair(Script(sample.member), 100000001),
        ],
      },
    ),
    !rights.withdraw(sample, Void, Script(sample.member), tx),
    !rights.withdraw(
      Terms { ..sample, merchant: treasury },
      Void,
      account_key,
      Transaction { ..tx, outputs: [payout(treasury, 97000001), fee] },
    ),
  }
}
