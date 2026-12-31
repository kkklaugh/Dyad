#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
test -f ../off-chain/package-lock.json && test -f ../on-chain/aiken.lock || { echo 'Sibling source directories unavailable'; exit 1; }
mkdir -p .work/tools
archive=aiken-x86_64-unknown-linux-musl.tar.gz
curl -fLsS --retry 2 --max-time 90 "https://github.com/aiken-lang/aiken/releases/download/v1.1.24/$archive" -o ".work/tools/$archive"
echo "c378acccdaf9533f3375ea623c948d3dcb21f7e8c5ecbb741162c53653470b13  .work/tools/$archive" | sha256sum -c -
tar -xzf ".work/tools/$archive" -C .work/tools aiken-x86_64-unknown-linux-musl/aiken
export AIKEN="$PWD/.work/tools/aiken-x86_64-unknown-linux-musl/aiken"
bash bootstrap.sh
node checks/archive.mjs

node checks/hosted-sign-data.mjs

google-src/node_modules/.bin/esbuild .work/off-chain/scripts/registry-tx.mjs --bundle --platform=node --packages=external --format=esm --outfile=.work/off-chain/registry-tx.mjs
node checks/partner-api.mjs
node checks/protocol-api.mjs
node checks/registry-directory.mjs
node checks/merchant-protocol.mjs
google-src/node_modules/.bin/esbuild .work/off-chain/scripts/evergreen-chain.mjs --bundle --platform=node --packages=external --format=esm --outfile=.work/off-chain/evergreen-chain.mjs
node checks/subscription-protocol.mjs
node checks/registry-transactions.mjs
node checks/membership-evidence.mjs
node checks/evergreen-pay.mjs
node checks/native-handoff-parent.mjs
node checks/native-public-read-ledger.mjs
node checks/wallet-stake-directory.mjs

node checks/autopay-scope.mjs
node checks/autopay-keeper.mjs
node checks/autopay-health.mjs

node --experimental-transform-types checks/autopay-member-fee.mjs

node checks/v2-member-fee.mjs
node checks/autopay-funding.mjs

# Additional reviewed product source regressions (no external network).
node checks/v3-pay-wallet-ui.mjs
node checks/v3-pay-product-pending.mjs
node checks/v3-pay-wallet-actions.mjs
node --experimental-transform-types checks/pay-wallet-v3-recovery.mjs
node --experimental-transform-types checks/pay-wallet-v3.mjs
node checks/native-stp-release-journal.mjs
node checks/native-public-owner-wrapper.mjs
# Pair fixture is run against the separately built exact signer closure.
# DYAD_STP_SIGNER_SOURCE=<closure> node checks/native-stp-pair-owner-scope.mjs
