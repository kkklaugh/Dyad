// src/native/runtime.mjs
import pg from "pg";
import { getVercelOidcToken as getVercelOidcToken4 } from "@vercel/oidc";

// src/native/pins.mjs
var nativePin = Object.freeze({
  signer: "https://dyad-native-wallet-preprod.vercel.app",
  parent: "https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app",
  project: "prj_hmy6aB9OSEPxGFx52cJes1zDKoQp",
  dbHost: "aws-2-us-east-1.pooler.supabase.com",
  dbPort: 6543,
  dbCaSha256: "807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa",
  enabled: true
});
function signerStageAllowed(env, pin = nativePin) {
  return pin.enabled === true && env.VERCEL_PROJECT_ID === pin.project && env.VERCEL_ENV === "production" && env.DYAD_NATIVE_SIGNER_ORIGIN === pin.signer && env.DYAD_NATIVE_PARENT_ORIGIN === pin.parent && pin.signer !== pin.parent && env.DYAD_NATIVE_ENABLED === "1" && !!env.DYAD_NATIVE_DB_URL && !!env.DYAD_NATIVE_DB_CA && !!env.DYAD_NATIVE_GOOGLE_CLIENT_ID && !!env.DYAD_NATIVE_GOOGLE_CLIENT_SECRET && /^[a-f0-9]{64}$/.test(env.DYAD_NATIVE_TERMS_SHARED_SECRET ?? "");
}
var publicReadPin = Object.freeze({ ...nativePin, parent: "https://stake-to-perk-preprod.vercel.app" });

// src/native/db-config.mjs
import { X509Certificate } from "node:crypto";
function nativeDbConfig(env, pin) {
  if (!pin.dbHost || !pin.dbCaSha256 || !env.DYAD_NATIVE_DB_URL || !env.DYAD_NATIVE_DB_CA) throw Error("native-db-unconfigured");
  const u = new URL(env.DYAD_NATIVE_DB_URL);
  const expectedUser = "dyad_native_login.bcfukecxfpnwqxndzrna";
  const cert = new X509Certificate(env.DYAD_NATIVE_DB_CA);
  const fp = cert.fingerprint256.replaceAll(":", "").toLowerCase();
  if (!["postgres:", "postgresql:"].includes(u.protocol) || u.hostname !== pin.dbHost || u.port !== String(pin.dbPort) || u.pathname !== "/postgres" || u.search || u.hash || decodeURIComponent(u.username) !== expectedUser || !u.password || fp !== pin.dbCaSha256 || !cert.ca || env.DYAD_NATIVE_DB_CA.trim() !== cert.toString().trim()) throw Error("native-db-unreviewed");
  return {
    host: pin.dbHost,
    port: pin.dbPort,
    user: expectedUser,
    password: decodeURIComponent(u.password),
    database: "postgres",
    ssl: { ca: cert.toString(), rejectUnauthorized: true, servername: pin.dbHost },
    max: 2,
    allowExitOnIdle: true,
    connectionTimeoutMillis: 1e4,
    idleTimeoutMillis: 1e4,
    statement_timeout: 1e4
  };
}
function scopedPool(pool3) {
  async function connect() {
    const c = await pool3.connect();
    try {
      const r = await c.query("select current_user as current, session_user as session, current_database() as db, r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,pg_has_role(current_user,'dyad_native_runtime','MEMBER') as member from pg_roles r where r.rolname=current_user");
      const x = r.rows[0];
      if (r.rows.length !== 1 || x.current !== "dyad_native_login" || x.session !== "dyad_native_login" || x.db !== "postgres" || x.rolsuper || x.rolbypassrls || x.rolcreaterole || x.rolcreatedb || x.member !== true) throw Error("wrong-db-runtime-role");
      return c;
    } catch (e) {
      c.release(true);
      throw e;
    }
  }
  return { connect, async query(q, args) {
    const c = await connect();
    try {
      return await c.query(q, args);
    } finally {
      c.release();
    }
  } };
}

// src/native/v3-pay-product-runtime.mjs
import { createHmac as createHmac4, createHash as createHash6, createPrivateKey as createPrivateKey2, createPublicKey as createPublicKey7 } from "node:crypto";

// ../core/scripts/native-owner-terminal.mjs
var base = "https://preprod.koios.rest/api/v1/";
var hash = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var int = (x) => Number.isSafeInteger(x) && x >= 0;
var ref = (x) => typeof x === "string" && /^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,4})$/.test(x) && Number(x.split("#")[1]) <= 65535;
var need = (x) => {
  if (!x) throw Error("native-terminal-unknown");
};
var unique = (xs, max, check9) => Array.isArray(xs) && xs.length <= max && xs.every(check9) && new Set(xs).size === xs.length;
function validNativeInputScope(x) {
  return !!x && unique(x.normalRefs, 32, ref) && x.normalRefs.length >= 1 && unique(x.collateralRefs, 32, ref) && x.normalRefs.length + x.collateralRefs.length <= 32 && (/* @__PURE__ */ new Set([...x.normalRefs, ...x.collateralRefs])).size === x.normalRefs.length + x.collateralRefs.length && (x.validFromSlot === null || int(x.validFromSlot)) && int(x.expiresAtSlot) && (x.validFromSlot === null || x.validFromSlot < x.expiresAtSlot);
}
var exactRefs = (rows, expected2) => Array.isArray(rows) && rows.length === expected2.length && rows.every((x) => hash(x?.tx_hash) && int(x.tx_index) && x.tx_index <= 65535) && new Set(rows.map((x) => x.tx_hash + "#" + x.tx_index)).size === expected2.length && rows.every((x) => expected2.includes(x.tx_hash + "#" + x.tx_index));
var empty = (x) => Array.isArray(x) && x.length === 0;
function applied(x) {
  return x && (!Object.hasOwn(x, "valid_contract") || x.valid_contract === true) && Array.isArray(x.plutus_contracts) && Array.isArray(x.collateral_inputs) && Object.hasOwn(x, "collateral_output") && empty(x.native_scripts) && (empty(x.plutus_contracts) ? empty(x.collateral_inputs) && x.collateral_output === null : x.plutus_contracts.every((s) => s?.valid_contract === true) && x.collateral_inputs.length > 0);
}
function failed(x) {
  return x && (!Object.hasOwn(x, "valid_contract") || x.valid_contract === false) && Array.isArray(x.plutus_contracts) && x.plutus_contracts.length > 0 && x.plutus_contracts.every((s) => typeof s?.valid_contract === "boolean") && x.plutus_contracts.some((s) => s.valid_contract === false) && Array.isArray(x.collateral_inputs) && x.collateral_inputs.length > 0 && Object.hasOwn(x, "collateral_output") && empty(x.native_scripts);
}
async function boundedRows(res, max) {
  need(res.ok && /^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? ""));
  const reader = res.body?.getReader();
  need(reader);
  const chunks = [];
  let size = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2097152) {
        await reader.cancel();
        throw Error("native-terminal-unknown");
      }
      chunks.push(value);
    }
    const rows = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size)));
    need(Array.isArray(rows) && rows.length <= max);
    return rows;
  } finally {
    reader.releaseLock();
  }
}
function createNativeOwnerTerminal({ fetcher = fetch, now = Date.now } = {}) {
  let genesisPromise = null;
  async function query(path, body3, max) {
    need(["genesis", "tip", "tx_info", "utxo_info"].includes(path));
    const res = await fetcher(base + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(8e3), headers: { accept: "application/json", ...body3 ? { "content-type": "application/json" } : {} }, ...body3 ? { body: JSON.stringify(body3) } : {} });
    return boundedRows(res, max);
  }
  async function readGenesis() {
    if (!genesisPromise) genesisPromise = query("genesis", null, 1).then((g) => {
      need(g.length === 1 && String(g[0].networkmagic) === "1" && g[0].networkid === "Testnet" && Number(g[0].systemstart) === 1654041600);
      return g;
    }).catch((e) => {
      genesisPromise = null;
      throw e;
    });
    return genesisPromise;
  }
  async function tip() {
    const rows = await query("tip", null, 1), x = rows[0];
    need(rows.length === 1 && int(x.block_no) && int(x.abs_slot) && int(x.block_time) && now() / 1e3 - x.block_time >= -10 && now() / 1e3 - x.block_time <= 120);
    return { height: x.block_no, slot: x.abs_slot };
  }
  const txInfo = (ids2) => query("tx_info", { _tx_hashes: ids2, _inputs: true, _assets: true, _scripts: true, _metadata: true, _withdrawals: true, _certs: true, _governance: true }, ids2.length);
  const confirmed = (x, head, id4) => x?.tx_hash === id4 && int(x.block_height) && head.height - x.block_height >= 6 && int(x.absolute_slot) && x.absolute_slot <= head.slot;
  async function unspent(refs, wanted) {
    if (!refs.length) return true;
    const rows = await query("utxo_info", { _utxo_refs: refs, _extended: false }, refs.length);
    return exactRefs(rows, refs) && rows.every((x) => x.is_spent === wanted);
  }
  function inclusion(x, head, row) {
    if (!confirmed(x, head, row.txHash) || x.absolute_slot >= row.expiresAtSlot || row.validFromSlot !== null && x.absolute_slot < row.validFromSlot || !exactRefs(x.collateral_inputs, row.collateralRefs)) return null;
    if (applied(x) && exactRefs(x.inputs, row.normalRefs)) return "confirmed";
    if (failed(x) && (empty(x.inputs) || exactRefs(x.inputs, row.normalRefs)) && row.collateralRefs.length) return "confirmed-invalid";
    return null;
  }
  async function sourceExistence(refs, head) {
    const ids2 = [...new Set(refs.map((x) => x.split("#")[0]))];
    for (let i = 0; i < ids2.length; i += 16) {
      const batch = ids2.slice(i, i + 16), rows = await txInfo(batch);
      need(rows.length === batch.length && new Set(rows.map((x) => x.tx_hash)).size === batch.length);
      for (const id4 of batch) {
        const x = rows.find((y) => y.tx_hash === id4);
        need(confirmed(x, head, id4));
        let outputs;
        if (applied(x) && Array.isArray(x.outputs)) outputs = x.outputs;
        else if (failed(x) && x.collateral_output && typeof x.collateral_output === "object" && !Array.isArray(x.collateral_output)) outputs = [x.collateral_output];
        else throw Error("native-terminal-unknown");
        for (const r of refs.filter((y) => y.startsWith(id4 + "#"))) {
          const index2 = Number(r.split("#")[1]), matches = outputs.filter((o) => o.tx_index === index2);
          need(matches.length === 1 && /^addr_test1/.test(matches[0].payment_addr?.bech32 ?? ""));
        }
      }
    }
  }
  return async (row) => {
    try {
      need(hash(row?.txHash) && validNativeInputScope(row));
      await readGenesis();
      const head = await tip(), first5 = await txInfo([row.txHash]);
      need(first5.length <= 1);
      if (first5.length) {
        const state2 = inclusion(first5[0], head, row);
        if (!state2) return null;
        if (state2 === "confirmed") return { state: state2, txHash: row.txHash, verified: true, observedAtSlot: head.slot, block: first5[0].block_height, confirmedDepth: head.height - first5[0].block_height, collateralSpent: false };
        need(await unspent(row.collateralRefs, true));
        const fresh2 = await tip();
        need(fresh2.height >= head.height && fresh2.slot >= head.slot);
        const second = await txInfo([row.txHash]);
        need(second.length === 1 && inclusion(second[0], fresh2, row) === state2 && second[0].block_height === first5[0].block_height && second[0].absolute_slot === first5[0].absolute_slot);
        need(await unspent(row.collateralRefs, true));
        return { state: state2, txHash: row.txHash, verified: true, observedAtSlot: fresh2.slot, block: second[0].block_height, confirmedDepth: fresh2.height - second[0].block_height, collateralSpent: true };
      }
      if (head.slot <= row.expiresAtSlot + 120) return null;
      const refs = [...row.normalRefs, ...row.collateralRefs];
      await sourceExistence(refs, head);
      need(await unspent(refs, false));
      const fresh = await tip();
      need(fresh.height >= head.height && fresh.slot >= head.slot && fresh.slot > row.expiresAtSlot + 120);
      const again = await txInfo([row.txHash]);
      need(again.length === 0 && await unspent(refs, false));
      return { state: "expired-unconfirmed", txHash: row.txHash, verified: true, observedAtSlot: fresh.slot, block: null, confirmedDepth: null, collateralSpent: false };
    } catch {
      return null;
    }
  };
}

// ../extras/v2.pay-product-transport.mjs
var productParent = "https://stake-to-perk-preprod.vercel.app";
var productSigner = "https://dyad-native-wallet-preprod.vercel.app";
var productPath = "/api/v2/evergreen/native-pay-product";
var productAudience = productParent + productPath;
var productHeader = "x-dyad-native-pay-product-oidc";
var productTransportVersion = "dyad-native-pay-product-s2s-v1";
var productPhases = Object.freeze(["quote", "ticket", "challenge", "reserve", "attempt", "attempt-check", "status", "stp-quote", "stp-ticket", "stp-challenge", "stp-reserve", "stp-attempt", "stp-attempt-check", "stp-status"]);
var productIdentityKeys = Object.freeze(["owner", "credentialId", "verificationVersion", "sessionBinding", "release"]);
var need2 = (x) => {
  if (!x) throw Error("native-pay-product-wire-denied");
};
var bytes = (x) => new TextEncoder().encode(productCanonical(x));
function productCanonical(x, depth = 0) {
  need2(depth < 24);
  if (x === null || typeof x === "string" || typeof x === "boolean" || Number.isSafeInteger(x)) return JSON.stringify(x);
  if (Array.isArray(x)) return "[" + x.map((v) => productCanonical(v, depth + 1)).join(",") + "]";
  need2(x && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype);
  return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + productCanonical(x[k], depth + 1)).join(",") + "}";
}
var productSignerSignatureBytes = (phase3, issuedAt, payload) => bytes(["dyad-native-pay-product-signer-v1", phase3, issuedAt, payload]);
var productRequestMacBytes = ({ version: version2, phase: phase3, issuedAt, payload }) => bytes([version2, phase3, issuedAt, payload]);
var productResponseMacBytes = ({ version: version2, phase: phase3, issuedAt, requestMac, result }) => bytes([version2, phase3, issuedAt, requestMac, result]);
var productConsentBytes = ({ scopeDigest, displayDigest, challengeDigest }) => bytes(["dyad-native-pay-product-consent-v1", "preprod", productParent, productSigner, scopeDigest, displayDigest, challengeDigest]);

// ../extras/v2.pay-receipt-wire.mjs
var nativePayProductVersion = "dyad-native-pay-product-v1";
var SCHEME = "dyad-pay-wallet-v3";
var supported = /* @__PURE__ */ new Set(["open", "mandate", "cancel", "close"]);
var recovery = /* @__PURE__ */ new Set(["cancel", "close"]);
var states = /* @__PURE__ */ new Set(["pending", "submitted", "declined"]);
var observedStates = /* @__PURE__ */ new Set(["unknown", "pending", "confirmed", "confirmed-invalid", "expired-unconfirmed", "absent-never-reserved"]);
var productHash = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var productOwner = (x) => typeof x === "string" && /^00[a-f0-9]{112}$/.test(x);
var productAction = (x) => supported.has(x);
var permitsProductMode = (mode, action) => productAction(action) && (mode === "active" || mode === "recovery" && recovery.has(action));
var coin = (x) => typeof x === "string" && /^(0|[1-9][0-9]{0,15})$/.test(x);
var positive = (x) => coin(x) && x !== "0";
var shopId = (x) => typeof x === "string" && /^[a-f0-9]{32}$/.test(x);
var policyId = (x) => typeof x === "string" && /^[a-f0-9]{56}$/.test(x);
var cbor = (x) => typeof x === "string" && x.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(x);
var slot = (x) => Number.isSafeInteger(x) && x > 0;
var ticket = (x) => typeof x === "string" && x.length >= 16 && x.length <= 206e3;
var productExact = (x, keys) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
function productCapability(x) {
  return productExact(x, ["version", "release", "mode"]) && x.version === nativePayProductVersion && productHash(x.release) && ["active", "recovery"].includes(x.mode);
}
function payProductIntent(x) {
  if (!productAction(x?.action)) return false;
  switch (x.action) {
    case "open":
      return productExact(x, ["action", "lovelace"]) && positive(x.lovelace);
    case "mandate":
      return productExact(x, ["action", "walletId", "shop", "tier", "lovelace", "recipientAddress"]) && productHash(x.walletId) && shopId(x.shop) && ["sPlus", "sPro", "sUltra"].includes(x.tier) && positive(x.lovelace) && productOwner(x.recipientAddress);
    case "cancel":
      return productExact(x, ["action", "walletId", "shop", "nonce"]) && productHash(x.walletId) && shopId(x.shop) && coin(x.nonce);
    case "close":
      return productExact(x, ["action", "walletId"]) && productHash(x.walletId);
  }
}
function payProductBinding(x) {
  return productExact(x, ["version", "release", "owner", "nonce", "catalogTermsDigest"]) && x.version === nativePayProductVersion && productHash(x.release) && productOwner(x.owner) && productHash(x.nonce) && productHash(x.catalogTermsDigest);
}
var quoteFields = ["action", "network", "scheme", "policy", "walletId", "txHash", "validFromSlot", "expiresAtSlot", "unsignedCbor", "ticket", "nativeProduct", "feeLovelace", "collateralInputLovelace", "collateralAtRiskLovelace", "collateralReturnLovelace", "balanceBeforeLovelace", "balanceAfterLovelace", "minimumStateLovelace", "spendableLovelace", "collateralReturnAddress", "sourceVaultRef", "priorDatumCbor"];
function payProductQuote(q, intent, capability, owner4) {
  if (!q || !payProductIntent(intent) || !productCapability(capability) || !permitsProductMode(capability.mode, intent.action)) return false;
  const fields7 = [...quoteFields, ...intent.action === "open" ? ["recoveryReceipt"] : ["mandate", "cancel"].includes(intent.action) ? ["shop", "tier", "lovelace", "nonce", "nextDue", "recipientAddress"] : ["refundLovelace"]];
  return productExact(q, fields7) && payProductBinding(q.nativeProduct) && q.nativeProduct.owner === owner4 && q.nativeProduct.release === capability.release && q.network === "preprod" && q.scheme === SCHEME && policyId(q.policy) && q.action === intent.action && productHash(q.walletId) && (!intent.walletId || q.walletId === intent.walletId) && productHash(q.txHash) && typeof q.collateralReturnAddress === "string" && q.collateralReturnAddress.length <= 120 && (intent.action === "open" ? q.sourceVaultRef === null && q.priorDatumCbor === null : productExact(q.sourceVaultRef, ["txHash", "outputIndex"]) && productHash(q.sourceVaultRef.txHash) && Number.isSafeInteger(q.sourceVaultRef.outputIndex) && q.sourceVaultRef.outputIndex >= 0 && cbor(q.priorDatumCbor)) && (intent.action !== "close" || coin(q.refundLovelace)) && (!["mandate", "cancel"].includes(intent.action) || coin(q.nonce) && positive(q.lovelace) && Number.isSafeInteger(q.nextDue) && q.nextDue > 0 && typeof q.recipientAddress === "string" && q.recipientAddress.length <= 120) && slot(q.validFromSlot) && slot(q.expiresAtSlot) && q.expiresAtSlot - q.validFromSlot === 120 && cbor(q.unsignedCbor) && ticket(q.ticket) && ["feeLovelace", "collateralInputLovelace", "collateralAtRiskLovelace", "collateralReturnLovelace", "balanceBeforeLovelace", "balanceAfterLovelace", "minimumStateLovelace", "spendableLovelace"].every((k) => coin(q[k])) && (intent.action !== "open" || productExact(q.recoveryReceipt, ["version", "network", "scheme", "policy", "scriptAddress", "keeperPayment", "walletId", "openTxHash"]) && q.recoveryReceipt.version === 1 && q.recoveryReceipt.network === "preprod" && q.recoveryReceipt.scheme === SCHEME && q.recoveryReceipt.policy === q.policy && typeof q.recoveryReceipt.scriptAddress === "string" && policyId(q.recoveryReceipt.keeperPayment) && q.recoveryReceipt.walletId === q.walletId && q.recoveryReceipt.openTxHash === q.txHash) && (intent.action !== "mandate" || q.shop === intent.shop && q.tier === intent.tier && q.lovelace === intent.lovelace) && (intent.action !== "cancel" || q.shop === intent.shop && q.nonce === intent.nonce);
}
function payProductEnvelope(x, capability, owner4) {
  if (!productCapability(capability) || !productExact(x, ["kind", "quote", "terms", "intent", "state"]) || x.kind !== "pay-wallet-v3" || !payProductIntent(x.intent)) return false;
  const { quote: q, terms: t, intent: i } = x;
  return !!t && !!x.state && payProductQuote(q, i, capability, owner4) && q.policy === t.policy && t.nativePayProductVersion === capability.version && t.nativePayProductRelease === capability.release && t.nativePayProductMode === capability.mode;
}
function payProductStatusQuery(x) {
  return productExact(x, ["kind", "action", "txHash", "expiresAtSlot"]) && x.kind === "pay-wallet-v3" && productAction(x.action) && productHash(x.txHash) && slot(x.expiresAtSlot);
}
function payProductReceipt(x, query, observed = false) {
  return productExact(x, ["kind", "action", "txHash", "status"]) && x.kind === query.kind && x.action === query.action && x.txHash === query.txHash && (observed ? observedStates : states).has(x.status);
}

// src/native/v3-pay-product-server.mjs
import { Serialization as Serialization4 } from "@cardano-sdk/core";

// ../core/scripts/autopay-assemble-guard.mjs
import { Serialization } from "@cardano-sdk/core";
function assertAssembledPreview(unsigned, signed, hash16) {
  const hex14 = (bytes7) => Array.from(bytes7, (x) => x.toString(16).padStart(2, "0")).join("");
  const strict = (cbor6) => {
    if (typeof cbor6 !== "string" || cbor6.length > 4e6 || cbor6.length % 2 || !/^[\da-f]+$/i.test(cbor6)) throw Error("Invalid transaction CBOR");
    const reader = new Serialization.CborReader(cbor6);
    reader.readStartArray();
    const parts3 = [];
    while (reader.peekState() !== Serialization.CborReaderState.EndArray) {
      if (parts3.length >= 4) throw Error("Unexpected transaction encoding");
      parts3.push(hex14(reader.readEncodedValue()));
    }
    reader.readEndArray();
    if (parts3.length !== 4 || reader.getBytesRemaining() !== 0) throw Error("Unexpected transaction encoding");
    return parts3;
  };
  const witnesses = (cbor6) => {
    const reader = new Serialization.CborReader(cbor6), map = /* @__PURE__ */ new Map();
    reader.readStartMap();
    while (reader.peekState() !== Serialization.CborReaderState.EndMap) {
      const key = reader.readUInt();
      if (map.has(key) || key > 7n) throw Error("Invalid transaction witness map");
      map.set(key, hex14(reader.readEncodedValue()));
    }
    reader.readEndMap();
    if (reader.getBytesRemaining() !== 0) throw Error("Unexpected witness encoding");
    return map;
  };
  const original = strict(unsigned), assembled = strict(signed);
  if (Serialization.Transaction.fromCbor(unsigned).getId() !== hash16 || Serialization.Transaction.fromCbor(signed).getId() !== hash16 || original[0] !== assembled[0] || original[2] !== assembled[2] || original[3] !== assembled[3] || original[2] !== "f5")
    throw Error("Assembled transaction differs from preview");
  const before = witnesses(original[1]), after = witnesses(assembled[1]);
  if (!after.has(0n) || !Serialization.Transaction.fromCbor(signed).witnessSet().vkeys()?.size())
    throw Error("Missing assembled key witnesses");
  for (const key of /* @__PURE__ */ new Set([...before.keys(), ...after.keys()])) {
    if (key === 0n) continue;
    if (before.get(key) !== after.get(key)) throw Error("Assembled script witnesses differ from preview");
  }
  return signed;
}
function assertAutopayQuoteRisk(quote, payerAddress2, utxos) {
  const amount8 = (v) => {
    if (typeof v !== "string" || !/^\d+$/.test(v)) throw Error("Invalid risk amount");
    return BigInt(v);
  };
  const tx = Serialization.Transaction.fromCbor(quote.unsignedCbor), body3 = tx.body();
  const fee = amount8(quote.feeLovelace), risk = amount8(quote.collateralAtRiskLovelace), input = amount8(quote.collateralInputLovelace), returned = amount8(quote.collateralReturnLovelace);
  if (tx.getId() !== quote.txHash || body3.fee() !== fee || fee <= 0n || fee > 1000000n || body3.totalCollateral() !== risk || risk <= 0n || risk > 2000000n || input < 5000000n || input - risk !== returned || body3.networkId() !== void 0 && body3.networkId() !== 0) throw Error("Fee or collateral budget mismatch");
  const collateral = body3.collateral()?.values(), ret = body3.collateralReturn();
  if (!collateral || collateral.length !== 1 || !ret || ret.toCore().address !== payerAddress2 || ret.toCore().address !== quote.collateralReturnAddress || ret.amount().coin() !== returned || ret.amount().multiasset()?.size || ret.datum() || ret.scriptRef())
    throw Error("Collateral return mismatch");
  const ref8 = (i) => i.transactionId() + "#" + i.index().toString(), key = ref8(collateral[0]);
  if (body3.inputs().values().some((i) => ref8(i) === key)) throw Error("Collateral must be separate");
  const matching = utxos.map((raw2) => Serialization.TransactionUnspentOutput.fromCbor(raw2)).filter((u) => ref8(u.input()) === key);
  if (matching.length !== 1 || matching[0].output().toCore().address !== payerAddress2 || matching[0].output().amount().coin() !== input || matching[0].output().amount().multiasset()?.size || matching[0].output().datum() || matching[0].output().scriptRef())
    throw Error("Collateral must be an owned pure tADA output");
  return true;
}

// ../core/scripts/merge-witness.mjs
import { Serialization as Serialization2 } from "@cardano-sdk/core";
function mergeWitness(unsigned, witness, hash16) {
  const transaction = Serialization2.Transaction.fromCbor(unsigned);
  if (transaction.getId() !== hash16) throw Error("Preview hash mismatch");
  const keys = Serialization2.TransactionWitnessSet.fromCbor(witness).vkeys(), existing = transaction.witnessSet();
  if (!keys?.size() || existing.vkeys()?.size()) throw Error("Unexpected wallet witness set");
  existing.setVkeys(keys);
  transaction.setWitnessSet(existing);
  if (transaction.getId() !== hash16) throw Error("Transaction body changed");
  return transaction.toCbor();
}

// src/native/v3-pay-product-receipt.mjs
var need3 = (x) => {
  if (!x) throw Error("native-pay-product-denied");
};
var encoder = new TextEncoder();
var productDigest = async (x) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(x))), (b) => b.toString(16).padStart(2, "0")).join("");
function productCanonical2(x, depth = 0) {
  need3(depth < 24);
  if (x === null || typeof x === "string" || typeof x === "boolean" || Number.isSafeInteger(x)) return JSON.stringify(x);
  if (Array.isArray(x)) return "[" + x.map((v) => productCanonical2(v, depth + 1)).join(",") + "]";
  need3(x && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype);
  return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + productCanonical2(x[k], depth + 1)).join(",") + "}";
}

// src/wallet-proof.mjs
import { createPublicKey, timingSafeEqual, verify } from "node:crypto";
import cbor2 from "cbor";
import { blake2b } from "@noble/hashes/blake2b";
function paymentCredential(address) {
  if (typeof address !== "string" || !/^(?:(?:00|20)[0-9a-f]{112}|60[0-9a-f]{56})$/.test(address)) {
    throw new Error("unsupported-testnet-payment-address");
  }
  return address.slice(2, 58);
}
function decode(input) {
  const items = cbor2.decodeAllSync(input, { preferMap: true, preventDuplicateKeys: true, max_depth: 8 });
  if (items.length !== 1) throw new Error("invalid-cbor");
  return items[0];
}
function hex(input, max) {
  if (typeof input !== "string" || input.length > max * 2 || !/^(?:[a-f0-9]{2})+$/i.test(input)) throw new Error("invalid-hex");
  return Buffer.from(input, "hex");
}
function equal(a, b) {
  return Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.length === b.length && timingSafeEqual(a, b);
}
function matchOptionalKid(a, b) {
  return a === void 0 ? b === void 0 : equal(a, b);
}
function verifyWalletProof(proof2, address, message2) {
  try {
    const payment = paymentCredential(address);
    let sign1 = decode(hex(proof2.signature, 4096));
    if (sign1 instanceof cbor2.Tagged && sign1.tag === 18) sign1 = sign1.value;
    const key = decode(hex(proof2.key, 1024));
    if (!Array.isArray(sign1) || sign1.length !== 4 || !(key instanceof Map)) return false;
    const [header, unprotected, payload, signature2] = sign1;
    if (!Buffer.isBuffer(header) || !(unprotected instanceof Map) || !equal(payload, message2) || !Buffer.isBuffer(signature2) || signature2.length !== 64) return false;
    const protectedMap = decode(header);
    if (!(protectedMap instanceof Map) || protectedMap.get(1) !== -8 || !equal(protectedMap.get("address"), Buffer.from(address, "hex")) || !matchOptionalKid(protectedMap.get(4), key.get(2))) return false;
    if ([1, 2, 4, "address", "hashed"].some((k) => k !== "hashed" && unprotected.has(k)) || protectedMap.has(2) || protectedMap.has("hashed") || unprotected.has("hashed") && unprotected.get("hashed") !== false) return false;
    if (key.has(-4) || key.get(1) !== 1 || key.get(3) !== -8 || key.get(-1) !== 6) return false;
    const raw2 = key.get(-2);
    if (!Buffer.isBuffer(raw2) || raw2.length !== 32 || !equal(Buffer.from(blake2b(raw2, { dkLen: 28 })), Buffer.from(payment, "hex"))) return false;
    const publicKey = createPublicKey({ format: "der", type: "spki", key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw2]) });
    return verify(null, cbor2.encode(["Signature1", header, Buffer.alloc(0), message2]), publicKey, signature2);
  } catch {
    return false;
  }
}

// src/native/journal-guard.mjs
import { Serialization as Serialization3 } from "@cardano-sdk/core";
import { createPublicKey as createPublicKey2, verify as verify2 } from "node:crypto";
import { blake2b as blake2b2 } from "@noble/hashes/blake2b";
var hex2 = (x, n) => typeof x === "string" && new RegExp("^[a-f0-9]{" + n + "}$").test(x);
function validateSignedJournal(record) {
  try {
    const { address, hash: hash16, unsigned, witness } = record;
    if (!/^00[0-9a-f]{112}$/.test(address) || !hex2(hash16, 64)) return false;
    const tx = Serialization3.Transaction.fromCbor(unsigned);
    if (tx.getId() !== hash16 || !Number.isSafeInteger(tx.body().ttl()) || tx.body().ttl() <= 0 || tx.isValid() !== true || tx.body().networkId() !== void 0 && tx.body().networkId() !== 0 || tx.witnessSet().vkeys()?.size() || !tx.body().outputs().every((x) => x.address().getNetworkId() === 0)) return false;
    const witnessSet = Serialization3.TransactionWitnessSet.fromCbor(witness);
    const core = witnessSet.toCore(), sigs = core.signatures;
    if (!sigs || sigs.size < 1 || sigs.size > 2 || Object.entries(core).some(([k, v]) => k !== "signatures" && v !== void 0 && v !== null && (!Array.isArray(v) || v.length !== 0))) return false;
    let hasPayment = false;
    for (const [pub, sig] of sigs) {
      if (!hex2(pub, 64) || !hex2(sig, 128)) return false;
      const raw2 = Buffer.from(pub, "hex"), h = Buffer.from(blake2b2(raw2, { dkLen: 28 })).toString("hex");
      if (h === address.slice(2, 58)) hasPayment = true;
      else if (h !== address.slice(58)) return false;
      const key = createPublicKey2({ format: "der", type: "spki", key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw2]) });
      if (!verify2(null, Buffer.from(hash16, "hex"), key, Buffer.from(sig, "hex"))) return false;
    }
    return hasPayment;
  } catch {
    return false;
  }
}

// src/native/v3-pay-product-server.mjs
var need4 = (x) => {
  if (!x) throw Error("native-pay-server-denied");
};
var proofKeys = ["reservationId", "consentDigest", "witnessDigest", "signedDigest"];
var identityKeys = ["owner", "credentialId", "verificationVersion"];
var scopeKeys = [...identityKeys, "sessionBinding", "network", "release", "nonce", "catalogTermsDigest", "policy", "walletId", "kind", "action", "txHash", "expiresAtSlot", "quoteDigest", "intentDigest", "envelopeDigest", "ticketDigest"];
var sealedKeys = scopeKeys.filter((k) => !["envelopeDigest", "ticketDigest"].includes(k));
var fields = (x, keys) => Object.fromEntries(keys.map((k) => [k, x[k]]));
var exactDigest = async (x) => productDigest(productCanonical2(x));
var same = (a, b) => productCanonical2(a) === productCanonical2(b);
var phase = (x, name, extra = {}) => ({ phase: name, scopeDigest: x.scopeDigest, ...extra });
function createV3PayProductServer({ session, recoverySession, tickets, ledger, journal, parent, provider, clock = Date.now } = {}) {
  if (typeof session !== "function" || typeof recoverySession !== "function" || typeof tickets?.verify !== "function" || typeof ledger?.verify !== "function" || typeof ledger?.terminal !== "function" || !["begin", "read", "transition", "settle"].every((k) => typeof journal?.[k] === "function") || !["quote", "challenge", "reserve", "attempt", "attemptCheck", "status"].every((k) => typeof parent?.[k] === "function") || typeof provider?.submitExact !== "function") return null;
  async function current(x, { signal, reading = false } = {}) {
    need4(productExact(x, identityKeys) && productOwner(x.owner));
    signal?.throwIfAborted();
    const s = await (reading ? recoverySession : session)(x, { signal });
    signal?.throwIfAborted();
    need4(s?.owner === x.owner && s.credentialId === x.credentialId && s.verificationVersion === x.verificationVersion && s.network === "preprod" && s.stageProductOnly === true && s.passkeyVerified === true && (reading || s.recoveryReady === true) && typeof s.sessionId === "string" && s.sessionId.length > 0 && productHash(s.sessionBinding) && productCapability(s.capability));
    return fields(s, [...identityKeys, "network", "sessionId", "sessionBinding", "capability"]);
  }
  async function authorized(x, signal) {
    const s = x.scope;
    need4(productExact(s, scopeKeys) && payProductStatusQuery(fields(s, ["kind", "action", "txHash", "expiresAtSlot"])) && s.network === "preprod" && ["nonce", "release", "sessionBinding", "envelopeDigest", "quoteDigest", "intentDigest", "catalogTermsDigest", "ticketDigest", "walletId"].every((k) => productHash(s[k])) && await exactDigest(s) === x.scopeDigest);
    const live2 = await current(fields(s, identityKeys), { signal });
    need4(live2.capability.release === s.release && live2.sessionBinding === s.sessionBinding && permitsProductMode(live2.capability.mode, s.action));
    return live2;
  }
  async function fresh(x, row, signal) {
    const live2 = await authorized(x, signal), e = row.envelope;
    need4(payProductEnvelope(e, live2.capability, x.scope.owner) && await exactDigest(e) === x.scope.envelopeDigest);
    const q = e.quote, p = q.nativeProduct, { ticket: ticket3, ...unsignedQuote } = q;
    need4(await exactDigest(unsignedQuote) === x.scope.quoteDigest && await exactDigest(e.intent) === x.scope.intentDigest);
    need4(q.txHash === x.scope.txHash && q.expiresAtSlot === x.scope.expiresAtSlot && q.action === x.scope.action && q.walletId === x.scope.walletId && q.policy === x.scope.policy && p.nonce === x.scope.nonce && p.catalogTermsDigest === x.scope.catalogTermsDigest && await productDigest(ticket3) === x.scope.ticketDigest);
    const claims = await tickets.verify(ticket3, { signal });
    need4(claims && Number.isSafeInteger(claims.expiresAt) && clock() < claims.expiresAt && same(claims.scope, fields(x.scope, sealedKeys)));
    const proof2 = await ledger.verify({ scope: x.scope, envelope: e }, { signal });
    need4(proof2?.network === "preprod" && proof2.txHash === x.scope.txHash && proof2.catalogTermsDigest === x.scope.catalogTermsDigest && proof2.validFromSlot === q.validFromSlot && proof2.expiresAtSlot === q.expiresAtSlot && Number.isSafeInteger(proof2.slot) && proof2.slot >= q.validFromSlot && proof2.slot + 50 < q.expiresAtSlot && proof2.exact === true);
    await authorized(x, signal);
    const displayDigest = row.displayDigest ?? x.displayDigest;
    if (displayDigest) need4(productHash(displayDigest) && await exactDigest(proof2.display) === displayDigest);
    return row;
  }
  async function read(x, expected2, signal) {
    need4(proofKeys.every((k) => productHash(x[k])));
    await authorized(x, signal);
    const row = await journal.read(x.scopeDigest);
    need4(row?.phase === expected2 && row.scopeDigest === x.scopeDigest && same(row.scope, x.scope) && row.reservationId === x.reservationId && row.consentDigest === x.consentDigest);
    if (expected2 !== "pre-witness") need4(row.witnessDigest === x.witnessDigest && row.signedDigest === x.signedDigest && row.journalDigest === x.journalDigest);
    return row;
  }
  async function signedExact(x, row) {
    const q = row.envelope.quote;
    need4(typeof x.signed === "string" && typeof x.witness === "string" && x.signed.length <= 9e4 && x.witness.length <= 512);
    const signatures = Serialization4.TransactionWitnessSet.fromCbor(x.witness).toCore().signatures;
    need4(signatures.size === 1 && validateSignedJournal({ address: x.scope.owner, hash: x.scope.txHash, unsigned: q.unsignedCbor, witness: x.witness }));
    need4(await productDigest(x.signed) === x.signedDigest && await productDigest(x.witness) === x.witnessDigest && mergeWitness(q.unsignedCbor, x.witness, x.scope.txHash) === x.signed);
    assertAssembledPreview(q.unsignedCbor, x.signed, x.scope.txHash);
  }
  return Object.freeze({
    current,
    async quote(x, { signal } = {}) {
      need4(productExact(x, [...identityKeys, "sessionBinding", "intent"]) && payProductIntent(x.intent));
      const s = await current(fields(x, identityKeys), { signal });
      need4(s.sessionBinding === x.sessionBinding && permitsProductMode(s.capability.mode, x.intent.action));
      const q = await parent.quote({ ...fields(x, identityKeys), sessionBinding: s.sessionBinding, release: s.capability.release, intent: x.intent }, { signal });
      need4(same(await current(fields(x, identityKeys), { signal }), s) && payProductQuote(q, x.intent, s.capability, s.owner));
      const { ticket: ticket3, ...unsignedQuote } = q;
      const claim = {
        ...fields(x, identityKeys),
        sessionBinding: s.sessionBinding,
        network: "preprod",
        release: s.capability.release,
        ...fields(q.nativeProduct, ["nonce", "catalogTermsDigest"]),
        ...fields(q, ["policy", "walletId", "action", "txHash", "expiresAtSlot"]),
        kind: "pay-wallet-v3",
        quoteDigest: await exactDigest(unsignedQuote),
        intentDigest: await exactDigest(x.intent)
      };
      const sealed = await tickets.verify(ticket3, { signal });
      need4(sealed && Number.isSafeInteger(sealed.expiresAt) && clock() < sealed.expiresAt && same(sealed.scope, claim));
      return q;
    },
    async challenge(x, { signal } = {}) {
      need4(productExact(x, ["scope", "scopeDigest", "displayDigest", "envelope"]) && productHash(x.displayDigest));
      await fresh(x, x, signal);
      return parent.challenge({ scope: x.scope, scopeDigest: x.scopeDigest, displayDigest: x.displayDigest, ticket: x.envelope.quote.ticket }, { signal });
    },
    async reserve(x, { signal } = {}) {
      need4(productExact(x, ["scope", "scopeDigest", "consentDigest", "displayDigest", "challenge", "consentProof", "envelope"]) && productHash(x.consentDigest) && productHash(x.displayDigest) && typeof x.challenge === "string" && x.challenge.length <= 4096);
      await fresh(x, x, signal);
      need4(await exactDigest(x.consentProof) === x.consentDigest && verifyWalletProof(x.consentProof, x.scope.owner, Buffer.from(productConsentBytes({ scopeDigest: x.scopeDigest, displayDigest: x.displayDigest, challengeDigest: await productDigest(x.challenge) }))));
      const { consentProof, challenge, ...fieldsToStore } = x;
      const draft = { ...fieldsToStore, phase: "reserving" };
      need4(await journal.begin(draft));
      const r = await parent.reserve({ scope: x.scope, scopeDigest: x.scopeDigest, consentDigest: x.consentDigest, displayDigest: x.displayDigest, challenge, proof: consentProof, ticket: x.envelope.quote.ticket }, { signal });
      need4(productExact(r, ["phase", "scopeDigest", "reservationId", "consentDigest"]) && r.phase === "reserved" && r.scopeDigest === x.scopeDigest && r.consentDigest === x.consentDigest && productHash(r.reservationId));
      await authorized(x, signal);
      need4(await journal.transition(x.scopeDigest, "reserving", { phase: "pre-witness", reservationId: r.reservationId }));
      return phase(x, "pre-witness", fields(r, ["consentDigest", "reservationId"]));
    },
    async prepare(x, { signal } = {}) {
      need4(productExact(x, ["scope", "scopeDigest", ...proofKeys, "signed", "witness"]));
      const row = await read(x, "pre-witness", signal);
      await signedExact(x, row);
      await fresh(x, row, signal);
      const digests = fields(x, proofKeys), journalDigest = await exactDigest({ scopeDigest: x.scopeDigest, ...digests });
      need4(await journal.transition(x.scopeDigest, "pre-witness", { phase: "prepared", ...digests, journalDigest }));
      return phase(x, "prepared", { ...digests, journalDigest });
    },
    async attempt(x, { signal } = {}) {
      need4(productExact(x, ["scope", "scopeDigest", ...proofKeys, "journalDigest"]));
      const row = await read(x, "prepared", signal);
      await fresh(x, row, signal);
      need4(await journal.transition(x.scopeDigest, "prepared", { phase: "attempt-requested" }));
      const a = await parent.attempt({ ...x, ticket: row.envelope.quote.ticket }, { signal });
      const digests = fields(x, [...proofKeys, "journalDigest"]);
      need4(same(a, phase(x, "attempted", digests)));
      await authorized(x, signal);
      need4(await journal.transition(x.scopeDigest, "attempt-requested", { phase: "attempted" }));
      return phase(x, "attempted", digests);
    },
    async dispatch(x, { signal } = {}) {
      need4(productExact(x, ["scope", "scopeDigest", ...proofKeys, "journalDigest", "signed", "witness"]));
      const row = await read(x, "attempted", signal);
      await signedExact(x, row);
      await fresh(x, row, signal);
      const dispatchGuard = async () => {
        await fresh(x, row, signal);
        const { signed, witness, ...checkRaw } = x, check9 = { ...checkRaw, ticket: row.envelope.quote.ticket };
        need4(same(await parent.attemptCheck(check9, { signal }), phase(x, "attempted", fields(x, [...proofKeys, "journalDigest"]))));
        await authorized(x, signal);
        need4(await journal.transition(x.scopeDigest, "attempted", { phase: "dispatch-started" }));
        await authorized(x, signal);
        need4(same(await parent.attemptCheck(check9, { signal }), phase(x, "attempted", fields(x, [...proofKeys, "journalDigest"]))));
        await authorized(x, signal);
        await read(x, "dispatch-started", signal);
        await authorized(x, signal);
        signal?.throwIfAborted();
      };
      const hash16 = await provider.submitExact({ signed: x.signed, hash: x.scope.txHash, expiresAtSlot: x.scope.expiresAtSlot, guard: dispatchGuard, signal });
      need4(hash16 === x.scope.txHash && await journal.transition(x.scopeDigest, "dispatch-started", { phase: "submitted" }));
      return { kind: x.scope.kind, action: x.scope.action, txHash: hash16, status: "submitted" };
    },
    async status(x, { signal } = {}) {
      need4(productExact(x, [...identityKeys, "sessionBinding", "query"]) && payProductStatusQuery(x.query));
      const live2 = await current(fields(x, identityKeys), { signal, reading: true });
      need4(live2.sessionBinding === x.sessionBinding);
      const observed = await parent.status({ owner: x.owner, query: x.query }, { signal });
      const receipt = observed?.receipt;
      need4(payProductReceipt(receipt, x.query, true));
      if (!["unknown", "pending"].includes(receipt.status)) {
        const proof2 = await ledger.terminal({ owner: x.owner, query: x.query, receipt, proof: observed.proof }, { signal });
        need4(proof2?.owner === x.owner && proof2.txHash === x.query.txHash && proof2.status === receipt.status && productHash(proof2.digest));
        need4(same(await current(fields(x, identityKeys), { signal, reading: true }), live2));
        need4(await journal.settle({ owner: x.owner, query: x.query, proof: proof2 }));
      }
      need4(same(await current(fields(x, identityKeys), { signal, reading: true }), live2));
      return receipt;
    }
  });
}

// src/native/native-receipt-preprod-submit.mjs
import { Serialization as Serialization5 } from "@cardano-sdk/core";
var BASE = "https://preprod.koios.rest/api/v1/";
var PREPROD_SLOT_EPOCH_MS = 16556832e5;
var wallSlot = (now) => Math.floor((now() - PREPROD_SLOT_EPOCH_MS) / 1e3);
var need5 = (x) => {
  if (!x) throw Error("native-receipt-provider-denied");
};
async function bounded(r, limit) {
  need5(r.ok && r.body && r.headers.get("content-type")?.toLowerCase().startsWith("application/json"));
  const reader = r.body.getReader(), parts3 = [];
  let count = 0;
  try {
    for (; ; ) {
      const v = await reader.read();
      if (v.done) break;
      count += v.value.byteLength;
      need5(count <= limit);
      parts3.push(v.value);
    }
  } catch (e) {
    await reader.cancel().catch(() => {
    });
    throw e;
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts3)));
}
function nativeReceiptPreprodProvider({ fetcher = fetch, now = Date.now } = {}) {
  let genesisPromise = null;
  async function verifiedHead({ signal } = {}) {
    const get = async (path) => bounded(await fetcher(BASE + path, { method: "GET", cache: "no-store", redirect: "error", credentials: "omit", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(1e4)]) : AbortSignal.timeout(1e4) }), 16e3);
    if (!genesisPromise) genesisPromise = get("genesis").then((g) => {
      need5(Array.isArray(g) && g.length === 1 && String(g[0].networkmagic) === "1" && g[0].networkid === "Testnet" && Number(g[0].systemstart) === 1654041600);
      return g;
    }).catch((e) => {
      genesisPromise = null;
      throw e;
    });
    await genesisPromise;
    const tips = await get("tip"), h = tips[0];
    need5(Array.isArray(tips) && tips.length === 1 && Number.isSafeInteger(h.abs_slot) && h.abs_slot >= 0 && Number.isSafeInteger(h.block_no) && h.block_no >= 0 && Number.isSafeInteger(h.block_time) && PREPROD_SLOT_EPOCH_MS + h.abs_slot * 1e3 === h.block_time * 1e3 && now() / 1e3 - h.block_time >= -10 && now() / 1e3 - h.block_time <= 120);
    return { network: "preprod", slot: h.abs_slot, height: h.block_no };
  }
  async function submitExact({ signed, hash: hash16, expiresAtSlot, signal, guard }) {
    need5(typeof signed === "string" && signed.length > 0 && signed.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(signed) && typeof hash16 === "string" && /^[a-f0-9]{64}$/.test(hash16) && Number.isSafeInteger(expiresAtSlot) && typeof guard === "function");
    const tx = Serialization5.Transaction.fromCbor(signed), body3 = tx.body();
    need5(tx.getId() === hash16 && body3.ttl() === expiresAtSlot && tx.isValid() === true && tx.witnessSet().vkeys()?.size() > 0 && (body3.networkId() === void 0 || body3.networkId() === 0) && body3.outputs().every((o) => o.address().getNetworkId() === 0));
    const h = await verifiedHead({ signal });
    need5(Math.max(h.slot, wallSlot(now)) + 50 < expiresAtSlot);
    await guard();
    signal?.throwIfAborted();
    need5(Math.max(h.slot, wallSlot(now)) + 50 < expiresAtSlot);
    const r = await fetcher(BASE + "submittx", { method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(2e4)]) : AbortSignal.timeout(2e4), headers: { "content-type": "application/cbor" }, body: Buffer.from(signed, "hex") });
    const observed = await bounded(r, 256);
    need5(observed === hash16);
    return hash16;
  }
  return Object.freeze({ verifiedHead, submitExact });
}

// src/native/v3-pay-product-transport.mjs
import { getVercelOidcToken } from "@vercel/oidc";
import { randomBytes, createHmac, sign, timingSafeEqual as timingSafeEqual2 } from "node:crypto";

// src/native/v3-pay-product-https.mjs
import { request as httpsRequest } from "node:https";
var names = ["content-type", "x-vercel-trusted-oidc-idp-token", productHeader];
var token = (x) => typeof x === "string" && x.length <= 16384 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
var deny = () => new Error("native-pay-product-transport-denied");
function createStrictProductHttps({ request = httpsRequest, timeoutMs = 35e3 } = {}) {
  if (typeof request !== "function" || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 35e3) throw deny();
  return async (target, opt) => {
    if (target !== productAudience || opt?.method !== "POST" || opt.credentials !== "omit" || opt.redirect !== "error" || opt.cache !== "no-store" || typeof opt.body !== "string" || !opt.headers || Object.keys(opt.headers).length !== names.length || !names.every((k) => Object.hasOwn(opt.headers, k)) || opt.headers["content-type"] !== "application/json" || !token(opt.headers[names[1]]) || !token(opt.headers[names[2]]) || opt.signal?.aborted || opt.timeoutMs !== void 0 && ![15e3, 30e3, 35e3].includes(opt.timeoutMs)) throw deny();
    const data = Buffer.from(opt.body, "utf8");
    if (data.length < 1 || data.length > 35e4) throw deny();
    const headers3 = { "content-type": "application/json", "content-length": String(data.length), [names[1]]: opt.headers[names[1]], [names[2]]: opt.headers[names[2]] };
    return new Promise((resolve, reject) => {
      let req2, res, ended = false;
      const finish = (error, value) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        opt.signal?.removeEventListener("abort", abort);
        if (error) {
          res?.destroy();
          req2?.destroy();
          reject(deny());
        } else resolve(value);
      };
      const abort = () => finish(true), timer = setTimeout(abort, Math.min(timeoutMs, opt.timeoutMs ?? 15e3));
      opt.signal?.addEventListener("abort", abort, { once: true });
      try {
        req2 = request(new URL(productAudience), { method: "POST", headers: headers3, agent: false, rejectUnauthorized: true }, (incoming) => {
          res = incoming;
          if (ended) {
            res.destroy();
            return;
          }
          const status2 = res.statusCode, len = res.headers["content-length"];
          if (!Number.isInteger(status2) || status2 < 200 || status2 > 599 || status2 >= 300 && status2 < 400 || status2 === 204 || status2 === 205 || len !== void 0 && (!/^\d+$/.test(len) || Number(len) > 35e4)) {
            finish(true);
            return;
          }
          const parts3 = [];
          let size = 0;
          res.on("error", abort);
          res.on("aborted", abort);
          res.on("data", (part) => {
            if (ended) return;
            size += part.length;
            if (size > 35e4) {
              finish(true);
              return;
            }
            parts3.push(Buffer.from(part));
          });
          res.on("end", () => {
            if (ended) return;
            const contentType = res.headers["content-type"];
            if (len !== void 0 && Number(len) !== size || contentType !== void 0 && (typeof contentType !== "string" || contentType.length > 128)) {
              finish(true);
              return;
            }
            try {
              finish(false, new Response(Buffer.concat(parts3, size), { status: status2, headers: contentType === void 0 ? {} : { "content-type": contentType } }));
            } catch {
              finish(true);
            }
          });
          res.on("close", () => {
            if (!res.complete) abort();
          });
        });
        req2.on("error", abort);
        if (ended) {
          req2.destroy();
          return;
        }
        req2.end(data);
      } catch {
        finish(true);
      }
    });
  };
}

// src/native/v3-pay-product-transport.mjs
var need6 = (x) => {
  if (!x) throw Error("native-pay-product-transport-denied");
};
function productTransport(config2, { fetcher = createStrictProductHttps(), token: token4 = getVercelOidcToken, clock = Date.now } = {}) {
  const mac2 = (bytes7) => createHmac("sha256", Buffer.from(config2.key, "hex")).update(bytes7).digest("hex");
  const equals = (a, b) => productHash(a) && productHash(b) && timingSafeEqual2(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  return async (phase3, payload, { signal } = {}) => {
    need6(productPhases.includes(phase3));
    signal?.throwIfAborted();
    const requestId = randomBytes(32).toString("hex");
    const [custom, trusted] = await Promise.all([token4({ audience: productAudience, jti: requestId, skipCache: true }), token4()]);
    need6(typeof custom === "string" && typeof trusted === "string");
    signal?.throwIfAborted();
    need6(await config2.assertCurrent(phase3, payload) === true);
    signal?.throwIfAborted();
    const issuedAt = clock(), signedPayload = { ...payload, signerSignature: sign(null, productSignerSignatureBytes(phase3, issuedAt, payload), config2.issuerPrivateKey).toString("hex") };
    const body3 = { version: productTransportVersion, phase: phase3, issuedAt, payload: signedPayload }, request = { ...body3, mac: mac2(productRequestMacBytes(body3)) };
    const timeoutMs = phase3.endsWith("quote") || phase3.endsWith("status") || phase3.endsWith("reserve") ? 35e3 : 15e3;
    const r = await fetcher(productAudience, { method: "POST", headers: { "content-type": "application/json", [productHeader]: custom, "x-vercel-trusted-oidc-idp-token": trusted }, cache: "no-store", credentials: "omit", redirect: "error", body: JSON.stringify(request), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs), timeoutMs });
    need6(r.ok && r.headers.get("content-type")?.toLowerCase().startsWith("application/json"));
    const bytes7 = new Uint8Array(await r.arrayBuffer());
    need6(bytes7.length <= 35e4);
    const reply = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes7));
    need6(productExact(reply, ["version", "phase", "issuedAt", "requestMac", "result", "mac"]) && reply.version === productTransportVersion && reply.phase === phase3 && reply.requestMac === request.mac && Number.isSafeInteger(reply.issuedAt) && reply.issuedAt >= issuedAt - 1e3 && reply.issuedAt <= clock() + 1e3 && clock() - issuedAt <= timeoutMs && equals(reply.mac, mac2(productResponseMacBytes(reply))));
    signal?.throwIfAborted();
    return reply.result;
  };
}

// src/native/passkey-management-store.mjs
import { createHash } from "node:crypto";

// src/native/passkey-protocol.mjs
var PASSKEY_RP_ID = "dyad-native-wallet-preprod.vercel.app";
var PASSKEY_ORIGIN = "https://" + PASSKEY_RP_ID;
var HEX = /^[0-9a-f]+$/;
var textEncoder = new TextEncoder();
var expected = ["version", "subject", "address", "credentialId", "rpId", "prfSalt", "hkdfSalt", "iv", "ciphertext"];
var isExactObject = (x, keys) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === [...keys].sort().join(",");
var isHex = (x, n) => typeof x === "string" && x.length === n && HEX.test(x);
function isCanonicalB64(x, max = 1024, min = 1) {
  if (typeof x !== "string" || x.length > Math.ceil(max * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(x) || x.length % 4 === 1) return false;
  try {
    const decoded = atob(x.replace(/-/g, "+").replace(/_/g, "/"));
    return decoded.length >= min && decoded.length <= max && btoa(decoded).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") === x;
  } catch {
    return false;
  }
}
var isSubject = (x) => isCanonicalB64(x, 32, 32);
var isAddress = (x) => typeof x === "string" && /^00[0-9a-f]{112}$/.test(x);
var isCredentialId = (x) => isCanonicalB64(x, 1024);
function validatePasskeyEnvelope(x) {
  if (!isExactObject(x, expected) || x.version !== 2 || !isSubject(x.subject) || !isAddress(x.address) || !isCredentialId(x.credentialId) || x.rpId !== PASSKEY_RP_ID || !isHex(x.prfSalt, 64) || !isHex(x.hkdfSalt, 64) || !isHex(x.iv, 24) || !isHex(x.ciphertext, 96)) throw Error("invalid-passkey-envelope");
  return Object.fromEntries(expected.map((k) => [k, x[k]]));
}
var aadFields = (x) => [2, x.subject, x.address, x.credentialId, x.rpId, x.prfSalt, x.hkdfSalt, x.iv];
async function passkeyEnvelopeDigest(x) {
  x = validatePasskeyEnvelope(x);
  const digest4 = await globalThis.crypto.subtle.digest("SHA-256", textEncoder.encode(JSON.stringify([...aadFields(x), x.ciphertext])));
  return Array.from(new Uint8Array(digest4), (b) => b.toString(16).padStart(2, "0")).join("");
}
function message(domain, { origin: origin2, subject: subject2, sessionId, address, credentialId, flowId, challenge, envelopeDigest }) {
  if (origin2 !== PASSKEY_ORIGIN || !isSubject(subject2) || !isSubject(sessionId) || !isAddress(address) || !isCredentialId(credentialId) || !isSubject(flowId) || !isSubject(challenge) || !isHex(envelopeDigest, 64)) throw Error("invalid-passkey-proof");
  return textEncoder.encode(JSON.stringify([domain, origin2, subject2, sessionId, address, credentialId, flowId, challenge, envelopeDigest]));
}
var passkeyEnrollmentMessage = (x) => message("Dyad native passkey enrollment v2", x);
var passkeyRecoveryMessage = (x) => message("Dyad native passkey recovery v2", x);
var passkeyRevocationMessage = (x) => {
  const prefix2 = JSON.parse(new TextDecoder().decode(message("Dyad native passkey revocation v2", x)));
  if (!isCredentialId(x.targetId) || x.targetId === x.credentialId || !isHex(x.stateVersion, 64)) throw Error("invalid-revocation-target");
  return textEncoder.encode(JSON.stringify([...prefix2, x.targetId, x.stateVersion]));
};

// src/native/passkey-management-store.mjs
var exactly = (r) => r.rows.length === 1;
var first = (r) => r.rows[0] ?? null;
var hash2 = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
var passkeyStateVersion = (records) => hash2(records.map((c) => [c.id, c.recoveryVerified === true]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
var passkeySubjectLock = (c, subject2) => c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", ["dyad-native-passkey:" + subject2]);
var active = "not exists(select 1 from dyad_native.passkey_revocations v where v.credential_id=p.credential_id)";
async function activePasskeyList(c, subject2) {
  return (await c.query(`select p.credential_id as id,p.address,p.prf_salt as "prfSalt",exists(select 1 from dyad_native.passkey_recoveries r where r.credential_id=p.credential_id) as "recoveryVerified" from dyad_native.passkey_credentials p where p.subject=$1 and ${active} order by p.created_at,p.credential_id limit 6`, [subject2])).rows;
}
var live = async (c, s, now) => exactly(await c.query("select 1 from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4", [s.sessionId, s.subject, s.origin, now]));
var status = (records) => ({ recoveryReady: records.filter((r) => r.recoveryVerified).length >= 2, stateVersion: passkeyStateVersion(records) });
function targetOk(records, f) {
  return records.length >= 2 && status(records).stateVersion === f.stateVersion && f.credentialId !== f.targetId && records.some((x) => x.id === f.targetId && x.address === f.address) && records.some((x) => x.id === f.credentialId && x.address === f.address && x.recoveryVerified === true);
}
async function passkeySessionState(c, s, now) {
  const records = await activePasskeyList(c, s.subject);
  if (records.length > 5) throw Error("recovery-catalog-invalid");
  const r = first(await c.query("select credential_id as id,proof_version as version from dyad_native.passkey_session_proofs where subject=$1 and session_id=$2 and origin=$3 and expires>$4", [s.subject, s.sessionId, s.origin, now]));
  const matched = records.some((x) => x.id === r?.id && x.recoveryVerified);
  return { ...status(records), passkeySessionVerified: !!matched, passkeyVerifiedCredentialId: matched ? r.id : null, passkeyVerificationVersion: matched ? r.version : null };
}
async function authorizePasskeyJournal(c, s, address, now, credentialId, verificationVersion) {
  await passkeySubjectLock(c, s.subject);
  if (!await live(c, s, now)) return false;
  const state2 = await passkeySessionState(c, s, now);
  return state2.recoveryReady && state2.passkeySessionVerified && state2.passkeyVerifiedCredentialId === credentialId && state2.passkeyVerificationVersion === verificationVersion && exactly(await c.query("select 1 from dyad_native.passkey_session_proofs where session_id=$1 and subject=$2 and origin=$3 and address=$4 and expires>$5", [s.sessionId, s.subject, s.origin, address, now]));
}
function nativePasskeyManagementStore(pool3) {
  const tx = async (fn) => {
    const c = await pool3.connect();
    try {
      await c.query("begin");
      const x = await fn(c);
      await c.query(x === false ? "rollback" : "commit");
      return x;
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      if (e.code === "23503" || e.code === "23505") return false;
      throw e;
    } finally {
      c.release();
    }
  };
  return {
    state: (s, now) => passkeySessionState(pool3, s, now),
    async recordRecovery(s, f, now) {
      return tx(async (c) => {
        await passkeySubjectLock(c, s.subject);
        if (!await live(c, s, now)) return false;
        if (!(await activePasskeyList(c, s.subject)).some((x) => x.id === f.credentialId && x.address === f.address) || !isSubject(f.id)) return false;
        await c.query("insert into dyad_native.passkey_recoveries(credential_id,subject,address,verified_at) values($1,$2,$3,$4) on conflict(credential_id) do nothing", [f.credentialId, s.subject, f.address, now]);
        await c.query("delete from dyad_native.passkey_session_proofs where session_id=$1 and subject=$2 and origin=$3", [s.sessionId, s.subject, s.origin]);
        return exactly(await c.query(`insert into dyad_native.passkey_session_proofs(session_id,subject,origin,address,credential_id,proof_version,proved_at,expires)
     select $1,$2,$3,$4,$5,$6,$7,least($7::bigint+120000,expires) from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$7 returning session_id`, [s.sessionId, s.subject, s.origin, f.address, f.credentialId, f.id, now]));
      });
    },
    async createRevokeFlow(f, now) {
      if (!isSubject(f.id) || !isSubject(f.challenge) || !isCredentialId(f.credentialId) || !isCredentialId(f.targetId) || !isHex(f.stateVersion, 64) || f.expires <= now || f.expires > now + 12e4) return false;
      return tx(async (c) => {
        await passkeySubjectLock(c, f.subject);
        if (!await live(c, f, now) || !targetOk(await activePasskeyList(c, f.subject), f)) return false;
        await c.query("delete from dyad_native.passkey_revoke_flows where id in(select id from dyad_native.passkey_revoke_flows where expires<=$1 limit 100)", [now]);
        if (Number(first(await c.query("select count(*) as n from dyad_native.passkey_revoke_flows where subject=$1", [f.subject])).n) >= 8) return false;
        return exactly(await c.query(
          `insert into dyad_native.passkey_revoke_flows(id,subject,session_id,origin,phase,challenge,prf_salt,expires,credential_id,target_id,address,state_version,envelope_digest)
     select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13 where exists(select 1 from dyad_native.sessions where session_id=$3 and subject=$2 and origin=$4 and expires>$14 and expires>=$8) returning id`,
          [f.id, f.subject, f.sessionId, f.origin, f.phase, f.challenge, f.prfSalt, f.expires, f.credentialId, f.targetId, f.address, f.stateVersion, f.envelopeDigest ?? null, now]
        ));
      });
    },
    async consumeRevokeFlow(s, id4, phase3, now) {
      const r = first(await pool3.query(`delete from dyad_native.passkey_revoke_flows where id=$1 and phase=$2 and subject=$3 and session_id=$4 and origin=$5 and expires>$6 and exists(select 1 from dyad_native.sessions where session_id=$4 and subject=$3 and origin=$5 and expires>$6) returning id,subject,session_id as "sessionId",origin,phase,challenge,prf_salt as "prfSalt",expires,credential_id as "credentialId",target_id as "targetId",address,state_version as "stateVersion",envelope_digest as "envelopeDigest"`, [id4, phase3, s.subject, s.sessionId, s.origin, now]));
      return r && { ...r, expires: Number(r.expires) };
    },
    async revoke(s, f, now) {
      return tx(async (c) => {
        await passkeySubjectLock(c, s.subject);
        if (!await live(c, s, now) || !targetOk(await activePasskeyList(c, s.subject), f)) return false;
        if (!exactly(await c.query("insert into dyad_native.passkey_revocations(credential_id,subject,address,authorizer_id,state_version,proof_version,revoked_at) values($1,$2,$3,$4,$5,$6,$7) returning credential_id", [f.targetId, s.subject, f.address, f.credentialId, f.stateVersion, f.id, now]))) return false;
        await c.query("delete from dyad_native.sessions where subject=$1", [s.subject]);
        return true;
      });
    }
  };
}

// ../extras/v2.stp-product-wire.mjs
var stpVersion = "dyad-native-stp-product-v1";
var stpProductValiditySlots = 240;
var stpKind = "stake-to-perk";
var stpActions = Object.freeze(["join", "exit"]);
var stpHash = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var stpAddress = (x) => typeof x === "string" && /^00[a-f0-9]{112}$/.test(x);
var stpIndex = (x) => Number.isSafeInteger(x) && x >= 0 && x <= 65535;
var stpExact = (x, keys) => !!x && Object.getPrototypeOf(x) === Object.prototype && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
var amount = (x) => typeof x === "string" && /^(0|[1-9][0-9]{0,15})$/.test(x);
var principal = (x) => amount(x) && BigInt(x) >= 2000000n && BigInt(x) <= 1000000000000n;
var tier = (x) => ["sPlus", "sPro", "sUltra"].includes(x);
var shop = (x) => typeof x === "string" && /^[a-f0-9]{32}$/.test(x);
var hex3 = (x) => typeof x === "string" && x.length > 0 && x.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(x);
var stpSameRole = (a, b) => a.slice(2, 58) === b.slice(2, 58) || a.slice(58) === b.slice(58);
function stpIntent(x) {
  if (x?.kind !== stpKind || !stpAddress(x.merchantAddress) || !principal(x.principalLovelace)) return false;
  const base6 = ["kind", "action", "merchantAddress", "principalLovelace"];
  return x.action === "join" ? stpExact(x, [...base6, "shop", "tier", "activationFee"]) && shop(x.shop) && tier(x.tier) && typeof x.activationFee === "boolean" : x.action === "exit" && stpExact(x, [...base6, "position"]) && stpExact(x.position, ["txHash", "outputIndex"]) && stpHash(x.position.txHash) && stpIndex(x.position.outputIndex);
}
function stpTerms(t, i) {
  if (!stpIntent(i) || !stpExact(t, ["intent", "activationMode", "activationLovelace", "catalogRevision"]) || !stpIntent(t.intent) || stpCanonical(t.intent) !== stpCanonical(i) || !amount(t.activationLovelace) || BigInt(t.activationLovelace) > BigInt(i.principalLovelace)) return false;
  if (i.action === "exit") return t.activationMode === "none" && t.activationLovelace === "0" && t.catalogRevision === null;
  if (!stpHash(t.catalogRevision)) return false;
  if (!i.activationFee) return t.activationMode === "disabled" && t.activationLovelace === "0";
  return t.activationMode === "waived" && t.activationLovelace === "0" || t.activationMode === "charged" && BigInt(t.activationLovelace) > 0n;
}
var stpRef = (x) => typeof x === "string" && /^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,4})$/.test(x) && stpIndex(Number(x.split("#")[1]));
var stpRefs = (r) => stpExact(r, ["normalRefs", "collateralRefs", "validFromSlot", "expiresAtSlot"]) && Array.isArray(r.normalRefs) && r.normalRefs.length > 0 && r.normalRefs.length <= 32 && r.normalRefs.every(stpRef) && new Set(r.normalRefs).size === r.normalRefs.length && r.normalRefs.slice().sort().every((v, n) => v === r.normalRefs[n]) && Array.isArray(r.collateralRefs) && r.collateralRefs.length === 0 && (r.validFromSlot === null || Number.isSafeInteger(r.validFromSlot) && r.validFromSlot >= 0) && Number.isSafeInteger(r.expiresAtSlot) && r.expiresAtSlot > 0 && (r.validFromSlot === null || r.validFromSlot < r.expiresAtSlot);
var stpIdentityKeys = Object.freeze(["owner", "credentialId", "verificationVersion", "sessionBinding", "release"]);
var stpId = (x) => stpAddress(x?.owner) && stpHash(x.sessionBinding) && stpHash(x.release) && /^[A-Za-z0-9_-]{22,1024}$/.test(x.credentialId ?? "") && /^[A-Za-z0-9_-]{43}$/.test(x.verificationVersion ?? "");
var stpScopeKeys = Object.freeze([...stpIdentityKeys, "version", "network", "kind", "action", "nonce", "intentDigest", "termsDigest", "quoteDigest", "txHash", "expiresAtSlot", "ticketDigest"]);
function stpScope(x) {
  return stpExact(x, stpScopeKeys) && stpId(x) && x.version === stpVersion && x.network === "preprod" && x.kind === stpKind && stpActions.includes(x.action) && ["nonce", "intentDigest", "termsDigest", "quoteDigest", "txHash", "ticketDigest"].every((k) => stpHash(x[k])) && Number.isSafeInteger(x.expiresAtSlot) && x.expiresAtSlot > 0;
}
function stpQuote(q, i) {
  return stpExact(q, ["version", "network", "kind", "action", "owner", "intent", "terms", "unsignedCbor", "txHash", "refs", "feeLovelace", "hybridAddress", "outputIndex", "issuedAtSlot"]) && q.version === stpVersion && q.network === "preprod" && q.kind === stpKind && q.action === i?.action && stpAddress(q.owner) && stpIntent(q.intent) && stpIntent(i) && stpCanonical(q.intent) === stpCanonical(i) && !stpSameRole(q.owner, i.merchantAddress) && stpTerms(q.terms, i) && hex3(q.unsignedCbor) && stpHash(q.txHash) && stpRefs(q.refs) && Number.isSafeInteger(q.issuedAtSlot) && q.issuedAtSlot >= 0 && [120, stpProductValiditySlots].includes(q.refs.expiresAtSlot - q.issuedAtSlot) && (q.refs.validFromSlot === null || q.refs.validFromSlot <= q.issuedAtSlot) && amount(q.feeLovelace) && BigInt(q.feeLovelace) > 0n && BigInt(q.feeLovelace) <= 1000000n && q.hybridAddress === "00" + q.owner.slice(2, 58) + i.merchantAddress.slice(58) && (q.action === "join" ? stpIndex(q.outputIndex) : q.outputIndex === null && q.refs.normalRefs.length === 1 && q.refs.normalRefs[0] === i.position.txHash + "#" + i.position.outputIndex);
}
function stpCanonical(x, depth = 0) {
  if (depth >= 24) throw Error("stp-product-wire-denied");
  if (x === null || typeof x === "string" || typeof x === "boolean" || Number.isSafeInteger(x)) return JSON.stringify(x);
  if (Array.isArray(x)) return "[" + x.map((v) => stpCanonical(v, depth + 1)).join(",") + "]";
  if (!x || Object.getPrototypeOf(x) !== Object.prototype) throw Error("stp-product-wire-denied");
  return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + stpCanonical(x[k], depth + 1)).join(",") + "}";
}
function stpReceipt(x) {
  return stpExact(x, ["kind", "action", "txHash", "status"]) && x.kind === stpKind && stpActions.includes(x.action) && stpHash(x.txHash) && ["unknown", "pending", "confirmed", "expired-unconfirmed", "absent-never-reserved", "declined", "submitted"].includes(x.status);
}
function stpConsentBytes({ scopeDigest, displayDigest, challengeDigest }) {
  if (![scopeDigest, displayDigest, challengeDigest].every(stpHash)) throw Error("stp-product-wire-denied");
  return new TextEncoder().encode(stpCanonical([stpVersion, "consent", "preprod", scopeDigest, displayDigest, challengeDigest]));
}
var stpCapability = (x) => stpExact(x, ["version", "release", "mode"]) && x.version === stpVersion && stpHash(x.release) && ["active", "recovery", "off"].includes(x.mode);
var stpModeAllows = (c, a) => stpCapability(c) && stpActions.includes(a) && (c.mode === "active" || c.mode === "recovery" && a === "exit");
var stpStatusQuery = (x) => stpExact(x, ["kind", "action", "txHash", "expiresAtSlot"]) && x.kind === stpKind && stpActions.includes(x.action) && stpHash(x.txHash) && Number.isSafeInteger(x.expiresAtSlot) && x.expiresAtSlot > 0;
function stpSelection(x) {
  if (x?.kind !== stpKind) return false;
  return x.action === "join" ? stpExact(x, ["kind", "action", "shop", "tier", "principalLovelace", "activationFee"]) && shop(x.shop) && tier(x.tier) && principal(x.principalLovelace) && typeof x.activationFee === "boolean" : x.action === "exit" && stpExact(x, ["kind", "action", "position", "principalLovelace"]) && stpExact(x.position, ["txHash", "outputIndex"]) && stpHash(x.position.txHash) && stpIndex(x.position.outputIndex) && (x.principalLovelace === null || principal(x.principalLovelace));
}

// src/native/v3-pay-product-journal.mjs
var canonicalTransitions = {
  reserving: "pre-witness",
  "pre-witness": "prepared",
  prepared: "attempt-requested",
  "attempt-requested": "attempted",
  attempted: "dispatch-started",
  "dispatch-started": "submitted"
};
var first2 = (x) => x.rows[0] ?? null;
function productJournal({ pool: pool3, session, address, credentialId, verificationVersion, now = Date.now, kind = "pay-wallet-v3" }) {
  if (!["pay-wallet-v3", "stake-to-perk"].includes(kind)) return null;
  const checked = (x) => {
    if (x?.scope?.kind !== kind) throw Error("native-product-different-rail-pending");
    return x;
  };
  const auth = async (c, readOnly2) => {
    await passkeySubjectLock(c, session.subject);
    const t = now();
    if (!readOnly2 && !await authorizePasskeyJournal(c, session, address, t, credentialId, verificationVersion)) return false;
    const p = await passkeySessionState(c, session, t);
    if (!p.passkeySessionVerified || p.passkeyVerifiedCredentialId !== credentialId || p.passkeyVerificationVersion !== verificationVersion) return false;
    return (await c.query("select 1 from dyad_native.passkey_session_proofs p join dyad_native.sessions s using(session_id,subject,origin) where p.session_id=$1 and p.subject=$2 and p.origin=$3 and p.address=$4 and p.credential_id=$5 and p.proof_version=$6 and p.expires>$7 and s.expires>$7", [session.sessionId, session.subject, session.origin, address, credentialId, verificationVersion, now()])).rows.length === 1;
  };
  async function tx(readOnly2, fn) {
    const c = await pool3.connect();
    try {
      await c.query("begin");
      if (!productOwner(address) || !await auth(c, readOnly2)) {
        await c.query("rollback");
        return false;
      }
      await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [address]);
      const r = await fn(c);
      if (!await auth(c, readOnly2)) {
        await c.query("rollback");
        return false;
      }
      await c.query(r === false ? "rollback" : "commit");
      return r;
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      throw e;
    } finally {
      c.release();
    }
  }
  async function row(c, filter, arg) {
    const x = first2(await c.query("select record,phase from dyad_native.pay_product_journal where subject=$1 and address=$2 and " + filter + "=$3", [session.subject, address, arg]));
    return x ? checked({ ...x.record, phase: x.phase }) : null;
  }
  return {
    authorize: (readOnly2 = false) => tx(readOnly2, async () => true),
    begin: (r) => tx(false, async (c) => {
      if (r.phase !== "reserving" || r.scope?.kind !== kind || kind === "stake-to-perk" && (!stpScope(r.scope) || r.envelope?.kind !== kind || !stpQuote(r.envelope.quote, r.envelope.quote?.intent) || r.envelope.quote.txHash !== r.scope.txHash) || r.scope.owner !== address || !productHash(r.scopeDigest) || !productHash(r.scope.txHash)) return false;
      if ((await c.query("select 1 from dyad_native.signing_terminal where address=$1 and hash=$2", [address, r.scope.txHash])).rows.length) return false;
      const shared = await c.query("insert into dyad_native.signing_journal(subject,address,hash,unsigned_cbor) values($1,$2,$3,$4) on conflict do nothing returning address", [session.subject, address, r.scope.txHash, r.envelope.quote.unsignedCbor]);
      if (shared.rows.length !== 1) return false;
      const inserted = (await c.query(
        "insert into dyad_native.pay_product_journal(scope_digest,subject,address,hash,phase,record) values($1,$2,$3,$4,'reserving',$5) on conflict do nothing returning scope_digest",
        [r.scopeDigest, session.subject, address, r.scope.txHash, r]
      )).rows.length === 1;
      if (!inserted) throw Error("native-pay-journal-conflict");
      return true;
    }),
    read: (id4) => tx(false, async (c) => {
      const r = await row(c, "scope_digest", id4);
      if (!r) return null;
      const shared = first2(await c.query("select hash,unsigned_cbor,attempted from dyad_native.signing_journal where subject=$1 and address=$2", [session.subject, address]));
      if (shared?.hash !== r.scope.txHash || shared.unsigned_cbor !== r.envelope.quote.unsignedCbor || shared.attempted !== ["dispatch-started", "submitted"].includes(r.phase)) return null;
      return r;
    }),
    original: (h) => tx(true, (c) => row(c, "hash", h)),
    pending: () => tx(true, async (c) => {
      const p = first2(await c.query("select record,phase from dyad_native.pay_product_journal where subject=$1 and address=$2 and phase<>'terminal'", [session.subject, address]));
      const s = p ? checked(p.record).scope : null;
      if (s?.kind === "stake-to-perk") return { kind: s.kind, action: s.action, txHash: s.txHash, expiresAtSlot: s.expiresAtSlot, phase: p.phase, nonce: s.nonce };
      return s ? { kind: s.kind, action: s.action, txHash: s.txHash, walletId: s.walletId, expiresAtSlot: s.expiresAtSlot, phase: p.phase, nonce: s.nonce, policy: s.policy, recoveryReceipt: p.record.envelope?.quote?.recoveryReceipt ?? null } : null;
    }),
    transition: (id4, before, next) => tx(false, async (c) => {
      if (!productHash(id4) || canonicalTransitions[before] !== next.phase) return false;
      const r = await row(c, "scope_digest", id4);
      if (!r || r.phase !== before) return false;
      const shared = first2(await c.query("select hash,attempted from dyad_native.signing_journal where subject=$1 and address=$2", [session.subject, address]));
      if (shared?.hash !== r.scope.txHash || shared.attempted !== (before === "dispatch-started")) return false;
      if (next.phase === "dispatch-started" && (await c.query("update dyad_native.signing_journal set attempted=true where subject=$1 and address=$2 and hash=$3 and attempted=false returning hash", [session.subject, address, r.scope.txHash])).rows.length !== 1) return false;
      return (await c.query(
        "update dyad_native.pay_product_journal set phase=$5,record=record||$6::jsonb where subject=$1 and address=$2 and scope_digest=$3 and phase=$4 returning scope_digest",
        [session.subject, address, id4, before, next.phase, next]
      )).rows.length === 1;
    }),
    settle: ({ owner: owner4, query, proof: proof2 }) => tx(true, async (c) => {
      if (owner4 !== address || query.txHash !== proof2.txHash || !productHash(proof2.digest)) return false;
      const p = await row(c, "hash", query.txHash);
      if (!p) return proof2.status === "absent-never-reserved";
      if (p.scope.action !== query.action || p.scope.expiresAtSlot !== query.expiresAtSlot || p.scopeDigest !== proof2.scopeDigest) return false;
      if (p.phase === "terminal") return p.terminal.digest === proof2.digest && p.terminal.status === proof2.status;
      if (kind === "stake-to-perk" && proof2.status === "confirmed-invalid") return false;
      const terminal = proof2.status === "absent-never-reserved" ? "expired-unconfirmed" : proof2.status;
      if (!["confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(terminal)) return false;
      const old = first2(await c.query("select hash from dyad_native.signing_journal where subject=$1 and address=$2", [session.subject, address]));
      if (old && old.hash !== query.txHash) return false;
      await c.query("insert into dyad_native.signing_terminal(subject,address,hash,terminal) values($1,$2,$3,$4) on conflict do nothing", [session.subject, address, query.txHash, terminal]);
      const terminalRow = first2(await c.query("select terminal from dyad_native.signing_terminal where subject=$1 and address=$2 and hash=$3", [session.subject, address, query.txHash]));
      if (terminalRow?.terminal !== terminal) return false;
      const settled = (await c.query(
        "update dyad_native.pay_product_journal set phase='terminal',record=jsonb_build_object('scope',record->'scope','scopeDigest',record->'scopeDigest','terminal',$4::jsonb) where subject=$1 and address=$2 and hash=$3 and phase<>'terminal' returning hash",
        [session.subject, address, query.txHash, proof2]
      )).rows.length === 1;
      if (!settled) return false;
      if (old && (await c.query("delete from dyad_native.signing_journal where subject=$1 and address=$2 and hash=$3 returning hash", [session.subject, address, query.txHash])).rows.length !== 1) return false;
      return true;
    })
  };
}

// src/native/chain.mjs
import { Cardano, Serialization as Serialization6 } from "@cardano-sdk/core";

// ../core/scripts/wallet-preparation-plan.mjs
var collateralCoin = 5000000n;
var splitFeeCap = 1000000n;
var refKey = (r) => r.txHash + "#" + r.outputIndex;

// ../core/scripts/wallet-preparation-ledger.mjs
var base2 = "https://preprod.koios.rest/api/v1/";
var hash3 = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
var integer = (v) => Number.isSafeInteger(v) && v >= 0;
var amount2 = (v) => typeof v === "string" && /^(0|[1-9][0-9]{0,15})$/.test(v);
var check = (v) => {
  if (!v) throw Error("wallet-preparation-ledger");
};
var empty2 = (x) => Array.isArray(x) && x.length === 0;
var topValidity = (tx) => tx && (!Object.hasOwn(tx, "valid_contract") || tx.valid_contract === true);
var collateralAssets = (value) => {
  try {
    const rows = typeof value === "string" && value.length <= 32768 ? JSON.parse(value) : value;
    return Array.isArray(rows) && rows.length <= 64 && rows.every((a) => a && typeof a.policy_id === "string" && /^[0-9a-f]{56}$/.test(a.policy_id) && typeof a.asset_name === "string" && /^(?:[0-9a-f]{2}){0,32}$/.test(a.asset_name) && amount2(String(a.quantity)) && BigInt(a.quantity) > 0n);
  } catch {
    return false;
  }
};
var collateralShape = (x) => x === null || Boolean(x && typeof x === "object" && !Array.isArray(x) && typeof x.payment_addr?.bech32 === "string" && x.payment_addr.bech32.startsWith("addr_test1") && amount2(String(x.value)) && collateralAssets(x.asset_list));
var keyOnly = (tx) => topValidity(tx) && empty2(tx.plutus_contracts) && empty2(tx.collateral_inputs) && tx.collateral_output === null && empty2(tx.native_scripts);
var applied2 = (tx) => keyOnly(tx) || Boolean(topValidity(tx) && Array.isArray(tx.plutus_contracts) && tx.plutus_contracts.length > 0 && tx.plutus_contracts.every((s) => s && s.valid_contract === true) && Array.isArray(tx.collateral_inputs) && tx.collateral_inputs.length > 0 && Object.hasOwn(tx, "collateral_output") && collateralShape(tx.collateral_output) && Array.isArray(tx.native_scripts));
var preparedShape = (tx) => keyOnly(tx) && empty2(tx.reference_inputs) && empty2(tx.assets_minted) && empty2(tx.certificates) && empty2(tx.withdrawals) && empty2(tx.proposal_procedures) && empty2(tx.voting_procedures) && tx.treasury_donation === "0" && tx.deposit === "0" && tx.metadata === null;
function createWalletPreparationLedger(fetcher = fetch, now = Date.now) {
  async function query(path, body3) {
    check(["tip", "tx_info", "utxo_info"].includes(path) || /^epoch_params\?_epoch_no=\d+$/.test(path) || /^address_txs\?order=block_height\.desc,tx_hash\.asc&limit=100&offset=(0|100|200)$/.test(path));
    const r = await fetcher(base2 + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), ...body3 ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body3) } : {} });
    check(r.ok);
    const rows = await r.json();
    check(Array.isArray(rows));
    return rows;
  }
  async function tip() {
    const rows = await query("tip"), x = rows[0];
    check(rows.length === 1 && integer(x.block_no) && integer(x.abs_slot) && integer(x.epoch_no) && integer(x.block_time) && now() / 1e3 - x.block_time >= -10 && now() / 1e3 - x.block_time <= 120);
    return { height: x.block_no, slot: x.abs_slot, epoch: x.epoch_no };
  }
  async function protocol(head) {
    const rows = await query("epoch_params?_epoch_no=" + head.epoch), x = rows[0];
    check(rows.length === 1 && x.epoch_no === head.epoch);
    const values = { epoch: head.epoch, minFeeA: Number(x.min_fee_a), minFeeB: Number(x.min_fee_b), coinsPerUtxoSize: Number(x.coins_per_utxo_size), maxTxSize: Number(x.max_tx_size) };
    check(Object.values(values).every(integer) && values.minFeeA > 0 && values.minFeeB > 0 && values.coinsPerUtxoSize > 0 && values.maxTxSize > 0);
    return values;
  }
  const txInfo = (ids2) => query("tx_info", { _tx_hashes: ids2, _inputs: true, _assets: true, _scripts: true, _metadata: true, _withdrawals: true, _certs: true, _governance: true });
  async function verifiedSpender(source, owner4, sourceHeight, head, preparedHash) {
    const seen = /* @__PURE__ */ new Set();
    let previous = null;
    for (let offset = 0; offset < 300; offset += 100) {
      const rows = await query("address_txs?order=block_height.desc,tx_hash.asc&limit=100&offset=" + offset, { _addresses: [owner4], _after_block_height: sourceHeight });
      check(rows.length <= 100);
      for (const r of rows) {
        check(hash3(r.tx_hash) && integer(r.epoch_no) && integer(r.block_height) && integer(r.block_time) && r.block_height >= sourceHeight && r.block_height <= head.height && !seen.has(r.tx_hash) && (!previous || r.block_height < previous.block_height || r.block_height === previous.block_height && r.tx_hash > previous.tx_hash));
        seen.add(r.tx_hash);
        previous = r;
      }
      const eligible = rows.filter((r) => head.height - r.block_height >= 6 && r.tx_hash !== source.txHash && r.tx_hash !== preparedHash);
      for (let i = 0; i < eligible.length; i += 20) {
        const batch = eligible.slice(i, i + 20), ids2 = batch.map((r) => r.tx_hash), history = await txInfo(ids2);
        check(history.length === ids2.length && new Set(history.map((x) => x.tx_hash)).size === ids2.length);
        for (const row of batch) {
          const tx = history.find((x) => x.tx_hash === row.tx_hash);
          check(tx && tx.block_height === row.block_height && integer(tx.absolute_slot) && tx.absolute_slot <= head.slot && Array.isArray(tx.inputs) && Array.isArray(tx.plutus_contracts) && Array.isArray(tx.collateral_inputs) && Object.hasOwn(tx, "collateral_output") && collateralShape(tx.collateral_output) && Array.isArray(tx.native_scripts));
          if (applied2(tx) && tx.inputs.some((x) => x.tx_hash === source.txHash && x.tx_index === source.outputIndex && x.payment_addr?.bech32 === owner4)) return true;
        }
      }
      if (rows.length < 100) break;
    }
    throw Error("wallet-preparation-spender-unverified");
  }
  async function proof2(refs, owner4, head, mode = "current") {
    check(Array.isArray(refs) && refs.length >= 1 && refs.length <= 32 && typeof owner4 === "string" && owner4.startsWith("addr_test1") && refs.every((x) => hash3(x.txHash) && integer(x.outputIndex)) && new Set(refs.map(refKey)).size === refs.length);
    const ids2 = [...new Set(refs.map((r) => r.txHash))];
    const [history, unspent] = await Promise.all([txInfo(ids2), query("utxo_info", { _utxo_refs: refs.map(refKey), _extended: mode === "expired" })]);
    check(history.length === ids2.length && new Set(history.map((x) => x.tx_hash)).size === ids2.length && unspent.length === refs.length && new Set(unspent.map((x) => x.tx_hash + "#" + x.tx_index)).size === refs.length);
    return Promise.all(refs.map(async ({ txHash, outputIndex }) => {
      const tx = history.find((x) => x.tx_hash === txHash), u = unspent.find((x) => x.tx_hash === txHash && x.tx_index === outputIndex);
      check(tx && integer(tx.block_height) && head.height - tx.block_height >= 6 && integer(tx.absolute_slot) && tx.absolute_slot <= head.slot && applied2(tx) && Array.isArray(tx.outputs) && typeof u?.is_spent === "boolean" && (mode !== "current" || u.is_spent === false));
      const out = tx.outputs.filter((x) => x.tx_index === outputIndex), o = out[0];
      check(out.length === 1 && o.payment_addr?.bech32 === owner4 && amount2(String(o.value)) && Array.isArray(o.asset_list) && o.asset_list.length === 0 && !o.datum_hash && !o.inline_datum && !o.reference_script);
      return { txHash, outputIndex, address: owner4, lovelace: String(o.value), confirmed: true, unspent: !u.is_spent, blockHeight: tx.block_height };
    }));
  }
  async function confirm(receipt, owner4) {
    const head = await tip(), rows = await txInfo([receipt.txHash]);
    if (rows.length === 0) {
      if (head.slot <= receipt.expiresAtSlot + 120) return { state: "pending" };
      const original = await proof2(receipt.inputs, owner4, head, "expired");
      if (original.some((x) => !x.unspent)) {
        let conflict = false;
        for (const x of original.filter((x2) => !x2.unspent)) {
          try {
            if (await verifiedSpender(x, owner4, x.blockHeight, head, receipt.txHash)) {
              conflict = true;
              break;
            }
          } catch {
          }
        }
        check(conflict);
      }
      const fresh = await tip();
      check(fresh.slot > receipt.expiresAtSlot + 120 && fresh.slot >= head.slot && fresh.height >= head.height);
      const again = await txInfo([receipt.txHash]);
      if (again.length) {
        check(again.length === 1 && again[0].tx_hash === receipt.txHash);
        return { state: "pending" };
      }
      return { state: "expired-unconfirmed" };
    }
    check(rows.length === 1 && rows[0].tx_hash === receipt.txHash && integer(rows[0].block_height) && preparedShape(rows[0]));
    if (head.height - rows[0].block_height < 6) return { state: "pending" };
    const tx = rows[0];
    check(Array.isArray(tx.outputs) && tx.outputs.length === 2 && Array.isArray(tx.inputs) && tx.inputs.length === receipt.inputs.length && new Set(tx.inputs.map((i) => i.tx_hash + "#" + i.tx_index)).size === receipt.inputs.length && receipt.inputs.every((i) => tx.inputs.some((x) => x.tx_hash === i.txHash && x.tx_index === i.outputIndex)));
    const checked = await proof2([{ txHash: receipt.txHash, outputIndex: 0 }, { txHash: receipt.txHash, outputIndex: 1 }], owner4, head, "historical");
    check(checked[0].lovelace === "5000000" && checked[1].lovelace === receipt.changeLovelace);
    return { state: "confirmed", outputs: checked };
  }
  return { tip, protocol, proof: proof2, confirm };
}

// src/native/chain.mjs
var base3 = "https://preprod.koios.rest/api/v1/";
var hash4 = /^[0-9a-f]{64}$/;
var addr = /^00[0-9a-f]{112}$/;
var amount3 = /^(0|[1-9][0-9]{0,15})$/;
var check2 = (x) => {
  if (!x) throw Error("unverified-preprod");
};
function uint(value) {
  const n = BigInt(value);
  if (n < 0n || n > 18446744073709551615n) throw Error("coin-range");
  if (n <= 23n) return n.toString(16).padStart(2, "0");
  for (const [limit, tag, bytes7] of [[255n, "18", 2], [65535n, "19", 4], [4294967295n, "1a", 8], [18446744073709551615n, "1b", 16]]) if (n <= limit) return tag + n.toString(16).padStart(bytes7, "0");
}
function nativePreprodChain(fetcher = fetch, now = Date.now) {
  const ledger = createWalletPreparationLedger(fetcher, now);
  async function query(path, body3) {
    check2(["genesis", "address_info"].includes(path));
    const r = await fetcher(base3 + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(12e3), ...body3 ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body3) } : {} });
    check2(r.ok);
    const rows = await r.json();
    check2(Array.isArray(rows));
    return rows;
  }
  let genesisPromise = null;
  async function genesis() {
    if (!genesisPromise) genesisPromise = query("genesis").then((rows) => {
      const g = rows[0];
      check2(rows.length === 1 && String(g.networkmagic) === "1" && g.networkid === "Testnet" && Number(g.systemstart) === 1654041600);
      return g;
    }).catch((e) => {
      genesisPromise = null;
      throw e;
    });
    return genesisPromise;
  }
  async function snapshot(address) {
    check2(addr.test(address));
    const owner4 = Cardano.Address.fromBytes(address).toBech32();
    const [, head, rows] = await Promise.all([genesis(), ledger.tip(), query("address_info", { _addresses: [owner4] })]);
    if (!rows.length) return { network: "preprod", verifiedPreprod: true, address, balanceCbor: "00", utxos: [] };
    check2(rows.length === 1);
    const x = rows[0];
    check2(x.address === owner4 && x.script_address === false && amount3.test(x.balance) && Array.isArray(x.utxo_set) && x.utxo_set.length <= 64);
    let sum = 0n;
    const plain4 = [], seen = /* @__PURE__ */ new Set();
    for (const u of x.utxo_set) {
      check2(hash4.test(u.tx_hash) && Number.isSafeInteger(u.tx_index) && u.tx_index >= 0 && u.tx_index <= 65535 && amount3.test(u.value) && Array.isArray(u.asset_list));
      const ref8 = u.tx_hash + "#" + u.tx_index;
      check2(!seen.has(ref8));
      seen.add(ref8);
      sum += BigInt(u.value);
      if (!u.asset_list.length && !u.datum_hash && !u.inline_datum && !u.reference_script) plain4.push({ txHash: u.tx_hash, outputIndex: u.tx_index, lovelace: u.value });
    }
    check2(sum === BigInt(x.balance) && plain4.length <= 32);
    const verified = plain4.length ? await ledger.proof(plain4, owner4, head) : [];
    check2(verified.length === plain4.length && plain4.every((p) => verified.some((v) => v.txHash === p.txHash && v.outputIndex === p.outputIndex && v.lovelace === p.lovelace)));
    return { network: "preprod", verifiedPreprod: true, address, balanceCbor: uint(x.balance), utxos: plain4.map((u) => "82825820" + u.txHash + uint(u.outputIndex) + "825839" + address + uint(u.lovelace)) };
  }
  async function submit({ cbor: cbor6, expected: expected2, address, signal, guard, finalGuard }) {
    check2(addr.test(address) && hash4.test(expected2) && typeof cbor6 === "string" && cbor6.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(cbor6));
    const tx = Serialization6.Transaction.fromCbor(cbor6);
    check2(tx.getId() === expected2 && tx.isValid() && tx.body().outputs().every((o) => o.address().getNetworkId() === 0));
    await genesis();
    const head = await ledger.tip();
    check2(Number.isSafeInteger(tx.body().ttl()) && tx.body().ttl() > head.slot + 5);
    check2(signal instanceof AbortSignal && typeof guard === "function" && typeof finalGuard === "function");
    await guard();
    signal.throwIfAborted();
    finalGuard();
    const r = await fetcher(base3 + "submittx", { method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(2e4)]), headers: { "content-type": "application/cbor" }, body: Uint8Array.from(cbor6.match(/../g), (x) => parseInt(x, 16)) });
    if (!r.ok || await r.json() !== expected2) throw Error("submission-unknown");
    return expected2;
  }
  return { snapshot, submit };
}

// src/native/policy.mjs
import { Buffer as Buffer2 } from "buffer";
import { Serialization as Serialization9, Cardano as Cardano2 } from "@cardano-sdk/core";

// ../core/scripts/pay-wallet-v3-guard.mjs
import { Serialization as Serialization7 } from "@cardano-sdk/core";

// ../core/scripts/pay-wallet-v3-pins.mjs
var payWalletPreviewOrigin = "https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app";
var payWalletPublicOrigin = "https://stake-to-perk-preprod.vercel.app";
var originalPreviewPayWalletPin = Object.freeze({
  keeperPayment: "3c3a9145f59b5b57d597ce1f680006335bded2d09f69b3d76c4ac380",
  policy: "442f43d96203395fbaa384afbfbea147434901db7ff9b75811d367b4",
  scriptAddress: "addr_test1wpzz7s7evgpnjha65wz2l0a759r5xjgpmdllnd6cz8fk0dq62t8l3"
});
var reviewedPreviewPayWalletPin = originalPreviewPayWalletPin;
var previewReceiptPins = Object.freeze([...new Map([originalPreviewPayWalletPin, reviewedPreviewPayWalletPin].map((p) => [p.policy, p])).values()]);
var reviewedPublicPayWalletPin = null;
var reviewedPublicFinitePayWalletPin = Object.freeze({
  keeperPayment: "b2ceca8d6f5ca7557339a3ba8fba7a9bee46256d248858440b4f34ef",
  policy: "28cf130a0fb4039d13f3de7cfbea9831cf2647e49fb90d11f9007a8b",
  scriptAddress: "addr_test1wq5v7yc2p76q88gn7008e7l2nqcu7fj8uj0mjrg3lyq84zc69qmq0"
});
function validReviewedPublicFinitePayWalletPin(pin) {
  return !!pin && hex56(pin.keeperPayment) && hex56(pin.policy) && /^addr_test1w[02-9ac-hj-np-z]{52}$/.test(pin.scriptAddress ?? "") && ![originalPreviewPayWalletPin.keeperPayment, reviewedPreviewPayWalletPin.keeperPayment, existingPublicV2KeeperPayment].includes(pin.keeperPayment) && ![originalPreviewPayWalletPin.policy, reviewedPreviewPayWalletPin.policy].includes(pin.policy) && !priorPolicies.has(pin.policy) && ![originalPreviewPayWalletPin.scriptAddress, reviewedPreviewPayWalletPin.scriptAddress].includes(pin.scriptAddress) && !priorAddresses.has(pin.scriptAddress);
}
var payWalletTermFields = Object.freeze({
  scheme: "dyad-pay-wallet-v3",
  network: "preprod",
  periodMs: 2592e6,
  maxMandates: 6,
  maxNetworkFeeLovelace: "1000000",
  sharedFloorLovelace: "2000000",
  confirmationBlocks: 6
});
var hex56 = (v) => typeof v === "string" && /^[0-9a-f]{56}$/.test(v);
var existingPublicV2KeeperPayment = "e67612e3ad4afeaa7bac864cdf169e37fd0ccc7e43a76d84cf44725b";
var priorPolicies = /* @__PURE__ */ new Set([
  "a5b0b29a507bb148450acf5be1f40cc14278dfe2d0cc0effc624a60b",
  "427435c967d0411e8ce7e5632976d9adbdd841b59b7dccad9f43c35c",
  "ee21cdcc7d09dc0198c0683282f8f41196a94168aa06da8162b02934",
  "314dcd30549f97de5d93d15cbd559597d425fcc314efc4175e86e83b"
]);
var priorAddresses = /* @__PURE__ */ new Set([
  "addr_test1wzjmpv562pamzjz9pt84hc05pnq5y7xlutgvcrhlccj2vzc4r5tsq",
  "addr_test1wpp8gdwfvlgyz85vuljkx2tkmxkmmkzpkkdhmn9dnapuxhqc40wrj",
  "addr_test1wrhzrnwv05yacqvccp5r9qhc7sged22pdz4qdk5pv2czjdq78ch3n",
  "addr_test1wqc5mnfs2j0e0hjaj0g4e024jktagf0ucv2wl3qht6rwswcf9gmxx"
]);
function validReviewedPublicPayWalletPin(pin) {
  if (!pin || !hex56(pin.keeperPayment) || !hex56(pin.policy) || !/^addr_test1w[02-9ac-hj-np-z]{52}$/.test(pin.scriptAddress ?? "") || pin.keeperPayment === originalPreviewPayWalletPin.keeperPayment || pin.keeperPayment === reviewedPreviewPayWalletPin.keeperPayment || pin.keeperPayment === existingPublicV2KeeperPayment || priorPolicies.has(pin.policy) || priorAddresses.has(pin.scriptAddress) || pin.policy === originalPreviewPayWalletPin.policy || pin.scriptAddress === originalPreviewPayWalletPin.scriptAddress || pin.policy === reviewedPreviewPayWalletPin.policy || pin.scriptAddress === reviewedPreviewPayWalletPin.scriptAddress || typeof pin.healthEndpoint !== "string") return false;
  try {
    const u = new URL(pin.healthEndpoint);
    return u.protocol === "https:" && /^[a-z0-9-]+\.vercel\.app$/.test(u.hostname) && !u.username && !u.password && !u.port && u.pathname === "/api/health" && !u.search && !u.hash && u.href === pin.healthEndpoint && ![new URL(payWalletPublicOrigin).hostname, new URL(payWalletPreviewOrigin).hostname, "dyad-pay-keeper-preprod.vercel.app"].includes(u.hostname);
  } catch {
    return false;
  }
}

// ../core/scripts/pay-wallet-v3-guard.mjs
function pinForActualOrigin(origin2 = globalThis.location?.origin ?? payWalletPreviewOrigin) {
  const chosen = origin2 === payWalletPreviewOrigin ? reviewedPreviewPayWalletPin : origin2 === payWalletPublicOrigin && validReviewedPublicPayWalletPin(reviewedPublicPayWalletPin) ? reviewedPublicPayWalletPin : origin2 === payWalletPublicOrigin && validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin) ? reviewedPublicFinitePayWalletPin : null;
  if (!chosen) throw Error("Unreviewed smart wallet origin/policy");
  return { ...payWalletTermFields, policy: chosen.policy, scriptAddress: chosen.scriptAddress, keeperPayment: chosen.keeperPayment };
}
var fail = () => {
  throw Error("Smart wallet authorization differs from reviewed intent");
};
var require2 = (x) => {
  if (!x) fail();
};
var hex4 = (v, n) => typeof v === "string" && new RegExp("^[0-9a-f]{" + n + "}$").test(v);
var integer2 = (v) => {
  require2(typeof v === "string" && /^\d+$/.test(v));
  return BigInt(v);
};
var fields2 = (d, count, alt = 0n) => {
  const c = d?.asConstrPlutusData();
  require2(c?.getAlternative() === alt && c.getData().getLength() === count);
  return c.getData();
};
var bytes2 = (d, n) => {
  const x = Array.from(d?.asBoundedBytes() ?? [], (b) => b.toString(16).padStart(2, "0")).join("");
  require2(hex4(x, n));
  return x;
};
var num = (d) => {
  const x = d?.asInteger();
  require2(typeof x === "bigint" && x >= 0n && x <= 9007199254740991n);
  return x.toString();
};
var addr2 = (d) => {
  const f = fields2(d, 2);
  return "00" + bytes2(fields2(f.get(0), 1).get(0), 56) + bytes2(fields2(fields2(fields2(f.get(1), 1).get(0), 1).get(0), 1).get(0), 56);
};
var paid = (d) => {
  const c = d?.asConstrPlutusData();
  if (c?.getAlternative() === 1n) {
    fields2(d, 0, 1n);
    return null;
  }
  const f = fields2(fields2(d, 1).get(0), 7);
  return { tier: num(f.get(0)), recipient: addr2(f.get(1)), amount: num(f.get(2)), nonce: num(f.get(3)), until: num(f.get(4)), revision: bytes2(f.get(5), 64), tag: bytes2(f.get(6), 64) };
};
function mandate(d) {
  const f = fields2(d, 10), bool = f.get(5).asConstrPlutusData()?.getAlternative();
  require2(bool === 0n || bool === 1n);
  fields2(f.get(5), 0, bool);
  return { shop: bytes2(f.get(0), 32), tier: num(f.get(1)), recipient: addr2(f.get(2)), amount: num(f.get(3)), nonce: num(f.get(4)), enabled: bool === 1n, nextDue: num(f.get(6)), paid: paid(f.get(7)), revision: bytes2(f.get(8), 64), tag: bytes2(f.get(9), 64) };
}
function state(d) {
  const f = fields2(d, 6), list = f.get(4).asList();
  require2(list && list.getLength() <= 6);
  const mandates = [];
  for (let i = 0; i < list.getLength(); i++) mandates.push(mandate(list.get(i)));
  require2(new Set(mandates.map((m) => m.shop)).size === mandates.length && new Set(mandates.map((m) => m.nonce)).size === mandates.length);
  return { owner: bytes2(f.get(0), 56), refund: addr2(f.get(1)), walletId: bytes2(f.get(2), 64), nextNonce: num(f.get(3)), mandates, tag: bytes2(f.get(5), 64) };
}
var eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var ref2 = (i) => i.transactionId() + "#" + i.index().toString();
var plain = (o) => !o.amount().multiasset()?.size && !o.datum() && !o.scriptRef();
function assertPinnedPayWalletV3Terms(terms2, origin2) {
  const pin = pinForActualOrigin(origin2);
  for (const [k, v] of Object.entries(pin)) require2(terms2?.[k] === v);
  return true;
}
function assertPayWalletV3Quote(input, origin2) {
  return assertQuote(input, origin2, 90);
}
function assertNativePayProductQuote(input, origin2) {
  require2((origin2 === payWalletPreviewOrigin || origin2 === payWalletPublicOrigin && validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin)) && ["open", "mandate", "cancel", "close"].includes(input?.intent?.action));
  return assertQuote(input, origin2, 120);
}
function assertNativeManualOwnerQuote(input, origin2) {
  require2(origin2 === payWalletPreviewOrigin && ["open", "topup", "close"].includes(input?.intent?.action));
  return assertQuote(input, origin2, 120);
}
function assertQuote({ quote, terms: terms2, intent, wallet, payerAddress: payerAddress2, priorLedger }, origin2, span) {
  const pin = pinForActualOrigin(origin2);
  assertPinnedPayWalletV3Terms(terms2, origin2);
  assertAutopayQuoteRisk(quote, payerAddress2, wallet.utxos);
  require2(quote.scheme === pin.scheme && quote.policy === pin.policy && quote.network === "preprod" && quote.action === intent.action && hex4(quote.walletId, 64) && /^00[0-9a-f]{112}$/.test(wallet.changeAddress) && wallet.networkId === 0);
  const tx = Serialization7.Transaction.fromCbor(quote.unsignedCbor), body3 = tx.body(), unit = pin.policy + quote.walletId, action = intent.action, opening = action === "open", closing = action === "close", fee = body3.fee();
  require2(tx.isValid() && !tx.auxiliaryData() && !body3.auxiliaryDataHash() && tx.getId() === quote.txHash && body3.ttl() === quote.expiresAtSlot && body3.validityStartInterval() === quote.validFromSlot && body3.ttl() - body3.validityStartInterval() === span && !body3.withdrawals()?.size && !body3.certs()?.size() && !body3.referenceInputs()?.size() && !body3.update() && !body3.votingProcedures() && !body3.proposalProcedures()?.size() && !body3.donation());
  require2(body3.requiredSigners()?.values().length === 1 && body3.requiredSigners().values()[0].toCore() === wallet.changeAddress.slice(2, 58));
  const witnesses = tx.witnessSet(), scripts = witnesses.plutusV3Scripts()?.values(), redeemers = witnesses.redeemers()?.values();
  require2(scripts?.length === 1 && scripts[0].hash() === pin.policy && Array.isArray(redeemers) && !witnesses.nativeScripts()?.size() && !witnesses.plutusV1Scripts()?.size() && !witnesses.plutusV2Scripts()?.size() && !witnesses.plutusData()?.size() && !witnesses.bootstraps()?.size());
  const owned = new Map(wallet.utxos.map((raw2) => {
    const u = Serialization7.TransactionUnspentOutput.fromCbor(raw2);
    return [ref2(u.input()), u.output()];
  }));
  let before = 0n, prev = null;
  const foreign = body3.inputs().values().filter((i) => !owned.has(ref2(i)));
  if (opening) {
    require2(foreign.length === 0 && quote.sourceVaultRef === null && quote.priorDatumCbor === null);
  } else {
    require2(priorLedger?.confirmed === true && priorLedger.unspent === true && priorLedger.address === pin.scriptAddress && priorLedger.assetPolicy === pin.policy && priorLedger.assetName === quote.walletId && typeof priorLedger.datumCbor === "string");
    const src = quote.sourceVaultRef;
    require2(src?.txHash === priorLedger.txHash && src.outputIndex === priorLedger.outputIndex && foreign.length === 1 && ref2(foreign[0]) === src.txHash + "#" + src.outputIndex && state(Serialization7.PlutusData.fromCbor(priorLedger.datumCbor)).owner === wallet.changeAddress.slice(2, 58));
    prev = state(Serialization7.PlutusData.fromCbor(priorLedger.datumCbor));
    require2(eq(prev, state(Serialization7.PlutusData.fromCbor(quote.priorDatumCbor))) && prev.walletId === quote.walletId && prev.refund === wallet.changeAddress);
    before = integer2(priorLedger.lovelace);
  }
  const ordinary = body3.inputs().values().slice().sort((a, b) => String(a.transactionId()).localeCompare(String(b.transactionId())) || Number(a.index() - b.index()));
  const spendRedeemer = redeemers.find((r) => r.tag() === 0), mintRedeemer = redeemers.find((r) => r.tag() === 1);
  require2(redeemers.length === (closing ? 2 : 1));
  if (opening) {
    require2(!spendRedeemer && mintRedeemer?.index() === 0n);
    const seed = fields2(mintRedeemer.data(), 1).get(0), r = fields2(seed, 2), seedRef = bytes2(r.get(0), 64) + "#" + num(r.get(1));
    require2(ordinary.some((i) => ref2(i) === seedRef) && seed.hash() === quote.walletId);
  } else {
    require2(spendRedeemer && spendRedeemer.index() === BigInt(ordinary.findIndex((i) => ref2(i) === ref2(foreign[0]))));
    if (closing) {
      require2(mintRedeemer?.index() === 0n);
      fields2(mintRedeemer.data(), 0, 1n);
      fields2(fields2(spendRedeemer.data(), 1, 6n).get(0), 0, 1n);
    } else require2(!mintRedeemer);
  }
  let total = before;
  for (const i of body3.inputs().values()) {
    const o = owned.get(ref2(i));
    if (o) {
      require2(plain(o) && o.toCore().address === payerAddress2);
      total += o.amount().coin();
    }
  }
  const outputs = body3.outputs(), vaults = outputs.filter((o) => o.toCore().address === pin.scriptAddress), mint = body3.mint();
  require2(total === outputs.reduce((a, o) => a + o.amount().coin(), 0n) + fee && integer2(quote.balanceBeforeLovelace) === before);
  if (closing) {
    require2(vaults.length === 0 && body3.inputs().values().length === 1 && outputs.length === 1 && plain(outputs[0]) && outputs[0].toCore().address === payerAddress2 && outputs[0].amount().coin() === before - fee && mint?.size === 1 && mint.get(unit) === -1n && integer2(quote.refundLovelace) === before - fee && integer2(quote.balanceAfterLovelace) === 0n);
    return true;
  }
  require2(vaults.length === 1 && outputs.every((o) => o === vaults[0] || plain(o) && o.toCore().address === payerAddress2));
  const v = vaults[0], assets = v.amount().multiasset(), next = state(v.datum()?.asInlineData());
  require2(!v.scriptRef() && assets?.size === 1 && assets.get(unit) === 1n && next.owner === wallet.changeAddress.slice(2, 58) && next.refund === wallet.changeAddress && next.walletId === quote.walletId);
  const after = v.amount().coin();
  require2(after === integer2(quote.balanceAfterLovelace) && after >= 2000000n);
  if (opening) {
    require2(mint?.size === 1 && mint.get(unit) === 1n && after === integer2(intent.lovelace) && next.nextNonce === "0" && next.mandates.length === 0);
    return true;
  }
  require2(!mint?.size && prev.owner === next.owner && prev.refund === next.refund && prev.walletId === next.walletId && prev.tag === next.tag);
  let expected2 = prev;
  if (action === "topup" || action === "withdraw") {
    require2(after === before + (action === "topup" ? 1n : -1n) * integer2(intent.lovelace) && num(fields2(spendRedeemer.data(), 1, action === "topup" ? 1n : 2n).get(0)) === intent.lovelace);
  } else {
    require2(after === before);
    const old = prev.mandates.find((m2) => m2.shop === intent.shop), m = next.mandates.find((m2) => m2.shop === intent.shop);
    if (action === "mandate") {
      require2(m && m.enabled && m.tier === String(["sPlus", "sPro", "sUltra"].indexOf(intent.tier)) && m.amount === intent.lovelace && m.recipient === intent.recipientAddress && m.nonce === prev.nextNonce && eq(m.paid, old?.paid ?? null));
      const r = fields2(spendRedeemer.data(), 6, 3n);
      require2(bytes2(r.get(0), 32) === m.shop && num(r.get(1)) === m.tier && addr2(r.get(2)) === m.recipient && num(r.get(3)) === m.amount && bytes2(r.get(4), 64) === m.revision && bytes2(r.get(5), 64) === m.tag);
      require2(m.nextDue === (old?.nextDue ?? String(16556832e5 + body3.ttl() * 1e3)));
      expected2 = { ...prev, nextNonce: String(BigInt(prev.nextNonce) + 1n), mandates: old ? prev.mandates.map((x) => x.shop === intent.shop ? m : x) : [...prev.mandates, m] };
    } else if (action === "cancel") {
      const r = fields2(spendRedeemer.data(), 2, 4n);
      require2(bytes2(r.get(0), 32) === intent.shop && num(r.get(1)) === intent.nonce && old?.enabled && old.nonce === intent.nonce);
      expected2 = { ...prev, mandates: prev.mandates.map((x) => x.shop === intent.shop ? { ...x, enabled: false } : x) };
    } else if (action === "prune") {
      const r = fields2(spendRedeemer.data(), 2, 5n);
      require2(bytes2(r.get(0), 32) === intent.shop && num(r.get(1)) === intent.nonce && old && !old.enabled && old.nonce === intent.nonce && (!old.paid || BigInt(old.paid.until) <= BigInt(16556832e5 + body3.validityStartInterval() * 1e3)));
      expected2 = { ...prev, mandates: prev.mandates.filter((x) => x.shop !== intent.shop) };
    } else fail();
  }
  require2(eq(next, expected2));
  return true;
}

// ../extras/v2.pay-wallet-ledger.mjs
var V3_POLICY = reviewedPreviewPayWalletPin.policy;
var V3_SCRIPT = reviewedPreviewPayWalletPin.scriptAddress;
var V3_KEEPER = reviewedPreviewPayWalletPin.keeperPayment;
function reviewedPayWalletPin(url = globalThis.location?.href ?? payWalletPreviewOrigin) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (u.origin === payWalletPreviewOrigin) return reviewedPreviewPayWalletPin;
    if (u.origin === payWalletPublicOrigin && validReviewedPublicPayWalletPin(reviewedPublicPayWalletPin)) return reviewedPublicPayWalletPin;
    if (u.origin === payWalletPublicOrigin && validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin)) return reviewedPublicFinitePayWalletPin;
  } catch {
  }
  return null;
}
var BASE2 = "https://preprod.koios.rest/api/v1/";
var hash5 = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
var amount4 = (v) => typeof v === "string" && /^(0|[1-9][0-9]{0,15})$/.test(v);
var ix = (v) => Number.isSafeInteger(v) && v >= 0;
var cbor3 = (v) => typeof v === "string" && v.length > 0 && v.length <= 1e5 && v.length % 2 === 0 && /^[a-f0-9]+$/i.test(v);
var pinnedV3Terms = (t, url) => {
  const p = reviewedPayWalletPin(url);
  return !!p && Object.entries(payWalletTermFields).every(([k, v]) => t?.[k] === v) && t.policy === p.policy && t.scriptAddress === p.scriptAddress && t.keeperPayment === p.keeperPayment;
};
function makeIndependentV3Guard({ fetcher = fetch, load = () => import("/pay-wallet-v3-guard.mjs"), assertAssembled, payerAddress: payerAddress2, origin: origin2 = () => globalThis.location?.href ?? payWalletPreviewOrigin } = {}) {
  let audited = null, loading = null;
  async function init() {
    if (audited) return true;
    if (loading) return loading;
    loading = (async () => {
      try {
        const m = await load();
        if (typeof m.assertPinnedPayWalletV3Terms !== "function" || typeof m.assertPayWalletV3Quote !== "function" || typeof assertAssembled !== "function" || typeof payerAddress2 !== "function") return false;
        audited = m;
        return true;
      } catch {
        return false;
      } finally {
        loading = null;
      }
    })();
    return loading;
  }
  async function query(path, body3) {
    if (!["tip", "tx_info", "utxo_info"].includes(path)) throw Error("koios-route");
    const res = await fetcher(BASE2 + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), ...body3 ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body3) } : {} });
    if (!res.ok) throw Error("koios-unavailable");
    const rows = await res.json();
    if (!Array.isArray(rows)) throw Error("koios-response");
    return rows;
  }
  async function tip() {
    const rows = await query("tip");
    if (rows.length !== 1 || !ix(rows[0].block_no) || !ix(rows[0].abs_slot)) throw Error("koios-tip");
    return rows[0];
  }
  async function txInfo(txHash) {
    if (!hash5(txHash)) throw Error("bad-reference");
    return query("tx_info", { _tx_hashes: [txHash], _inputs: true, _assets: true, _scripts: true });
  }
  async function prior(quote, terms2, state2) {
    if (!pinnedV3Terms(terms2, origin2())) throw Error("policy-pin");
    const head = await tip();
    if (!ix(quote.validFromSlot) || !ix(quote.expiresAtSlot) || head.abs_slot < quote.validFromSlot || head.abs_slot + (quote.nativeProduct ? 50 : 0) >= quote.expiresAtSlot) throw Error("quote-expired-or-not-yet-valid");
    if (quote.action === "open") {
      if (quote.sourceVaultRef !== null || quote.priorDatumCbor !== null || !["not-created", "closed"].includes(state2?.state)) throw Error("unexpected-prior-state");
      return null;
    }
    const ref8 = quote.sourceVaultRef;
    if (!hash5(ref8?.txHash) || !ix(ref8?.outputIndex) || !hash5(quote.walletId) || state2?.state !== "open" || state2.confirmed !== true || state2.pendingTxHash || state2.walletId !== quote.walletId || state2.txHash !== ref8.txHash) throw Error("state-changed");
    const [rows, unspent] = await Promise.all([txInfo(ref8.txHash), query("utxo_info", { _utxo_refs: [ref8.txHash + "#" + ref8.outputIndex], _extended: false })]);
    if (rows.length !== 1 || unspent.length !== 1 || unspent[0].tx_hash !== ref8.txHash || unspent[0].tx_index !== ref8.outputIndex || unspent[0].is_spent !== false) throw Error("prior-spent-or-missing");
    const tx = rows[0];
    if (tx.tx_hash !== ref8.txHash || !ix(tx.block_height) || head.block_no - tx.block_height < 6 || !ix(tx.absolute_slot) || tx.absolute_slot > head.abs_slot || !Array.isArray(tx.plutus_contracts) || !tx.plutus_contracts.some((x2) => x2.script_hash === terms2.policy) || tx.plutus_contracts.some((x2) => x2.valid_contract !== true) || !Array.isArray(tx.outputs)) throw Error("prior-unconfirmed");
    const out = tx.outputs.filter((x2) => x2.tx_index === ref8.outputIndex);
    if (out.length !== 1) throw Error("prior-output");
    const x = out[0], asset = x.asset_list?.[0];
    if (x.payment_addr?.bech32 !== terms2.scriptAddress || x.asset_list?.length !== 1 || asset.policy_id !== terms2.policy || asset.asset_name !== quote.walletId || String(asset.quantity) !== "1" || !amount4(String(x.value)) || String(x.value) !== state2.balanceLovelace || x.reference_script || !cbor3(x.inline_datum?.bytes)) throw Error("prior-output");
    if (x.inline_datum.bytes.toLowerCase() !== quote.priorDatumCbor?.toLowerCase()) throw Error("prior-datum-mismatch");
    return { confirmed: true, unspent: true, address: terms2.scriptAddress, assetPolicy: terms2.policy, assetName: quote.walletId, txHash: ref8.txHash, outputIndex: ref8.outputIndex, lovelace: String(x.value), datumCbor: x.inline_datum.bytes.toLowerCase() };
  }
  const receipt = (p, r) => {
    const pin = reviewedPayWalletPin(origin2());
    return !!pin && r?.network === "preprod" && r.scheme === "dyad-pay-wallet-v3" && r.policy === pin.policy && r.walletId === p.walletId && p.policy === pin.policy && r.receipt?.txHash === p.txHash && ix(r.receipt.observedAtSlot);
  };
  async function confirmedReceipt(p, r) {
    if (!receipt(p, r) || r.receipt.state !== "confirmed" || r.receipt.confirmed !== true || !ix(r.receipt.block)) return false;
    const [head, rows] = await Promise.all([tip(), txInfo(p.txHash)]);
    const tx = rows[0];
    return rows.length === 1 && tx.tx_hash === p.txHash && ix(tx.block_height) && tx.block_height === r.receipt.block && head.block_no - tx.block_height >= 6 && ix(tx.absolute_slot) && tx.absolute_slot <= head.abs_slot && Array.isArray(tx.plutus_contracts) && tx.plutus_contracts.some((x) => x.script_hash === p.policy) && tx.plutus_contracts.every((x) => x.valid_contract === true);
  }
  async function expiredReceipt(p, r) {
    if (!receipt(p, r) || r.receipt.state !== "expired-unconfirmed" || r.receipt.confirmed !== false || r.receipt.observedAtSlot <= p.expiresAtSlot + 120) return false;
    const [head, rows] = await Promise.all([tip(), txInfo(p.txHash)]);
    return head.abs_slot > p.expiresAtSlot + 120 && rows.length === 0;
  }
  return {
    init,
    ready: () => !!audited,
    assertQuote: async (quote, terms2, intent, wallet, state2) => {
      if (!audited || !pinnedV3Terms(terms2, origin2())) throw Error("guard-unavailable");
      audited.assertPinnedPayWalletV3Terms(terms2, new URL(origin2()).origin);
      const priorLedger = await prior(quote, terms2, state2);
      const check9 = quote.nativeProduct ? audited.assertNativePayProductQuote : audited.assertPayWalletV3Quote;
      if (typeof check9 !== "function") throw Error("guard-unavailable");
      return check9({ quote, terms: terms2, intent, wallet, payerAddress: payerAddress2(wallet.changeAddress), priorLedger }, new URL(origin2()).origin);
    },
    assertAssembled: (...args) => {
      if (!audited) throw Error("guard-unavailable");
      return assertAssembled(...args);
    },
    confirmedReceipt,
    expiredReceipt,
    // Test harness can exercise strict independent reads without real signer.
    prior
  };
}

// ../core/scripts/evergreen-policy.mjs
var network = "preprod";
var version = "dyad-evergreen-v1";
var tiers = Object.freeze([
  Object.freeze({ id: "sPlus", lovelace: "10000000", mainnetAda: 1e3 }),
  Object.freeze({ id: "sPro", lovelace: "50000000", mainnetAda: 5e3 }),
  Object.freeze({ id: "sUltra", lovelace: "200000000", mainnetAda: 2e4 })
]);
var hash32 = /^[a-f0-9]{64}$/;
var decimal = /^(0|[1-9][0-9]{0,19})$/;
var index = (n) => Number.isSafeInteger(n) && n >= 0;
var getTier = (id4) => tiers.find((tier2) => tier2.id === id4);
var validTierLovelace = (value) => typeof value === "string" && decimal.test(value) && BigInt(value) >= 2000000n && BigInt(value) <= 1000000000000n;
var stakeLovelace = (offer) => offer.lovelace ?? getTier(offer.id).lovelace;
function stakeMarkerAmount(mark) {
  if (!Array.isArray(mark) || mark[0] !== version || mark[1] !== network || !getTier(mark[4])) return null;
  if (mark.length === 5 || mark.length === 10) return getTier(mark[4]).lovelace;
  return mark.length === 11 && mark[5] === "instant-v2" && validTierLovelace(mark[9]) && hash32.test(mark[10] ?? "") ? mark[9] : null;
}
function walletIdentity(address) {
  if (typeof address !== "string" || !/^00[a-f0-9]{112}$/.test(address)) return null;
  return { payment: address.slice(2, 58), stake: address.slice(58) };
}
var isSelf = (member, shop2) => member.payment === shop2.payment || member.stake === shop2.stake;
function historicalPoolRate(rows, currentEpoch) {
  if (!Array.isArray(rows) || !index(currentEpoch) || rows.length < 1 || rows.length > 6) return null;
  const newest = currentEpoch - 2;
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row?.epoch_no !== newest - i || !decimal.test(row.active_stake ?? "") || !decimal.test(row.deleg_rewards ?? "") || BigInt(row.active_stake) === 0n) return null;
    sum += Number(row.deleg_rewards) / Number(row.active_stake) * 365 / 5;
  }
  const annualRate = sum / rows.length;
  return Number.isFinite(annualRate) && annualRate >= 0 ? { annualRate, sampleCount: rows.length, fromEpoch: newest - rows.length + 1, toEpoch: newest } : null;
}
function activationQuote({ lovelace, annualRate, nowSeconds, epochStart, epochEnd, coinsPerUtxoSize }) {
  if (!decimal.test(lovelace ?? "") || !Number.isFinite(annualRate) || annualRate < 0 || ![nowSeconds, epochStart, epochEnd, coinsPerUtxoSize].every(Number.isSafeInteger) || coinsPerUtxoSize <= 0 || epochStart > nowSeconds || nowSeconds >= epochEnd || epochEnd - epochStart !== 432e3) return null;
  const seconds = epochEnd - nowSeconds + epochEnd - epochStart;
  const estimate = Math.floor(Number(lovelace) * annualRate * seconds / (365 * 86400));
  if (!Number.isSafeInteger(estimate) || estimate < 0 || estimate > Number(lovelace)) return null;
  const minimum = coinsPerUtxoSize * 227;
  return {
    activationLovelace: String(estimate >= minimum ? estimate : 0),
    activationEstimatedLovelace: String(estimate),
    activationMinimumLovelace: String(minimum),
    activationMode: estimate >= minimum ? "charged" : "waived",
    activationSeconds: seconds
  };
}

// src/native/pay-reads.mjs
var require3 = (x) => {
  if (!x) throw Error("unverified-pay-terms");
};
async function nativePayTerms(intent, fetcher = fetch) {
  require3(intent.action === "mandate" && /^[a-f0-9]{32}$/.test(intent.shop) && ["sPlus", "sPro", "sUltra"].includes(intent.tier) && /^00[a-f0-9]{112}$/.test(intent.recipientAddress) && validTierLovelace(intent.lovelace));
  const r = await fetcher("/api/native-wallet/stp-terms", { cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(1e4) });
  require3(r.ok);
  const data = await r.json();
  require3(Array.isArray(data.listings) && data.listings.length <= 80);
  const matches = data.listings.filter((x) => x.id === intent.shop);
  require3(matches.length === 1);
  const merchant = matches[0], offers = merchant.payOffers;
  require3(typeof merchant.name === "string" && merchant.name.length > 0 && merchant.name.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(merchant.name) && merchant.stakeRecipientAddress === intent.recipientAddress && Array.isArray(offers) && offers.length <= 3);
  const selected = offers.filter((x) => x.id === intent.tier && x.enabled === true);
  require3(selected.length === 1);
  const offer = selected[0];
  require3(offer.recipientAddress === intent.recipientAddress && offer.lovelace === intent.lovelace && offer.paymentDays === 30);
  return { id: merchant.id, name: merchant.name, tier: offer.id, recipientAddress: offer.recipientAddress, lovelace: offer.lovelace };
}

// ../core/scripts/wallet-preparation-guard.mjs
import { Ed25519PublicKey, Ed25519Signature, ready } from "@cardano-sdk/crypto";
import { Serialization as Serialization8 } from "@cardano-sdk/core";
var check3 = (x) => {
  if (!x) throw Error("wallet-preparation-intent");
};
var pattern = /^[0-9a-f]{64}$/;
var amount5 = (x) => {
  check3(typeof x === "string" && /^(0|[1-9][0-9]{0,15})$/.test(x));
  return BigInt(x);
};
var ref3 = (i) => String(i.transactionId()) + "#" + String(i.index());
var plain2 = (o) => !o.amount().multiasset()?.size && !o.datum() && !o.scriptRef();
var hex5 = (x) => Array.from(x, (v) => v.toString(16).padStart(2, "0")).join("");
function rawParts(cbor6) {
  check3(typeof cbor6 === "string" && cbor6.length <= 1e5 && cbor6.length % 2 === 0 && /^[0-9a-f]+$/i.test(cbor6));
  const r = new Serialization8.CborReader(cbor6);
  check3(r.readStartArray() === 4);
  const p = [];
  for (let i = 0; i < 4; i++) p.push(hex5(r.readEncodedValue()));
  r.readEndArray();
  check3(r.getBytesRemaining() === 0 && p[2] === "f5" && p[3] === "f6");
  const b = new Serialization8.CborReader(p[0]), keys = /* @__PURE__ */ new Set();
  b.readStartMap();
  while (b.peekState() !== Serialization8.CborReaderState.EndMap) {
    const k = b.readUInt();
    check3([0n, 1n, 2n, 3n, 8n, 14n, 15n].includes(k) && !keys.has(k));
    keys.add(k);
    b.readEncodedValue();
  }
  b.readEndMap();
  check3(b.getBytesRemaining() === 0 && [0n, 1n, 2n, 3n, 8n].every((k) => keys.has(k)));
  return p;
}
function verifyPreparationQuote({ quote, wallet, payerAddress: payerAddress2, requiredOrdinary, verified, head, protocol }) {
  check3(quote?.network === "preprod" && quote.action === "prepare-wallet" && pattern.test(quote.txHash) && wallet?.networkId === 0 && /^00[0-9a-f]{112}$/.test(wallet.changeAddress) && payerAddress2.startsWith("addr_test1") && Array.isArray(wallet.utxos) && Array.isArray(verified));
  const parts3 = rawParts(quote.unsignedCbor);
  check3(parts3[1] === "a0");
  const tx = Serialization8.Transaction.fromCbor(quote.unsignedCbor), b = tx.body();
  check3(tx.getId() === quote.txHash && tx.isValid() && !tx.auxiliaryData() && b.ttl() === quote.expiresAtSlot && b.validityStartInterval() === quote.validFromSlot && Number.isSafeInteger(head?.slot) && head.slot >= b.validityStartInterval() && head.slot + 20 < b.ttl() && b.ttl() - b.validityStartInterval() === 120 && (b.networkId() == null || b.networkId() === 0));
  const signers = b.requiredSigners()?.values() ?? [];
  check3(signers.length <= 1 && signers.every((k) => k.toCore() === wallet.changeAddress.slice(2, 58)));
  const proof2 = new Map(verified.map((i) => [refKey(i), i]));
  check3(proof2.size === verified.length);
  const sources = new Map(wallet.utxos.map((raw2) => {
    const u = Serialization8.TransactionUnspentOutput.fromCbor(raw2);
    return [ref3(u.input()), u.output()];
  }));
  check3(sources.size === wallet.utxos.length);
  const inputs = b.inputs().values();
  check3(inputs.length >= 1 && inputs.length <= 32 && new Set(inputs.map(ref3)).size === inputs.length && inputs.length === proof2.size);
  let sum = 0n;
  for (const i of inputs) {
    const k = ref3(i), o = sources.get(k), p = proof2.get(k);
    check3(o && p?.confirmed === true && p.unspent === true && p.address === payerAddress2 && plain2(o) && o.toCore().address === payerAddress2 && o.amount().coin() === amount5(p.lovelace));
    sum += o.amount().coin();
  }
  const outputs = b.outputs(), fee = b.fee(), change = amount5(quote.changeLovelace);
  check3(outputs.length === 2 && outputs.every((o) => plain2(o) && o.toCore().address === payerAddress2) && outputs[0].amount().coin() === collateralCoin && outputs[1].amount().coin() === change && amount5(quote.collateralLovelace) === collateralCoin && fee === amount5(quote.feeLovelace) && fee > 0n && fee <= splitFeeCap && sum === collateralCoin + change + fee && amount5(quote.inputLovelace) === sum && change >= requiredOrdinary && change >= collateralCoin);
  check3(protocol?.epoch === head.epoch && ["minFeeA", "minFeeB", "coinsPerUtxoSize", "maxTxSize"].every((k) => Number.isSafeInteger(protocol[k]) && protocol[k] > 0));
  const size = quote.unsignedCbor.length / 2;
  check3(size + 110 <= protocol.maxTxSize && fee >= BigInt(protocol.minFeeA) * BigInt(size) + BigInt(protocol.minFeeB));
  for (const o of outputs) check3(o.amount().coin() >= BigInt(protocol.coinsPerUtxoSize) * BigInt(160 + o.toCbor().length / 2));
  return { txHash: quote.txHash, fee, change, collateralIndex: 0, changeIndex: 1 };
}
async function verifyPreparationAssembled({ quote, signedCbor, protocol, assertAssembled, owner: owner4 }) {
  assertAssembled(quote.unsignedCbor, signedCbor, quote.txHash);
  const tx = Serialization8.Transaction.fromCbor(signedCbor);
  check3(tx.witnessSet().vkeys()?.size() === 1 && signedCbor.length / 2 <= protocol.maxTxSize && tx.body().fee() >= BigInt(protocol.minFeeA) * BigInt(signedCbor.length / 2) + BigInt(protocol.minFeeB));
  const witnesses = tx.witnessSet().vkeys().values(), w = witnesses[0];
  check3(/^00[0-9a-f]{112}$/.test(owner4));
  await ready();
  const pub = Ed25519PublicKey.fromHex(w.vkey());
  check3(pub.hash().hex() === owner4.slice(2, 58) && pub.verify(Ed25519Signature.fromHex(w.signature()), quote.txHash));
  return true;
}

// ../core/scripts/wallet-preparation-browser.mjs
function createPreparationBrowserGuard({ fetcher = fetch, now = Date.now, payerAddress: payerAddress2 } = {}) {
  const ledger = createWalletPreparationLedger(fetcher, now), ready2 = () => typeof payerAddress2 === "function";
  async function assertQuote2(quote, wallet, requiredOrdinary) {
    if (!ready2() || !/^00[0-9a-f]{112}$/.test(wallet?.changeAddress ?? "")) throw Error("wallet-preparation-address");
    const owner4 = payerAddress2(wallet.changeAddress), head = await ledger.tip();
    const [protocol, verified] = await Promise.all([ledger.protocol(head), ledger.proof(quote.inputs, owner4, head)]);
    return verifyPreparationQuote({ quote, wallet, payerAddress: owner4, requiredOrdinary: BigInt(requiredOrdinary), verified, head, protocol });
  }
  async function assertAssembled(quote, signedCbor, owner4) {
    const head = await ledger.tip();
    if (head.slot + 20 >= quote.expiresAtSlot) throw Error("wallet-preparation-stale");
    const protocol = await ledger.protocol(head);
    return verifyPreparationAssembled({ quote, signedCbor, protocol, assertAssembled: assertAssembledPreview, owner: owner4 });
  }
  async function confirm(receipt, owner4) {
    if (!ready2() || !/^00[0-9a-f]{112}$/.test(owner4) || receipt.owner !== owner4) throw Error("wallet-preparation-address");
    return ledger.confirm(receipt, payerAddress2(owner4));
  }
  return { ready: ready2, assertQuote: assertQuote2, assertAssembled, confirm };
}

// src/native/policy.mjs
var payerAddress = (address) => Cardano2.Address.fromBytes(address).toBech32();
var check4 = (x) => {
  if (!x) throw Error("unsupported-wallet-operation");
};
var money = (n) => String(n / 1000000n) + "." + String(n % 1000000n).padStart(6, "0") + " tADA";
var summary = ({ cbor: cbor6, verified }) => {
  const tx = Serialization9.Transaction.fromCbor(cbor6), body3 = tx.body();
  return { operation: verified, network: "Cardano Preprod", fee: money(body3.fee()), outputs: body3.outputs().map((x) => ({ address: x.toCore().address, coin: money(x.amount().coin()), assets: x.amount().multiasset()?.size ?? 0 })), collateral: body3.totalCollateral() === void 0 ? null : money(body3.totalCollateral()), hash: tx.getId() };
};
function nativePolicy({ fetcher = fetch, now = Date.now, stp = null } = {}) {
  const parent = nativePin.parent;
  const guard = makeIndependentV3Guard({
    fetcher,
    payerAddress,
    origin: () => parent,
    assertAssembled: assertAssembledPreview,
    load: async () => ({ assertPinnedPayWalletV3Terms: (t) => assertPinnedPayWalletV3Terms(t, parent), assertPayWalletV3Quote: (q) => assertPayWalletV3Quote(q, parent), assertNativePayProductQuote: (q) => assertNativePayProductQuote(q, parent) })
  });
  const manualGuard = makeIndependentV3Guard({
    fetcher,
    payerAddress,
    origin: () => parent,
    assertAssembled: assertAssembledPreview,
    load: async () => ({ assertPinnedPayWalletV3Terms: (t) => assertPinnedPayWalletV3Terms(t, parent), assertPayWalletV3Quote: (q) => assertNativeManualOwnerQuote(q, parent) })
  });
  const prep = createPreparationBrowserGuard({ fetcher, now, payerAddress });
  return {
    async manualOwnerTransaction({ cbor: cbor6, hash: hash16, address, snapshot, intentEnvelope: e }) {
      check4(snapshot.verifiedPreprod === true && snapshot.network === "preprod" && snapshot.address === address && e?.kind === "native-manual-owner" && ["open", "topup", "close"].includes(e.intent?.action) && e.quote?.unsignedCbor === cbor6 && e.quote.txHash === hash16 && e.intent.action === e.quote.action);
      const wallet = { networkId: 0, changeAddress: address, utxos: snapshot.utxos };
      check4(await manualGuard.init());
      check4(await manualGuard.assertQuote(e.quote, e.terms, e.intent, wallet, e.state));
      return { hash: hash16, stakeApproved: false, display: {
        ...summary({ cbor: cbor6, verified: "Pay Smart Wallet \xB7 " + e.intent.action }),
        requestedDeposit: e.intent.action === "close" ? null : money(BigInt(e.intent.lovelace)),
        verifiedVaultBalanceBefore: money(BigInt(e.quote.balanceBeforeLovelace)),
        verifiedVaultBalanceAfter: money(BigInt(e.quote.balanceAfterLovelace)),
        verifiedRefund: e.intent.action === "close" ? money(BigInt(e.quote.refundLovelace)) : null,
        collateralAtRiskIfScriptFails: money(BigInt(e.quote.collateralAtRiskLovelace)),
        collateralInput: money(BigInt(e.quote.collateralInputLovelace)),
        collateralReturnIfScriptFails: money(BigInt(e.quote.collateralReturnLovelace)),
        walletId: e.quote.walletId,
        expiresAtSlot: e.quote.expiresAtSlot
      } };
    },
    async transaction({ cbor: cbor6, hash: hash16, address, snapshot, intentEnvelope: e }) {
      check4(snapshot.verifiedPreprod === true && snapshot.network === "preprod" && snapshot.address === address && e && typeof e === "object");
      const wallet = { networkId: 0, changeAddress: address, utxos: snapshot.utxos };
      if (e.kind === "pay-wallet-v3") {
        check4(e.quote?.unsignedCbor === cbor6 && e.quote.txHash === hash16 && e.intent?.action === e.quote.action);
        check4(await guard.init());
        check4(await guard.assertQuote(e.quote, e.terms, e.intent, wallet, e.state));
        const merchant = e.intent.action === "mandate" ? await nativePayTerms(e.intent, fetcher) : null;
        return { hash: hash16, stakeApproved: false, display: { ...summary({ cbor: cbor6, verified: "Pay Smart Wallet \xB7 " + e.intent.action }), walletId: e.quote.walletId, merchant: merchant?.name ?? e.intent.shop ?? null, shop: merchant?.id ?? null, tier: merchant?.tier ?? e.intent.tier ?? null, recipient: merchant ? payerAddress(merchant.recipientAddress) : null, amountLovelace: merchant?.lovelace ?? null, cycle: e.intent.action === "mandate" ? "30 days until cancelled" : null, refund: e.intent.action === "close" ? money(BigInt(e.quote.refundLovelace)) : null, vaultBefore: money(BigInt(e.quote.balanceBeforeLovelace)), vaultAfter: money(BigInt(e.quote.balanceAfterLovelace)), collateralAtRisk: money(BigInt(e.quote.collateralAtRiskLovelace)), expiresAtSlot: e.quote.expiresAtSlot } };
      }
      if (e.kind === "wallet-preparation") {
        check4(e.quote?.unsignedCbor === cbor6 && e.quote.txHash === hash16 && typeof e.requiredOrdinary === "string");
        check4(await prep.assertQuote(e.quote, wallet, e.requiredOrdinary));
        return { hash: hash16, stakeApproved: false, display: summary({ cbor: cbor6, verified: "Prepare independent collateral (self-transfer)" }) };
      }
      if (e.kind === "stake-to-perk" && stp) {
        const result = await stp({ cbor: cbor6, hash: hash16, address, snapshot, intentEnvelope: e });
        check4(result?.hash === hash16);
        return result;
      }
      throw Error("unsupported-wallet-operation");
    },
    async message({ address, payload }) {
      if (typeof payload !== "string" || payload.length > 3e3 || !/^(?:[a-f0-9]{2})+$/.test(payload)) return false;
      const bytes7 = Buffer2.from(payload, "hex"), message2 = bytes7.toString("utf8");
      if (!Buffer2.from(message2).equals(bytes7) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message2)) return false;
      const lines = message2.split("\n"), [version2, network2, op, origin2, owner4, nonce, expiry] = lines;
      if (version2 !== "Dyad dyad-evergreen-v1" || network2 !== "preprod" || !["register", "publish", "unlist", "profile", "access", "pay-access", "pay-portfolio"].includes(op) || origin2 !== parent || owner4 !== address || !/^[a-zA-Z0-9_-]{22}$/.test(nonce) || !Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= now() || Date.parse(expiry) > now() + 1e5) return false;
      if (op === "pay-portfolio" && (lines.length !== 8 || lines[7] !== "Read my Pay memberships and my merchant Pay totals (no transaction, revocable, up to 8 hours)")) return false;
      return true;
    }
  };
}

// ../extras/v2.pay-product-release.mjs
import { createHash as createHash2, createPublicKey as createPublicKey3, verify as verify3 } from "node:crypto";
var productReleaseOperatorPin = "795f14337261b77f971dc96a88992d4c0f2ea1137731a3515164b09ad5146d32";
var productReleaseProtocol = "dyad-native-pay-product-release-v1";
var productReleasePath = "/api/v2/evergreen/native-pay-product-release";
var fields3 = ["protocol", "revision", "issuedAt", "expiresAt", "release", "network", "ownerId", "ownerSlug", "parentProjectId", "parentDeploymentId", "parentCommitSha", "parentOrigin", "parentRef", "parentEnvironment", "signerProjectId", "signerProjectSlug", "signerDeploymentId", "signerSourceSha256", "signerOrigin", "signerEnvironment", "audience", "ownerScopeCommitment", "signerOwnerScopeCommitment", "signerPublicKey", "mode", "status", "writes"];
var immutable = fields3.filter((k) => !["revision", "issuedAt", "expiresAt", "mode", "status", "writes"].includes(k));
var exact = (x, ks) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === ks.length && ks.every((k) => Object.hasOwn(x, k));
var hex6 = (x, n) => typeof x === "string" && new RegExp("^[a-f0-9]{" + n + "}$").test(x);
var int2 = (x) => Number.isSafeInteger(x) && x >= 0;
var dpl = (x) => typeof x === "string" && /^dpl_[A-Za-z0-9]{12,80}$/.test(x);
var need7 = (x) => {
  if (!x) throw Error("product-release-denied");
};
var digest = (x) => createHash2("sha256").update(productCanonical(x)).digest("hex");
var productReleaseBytes = (m) => Buffer.from(productCanonical([productReleaseProtocol, m]), "utf8");
var rank = (m) => m.status !== true ? 0 : m.writes !== true ? 1 : m.mode === "recovery" ? 2 : 3;
function shapeProductRelease(m) {
  return exact(m, fields3) && m.protocol === productReleaseProtocol && int2(m.revision) && m.revision > 0 && int2(m.issuedAt) && int2(m.expiresAt) && m.expiresAt > m.issuedAt && m.expiresAt - m.issuedAt <= 9e5 && hex6(m.release, 64) && m.network === "preprod" && m.ownerId === "team_6rs1KeTK7oIfAiubUPSel9pp" && m.ownerSlug === "uni-ser-vity" && m.parentProjectId === "prj_EYivUZaVUygMTVNrrihY5OFMLzhj" && dpl(m.parentDeploymentId) && hex6(m.parentCommitSha, 40) && m.parentOrigin === productParent && m.parentRef === "main" && m.parentEnvironment === "production" && m.signerProjectId === "prj_hmy6aB9OSEPxGFx52cJes1zDKoQp" && m.signerProjectSlug === "dyad-native-wallet-preprod" && dpl(m.signerDeploymentId) && m.signerDeploymentId !== m.parentDeploymentId && hex6(m.signerSourceSha256, 64) && m.signerOrigin === productSigner && m.signerEnvironment === "production" && m.audience === productAudience && hex6(m.ownerScopeCommitment, 64) && hex6(m.signerOwnerScopeCommitment, 64) && hex6(m.signerPublicKey, 64) && typeof m.status === "boolean" && typeof m.writes === "boolean" && ["active", "recovery", "off"].includes(m.mode) && (!m.writes ? m.mode === "off" : m.status && m.mode !== "off");
}
function productReleaseSelf(m, role, env, origin2) {
  if (role === "parent") return origin2 === m.parentOrigin && env.VERCEL_PROJECT_ID === m.parentProjectId && env.VERCEL_DEPLOYMENT_ID === m.parentDeploymentId && env.VERCEL_ENV === m.parentEnvironment && env.VERCEL_GIT_COMMIT_REF === m.parentRef && env.VERCEL_GIT_COMMIT_SHA === m.parentCommitSha;
  if (role === "signer") return origin2 === m.signerOrigin && env.VERCEL_PROJECT_ID === m.signerProjectId && env.VERCEL_DEPLOYMENT_ID === m.signerDeploymentId && env.VERCEL_ENV === m.signerEnvironment && env.DYAD_NATIVE_SIGNER_SOURCE_SHA256 === m.signerSourceSha256;
  return false;
}
var validProductReleaseEnvelope = (x) => exact(x, ["manifest", "signature"]) && shapeProductRelease(x.manifest) && hex6(x.signature, 128);
var validProductReleaseFloor = (x) => exact(x, ["release", "revision", "digest", "scope", "rank"]) && hex6(x.release, 64) && int2(x.revision) && x.revision > 0 && hex6(x.digest, 64) && hex6(x.scope, 64) && int2(x.rank) && x.rank <= 3;
function productReleaseFloor(envelope) {
  const m = envelope.manifest;
  return { release: m.release, revision: m.revision, digest: digest(envelope), scope: digest(immutable.map((k) => m[k])), rank: rank(m) };
}
function nextProductReleaseFloor(old, next) {
  if (!validProductReleaseFloor(next)) return null;
  if (old == null) return next;
  if (!validProductReleaseFloor(old) || next.release !== old.release || next.scope !== old.scope || next.revision < old.revision || next.rank > old.rank) return null;
  if (next.revision === old.revision) return next.digest === old.digest ? old : null;
  return next;
}
function createProductReleaseReader({ role, env, origin: origin2, readEnvelope, admitFloor, operatorPublicKey = productReleaseOperatorPin, clock = Date.now } = {}) {
  if (!hex6(operatorPublicKey, 64) || typeof readEnvelope !== "function" || typeof admitFloor !== "function") return null;
  const key = createPublicKey3({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(operatorPublicKey, "hex")]), format: "der", type: "spki" });
  let observed = null;
  async function read() {
    try {
      const e = await readEnvelope(), m = e?.manifest;
      need7(validProductReleaseEnvelope(e) && productReleaseSelf(m, role, env, origin2) && verify3(null, productReleaseBytes(m), key, Buffer.from(e.signature, "hex")));
      const current = () => m.issuedAt <= clock() + 1e3 && m.expiresAt > clock();
      need7(current());
      const floor = productReleaseFloor(e);
      need7(nextProductReleaseFloor(observed, floor) && await admitFloor(floor) === true && current() && nextProductReleaseFloor(observed, floor));
      observed = floor;
      return Object.freeze({ manifest: Object.freeze({ ...m }), signature: e.signature, digest: floor.digest });
    } catch {
      return null;
    }
  }
  return Object.freeze({ read, assertRecord: async (previous) => {
    const active2 = await read();
    return !!active2 && active2.digest === previous?.digest;
  }, assertActive: async (previous, permission) => {
    const active2 = await read();
    return !!active2 && active2.digest === previous?.digest && active2.manifest.status === true && (permission === "status" || permission === "writes" && active2.manifest.writes === true);
  } });
}
var productReleaseReadVersion = "dyad-native-pay-product-release-read-v1";
var productReleaseReadAudience = productParent + productReleasePath;
var productReleaseReadHeader = "x-dyad-native-pay-product-release-oidc";
var productReleaseReadBytes = ({ version: version2, issuedAt, nonce }) => Buffer.from(productCanonical([version2, issuedAt, nonce]));
var productReleaseReplyBytes = ({ version: version2, issuedAt, nonce, envelope }) => Buffer.from(productCanonical([version2, issuedAt, nonce, envelope]));
var productTermsPath = "/api/v2/evergreen/native-terms";
var productTermsAudience = productParent + productTermsPath;
var productTermsHeader = "x-dyad-native-pay-product-terms-oidc";

// ../extras/v2.stp-product-release.mjs
import { createHash as createHash3, createPublicKey as createPublicKey4, verify as verify4 } from "node:crypto";
var stpReleaseProtocol = "dyad-native-stp-product-release-v1";
var stpOperatorPin = "9513e7b643d969e88644d1d3a847c95c49864e77405c989cb6c467e2a8a40b88";
var fields4 = ["protocol", "release", "pair", "revision", "issuedAt", "expiresAt", "network", "kind", "actions", "status", "mode"];
var hex7 = (x, n) => typeof x === "string" && x.length === n && /^[a-f0-9]+$/.test(x);
var digest2 = (x) => createHash3("sha256").update(stpCanonical(x)).digest("hex");
var int3 = (x) => Number.isSafeInteger(x) && x >= 0;
var need8 = (x) => {
  if (!x) throw Error("stp-release-denied");
};
var pairKeys = ["release", "network", "ownerId", "ownerSlug", "parentProjectId", "parentDeploymentId", "parentCommitSha", "parentOrigin", "parentRef", "parentEnvironment", "signerProjectId", "signerProjectSlug", "signerDeploymentId", "signerSourceSha256", "signerOrigin", "signerEnvironment", "audience", "ownerScopeCommitment", "signerOwnerScopeCommitment", "signerPublicKey"];
function stpPair(m) {
  need8(shapeProductRelease(m));
  return digest2([stpReleaseProtocol, "pair", ...pairKeys.map((k) => m[k])]);
}
var stpReleaseBytes = (m) => Buffer.from(stpCanonical([stpReleaseProtocol, m]), "utf8");
function shapeStpRelease(m) {
  return stpExact(m, fields4) && m.protocol === stpReleaseProtocol && stpHash(m.release) && stpHash(m.pair) && int3(m.revision) && m.revision > 0 && int3(m.issuedAt) && int3(m.expiresAt) && m.expiresAt > m.issuedAt && m.expiresAt - m.issuedAt <= 9e5 && m.network === "preprod" && m.kind === "stake-to-perk" && Array.isArray(m.actions) && m.actions.length === 2 && m.actions.every((x, i) => x === stpActions[i]) && typeof m.status === "boolean" && ["active", "recovery", "off"].includes(m.mode) && (m.status || m.mode === "off");
}
var validStpReleaseEnvelope = (e) => stpExact(e, ["manifest", "signature"]) && shapeStpRelease(e.manifest) && hex7(e.signature, 128);
var validStpReleaseFloor = (x) => stpExact(x, ["release", "pair", "revision", "digest", "rank"]) && stpHash(x.release) && stpHash(x.pair) && stpHash(x.digest) && int3(x.revision) && x.revision > 0 && int3(x.rank) && x.rank <= 3;
function stpReleaseFloor(e) {
  need8(validStpReleaseEnvelope(e));
  const m = e.manifest;
  return { release: m.release, pair: m.pair, revision: m.revision, digest: digest2(e), rank: !m.status ? 0 : m.mode === "off" ? 1 : m.mode === "recovery" ? 2 : 3 };
}
function nextStpReleaseFloor(old, next) {
  if (!validStpReleaseFloor(next)) return null;
  if (old == null) return next;
  if (!validStpReleaseFloor(old) || old.release !== next.release || old.pair !== next.pair || old.revision > next.revision || old.rank < next.rank) return null;
  if (old.revision === next.revision) return old.digest === next.digest ? old : null;
  return next;
}
function stpAllows(m, action) {
  return shapeStpRelease(m) && m.status && stpActions.includes(action) && (m.mode === "active" || m.mode === "recovery" && action === "exit");
}
function createStpReleaseReader({ role, env, origin: origin2, readVerifiedPair, readEnvelope, admitFloor, operatorPublicKey = stpOperatorPin, clock = Date.now } = {}) {
  if (!stpHash(operatorPublicKey) || ![readVerifiedPair, readEnvelope, admitFloor, clock].every((f) => typeof f === "function")) return null;
  const key = createPublicKey4({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(operatorPublicKey, "hex")]), format: "der", type: "spki" });
  let observed = null;
  async function read() {
    try {
      const [pair, e] = await Promise.all([readVerifiedPair(), readEnvelope()]), m = e?.manifest;
      need8(pair?.manifest && stpHash(pair.digest) && productReleaseSelf(pair.manifest, role, env, origin2) && validStpReleaseEnvelope(e) && m.pair === stpPair(pair.manifest) && verify4(null, stpReleaseBytes(m), key, Buffer.from(e.signature, "hex")));
      const fresh = () => m.issuedAt <= clock() + 1e3 && m.expiresAt > clock() && pair.manifest.issuedAt <= clock() + 1e3 && pair.manifest.expiresAt > clock();
      need8(fresh());
      const floor = stpReleaseFloor(e);
      need8(nextStpReleaseFloor(observed, floor) && await admitFloor(floor) === true && fresh() && nextStpReleaseFloor(observed, floor));
      observed = floor;
      return Object.freeze({ manifest: Object.freeze({ ...m, actions: Object.freeze([...m.actions]) }), signature: e.signature, digest: floor.digest, pairDigest: pair.digest, pair });
    } catch {
      return null;
    }
  }
  return Object.freeze({ read, async assert(previous, permission) {
    const r = await read();
    return Boolean(r && r.digest === previous?.digest && r.pairDigest === previous?.pairDigest && r.manifest.status && (permission === "status" || stpAllows(r.manifest, permission)));
  } });
}
var stpReleaseReadVersion = "dyad-native-stp-product-release-read-v1";
var stpReleaseReadBytes = ({ version: version2, issuedAt, nonce }) => Buffer.from(stpCanonical([version2, issuedAt, nonce]));
var stpReleaseReplyBytes = ({ version: version2, issuedAt, nonce, envelope }) => Buffer.from(stpCanonical([version2, issuedAt, nonce, envelope]));

// src/native/v3-pay-product-release-read.mjs
import { request as httpsRequest2 } from "node:https";
import { getVercelOidcToken as getVercelOidcToken2 } from "@vercel/oidc";
import { randomBytes as randomBytes2, createHmac as createHmac2, timingSafeEqual as timingSafeEqual3 } from "node:crypto";
var need9 = (x) => {
  if (!x) throw Error("native-product-release-read-denied");
};
var jwt = (x) => typeof x === "string" && x.length <= 16384 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
function strictRead({ request = httpsRequest2, target, method, headers: headers3, body: body3, max, timeout = 5e3 }) {
  return new Promise((resolve, reject) => {
    let req2, res, done = false;
    const end = (success, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!success) {
        res?.destroy();
        req2?.destroy();
        reject(Error("native-product-release-read-denied"));
      } else resolve(value);
    };
    const timer = setTimeout(() => end(false), timeout);
    try {
      req2 = request(new URL(target), { method, headers: headers3, agent: false, rejectUnauthorized: true }, (r) => {
        res = r;
        if (done) {
          r.destroy();
          return;
        }
        if (r.statusCode !== 200 || !String(r.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return end(false);
        let size = 0;
        const chunks = [];
        r.on("error", () => end(false));
        r.on("aborted", () => end(false));
        r.on("data", (b) => {
          size += b.length;
          if (size > max) end(false);
          else chunks.push(Buffer.from(b));
        });
        r.on("end", () => {
          try {
            end(true, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size))));
          } catch {
            end(false);
          }
        });
        r.on("close", () => {
          if (!r.complete) end(false);
        });
      });
      req2.on("error", () => end(false));
      req2.end(body3);
    } catch {
      end(false);
    }
  });
}
function createProductReleaseRead({ key, termsSecret, clock = Date.now, token: token4 = getVercelOidcToken2, request = httpsRequest2 } = {}) {
  if (!productHash(key) || !productHash(termsSecret) || key === termsSecret) return null;
  const mac2 = (x) => createHmac2("sha256", Buffer.from(key, "hex")).update(x).digest("hex");
  const equal2 = (a, b) => productHash(a) && productHash(b) && timingSafeEqual3(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  const headers3 = async (audience, name) => {
    const [custom, trusted] = await Promise.all([token4({ audience, jti: randomBytes2(32).toString("hex"), skipCache: true }), token4()]);
    need9(jwt(custom) && jwt(trusted));
    return { [name]: custom, "x-vercel-trusted-oidc-idp-token": trusted };
  };
  return Object.freeze({
    async readEnvelope(stp = false) {
      const h = await headers3(productReleaseReadAudience, productReleaseReadHeader), issuedAt = clock(), nonce = randomBytes2(32).toString("hex");
      const input = { version: stp ? stpReleaseReadVersion : productReleaseReadVersion, issuedAt, nonce }, body3 = Buffer.from(JSON.stringify({ ...input, mac: mac2((stp ? stpReleaseReadBytes : productReleaseReadBytes)(input)) }));
      const x = await strictRead({ request, target: productReleaseReadAudience, method: "POST", headers: { ...h, "content-type": "application/json", "content-length": String(body3.length) }, body: body3, max: 8e3, timeout: 15e3 });
      need9(productExact(x, ["version", "issuedAt", "nonce", "envelope", "mac"]) && x.version === input.version && x.nonce === nonce && Number.isSafeInteger(x.issuedAt) && x.issuedAt >= issuedAt - 1e3 && x.issuedAt <= clock() + 1e3 && clock() - issuedAt <= 15e3 && equal2(x.mac, mac2((stp ? stpReleaseReplyBytes : productReleaseReplyBytes)(x))));
      return x.envelope;
    },
    async terms() {
      const h = await headers3(productTermsAudience, productTermsHeader);
      const x = await strictRead({ request, target: productTermsAudience, method: "GET", headers: { ...h, "x-dyad-native-terms-token": termsSecret }, max: 262144, timeout: 1e4 });
      need9(x?.network === "preprod" && Array.isArray(x.listings) && x.listings.length <= 80);
      return { listings: x.listings };
    }
  });
}

// src/native/v3-pay-product-release-floor.mjs
function createSignerProductReleaseFloor({ pool: pool3, clock = Date.now } = {}) {
  if (typeof pool3?.connect !== "function") return null;
  return async (next) => {
    if (!validProductReleaseFloor(next)) return false;
    const { revision, digest: digest4, release, rank: rank2, scope: scopeDigest } = next;
    const c = await pool3.connect();
    try {
      await c.query("begin");
      await c.query("select pg_advisory_xact_lock(hashtextextended('dyad-native-pay-product-release-floor-v1',0))");
      const previous = (await c.query("select revision,digest,release,rank,scope_digest from dyad_native.pay_product_release_floor where scope='preprod'")).rows[0];
      const oldFloor = previous ? { revision: Number(previous.revision), digest: previous.digest, release: previous.release, rank: previous.rank, scope: previous.scope_digest } : null;
      if (!nextProductReleaseFloor(oldFloor, next)) {
        await c.query("rollback");
        return false;
      }
      let ok = false;
      if (!previous) {
        ok = (await c.query("insert into dyad_native.pay_product_release_floor(scope,revision,digest,release,rank,scope_digest) values('preprod',$1,$2,$3,$4,$5) on conflict do nothing returning revision", [revision, digest4, release, rank2, scopeDigest])).rows.length === 1;
      } else {
        const old = Number(previous.revision);
        if (revision === old) ok = previous.digest === digest4 && previous.release === release && previous.rank === rank2 && previous.scope_digest === scopeDigest;
        else if (revision > old && previous.release === release && previous.scope_digest === scopeDigest && rank2 <= previous.rank) {
          ok = (await c.query("update dyad_native.pay_product_release_floor set revision=$1,digest=$2,rank=$3 where scope='preprod' and revision=$4 and digest=$5 returning revision", [revision, digest4, rank2, old, previous.digest])).rows.length === 1;
        }
      }
      if (!ok) {
        await c.query("rollback");
        return false;
      }
      await c.query("commit");
      return true;
    } catch {
      try {
        await c.query("rollback");
      } catch {
      }
      return false;
    } finally {
      c.release();
    }
  };
}

// src/native/read-handoff-scope.mjs
import { createPrivateKey, createPublicKey as createPublicKey5 } from "node:crypto";
var reviewedReadHandoffPins = Object.freeze({
  parentPublicKey: "e3566d1ecaeff01178819c5840f9cf2025b1ba70ae819b8dbd53560fd4efa254",
  signerPublicKey: "960bc386fbb60ee3ffd4844e851aed04ca9d01750b8f4c82d1728fa8e525fcd9"
});
var hex8 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
function readHandoffScope(env, pins = reviewedReadHandoffPins) {
  try {
    if (!signerStageAllowed(env, nativePin) || env.DYAD_NATIVE_PASSKEYS_ENABLED !== "1" || env.DYAD_NATIVE_PASSKEY_RECOVERY_MANAGEMENT_ENABLED !== "1" || !hex8(pins.parentPublicKey) || !hex8(pins.signerPublicKey) || pins.parentPublicKey === pins.signerPublicKey || env.DYAD_NATIVE_READ_HANDOFF_PARENT_PUBLIC_KEY !== pins.parentPublicKey || !hex8(env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED)) return null;
    const seed = env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED;
    if (seed === env.DYAD_NATIVE_TERMS_SHARED_SECRET || seed === env.DYAD_NATIVE_GOOGLE_CLIENT_SECRET) return null;
    const key = createPrivateKey({ format: "der", type: "pkcs8", key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed, "hex")]) });
    if (createPublicKey5(key).export({ format: "der", type: "spki" }).subarray(-32).toString("hex") !== pins.signerPublicKey) return null;
    return Object.freeze({ enabled: env.DYAD_NATIVE_READ_HANDOFF_ENABLED === "1", parentPublicKey: pins.parentPublicKey, signerPublicPin: pins.signerPublicKey, signerSeed: seed });
  } catch {
    return null;
  }
}
var reviewedPublicReadHandoffPins = Object.freeze({ parentPublicKey: "d0ab8054f0164503d5b9d05a1590f92e0eef9a05c0bce1458c93d17facbf4bae", signerPublicKey: "5009636c1bcd843c7480465ff312485f658f86abede53766b02b659e7882ce27" });
function publicReadHandoffScope(env, pins = reviewedPublicReadHandoffPins) {
  try {
    if (!signerStageAllowed(env, nativePin) || env.DYAD_NATIVE_PASSKEYS_ENABLED !== "1" || env.DYAD_NATIVE_PASSKEY_RECOVERY_MANAGEMENT_ENABLED !== "1" || !pins || !hex8(pins.parentPublicKey) || !hex8(pins.signerPublicKey) || pins.parentPublicKey === pins.signerPublicKey || [pins.parentPublicKey, pins.signerPublicKey].some((x) => Object.values(reviewedReadHandoffPins).includes(x)) || env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_PARENT_PUBLIC_KEY !== pins.parentPublicKey || !hex8(env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_SIGNER_SEED)) return null;
    const seed = env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_SIGNER_SEED;
    if ([env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED, env.DYAD_NATIVE_TERMS_SHARED_SECRET, env.DYAD_NATIVE_GOOGLE_CLIENT_SECRET].includes(seed)) return null;
    const key = createPrivateKey({ format: "der", type: "pkcs8", key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed, "hex")]) });
    if (createPublicKey5(key).export({ format: "der", type: "spki" }).subarray(-32).toString("hex") !== pins.signerPublicKey) return null;
    return Object.freeze({ enabled: env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_ENABLED === "1", pin: publicReadPin, publicReadOnly: true, parentPublicKey: pins.parentPublicKey, signerPublicPin: pins.signerPublicKey, signerSeed: seed });
  } catch {
    return null;
  }
}

// src/native/manual-owner-current.mjs
var reviewedManualOwnerSignerPin = Object.freeze({ parent: nativePin.parent, signer: nativePin.signer, ownerScopeCommitment: "86c382517dd9f5cf32e9de87f416caadecfd6ea8d62012d384949687579f1390", issuerPublicKey: "db42b59e4dbde00c7f8921eaac29c81ca92f4d5cc6a2e4c771eea6d47267383e", otherPublicPins: Object.freeze([...Object.values(reviewedReadHandoffPins), ...Object.values(reviewedPublicReadHandoffPins)]) });
function createManualOwnerCurrent({ pool: pool3, gate, statusOnly = false, clock = Date.now } = {}) {
  if (typeof pool3?.connect !== "function" || typeof gate !== "function") return null;
  return async (s, x) => {
    if (s?.origin !== nativePin.signer || await gate(x.owner, statusOnly ? "status" : "write") !== true) return false;
    const c = await pool3.connect();
    try {
      await c.query("begin");
      await passkeySubjectLock(c, s.subject);
      const t = clock();
      if (statusOnly) {
        if ((await c.query("select 1 from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4", [s.sessionId, s.subject, s.origin, t])).rows.length !== 1) {
          await c.query("rollback");
          return false;
        }
        const p2 = await passkeySessionState(c, s, t);
        if (!p2.passkeySessionVerified || p2.passkeyVerifiedCredentialId !== x.credentialId || p2.passkeyVerificationVersion !== x.verificationVersion) {
          await c.query("rollback");
          return false;
        }
      } else if (!await authorizePasskeyJournal(c, s, x.owner, t, x.credentialId, x.verificationVersion)) {
        await c.query("rollback");
        return false;
      }
      const q = await c.query("select proved_at,expires from dyad_native.passkey_session_proofs where subject=$1 and session_id=$2 and origin=$3 and address=$4 and credential_id=$5 and proof_version=$6 and expires>$7", [s.subject, s.sessionId, s.origin, x.owner, x.credentialId, x.verificationVersion, t]);
      if (q.rows.length !== 1 || await gate(x.owner, statusOnly ? "status" : "write") !== true) {
        await c.query("rollback");
        return false;
      }
      const p = q.rows[0];
      if (Number(p.expires) <= clock() || Number(p.proved_at) > clock() + 1e3) {
        await c.query("rollback");
        return false;
      }
      await c.query("commit");
      const after = clock(), latest = await c.query("select p.proved_at,p.expires from dyad_native.passkey_session_proofs p join dyad_native.sessions s using(session_id,subject,origin) where p.session_id=$1 and p.subject=$2 and p.origin=$3 and p.address=$4 and p.credential_id=$5 and p.proof_version=$6 and p.expires>$7 and s.expires>$7", [s.sessionId, s.subject, s.origin, x.owner, x.credentialId, x.verificationVersion, after]);
      if (latest.rows.length !== 1 || Number(latest.rows[0].proved_at) !== Number(p.proved_at) || Number(latest.rows[0].expires) !== Number(p.expires) || await gate(x.owner, statusOnly ? "status" : "write") !== true) return false;
      const st = await passkeySessionState(c, s, after);
      if (!st.passkeySessionVerified || st.passkeyVerifiedCredentialId !== x.credentialId || st.passkeyVerificationVersion !== x.verificationVersion || !statusOnly && !st.recoveryReady || Number(p.expires) <= clock()) return false;
      return { manualEnabled: !statusOnly, statusEnabled: statusOnly, parent: nativePin.parent, recoveryReady: !statusOnly, passkeySessionVerified: true, subject: s.subject, sessionId: s.sessionId, owner: x.owner, credentialId: x.credentialId, verificationVersion: x.verificationVersion, provedAt: Number(p.proved_at), proofExpiresAt: Number(p.expires) };
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      throw e;
    } finally {
      c.release();
    }
  };
}

// src/native/stp-product-release-floor.mjs
function createSignerStpReleaseFloor({ pool: pool3 } = {}) {
  if (typeof pool3?.connect !== "function") return null;
  return async (next) => {
    if (!validStpReleaseFloor(next)) return false;
    const { revision, digest: digest4, release, rank: rank2, pair } = next, c = await pool3.connect();
    try {
      await c.query("begin");
      await c.query("select pg_advisory_xact_lock(hashtextextended('dyad-native-stp-product-release-floor-v1',0))");
      const old = (await c.query("select revision,digest,release,rank,scope_digest from dyad_native.pay_product_release_floor where scope='preprod-stp'")).rows[0];
      const previous = old ? { revision: Number(old.revision), digest: old.digest, release: old.release, rank: old.rank, pair: old.scope_digest } : null;
      if (!nextStpReleaseFloor(previous, next)) {
        await c.query("rollback");
        return false;
      }
      let ok = false;
      if (!old) ok = (await c.query("insert into dyad_native.pay_product_release_floor(scope,revision,digest,release,rank,scope_digest) values('preprod-stp',$1,$2,$3,$4,$5) on conflict do nothing returning revision", [revision, digest4, release, rank2, pair])).rows.length === 1;
      else if (revision === previous.revision) ok = previous.digest === digest4 && previous.release === release && previous.rank === rank2 && previous.pair === pair;
      else ok = (await c.query("update dyad_native.pay_product_release_floor set revision=$1,digest=$2,rank=$3 where scope='preprod-stp' and revision=$4 and digest=$5 returning revision", [revision, digest4, rank2, previous.revision, previous.digest])).rows.length === 1;
      if (!ok) {
        await c.query("rollback");
        return false;
      }
      await c.query("commit");
      return true;
    } catch {
      try {
        await c.query("rollback");
      } catch {
      }
      return false;
    } finally {
      c.release();
    }
  };
}

// src/native/stp-product-server.mjs
import { createHash as createHash4, createPublicKey as createPublicKey6, verify as verify5 } from "node:crypto";

// src/native/stp-product-policy.mjs
import { Cardano as Cardano4, Serialization as Serialization11 } from "@cardano-sdk/core";
import { blake2b as blake2b4 } from "@noble/hashes/blake2b";
import { sha256 } from "@noble/hashes/sha256";
import cbor4 from "cbor";

// src/native/stp-policy.mjs
import { Cardano as Cardano3, Serialization as Serialization10 } from "@cardano-sdk/core";
import { blake2b as blake2b3 } from "@noble/hashes/blake2b";
import cborDecoder from "cbor";
var addr3 = /^00[a-f0-9]{112}$/;
var hash6 = /^[a-f0-9]{64}$/;
var integer3 = Number.isSafeInteger;
var check5 = (x) => {
  if (!x) throw Error("unverified-stake-intent");
};
var amount6 = (x) => {
  check5(typeof x === "string" && /^(0|[1-9][0-9]{0,15})$/.test(x));
  return BigInt(x);
};
var bytes3 = (x) => Uint8Array.from(x.match(/../g), (a) => parseInt(a, 16));
var hex9 = (x) => Array.from(x, (v) => v.toString(16).padStart(2, "0")).join("");
var bech = (x) => Cardano3.Address.fromBytes(x).toBech32();
var ref4 = (i) => String(i.transactionId()) + "#" + String(i.index());
var plain3 = (o) => !o.amount().multiasset()?.size && !o.datum() && !o.scriptRef();
function raw(cbor6, action) {
  check5(typeof cbor6 === "string" && cbor6.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(cbor6));
  cborDecoder.decodeFirstSync(cbor6, { encoding: "hex", preferMap: true, preventDuplicateKeys: true, max_depth: 16 });
  const r = new Serialization10.CborReader(cbor6);
  check5(r.readStartArray() === 4);
  const p = [];
  for (let i = 0; i < 4; i++) p.push(hex9(r.readEncodedValue()));
  r.readEndArray();
  check5(r.getBytesRemaining() === 0 && p[1] === "a0" && p[2] === "f5");
  const b = new Serialization10.CborReader(p[0]), keys = /* @__PURE__ */ new Set();
  b.readStartMap();
  const allowed = [0n, 1n, 2n, 3n, 8n, 14n, 15n, ...action === "join" ? [7n] : [], ...["register", "delegate"].includes(action) ? [4n] : []];
  while (b.peekState() !== Serialization10.CborReaderState.EndMap) {
    const k = b.readUInt();
    check5(allowed.includes(k) && !keys.has(k));
    keys.add(k);
    b.readEncodedValue();
  }
  b.readEndMap();
  check5(b.getBytesRemaining() === 0 && [0n, 1n, 2n, 3n].every((k) => keys.has(k)));
  check5(action === "join" === keys.has(7n) && action === "join" === (p[3] !== "f6"));
  return p;
}
function createNativeStpPolicy({ ledger = createWalletPreparationLedger(), clock = Date.now, merchantLookup, stakeAccount, positionLookup, exactProductOneKey = false } = {}) {
  return async function transaction({ cbor: cbor6, hash: expected2, address, snapshot, intentEnvelope: i }) {
    check5(addr3.test(address) && hash6.test(expected2) && i?.kind === "stake-to-perk" && i.txHash === expected2 && ["join", "exit", "register", "delegate"].includes(i.action) && snapshot?.network === "preprod" && snapshot.verifiedPreprod === true && snapshot.address === address && Array.isArray(snapshot.utxos));
    const action = i.action, parts3 = raw(cbor6, action), tx = Serialization10.Transaction.fromCbor(cbor6), b = tx.body(), owner4 = bech(address), pay = address.slice(2, 58), stake = address.slice(58), head = await ledger.tip();
    check5(tx.getId() === expected2 && tx.isValid() && integer3(head.slot) && integer3(b.ttl()) && b.ttl() > head.slot + 10 && b.ttl() <= head.slot + 300 && (b.networkId() == null || b.networkId() === 0) && (b.validityStartInterval() == null || b.validityStartInterval() <= head.slot));
    const certAction = ["register", "delegate"].includes(action);
    check5(!exactProductOneKey || !certAction);
    const signers = b.requiredSigners()?.values() ?? [];
    check5(signers.length <= 2 && signers.every((k) => k.toCore() === pay || certAction && k.toCore() === stake));
    const inputs = b.inputs().values(), outputs = b.outputs(), fee = b.fee(), sz = cbor6.length / 2 + (exactProductOneKey ? 106 : certAction ? 212 : 110);
    check5(inputs.length >= 1 && inputs.length <= 32 && new Set(inputs.map(ref4)).size === inputs.length && outputs.length >= 1 && outputs.length <= 4 && outputs.every((o) => plain3(o) && o.address().getNetworkId() === 0) && fee > 0n && fee <= 1000000n);
    const checkProtocol = (protocol) => {
      check5(protocol?.epoch === head.epoch && ["minFeeA", "minFeeB", "coinsPerUtxoSize", "maxTxSize"].every((k) => integer3(protocol[k]) && protocol[k] > 0) && sz <= protocol.maxTxSize && fee >= BigInt(protocol.minFeeA) * BigInt(sz - (exactProductOneKey ? 0 : 1)) + BigInt(protocol.minFeeB));
      for (const o of outputs) check5(o.amount().coin() >= BigInt(protocol.coinsPerUtxoSize) * BigInt(160 + o.toCbor().length / 2));
    };
    let sourceAddress = owner4, principal2 = 0n, activation = 0n, deposit = 0n, merchant = null, hybrid = null, merchantName = null;
    let mark = null, verifiedMerchant = null, proof2 = null;
    const sourceRefs = inputs.map((x) => ({ txHash: String(x.transactionId()), outputIndex: Number(x.index()) }));
    if (action === "join") {
      const aux = tx.auxiliaryData()?.toCore(), blob = aux?.blob;
      mark = blob?.get(674n)?.get("msg");
      check5(blob?.size === 1 && blob.get(674n)?.size === 1 && !aux.scripts?.length && Array.isArray(mark) && /^[a-f0-9]{56}$/.test(mark[2]) && /^[a-f0-9]{56}$/.test(mark[3]) && stakeMarkerAmount(mark) === i.principalLovelace && mark[4] === i.tier && hex9(blake2b3(bytes3(parts3[3]), { dkLen: 32 })) === b.auxiliaryDataHash());
      check5((mark.length === 10 || mark.length === 11) && mark[8] === i.activationLovelace && String(head.epoch) === mark[6] && Number(mark[7]) >= clock() / 1e3 && Number(mark[7]) <= clock() / 1e3 + 360 && hash6.test(mark.at(-1)));
      check5(typeof merchantLookup === "function");
      const [meta, joinProof] = await Promise.all([(async () => {
        const protocol = await ledger.protocol(head);
        checkProtocol(protocol);
        return merchantLookup(i.shop, i.tier, mark, head, protocol);
      })(), ledger.proof(sourceRefs, owner4, head)]);
      verifiedMerchant = meta;
      proof2 = joinProof;
      check5(verifiedMerchant?.merchantAddress === "00" + mark[2] + mark[3] && (!i.merchantAddress || i.merchantAddress === verifiedMerchant.merchantAddress) && verifiedMerchant.principalLovelace === i.principalLovelace && verifiedMerchant.activationLovelace === i.activationLovelace);
      const addressOfMerchant = verifiedMerchant.merchantAddress;
      check5(addr3.test(addressOfMerchant) && addressOfMerchant.slice(2, 58) !== pay && addressOfMerchant.slice(58) !== stake);
      merchant = bech(addressOfMerchant);
      hybrid = bech("00" + pay + addressOfMerchant.slice(58));
    } else if (action === "exit") {
      const [protocol, history] = await Promise.all([ledger.protocol(head), typeof positionLookup === "function" ? positionLookup(i.position, address, head) : Promise.resolve(null)]);
      checkProtocol(protocol);
      let addressOfMerchant = i.merchantAddress;
      if (typeof positionLookup === "function") {
        check5(!addressOfMerchant || history?.merchantAddress === addressOfMerchant);
        addressOfMerchant = history?.merchantAddress;
      }
      check5(addr3.test(addressOfMerchant) && addressOfMerchant.slice(2, 58) !== pay && addressOfMerchant.slice(58) !== stake);
      merchant = bech(addressOfMerchant);
      hybrid = bech("00" + pay + addressOfMerchant.slice(58));
      const p = i.position;
      check5(hash6.test(p?.txHash) && integer3(p.outputIndex) && p.outputIndex >= 0 && p.outputIndex <= 65535 && inputs.length === 1 && ref4(inputs[0]) === p.txHash + "#" + p.outputIndex);
      sourceAddress = hybrid;
      principal2 = amount6(p.principalLovelace);
      check5(principal2 >= 2000000n && outputs.every((o) => o.address().toBech32() === owner4));
      proof2 = await ledger.proof(sourceRefs, sourceAddress, head);
    } else {
      const protocol = await ledger.protocol(head);
      checkProtocol(protocol);
      proof2 = await ledger.proof(sourceRefs, sourceAddress, head);
    }
    check5(proof2.length === sourceRefs.length && new Set(proof2.map((x) => x.txHash + "#" + x.outputIndex)).size === proof2.length);
    const ordinary = new Map(snapshot.utxos.map((raw2) => {
      const u = Serialization10.TransactionUnspentOutput.fromCbor(raw2);
      return [ref4(u.input()), u.output()];
    }));
    check5(ordinary.size === snapshot.utxos.length);
    let total = 0n;
    for (const x of sourceRefs) {
      const k = x.txHash + "#" + x.outputIndex, p = proof2.find((y) => y.txHash + "#" + y.outputIndex === k);
      check5(p?.confirmed === true && p.unspent === true && p.address === sourceAddress);
      const coin3 = amount6(p.lovelace);
      total += coin3;
      if (action !== "exit") {
        const o = ordinary.get(k);
        check5(o && plain3(o) && o.address().toBech32() === owner4 && o.amount().coin() === coin3);
      }
    }
    if (action === "join") {
      principal2 = amount6(i.principalLovelace);
      activation = amount6(i.activationLovelace);
      check5(principal2 >= 2000000n && principal2 <= 1000000000000n && activation <= principal2);
      merchantName = verifiedMerchant.merchantName ?? null;
      const positions = outputs.filter((o) => o.address().toBech32() === hybrid), payments = outputs.filter((o) => o.address().toBech32() === merchant);
      check5(positions.length === 1 && positions[0].amount().coin() === principal2 && (activation === 0n ? payments.length === 0 : payments.length === 1 && payments[0].amount().coin() === activation) && outputs.every((o) => [owner4, merchant, hybrid].includes(o.address().toBech32())));
    } else if (action === "exit") check5(total === principal2);
    else {
      check5(typeof stakeAccount === "function" && /^pool1[0-9a-z]{51}$/.test(i.pool));
      const state2 = await stakeAccount(stake, head, i.pool);
      check5(state2?.registered === (action === "delegate") && state2?.poolId === i.pool);
      const cert = b.certs()?.values() ?? [];
      check5(cert.length === 1);
      const c = cert[0].toCore();
      check5(c.__typename === (action === "register" ? Cardano3.CertificateType.StakeVoteRegistrationDelegation : Cardano3.CertificateType.StakeVoteDelegation) && c.stakeCredential?.type === 0 && c.stakeCredential.hash === stake && c.poolId === i.pool && c.dRep?.__typename === "AlwaysAbstain");
      if (action === "register") {
        deposit = amount6(state2.keyDeposit);
        check5(deposit > 0n && deposit <= 5000000n && c.deposit === deposit);
      }
      check5(outputs.every((o) => o.address().toBech32() === owner4));
    }
    check5(total === outputs.reduce((a, o) => a + o.amount().coin(), 0n) + fee + deposit);
    const latest = await ledger.tip();
    check5(latest.epoch === head.epoch && latest.slot >= head.slot && latest.slot + 10 < b.ttl());
    return { hash: expected2, stakeApproved: certAction, display: { action, network: "preprod", owner: owner4, merchant, merchantName, hybrid, principalLovelace: String(principal2), activationLovelace: String(activation), depositLovelace: String(deposit), feeLovelace: String(fee), pool: certAction ? i.pool : null, expiresAtSlot: b.ttl() } };
  };
}

// src/native/stp-product-policy.mjs
var need10 = (x) => {
  if (!x) throw Error("native-stp-product-proof-denied");
};
var bytes4 = (x) => new Uint8Array(x.match(/../g).map((v) => parseInt(v, 16)));
var hex10 = (x) => Array.from(x, (v) => v.toString(16).padStart(2, "0")).join("");
var stpDigest = (x) => hex10(sha256(new TextEncoder().encode(stpCanonical(x))));
var bech2 = (x) => Cardano4.Address.fromBytes(x).toBech32();
var rawAddress = (x) => Cardano4.Address.fromBech32(x).toBytes();
var ref5 = (x) => String(x.transactionId()) + "#" + Number(x.index());
var same2 = (a, b) => stpCanonical(a) === stpCanonical(b);
var stpWireScope = ({ identity, quote, nonce, ticket: ticket3 }) => ({ ...identity, version: stpVersion, network: "preprod", kind: stpKind, action: quote.action, nonce, intentDigest: stpDigest(quote.intent), termsDigest: stpDigest(quote.terms), quoteDigest: stpDigest(quote), txHash: quote.txHash, expiresAtSlot: quote.refs.expiresAtSlot, ticketDigest: hex10(sha256(new TextEncoder().encode(ticket3))) });
function checkStpBinding({ identity, scope, scopeDigest, quote, ticket: ticket3 }) {
  need10(stpScope(scope) && stpQuote(quote, quote.intent) && quote.owner === identity.owner && typeof ticket3 === "string" && ticket3.length > 0 && ticket3.length <= 206e3 && stpHash(scopeDigest) && stpDigest(scope) === scopeDigest && same2(scope, stpWireScope({ identity, quote, nonce: scope.nonce, ticket: ticket3 })));
}
function createStpProductVerifier({ ledger, merchantLookup, positionLookup, termsLookup, verifiedHead, clock = Date.now, verifyMarker } = {}) {
  need10([ledger?.tip, ledger?.protocol, ledger?.proof, merchantLookup, positionLookup, termsLookup, verifiedHead, clock, verifyMarker].every((f) => typeof f === "function"));
  const wall = () => Math.floor(clock() / 1e3) - 1655683200;
  async function fresh(q) {
    const h = await verifiedHead();
    need10(h?.network === "preprod" && Number.isSafeInteger(h.slot) && h.slot >= q.issuedAtSlot && h.slot <= wall() + 10 && wall() - h.slot <= 120 && Math.max(h.slot, wall()) + 50 < q.refs.expiresAtSlot);
    return h;
  }
  async function verify7({ identity, scope, scopeDigest, quote: q, ticket: ticket3, snapshot }) {
    checkStpBinding({ identity, scope, scopeDigest, quote: q, ticket: ticket3 });
    need10(snapshot?.verifiedPreprod === true && snapshot.network === "preprod" && snapshot.address === identity.owner && Array.isArray(snapshot.utxos) && snapshot.utxos.length <= 32);
    const i = q.intent, tx = Serialization11.Transaction.fromCbor(q.unsignedCbor), b = tx.body(), refs = { normalRefs: b.inputs().values().map(ref5).sort(), collateralRefs: [], validFromSlot: b.validityStartInterval() ?? null, expiresAtSlot: b.ttl() };
    need10(tx.getId() === q.txHash && String(b.fee()) === q.feeLovelace && same2(refs, q.refs));
    const mark = tx.auxiliaryData()?.toCore()?.blob?.get(674n)?.get("msg");
    const [, observed] = await Promise.all([fresh(q), termsLookup(i, mark)]);
    need10(stpTerms(observed, i) && same2(observed, q.terms));
    let fetchedMerchant = false, fetchedPosition = false;
    const policy2 = createNativeStpPolicy({
      ledger,
      clock,
      exactProductOneKey: true,
      merchantLookup: async (s, t, m, h, p2) => {
        need10(i.action === "join" && s === i.shop && t === i.tier && same2(m, mark));
        const v = await merchantLookup(s, t, m, h, p2);
        need10(v?.merchantAddress === i.merchantAddress && v.principalLovelace === i.principalLovelace && v.activationLovelace === q.terms.activationLovelace && await verifyMarker(m, identity.owner) === true);
        fetchedMerchant = true;
        return v;
      },
      positionLookup: async (p2, a, h) => {
        need10(i.action === "exit" && a === identity.owner && p2.txHash === i.position.txHash && p2.outputIndex === i.position.outputIndex && p2.principalLovelace === i.principalLovelace);
        const v = await positionLookup(p2, a, h);
        need10(v?.merchantAddress === i.merchantAddress);
        fetchedPosition = true;
        return v;
      }
    });
    const envelope = { kind: stpKind, action: i.action, txHash: q.txHash, merchantAddress: i.merchantAddress, principalLovelace: i.principalLovelace, activationLovelace: q.terms.activationLovelace, ...i.action === "join" ? { shop: i.shop, tier: i.tier } : { position: { ...i.position, principalLovelace: i.principalLovelace } } };
    const p = await policy2({ cbor: q.unsignedCbor, hash: q.txHash, address: identity.owner, snapshot, intentEnvelope: envelope });
    need10(p.hash === q.txHash && p.stakeApproved === false && p.display.owner === bech2(identity.owner) && rawAddress(p.display.merchant) === i.merchantAddress && rawAddress(p.display.hybrid) === q.hybridAddress && p.display.principalLovelace === i.principalLovelace && p.display.activationLovelace === q.terms.activationLovelace && p.display.feeLovelace === q.feeLovelace && p.display.expiresAtSlot === q.refs.expiresAtSlot && (i.action === "join" ? fetchedMerchant && !fetchedPosition : fetchedPosition && !fetchedMerchant));
    if (i.action === "join") need10(b.outputs()[q.outputIndex]?.address().toBytes() === q.hybridAddress);
    const [again] = await Promise.all([termsLookup(i, mark), fresh(q)]);
    need10(stpTerms(again, i) && same2(again, q.terms));
    return Object.freeze({ txHash: q.txHash, refs, display: { kind: stpKind, action: i.action, network: "preprod", owner: p.display.owner, merchant: p.display.merchant, merchantName: p.display.merchantName ?? null, hybrid: p.display.hybrid, shop: i.shop ?? null, tier: i.tier ?? null, principalLovelace: i.principalLovelace, activationMode: q.terms.activationMode, activationLovelace: q.terms.activationLovelace, feeLovelace: q.feeLovelace, refundLovelace: i.action === "exit" ? String(BigInt(i.principalLovelace) - BigInt(q.feeLovelace)) : null, expiresAtSlot: q.refs.expiresAtSlot, access: i.action === "join" ? "conditional-after-confirmation-or-snapshot" : "inactive-after-confirmed-spend" } });
  }
  return Object.freeze({ verify: verify7, fresh });
}
function parts(raw2) {
  need10(typeof raw2 === "string" && raw2.length > 0 && raw2.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(raw2));
  cbor4.decodeFirstSync(raw2, { encoding: "hex", preferMap: true, preventDuplicateKeys: true, max_depth: 16 });
  const r = new Serialization11.CborReader(raw2);
  need10(r.readStartArray() === 4);
  const p = Array.from({ length: 4 }, () => hex10(r.readEncodedValue()));
  r.readEndArray();
  need10(!r.getBytesRemaining() && p[2] === "f5");
  return p;
}
async function verifyStpLocalSigned({ unsigned, signed, owner: owner4, txHash, verifyEd25519, protocol }) {
  need10(typeof verifyEd25519 === "function" && stpAddress(owner4) && stpHash(txHash));
  const p = parts(unsigned), q = parts(signed);
  need10(p[1] === "a0" && p[0] === q[0] && p[2] === q[2] && p[3] === q[3]);
  const tx = Serialization11.Transaction.fromCbor(signed), w = cbor4.decodeFirstSync(q[1], { encoding: "hex", preferMap: true, preventDuplicateKeys: true, max_depth: 10 });
  need10(tx.isValid() && tx.getId() === txHash && w instanceof Map && w.size === 1 && w.has(0));
  const sigs = Serialization11.TransactionWitnessSet.fromCbor(q[1]).toCore().signatures;
  need10(sigs?.size === 1);
  const [[pub, sig]] = [...sigs];
  need10(Number.isSafeInteger(protocol?.minFeeA) && protocol.minFeeA > 0 && Number.isSafeInteger(protocol.minFeeB) && protocol.minFeeB > 0 && Number.isSafeInteger(protocol.maxTxSize) && signed.length / 2 <= protocol.maxTxSize && signed.length === unsigned.length + 212 && q[1] === "a100d9010281825820" + pub + "5840" + sig && tx.body().fee() >= BigInt(protocol.minFeeA) * BigInt(signed.length / 2) + BigInt(protocol.minFeeB) && tx.body().fee() <= 1000000n);
  need10(stpHash(pub) && /^[a-f0-9]{128}$/.test(sig) && hex10(blake2b4(bytes4(pub), { dkLen: 28 })) === owner4.slice(2, 58) && await verifyEd25519(bytes4(pub), bytes4(txHash), bytes4(sig)) === true);
  return Object.freeze({ txHash, witnessDigest: hex10(sha256(new TextEncoder().encode(q[1]))), signedDigest: hex10(sha256(new TextEncoder().encode(signed))) });
}

// src/native/stp-product-server.mjs
var need11 = (x) => {
  if (!x) throw Error("native-stp-product-denied");
};
var sha = (x) => createHash4("sha256").update(x).digest("hex");
var D = (x) => sha(stpCanonical(x));
var same3 = (a, b) => stpCanonical(a) === stpCanonical(b);
var fields5 = (x, ks) => Object.fromEntries(ks.map((k) => [k, x[k]]));
var ids = ["owner", "credentialId", "verificationVersion"];
var proofs = ["reservationId", "consentDigest", "witnessDigest", "signedDigest"];
var phase2 = (x, p, e = {}) => ({ phase: p, scopeDigest: x.scopeDigest, ...e });
var ed = (pub, msg, sig) => verify5(null, msg, createPublicKey6({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(pub)]), format: "der", type: "spki" }), sig);
function createStpProductServer({ session, recoverySession, parent, ledger, journal, provider, clock = Date.now } = {}) {
  if (![session, recoverySession, ledger?.verify, ledger?.terminal, ledger?.protocol, provider?.submitExact].every((f) => typeof f === "function") || !["quote", "ticket", "challenge", "reserve", "attempt", "attemptCheck", "status"].every((k) => typeof parent?.[k] === "function") || !["begin", "read", "transition", "settle"].every((k) => typeof journal?.[k] === "function")) return null;
  const current = async (x, opts = {}, read2 = false) => {
    need11(stpExact(x, ids));
    opts.signal?.throwIfAborted();
    const s = await (read2 ? recoverySession : session)(x, opts);
    need11(s && same3(fields5(s, ids), x) && s.network === "preprod" && s.passkeyVerified === true && s.stageProductOnly === true && (read2 || s.recoveryReady === true) && stpHash(s.sessionBinding) && stpCapability(s.capability) && typeof s.sessionId === "string");
    opts.signal?.throwIfAborted();
    return s;
  };
  const auth = async (x, opt) => {
    need11(stpScope(x.scope) && D(x.scope) === x.scopeDigest);
    const s = await current(fields5(x.scope, ids), opt);
    need11(s.sessionBinding === x.scope.sessionBinding && s.capability.release === x.scope.release && stpModeAllows(s.capability, x.scope.action));
    return s;
  };
  async function fresh(x, row, opt) {
    const s = await auth(x, opt), e = row.envelope;
    need11(stpExact(e, ["kind", "quote", "ticket"]) && e.kind === "stake-to-perk" && stpQuote(e.quote, e.quote.intent));
    checkStpBinding({ identity: { ...fields5(s, ids), sessionBinding: s.sessionBinding, release: s.capability.release }, scope: x.scope, scopeDigest: x.scopeDigest, quote: e.quote, ticket: e.ticket });
    const ticket3 = await parent.ticket({ scope: x.scope, scopeDigest: x.scopeDigest, ticket: e.ticket }, opt);
    need11(stpExact(ticket3, ["scope", "expiresAt", "markerAttested"]) && same3(ticket3.scope, x.scope) && Number.isSafeInteger(ticket3.expiresAt) && clock() < ticket3.expiresAt && ticket3.markerAttested === (x.scope.action === "join"));
    const verified = await ledger.verify({ scope: x.scope, scopeDigest: x.scopeDigest, envelope: e, markerAttested: ticket3.markerAttested }, opt);
    need11(verified?.txHash === x.scope.txHash && same3(verified.refs, e.quote.refs) && verified.display?.kind === "stake-to-perk");
    if (row.displayDigest ?? x.displayDigest) need11(D(verified.display) === (row.displayDigest ?? x.displayDigest));
    await auth(x, opt);
    return verified;
  }
  async function read(x, expected2, opt) {
    need11(proofs.every((k) => stpHash(x[k])));
    await auth(x, opt);
    const r = await journal.read(x.scopeDigest);
    need11(r?.phase === expected2 && r.scopeDigest === x.scopeDigest && same3(r.scope, x.scope) && r.reservationId === x.reservationId && r.consentDigest === x.consentDigest);
    if (expected2 !== "pre-witness") need11([...proofs, "journalDigest"].every((k) => r[k] === x[k]));
    return r;
  }
  async function signed(x, r, opt) {
    const q = r.envelope.quote, verified = await verifyStpLocalSigned({ unsigned: q.unsignedCbor, signed: x.signed, owner: x.scope.owner, txHash: x.scope.txHash, verifyEd25519: ed, protocol: await ledger.protocol(opt) });
    need11(typeof x.witness === "string" && x.witness.length <= 512 && sha(x.witness) === x.witnessDigest && verified.witnessDigest === x.witnessDigest && verified.signedDigest === x.signedDigest);
    return verified;
  }
  return Object.freeze({
    current: (x, opt) => current(x, opt),
    async quote(x, opt) {
      need11(stpExact(x, [...ids, "sessionBinding", "intent"]) && stpIntent(x.intent));
      const s = await current(fields5(x, ids), opt);
      need11(s.sessionBinding === x.sessionBinding && stpModeAllows(s.capability, x.intent.action));
      const p = await parent.quote({ intent: x.intent }, opt);
      need11(stpExact(p, ["quote", "scope", "scopeDigest", "ticket", "display"]) && stpQuote(p.quote, x.intent));
      const after = await auth(p, opt);
      need11(after.sessionBinding === s.sessionBinding);
      checkStpBinding({ identity: { ...fields5(after, ids), sessionBinding: after.sessionBinding, release: after.capability.release }, scope: p.scope, scopeDigest: p.scopeDigest, quote: p.quote, ticket: p.ticket });
      const d = p.display;
      need11(stpExact(d, ["kind", "action", "network", "owner", "merchant", "merchantName", "hybrid", "shop", "tier", "principalLovelace", "activationMode", "activationLovelace", "feeLovelace", "refundLovelace", "expiresAtSlot", "access"]) && d.kind === "stake-to-perk" && d.action === p.quote.action && d.network === "preprod" && d.principalLovelace === p.quote.intent.principalLovelace && d.activationLovelace === p.quote.terms.activationLovelace && d.feeLovelace === p.quote.feeLovelace && d.expiresAtSlot === p.quote.refs.expiresAtSlot);
      return p;
    },
    async challenge(x, opt) {
      need11(stpExact(x, ["scope", "scopeDigest", "displayDigest", "envelope"]) && stpHash(x.displayDigest));
      const s = await auth(x, opt), e = x.envelope;
      need11(stpExact(e, ["kind", "quote", "ticket"]) && e.kind === "stake-to-perk" && stpQuote(e.quote, e.quote.intent));
      checkStpBinding({ identity: { ...fields5(s, ids), sessionBinding: s.sessionBinding, release: s.capability.release }, scope: x.scope, scopeDigest: x.scopeDigest, quote: e.quote, ticket: e.ticket });
      return parent.challenge({ scope: x.scope, scopeDigest: x.scopeDigest, displayDigest: x.displayDigest, ticket: e.ticket }, opt);
    },
    async reserve(x, opt) {
      need11(stpExact(x, ["scope", "scopeDigest", "consentDigest", "displayDigest", "challenge", "consentProof", "envelope"]) && stpHash(x.consentDigest) && stpHash(x.displayDigest) && typeof x.challenge === "string" && x.challenge.length <= 4096);
      await fresh(x, x, opt);
      need11(D(x.consentProof) === x.consentDigest && verifyWalletProof(x.consentProof, x.scope.owner, Buffer.from(stpConsentBytes({ scopeDigest: x.scopeDigest, displayDigest: x.displayDigest, challengeDigest: sha(x.challenge) }))));
      const { consentProof, challenge, ...draft } = x;
      need11(await journal.begin({ ...draft, phase: "reserving" }));
      const r = await parent.reserve({ scope: x.scope, scopeDigest: x.scopeDigest, displayDigest: x.displayDigest, consentDigest: x.consentDigest, challenge, proof: consentProof, ticket: x.envelope.ticket }, opt);
      need11(stpExact(r, ["phase", "scopeDigest", "reservationId", "consentDigest"]) && r.phase === "reserved" && r.scopeDigest === x.scopeDigest && r.consentDigest === x.consentDigest && stpHash(r.reservationId));
      await auth(x, opt);
      need11(await journal.transition(x.scopeDigest, "reserving", { phase: "pre-witness", reservationId: r.reservationId }));
      return phase2(x, "pre-witness", fields5(r, ["reservationId", "consentDigest"]));
    },
    async prepare(x, opt) {
      need11(stpExact(x, ["scope", "scopeDigest", ...proofs, "signed", "witness"]));
      const r = await read(x, "pre-witness", opt);
      await signed(x, r, opt);
      const d = fields5(x, proofs), journalDigest = D({ scopeDigest: x.scopeDigest, ...d });
      need11(await journal.transition(x.scopeDigest, "pre-witness", { phase: "prepared", ...d, journalDigest }));
      return phase2(x, "prepared", { ...d, journalDigest });
    },
    async attempt(x, opt) {
      need11(stpExact(x, ["scope", "scopeDigest", ...proofs, "journalDigest"]));
      const r = await read(x, "prepared", opt);
      need11(await journal.transition(x.scopeDigest, "prepared", { phase: "attempt-requested" }));
      const a = await parent.attempt({ ...x, ticket: r.envelope.ticket }, opt), d = fields5(x, [...proofs, "journalDigest"]);
      need11(same3(a, phase2(x, "attempted", d)));
      await auth(x, opt);
      need11(await journal.transition(x.scopeDigest, "attempt-requested", { phase: "attempted" }));
      return phase2(x, "attempted", d);
    },
    async dispatch(x, opt = {}) {
      need11(stpExact(x, ["scope", "scopeDigest", ...proofs, "journalDigest", "signed", "witness"]));
      const r = await read(x, "attempted", opt);
      await signed(x, r, opt);
      const { signed: bytes7, witness, ...args } = x, expected2 = phase2(x, "attempted", fields5(x, [...proofs, "journalDigest"])), check9 = { ...args, ticket: r.envelope.ticket };
      const guard = async () => {
        const s = await auth(x, opt), e = r.envelope;
        need11(stpExact(e, ["kind", "quote", "ticket"]) && e.kind === "stake-to-perk" && stpQuote(e.quote, e.quote.intent));
        checkStpBinding({ identity: { ...fields5(s, ids), sessionBinding: s.sessionBinding, release: s.capability.release }, scope: x.scope, scopeDigest: x.scopeDigest, quote: e.quote, ticket: e.ticket });
        const [ticket3, att] = await Promise.all([parent.ticket({ scope: x.scope, scopeDigest: x.scopeDigest, ticket: e.ticket }, opt), parent.attemptCheck(check9, opt)]);
        need11(stpExact(ticket3, ["scope", "expiresAt", "markerAttested"]) && same3(ticket3.scope, x.scope) && Number.isSafeInteger(ticket3.expiresAt) && clock() < ticket3.expiresAt && ticket3.markerAttested === (x.scope.action === "join") && same3(att, expected2));
        await auth(x, opt);
        need11(await journal.transition(x.scopeDigest, "attempted", { phase: "dispatch-started" }));
        opt.signal?.throwIfAborted();
      };
      const hash16 = await provider.submitExact({ signed: bytes7, hash: x.scope.txHash, expiresAtSlot: x.scope.expiresAtSlot, guard, signal: opt.signal });
      need11(hash16 === x.scope.txHash && await journal.transition(x.scopeDigest, "dispatch-started", { phase: "submitted" }));
      return { kind: "stake-to-perk", action: x.scope.action, txHash: hash16, status: "submitted" };
    },
    async status(x, opt) {
      need11(stpExact(x, [...ids, "sessionBinding", "query"]) && stpStatusQuery(x.query));
      const s = await current(fields5(x, ids), opt, true);
      need11(x.sessionBinding === s.sessionBinding);
      const o = await parent.status({ query: x.query }, opt), r = o?.receipt;
      need11(stpReceipt(r) && r.action === x.query.action && r.txHash === x.query.txHash && !["submitted", "declined"].includes(r.status));
      if (!["pending", "unknown"].includes(r.status)) {
        const proof2 = await ledger.terminal({ owner: x.owner, query: x.query, receipt: r, proof: o.proof }, opt);
        need11(proof2?.owner === x.owner && proof2.txHash === r.txHash && proof2.status === r.status && stpHash(proof2.digest) && same3(await current(fields5(x, ids), opt, true), s) && await journal.settle({ owner: x.owner, query: x.query, proof: proof2 }));
      }
      opt?.signal?.throwIfAborted();
      return r;
    }
  });
}

// src/native/stp-reads.mjs
import { Cardano as Cardano5 } from "@cardano-sdk/core";
var base4 = "https://preprod.koios.rest/api/v1/";
var hash7 = /^[0-9a-f]{64}$/;
var credential = /^[0-9a-f]{56}$/;
var pool = /^pool1[0-9a-z]{51}$/;
var check6 = (x) => {
  if (!x) throw Error("unverified-stake-terms");
};
var bech3 = (x) => Cardano5.Address.fromBytes(x).toBech32();
var integer4 = (x) => Number.isSafeInteger(x) && x >= 0;
var reward = (x) => bech3("e0" + x);
function createNativeStpReads({ fetcher = fetch, clock = Date.now, productValiditySlots = 120 } = {}) {
  check6(productValiditySlots === 120 || productValiditySlots === 240);
  async function koios(path, body3) {
    const r = await fetcher(base4 + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), ...body3 ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body3) } : {} });
    check6(r.ok);
    const rows = await r.json();
    check6(Array.isArray(rows));
    return rows;
  }
  async function genesis() {
    const rows = await koios("genesis");
    check6(rows.length === 1 && String(rows[0]?.networkmagic) === "1");
  }
  async function account(stake) {
    check6(credential.test(stake));
    const address = reward(stake), rows = await koios("account_info", { _stake_addresses: [address] });
    check6(rows.length <= 1 && (!rows.length || rows[0].stake_address === address && ["registered", "deregistered", "not registered"].includes(rows[0].status)));
    return rows[0] ?? null;
  }
  async function merchantLookup(shop2, tier2, mark, head, protocol) {
    check6(/^[a-f0-9]{32}$/.test(shop2) && ["sPlus", "sPro", "sUltra"].includes(tier2) && Array.isArray(mark) && integer4(head?.epoch));
    const [, r] = await Promise.all([genesis(), fetcher("/api/native-wallet/stp-terms", { cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(1e4) })]);
    check6(r.ok);
    const d = await r.json();
    check6(Array.isArray(d.listings) && d.listings.length <= 80);
    const rows = d.listings.filter((x) => x.id === shop2);
    check6(rows.length === 1);
    const s = rows[0], offers = s.offers?.filter((x) => x.id === tier2 && x.enabled === true);
    check6(/^00[a-f0-9]{112}$/.test(s.stakeRecipientAddress) && typeof s.activationFee === "boolean" && typeof s.name === "string" && s.name.length > 0 && s.name.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(s.name) && offers?.length === 1 && validTierLovelace(offers[0].lovelace));
    const merchantAddress = s.stakeRecipientAddress, principalLovelace = offers[0].lovelace;
    const [a, priorRows] = await Promise.all([account(merchantAddress.slice(58)), s.activationFee ? koios("epoch_info?_epoch_no=" + (head.epoch - 1)) : Promise.resolve(null)]);
    check6(a?.status === "registered" && pool.test(a.delegated_pool));
    let activationLovelace = "0";
    if (s.activationFee) {
      const [prior, ...rest] = priorRows;
      check6(!rest.length && prior?.epoch_no === head.epoch - 1 && integer4(prior.start_time) && integer4(prior.end_time) && prior.end_time - prior.start_time === 432e3);
      const start = prior.end_time, end = start + 432e3, quotedAt = Number(mark[7]) - 300, now = Math.floor(clock() / 1e3);
      check6(integer4(quotedAt) && quotedAt <= now + 10 && now - quotedAt <= productValiditySlots && now <= Number(mark[7]) && end - now >= 130);
      const q = new URLSearchParams({ _pool_bech32: a.delegated_pool, epoch_no: "lte." + (head.epoch - 2), order: "epoch_no.desc", limit: "6" }), rate = historicalPoolRate(await koios("pool_history?" + q), head.epoch);
      check6(rate);
      const fee = activationQuote({ lovelace: principalLovelace, annualRate: rate.annualRate, nowSeconds: quotedAt, epochStart: start, epochEnd: end, coinsPerUtxoSize: protocol.coinsPerUtxoSize });
      check6(fee);
      activationLovelace = fee.activationLovelace;
    }
    return { merchantAddress, principalLovelace, activationLovelace, merchantName: s.name };
  }
  async function stakeAccount(stake, head, selectedPool) {
    await genesis();
    const [a, params, pools] = await Promise.all([account(stake), koios("epoch_params?_epoch_no=" + head.epoch), koios("pool_info", { _pool_bech32_ids: [selectedPool] })]);
    check6(params.length === 1 && params[0]?.epoch_no === head.epoch && /^[0-9]+$/.test(String(params[0].key_deposit)) && pool.test(selectedPool) && pools.length === 1 && pools[0]?.pool_id_bech32 === selectedPool && pools[0]?.pool_status === "registered");
    return { registered: a?.status === "registered", poolId: selectedPool, keyDeposit: String(params[0].key_deposit) };
  }
  async function positionLookup(p, address, head) {
    check6(p && hash7.test(p.txHash) && integer4(p.outputIndex) && p.outputIndex <= 65535);
    await genesis();
    const rows = await koios("tx_info", { _tx_hashes: [p.txHash], _inputs: true, _metadata: true, _assets: true, _scripts: true, _certs: true, _withdrawals: true, _governance: true });
    const x = rows[0], empty4 = (a) => Array.isArray(a) && a.length === 0;
    check6(rows.length === 1 && x.tx_hash === p.txHash && integer4(x.block_height) && head.height - x.block_height >= 6 && (!Object.hasOwn(x, "valid_contract") || x.valid_contract === true) && empty4(x.plutus_contracts) && empty4(x.collateral_inputs) && x.collateral_output === null && empty4(x.native_scripts) && Array.isArray(x.inputs) && x.inputs.length > 0 && Array.isArray(x.outputs));
    const mark = x.metadata?.["674"]?.msg;
    check6(stakeMarkerAmount(mark) === p.principalLovelace && credential.test(mark[2]) && credential.test(mark[3]));
    const payment = address.slice(2, 58);
    check6(x.inputs.every((y) => {
      try {
        const a = Cardano5.Address.fromBech32(y.payment_addr.bech32);
        return a.toBytes().slice(2, 58) === payment && a.getNetworkId() === 0 && a.asBase()?.getPaymentCredential().type === 0;
      } catch {
        return false;
      }
    }));
    const out = x.outputs.filter((y) => y.tx_index === p.outputIndex);
    check6(out.length === 1 && out[0].payment_addr?.bech32 === bech3("00" + payment + mark[3]) && String(out[0].value) === p.principalLovelace && empty4(out[0].asset_list) && !out[0].datum_hash && !out[0].inline_datum && !out[0].reference_script);
    return { merchantAddress: "00" + mark[2] + mark[3] };
  }
  return { merchantLookup, stakeAccount, positionLookup };
}

// ../core/scripts/native-stp-product-proof.mjs
import { createHmac as createHmac3, timingSafeEqual as timingSafeEqual4, createHash as createHash5 } from "node:crypto";
var need12 = (x) => {
  if (!x) throw Error("native-stp-product-parent-proof-denied");
};
var digest3 = (x) => createHash5("sha256").update(stpCanonical(x)).digest("hex");
function stpCatalogRevision(state2, intent, owner4) {
  need12(stpIntent(intent) && intent.action === "join" && walletIdentity(owner4) && Array.isArray(state2?.shops));
  const matches = state2.shops.filter((s) => s.id === intent.shop && s.public === true);
  need12(matches.length === 1);
  const m = matches[0], member = walletIdentity(owner4), merchant = walletIdentity(m.address);
  const offers = m.offers?.filter((o2) => o2.id === intent.tier && o2.enabled !== false);
  need12(offers?.length === 1 && merchant && !isSelf(member, merchant) && m.address === intent.merchantAddress && stakeLovelace(offers[0]) === intent.principalLovelace && Boolean(m.activationFee) === intent.activationFee);
  const o = offers[0];
  return digest3([stpVersion, "catalog", m.id, m.address, m.name ?? "", Boolean(m.activationFee), o.id, stakeLovelace(o), o.perks ?? ""]);
}
function stpParentTerms({ state: state2, intent, owner: owner4, activationLovelace, activationMode }) {
  need12(stpIntent(intent) && walletIdentity(owner4) && !isSelf(walletIdentity(owner4), walletIdentity(intent.merchantAddress)));
  const terms2 = { intent, activationMode, activationLovelace, catalogRevision: intent.action === "join" ? stpCatalogRevision(state2, intent, owner4) : null };
  need12(stpTerms(terms2, intent));
  return terms2;
}

// src/native/v3-pay-product-runtime.mjs
var need13 = (x) => {
  if (!x) throw Error("native-pay-product-paused");
};
var writes = /* @__PURE__ */ new Set(["quote", "challenge", "reserve", "prepare", "attempt", "dispatch", "current"]);
var readOnly = /* @__PURE__ */ new Set(["status", "pending", "currentRead"]);
var sha2 = (x) => createHash6("sha256").update(x).digest("hex");
function config(env, entry, clock, identityOnly = false) {
  const pin = entry?.manifest;
  if (!pin || !entry?.digest || pin.status !== true || pin.expiresAt <= clock() || !signerStageAllowed(env) || pin.parentOrigin !== productParent || pin.signerOrigin !== productSigner || pin.signerProjectId !== nativePin.project || !productHash(pin.release) || !productHash(pin.signerOwnerScopeCommitment) || !productHash(pin.signerPublicKey)) return null;
  const key = env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET, seed = env.DYAD_NATIVE_PAY_PRODUCT_SIGNER_SEED, digest4 = env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST, salt = env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT;
  if (![key, seed, digest4, salt].every(productHash) || (/* @__PURE__ */ new Set([key, seed, digest4, salt])).size !== 4 || env.DYAD_NATIVE_MANUAL_OWNER_ENABLED !== "0" || !identityOnly && env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED !== "1") return null;
  if ([env.DYAD_NATIVE_TERMS_SHARED_SECRET, env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET, env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED, env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED, env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_SIGNER_SEED].some((x) => x === key || x === seed || x === salt)) return null;
  if (sha2(JSON.stringify(["dyad-native-pay-product-signer-owner-v1", productSigner, productParent, nativePin.project, pin.release, digest4, salt])) !== pin.signerOwnerScopeCommitment) return null;
  const issuerPrivateKey = createPrivateKey2({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed, "hex")]), format: "der", type: "pkcs8" });
  if (createPublicKey7(issuerPrivateKey).export({ type: "spki", format: "der" }).subarray(-32).toString("hex") !== pin.signerPublicKey) return null;
  const on = !identityOnly && pin.writes === true && env.DYAD_NATIVE_PAY_PRODUCT_ENABLED === "1";
  const mode = on ? pin.mode : "off";
  if (!["active", "recovery", "off"].includes(mode)) return null;
  return { key, issuerPrivateKey, release: pin.release, mode, ownerDigest: digest4, entry, capability: { version: nativePayProductVersion, release: pin.release, mode: on ? mode : "recovery" } };
}
function nativePayProductRuntime({ env = process.env, operatorPublicKey = productReleaseOperatorPin, pool: pool3, clock = Date.now, fetcher = fetch, readTransport } = {}) {
  if (!productHash(operatorPublicKey) || !signerStageAllowed(env) || !pool3) return null;
  const reads = readTransport ?? createProductReleaseRead({ key: env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET, termsSecret: env.DYAD_NATIVE_TERMS_SHARED_SECRET, clock });
  const admitFloor = createSignerProductReleaseFloor({ pool: pool3, clock });
  const makeReader = () => reads && admitFloor ? createProductReleaseReader({ role: "signer", env, origin: productSigner, readEnvelope: reads.readEnvelope, admitFloor, operatorPublicKey, clock }) : null;
  if (!makeReader()) return null;
  const current = async () => env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED === "1" ? config(env, await makeReader().read(), clock) : null;
  const merchantTerms = async () => {
    const c = await current();
    need13(c?.mode !== "off" && c);
    const data = await reads.terms();
    need13(!!config(env, c.entry, clock));
    return data;
  };
  const provider = nativeReceiptPreprodProvider({ fetcher, now: clock });
  const verifier = createNativeOwnerTerminal({ fetcher, now: clock }), chain = nativePreprodChain(fetcher, clock);
  const policy2 = nativePolicy({ now: clock, fetcher: async (url, options) => {
    if (url === "/api/native-wallet/stp-terms") return Response.json(await merchantTerms());
    const u = new URL(url);
    need13(u.origin === "https://preprod.koios.rest" && u.pathname.startsWith("/api/v1/"));
    return fetcher(url, options);
  } });
  return Object.freeze({
    async capability(address, state2) {
      if (!state2?.passkeySessionVerified || !productOwner(address) || sha2(address) !== env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST) return {};
      const c = await current();
      return c && productOwner(address) && sha2(address) === c.ownerDigest && state2?.passkeySessionVerified ? { nativePayProduct: c.capability, nativePayProductStatusEnabled: true, nativePayProductWriteEnabled: c.mode !== "off" && state2.recoveryReady === true } : {};
    },
    async merchantTerms(address, state2) {
      const c = await current();
      need13(c && c.mode !== "off" && productOwner(address) && sha2(address) === c.ownerDigest && state2?.recoveryReady && state2?.passkeySessionVerified);
      const result = await reads.terms();
      need13(!!config(env, c.entry, clock));
      return result;
    },
    async request(action, x, { session, address, signal }) {
      need13(productOwner(address) && sha2(address) === env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST);
      const c = await current(), reading = readOnly.has(action);
      need13(c && (reading || c.mode !== "off" && writes.has(action)));
      const id4 = x.scope ?? x;
      need13(id4.owner === address && typeof id4.credentialId === "string" && typeof id4.verificationVersion === "string");
      const actor = { owner: address, credentialId: id4.credentialId, verificationVersion: id4.verificationVersion };
      const journal = productJournal({ pool: pool3, session, address, ...actor, now: clock });
      const gate = async (owner4, phase3) => {
        const local = config(env, c.entry, clock);
        return !!local && productOwner(owner4) && sha2(owner4) === local.ownerDigest && (phase3 === "status" || local.mode !== "off");
      };
      const readCurrent = createManualOwnerCurrent({ pool: pool3, gate, statusOnly: true, clock }), writeCurrent = createManualOwnerCurrent({ pool: pool3, gate, clock });
      const auth = async (a, read = reading) => {
        need13(config(env, c.entry, clock));
        need13(a.owner === address && a.credentialId === id4.credentialId && a.verificationVersion === id4.verificationVersion);
        need13(!!await (read ? readCurrent : writeCurrent)(session, actor));
        signal?.throwIfAborted();
        const cfg = config(env, c.entry, clock);
        need13(cfg && (read || cfg.mode === c.mode && cfg.mode !== "off"));
        const sessionBinding = createHmac4("sha256", Buffer.from(cfg.key, "hex")).update(productCanonical2([nativePayProductVersion, session.sessionId, address, id4.credentialId, id4.verificationVersion, cfg.release])).digest("hex");
        return { ...actor, sessionId: session.sessionId, network: "preprod", sessionBinding, stageProductOnly: true, passkeyVerified: true, recoveryReady: !read, capability: cfg.capability };
      };
      if (action === "pending") {
        need13(productExact(x, ["owner", "credentialId", "verificationVersion"]));
        await auth(x, true);
        return journal.pending();
      }
      if (action === "currentRead") {
        need13(productExact(x, ["owner", "credentialId", "verificationVersion"]));
        const s = await auth(x, true);
        return { sessionId: s.sessionId, sessionBinding: s.sessionBinding };
      }
      const identity = (s) => ({ ...actor, sessionBinding: s.sessionBinding, release: s.capability.release });
      const requestIdentity = { ...actor, sessionBinding: createHmac4("sha256", Buffer.from(c.key, "hex")).update(productCanonical2([nativePayProductVersion, session.sessionId, address, id4.credentialId, id4.verificationVersion, c.release])).digest("hex"), release: c.release };
      const send = productTransport({ ...c, assertCurrent: async (phase3, p) => {
        const live2 = await auth(actor, phase3 === "status");
        return productIdentityKeys.every((k) => identity(live2)[k] === p[k]);
      } }, { clock });
      const sendPrivate = (phase3, payload, opt) => send(phase3, { ...payload, ...requestIdentity }, opt);
      const server = createV3PayProductServer({
        clock,
        session: (a) => auth(a, false),
        recoverySession: (a) => auth(a, true),
        tickets: { verify: (ticket3, opt) => sendPrivate("ticket", { ticket: ticket3 }, opt) },
        ledger: {
          verify: async ({ scope, envelope }, opt) => {
            const [head, snapshot] = await Promise.all([provider.verifiedHead(opt), chain.snapshot(address)]);
            const { quote: q } = envelope, found = await policy2.transaction({ cbor: q.unsignedCbor, hash: q.txHash, address, snapshot, intentEnvelope: envelope });
            need13(found?.hash === scope.txHash && found.stakeApproved === false);
            return { exact: true, network: "preprod", txHash: scope.txHash, catalogTermsDigest: scope.catalogTermsDigest, display: found.display, validFromSlot: q.validFromSlot, expiresAtSlot: q.expiresAtSlot, slot: Math.max(head.slot, Math.floor(clock() / 1e3) - 1655683200) };
          },
          terminal: async ({ owner: owner4, query, receipt, proof: proof2 }) => {
            need13(owner4 === address && payProductStatusQuery(query) && proof2?.txHash === query.txHash);
            const local = await journal.original(query.txHash), refs = proof2.refs ?? proof2;
            if (local) {
              const { envelopeDigest, ticketDigest, ...sealedScope } = local.scope;
              const digestMatches = proof2.scopeDigest === local.scopeDigest || receipt.status === "absent-never-reserved" && ["reserving", "terminal"].includes(local.phase) && proof2.scopeDigest === await productDigest(productCanonical2(sealedScope));
              need13(local.scope.owner === owner4 && local.scope.action === query.action && local.scope.expiresAtSlot === query.expiresAtSlot && digestMatches);
              if (local.phase === "terminal" && local.terminal.status === receipt.status) return local.terminal;
            } else need13(receipt.status === "absent-never-reserved");
            need13(validNativeInputScope(refs) && refs.expiresAtSlot === query.expiresAtSlot);
            const actual = await verifier({ ...refs, txHash: query.txHash });
            need13(actual?.verified && actual.txHash === query.txHash && (actual.state === receipt.status || receipt.status === "absent-never-reserved" && actual.state === "expired-unconfirmed"));
            const scopeDigest = local?.scopeDigest ?? proof2.scopeDigest;
            need13(productHash(scopeDigest));
            return { owner: owner4, status: receipt.status, txHash: actual.txHash, scopeDigest, digest: await productDigest(productCanonical2({ state: receipt.status, hash: actual.txHash, block: actual.block, scopeDigest })) };
          }
        },
        journal,
        provider,
        parent: {
          quote: (p, opt) => sendPrivate("quote", p, opt),
          challenge: (p, opt) => sendPrivate("challenge", p, opt),
          reserve: (p, opt) => sendPrivate("reserve", p, opt),
          attempt: (p, opt) => sendPrivate("attempt", p, opt),
          attemptCheck: (p, opt) => sendPrivate("attempt-check", p, opt),
          status: (p, opt) => sendPrivate("status", p, opt)
        }
      });
      need13(server && typeof server[action] === "function");
      return server[action](x, { signal });
    }
  });
}
var stpReads = /* @__PURE__ */ new Set(["status", "pending", "currentRead"]);
function nativeStpProductRuntime({ env = process.env, operatorPublicKey = productReleaseOperatorPin, stpPublicKey = stpOperatorPin, pool: pool3, clock = Date.now, fetcher = fetch, readTransport } = {}) {
  if (!productHash(operatorPublicKey) || !stpHash(stpPublicKey) || !signerStageAllowed(env) || !pool3) return null;
  const transport = readTransport ?? createProductReleaseRead({ key: env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET, termsSecret: env.DYAD_NATIVE_TERMS_SHARED_SECRET, clock });
  const stpFloor = createSignerStpReleaseFloor({ pool: pool3 });
  if (!transport || !stpFloor) return null;
  const makeReader = () => {
    const pairs = createProductReleaseReader({ role: "signer", env, origin: productSigner, readEnvelope: () => transport.readEnvelope(), admitFloor: async () => true, operatorPublicKey, clock });
    return pairs ? createStpReleaseReader({ role: "signer", env, origin: productSigner, readVerifiedPair: pairs.read, readEnvelope: () => transport.readEnvelope(true), admitFloor: stpFloor, operatorPublicKey: stpPublicKey, clock }) : null;
  };
  if (!makeReader()) return null;
  const current = async () => {
    if (env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED !== "1") return null;
    const r = await makeReader().read(), p = r?.pair, b = config(env, p, clock, true);
    if (!b || env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED !== "1" && (env.DYAD_NATIVE_PAY_PRODUCT_ENABLED !== "0" || p.manifest.writes || p.manifest.mode !== "off")) return null;
    if (!r || r.pairDigest !== p.digest || !r.manifest.status) return null;
    const on = env.DYAD_NATIVE_STP_PRODUCT_ENABLED === "1" && r.manifest.mode !== "off", mode = on ? r.manifest.mode : "off";
    return { ...b, pair: p, stpEntry: r, release: r.manifest.release, mode, capability: { version: stpVersion, release: r.manifest.release, mode } };
  };
  const provider = nativeReceiptPreprodProvider({ fetcher, now: clock }), chain = nativePreprodChain(fetcher, clock), ledger = createWalletPreparationLedger(fetcher, clock), terminal = createNativeOwnerTerminal({ fetcher, now: clock });
  let genesisMemo = null, protocolMemo = null;
  const readGenesis = (url, opts) => {
    if (!genesisMemo) genesisMemo = fetcher(url, opts).then((r) => {
      if (!r.ok) throw Error("native-stp-genesis");
      return r.text().then((body3) => ({ status: r.status, statusText: r.statusText, headers: [["content-type", r.headers.get("content-type") ?? "application/json"]], body: body3 }));
    }).catch((e) => {
      genesisMemo = null;
      throw e;
    });
    return genesisMemo.then((g) => new Response(g.body, { status: g.status, statusText: g.statusText, headers: g.headers }));
  };
  const readProtocol = async (h) => {
    const t = clock();
    if (protocolMemo && protocolMemo.epoch === h.epoch && t - protocolMemo.at < 6e4) return protocolMemo.value;
    const value = await ledger.protocol(h);
    protocolMemo = { epoch: h.epoch, at: clock(), value };
    return value;
  };
  const cachedLedger = { tip: () => ledger.tip(), proof: (...a) => ledger.proof(...a), protocol: readProtocol };
  return Object.freeze({
    async capability(address, state2) {
      if (!state2?.passkeySessionVerified || !stpAddress(address) || sha2(address) !== env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST) return {};
      const c = await current();
      return c && sha2(address) === c.ownerDigest ? { nativeStpProduct: c.capability, nativeStpProductStatusEnabled: true, nativeStpProductWriteEnabled: c.mode !== "off" && state2.recoveryReady === true, nativeStpServerTime: clock() } : {};
    },
    async merchantTerms(address, state2) {
      const c = await current();
      need13(c && c.mode !== "off" && stpAddress(address) && sha2(address) === c.ownerDigest && state2?.recoveryReady && state2?.passkeySessionVerified);
      const t = await transport.terms();
      need13(!!config(env, c.pair, clock, true) && c.stpEntry.manifest.expiresAt > clock());
      return t;
    },
    async tryMerchantTerms(address, state2) {
      if (!state2?.recoveryReady || !state2?.passkeySessionVerified || !stpAddress(address) || sha2(address) !== env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST) return null;
      const c = await current();
      if (!c || c.mode === "off" || sha2(address) !== c.ownerDigest) return null;
      const t = await transport.terms();
      need13(!!config(env, c.pair, clock, true) && c.stpEntry.manifest.expiresAt > clock());
      return t;
    },
    async request(action, x, { session, address, signal }) {
      need13(stpAddress(address) && sha2(address) === env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST);
      const c = await current(), reading = stpReads.has(action);
      need13(c && (reading || c.mode !== "off" && (writes.has(action) || action === "resolve")));
      const id4 = x.scope ?? x;
      need13(id4.owner === address && typeof id4.credentialId === "string" && typeof id4.verificationVersion === "string");
      const actor = { owner: address, credentialId: id4.credentialId, verificationVersion: id4.verificationVersion };
      const journal = productJournal({ pool: pool3, session, address, ...actor, now: clock, kind: "stake-to-perk" });
      const gate = async (owner4, phase3) => !!config(env, c.pair, clock, true) && c.stpEntry.manifest.expiresAt > clock() && stpAddress(owner4) && sha2(owner4) === c.ownerDigest && (phase3 === "status" || c.mode !== "off");
      const readCurrent = createManualOwnerCurrent({ pool: pool3, gate, statusOnly: true, clock }), writeCurrent = createManualOwnerCurrent({ pool: pool3, gate, clock });
      const bind = (cfg) => createHmac4("sha256", Buffer.from(cfg.key, "hex")).update(productCanonical2([stpVersion, session.sessionId, address, id4.credentialId, id4.verificationVersion, cfg.release])).digest("hex");
      const auth = async (a, read = reading) => {
        need13(a.owner === address && a.credentialId === id4.credentialId && a.verificationVersion === id4.verificationVersion && await (read ? readCurrent : writeCurrent)(session, actor));
        signal?.throwIfAborted();
        need13(!!config(env, c.pair, clock, true) && c.stpEntry.manifest.expiresAt > clock() && (read || c.mode !== "off"));
        return { ...actor, sessionId: session.sessionId, network: "preprod", sessionBinding: bind(c), stageProductOnly: true, passkeyVerified: true, recoveryReady: !read, capability: c.capability };
      };
      if (action === "pending") {
        need13(stpExact(x, ["owner", "credentialId", "verificationVersion"]));
        await auth(x, true);
        return journal.pending();
      }
      if (action === "currentRead") {
        need13(stpExact(x, ["owner", "credentialId", "verificationVersion"]));
        const s = await auth(x, true);
        return { sessionId: s.sessionId, sessionBinding: s.sessionBinding };
      }
      const identity = (s) => ({ ...actor, sessionBinding: s.sessionBinding, release: s.capability.release });
      const requestIdentity = { ...actor, sessionBinding: bind(c), release: c.release };
      const send = productTransport({ ...c, assertCurrent: async (phase3, p) => {
        const s = await auth(actor, phase3 === "stp-status");
        return productIdentityKeys.every((k) => identity(s)[k] === p[k]);
      } }, { clock });
      const sendPrivate = (phase3, p, opt) => send("stp-" + phase3, { ...p, ...requestIdentity }, opt);
      let termsMemo = null;
      const readTerms = () => {
        if (!termsMemo) termsMemo = (async () => {
          const before = await auth(actor, false), t = await transport.terms();
          const after = await auth(actor, false);
          need13(sameCapability(before, after));
          return t;
        })();
        return termsMemo;
      };
      const sameCapability = (a, b) => productCanonical2(a.capability) === productCanonical2(b.capability) && a.sessionBinding === b.sessionBinding;
      if (action === "resolve") {
        need13(stpExact(x, [...["owner", "credentialId", "verificationVersion"], "sessionBinding", "selection"]) && stpSelection(x.selection));
        const s = await auth(actor, false), i = x.selection;
        need13(s.sessionBinding === x.sessionBinding && stpModeAllows(s.capability, i.action));
        let resolved;
        if (i.action === "join") {
          const t = await readTerms(), m = t.listings.filter((o2) => o2.id === i.shop), o = m[0]?.offers?.filter((v) => v.id === i.tier && v.enabled === true);
          need13(m.length === 1 && o?.length === 1 && o[0].lovelace === i.principalLovelace && m[0].activationFee === i.activationFee);
          resolved = { ...i, merchantAddress: m[0].stakeRecipientAddress };
        } else {
          const r = await fetcher("https://preprod.koios.rest/api/v1/tx_info", { method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), headers: { "content-type": "application/json" }, body: JSON.stringify({ _tx_hashes: [i.position.txHash], _inputs: true, _metadata: true, _assets: true, _scripts: true, _certs: true, _withdrawals: true, _governance: true }) });
          need13(r.ok);
          const rows = await r.json(), mark = rows[0]?.metadata?.["674"]?.msg, principal2 = stakeMarkerAmount(mark);
          need13(rows.length === 1 && principal2 && (i.principalLovelace === null || i.principalLovelace === principal2));
          const reads = createNativeStpReads({ clock, fetcher, productValiditySlots: stpProductValiditySlots }), v = await reads.positionLookup({ ...i.position, principalLovelace: principal2 }, address, await ledger.tip());
          resolved = { ...i, principalLovelace: principal2, merchantAddress: v.merchantAddress };
        }
        need13(stpIntent(resolved) && sameCapability(s, await auth(actor, false)));
        return resolved;
      }
      const server = createStpProductServer({ clock, session: (a) => auth(a, false), recoverySession: (a) => auth(a, true), journal, provider, parent: {
        quote: (p, o) => sendPrivate("quote", p, o),
        ticket: (p, o) => sendPrivate("ticket", p, o),
        challenge: (p, o) => sendPrivate("challenge", p, o),
        reserve: (p, o) => sendPrivate("reserve", p, o),
        attempt: (p, o) => sendPrivate("attempt", p, o),
        attemptCheck: (p, o) => sendPrivate("attempt-check", p, o),
        status: (p, o) => sendPrivate("status", p, o)
      }, ledger: {
        async verify({ scope, scopeDigest, envelope, markerAttested }, opt) {
          const proofTerms = () => readTerms();
          const q = envelope.quote, reads = createNativeStpReads({ clock, productValiditySlots: stpProductValiditySlots, fetcher: async (url, opts) => {
            if (url === "/api/native-wallet/stp-terms") return Response.json(await proofTerms());
            const u = new URL(url);
            need13(u.origin === "https://preprod.koios.rest" && u.pathname.startsWith("/api/v1/"));
            if (url === "https://preprod.koios.rest/api/v1/genesis") return readGenesis(url, opts);
            return fetcher(url, opts);
          } });
          const verifier = createStpProductVerifier({
            ledger: cachedLedger,
            clock,
            verifiedHead: () => provider.verifiedHead(opt),
            merchantLookup: reads.merchantLookup,
            positionLookup: reads.positionLookup,
            verifyMarker: async (_mark, owner4) => markerAttested === true && owner4 === address,
            termsLookup: async (i, mark) => {
              const state2 = i.action === "exit" ? { shops: [] } : { shops: (await proofTerms()).listings.map((s) => ({ id: s.id, name: s.name, address: s.stakeRecipientAddress, public: true, activationFee: s.activationFee, offers: s.offers })) };
              return stpParentTerms({ state: state2, intent: i, owner: address, activationMode: i.action === "exit" ? "none" : i.activationFee ? mark[8] === "0" ? "waived" : "charged" : "disabled", activationLovelace: i.action === "exit" ? "0" : mark[8] });
            }
          });
          return verifier.verify({ identity: requestIdentity, scope, scopeDigest, quote: q, ticket: envelope.ticket, snapshot: await chain.snapshot(address) });
        },
        async protocol() {
          return readProtocol(await ledger.tip());
        },
        async terminal({ owner: owner4, query, receipt, proof: proof2 }) {
          need13(owner4 === address && stpStatusQuery(query) && proof2?.txHash === query.txHash);
          const local = await journal.original(query.txHash);
          if (local) {
            need13(local.scope.owner === owner4 && local.scope.action === query.action && local.scope.expiresAtSlot === query.expiresAtSlot && local.scopeDigest === proof2.scopeDigest);
            if (local.phase === "terminal" && local.terminal.status === receipt.status) return local.terminal;
          } else need13(receipt.status === "absent-never-reserved");
          const refs = { normalRefs: proof2.normalRefs, collateralRefs: proof2.collateralRefs, validFromSlot: proof2.validFromSlot, expiresAtSlot: proof2.expiresAtSlot };
          need13(validNativeInputScope(refs) && refs.collateralRefs.length === 0 && refs.expiresAtSlot === query.expiresAtSlot);
          const actual = await terminal({ ...refs, txHash: query.txHash });
          need13(actual?.verified && actual.txHash === query.txHash && (actual.state === receipt.status || receipt.status === "absent-never-reserved" && actual.state === "expired-unconfirmed") && actual.collateralSpent === false);
          const scopeDigest = local?.scopeDigest ?? proof2.scopeDigest;
          need13(stpHash(scopeDigest));
          return { owner: owner4, status: receipt.status, txHash: actual.txHash, scopeDigest, digest: await productDigest(productCanonical2({ state: receipt.status, hash: actual.txHash, block: actual.block, scopeDigest })) };
        }
      } });
      need13(server && typeof server[action] === "function");
      return server[action](x, { signal });
    }
  });
}

// src/native/manual-owner-runtime.mjs
import { createHash as createHash10, createPrivateKey as createPrivateKey3, createPublicKey as createPublicKey9 } from "node:crypto";

// src/native/store.mjs
import { createHash as createHash7 } from "node:crypto";
var hash8 = (x) => createHash7("sha256").update(x).digest("hex");
function nativeStore(pool3) {
  const rows = async (q, args) => (await pool3.query(q, args)).rows;
  const result = async (q, args) => (await rows(q, args))[0] ?? null;
  const locked = async (subject2, address, fn, authorize) => {
    const c = await pool3.connect();
    try {
      await c.query("begin");
      if (authorize && !await authorize(c)) {
        await c.query("rollback");
        return false;
      }
      await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [address]);
      const x = await c.query("select address from dyad_native.bindings where subject=$1 and address=$2", [subject2, address]);
      if (x.rows.length !== 1 || authorize && !await authorize(c)) {
        await c.query("rollback");
        return false;
      }
      const r = await fn(c);
      await c.query("commit");
      return r;
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      throw e;
    } finally {
      c.release();
    }
  };
  const subjectBinding = async (subject2) => (await result("select address from dyad_native.bindings where subject=$1", [subject2]))?.address ?? null;
  return {
    async createFlow(r) {
      await rows("delete from dyad_native.flows where id in (select id from dyad_native.flows where expires<=$1 limit 100)", [r.expires - 3e5]);
      await rows("insert into dyad_native.flows(id,browser_hash,origin,nonce,verifier,expires) values($1,$2,$3,$4,$5,$6)", [hash8(r.state), hash8(r.browser), r.origin, r.nonce, r.verifier, r.expires]);
    },
    async consumeFlow(r) {
      const x = await result("delete from dyad_native.flows where id=$1 and browser_hash=$2 and origin=$3 and expires>$4 returning nonce,verifier,expires", [hash8(r.state), hash8(r.browser), r.origin, r.now]);
      return x && { ...r, ...x, expires: Number(x.expires) };
    },
    async createSession(r) {
      await rows("delete from dyad_native.sessions where bearer_hash in (select bearer_hash from dyad_native.sessions where expires<=$1 limit 100)", [r.expires - 9e5]);
      await rows("insert into dyad_native.sessions(bearer_hash,session_id,subject,origin,expires) values($1,$2,$3,$4,$5)", [hash8(r.bearer), r.sessionId, r.subject, r.origin, r.expires]);
    },
    async getSession(bearer, origin2, now) {
      const x = await result('select session_id as "sessionId",subject,origin,expires from dyad_native.sessions where bearer_hash=$1 and origin=$2 and expires>$3', [hash8(bearer), origin2, now]);
      return x && { ...x, expires: Number(x.expires) };
    },
    async revokeSession(bearer, origin2) {
      const c = await pool3.connect();
      try {
        await c.query("begin");
        const x = (await c.query("select subject from dyad_native.sessions where bearer_hash=$1 and origin=$2", [hash8(bearer), origin2])).rows[0];
        if (x) {
          await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", ["dyad-native-passkey:" + x.subject]);
          await c.query("delete from dyad_native.sessions where bearer_hash=$1 and origin=$2", [hash8(bearer), origin2]);
        }
        await c.query("commit");
      } catch (e) {
        try {
          await c.query("rollback");
        } catch {
        }
        throw e;
      } finally {
        c.release();
      }
    },
    getBinding: subjectBinding,
    async createChallenge(r) {
      await rows("delete from dyad_native.challenges where nonce in (select nonce from dyad_native.challenges where expires<=$1 limit 100)", [r.expires - 12e4]);
      await rows("insert into dyad_native.challenges(nonce,subject,session_id,origin,address,expires) values($1,$2,$3,$4,$5,$6)", [r.nonce, r.subject, r.session, r.origin, r.address, r.expires]);
    },
    async consumeChallenge(r) {
      const x = await result("delete from dyad_native.challenges where nonce=$1 and subject=$2 and session_id=$3 and origin=$4 and address=$5 and expires>$6 and exists(select 1 from dyad_native.sessions s where s.session_id=$3 and s.subject=$2 and s.origin=$4 and s.expires>$6) returning expires", [r.nonce, r.subject, r.session, r.origin, r.address, r.now]);
      return x && { ...r, expires: Number(x.expires) };
    },
    async bindOnce(subject2, address, sessionId, origin2, now) {
      try {
        const ok = await result("select 1 as ok from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4", [sessionId, subject2, origin2, now]);
        if (!ok) return false;
        await rows("insert into dyad_native.bindings(subject,address) select $1,$2 where exists(select 1 from dyad_native.sessions where session_id=$3 and subject=$1 and origin=$4 and expires>$5) on conflict(subject) do nothing", [subject2, address, sessionId, origin2, now]);
        return await subjectBinding(subject2) === address;
      } catch (e) {
        if (e.code === "23505") return false;
        throw e;
      }
    },
    async journalRead(subject2, address) {
      return result("select address,hash,unsigned_cbor as unsigned,attempted from dyad_native.signing_journal where subject=$1 and address=$2", [subject2, address]);
    },
    async journalReserve(subject2, r, authorize) {
      return locked(subject2, r.address, async (c) => {
        if ((await c.query("select 1 from dyad_native.signing_terminal where subject=$1 and address=$2 and hash=$3", [subject2, r.address, r.hash])).rows.length) return false;
        return (await c.query("insert into dyad_native.signing_journal(subject,address,hash,unsigned_cbor) values($1,$2,$3,$4) on conflict(address) do nothing returning address", [subject2, r.address, r.hash, r.unsigned])).rows.length === 1;
      }, authorize);
    },
    async journalMark(subject2, address, h, authorize) {
      return locked(subject2, address, async (c) => (await c.query("update dyad_native.signing_journal set attempted=true where subject=$1 and address=$2 and hash=$3 and attempted=false returning address", [subject2, address, h])).rows.length === 1, authorize);
    },
    async journalTerminal(subject2, address, h, terminal) {
      if (!["confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(terminal)) return false;
      return locked(subject2, address, async (c) => {
        const table = (await c.query("select to_regclass('dyad_native.pay_product_journal') as name")).rows[0]?.name;
        if (table && (await c.query("select 1 from dyad_native.pay_product_journal where subject=$1 and address=$2 and hash=$3 and phase<>'terminal'", [subject2, address, h])).rows.length) return false;
        const r = await c.query("delete from dyad_native.signing_journal where subject=$1 and address=$2 and hash=$3 returning address", [subject2, address, h]);
        if (r.rows.length !== 1) return false;
        await c.query("insert into dyad_native.signing_terminal(address,subject,hash,terminal) values($1,$2,$3,$4)", [address, subject2, h, terminal]);
        return true;
      });
    }
  };
}

// ../core/scripts/native-manual-owner-wire.mjs
import { createHash as createHash8, createHmac as createHmac5, randomBytes as randomBytes3, timingSafeEqual as timingSafeEqual5 } from "node:crypto";
var nativeManualParent = "https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app";
var nativeManualVersion = "dyad-native-manual-owner-v1";
var manualHash = (x) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
var manualOwner = (x) => typeof x === "string" && /^00[a-f0-9]{112}$/.test(x);
var manualDigest = (x) => createHash8("sha256").update(x, "utf8").digest("hex");
var manualExact = (x, k) => x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === k.length && k.every((n) => Object.hasOwn(x, n));
var need14 = (x) => {
  if (!x) throw Error("native-manual-owner-denied");
};
var amounts = (x) => typeof x === "string" && /^[1-9][0-9]{0,7}$/.test(x) && BigInt(x) >= 2000000n && BigInt(x) <= 50000000n;
var actions = { open: ["action", "lovelace"], topup: ["action", "walletId", "lovelace"], close: ["action", "walletId"] };
function manualIntent(x) {
  need14(x && Object.hasOwn(actions, x.action) && manualExact(x, actions[x.action]) && (x.action === "open" || manualHash(x.walletId)) && (x.action === "close" || amounts(x.lovelace)));
  return Object.fromEntries(actions[x.action].map((k) => [k, x[k]]));
}
function sorted(x, depth = 0) {
  need14(depth <= 16);
  if (x === null || typeof x === "boolean" || typeof x === "string" || Number.isSafeInteger(x)) return x;
  if (Array.isArray(x)) {
    need14(x.length <= 128);
    return x.map((y) => sorted(y, depth + 1));
  }
  need14(x && typeof x === "object" && Object.keys(x).length <= 128);
  return Object.fromEntries(Object.keys(x).sort().map((k) => {
    need14(!["__proto__", "constructor", "prototype"].includes(k));
    return [k, sorted(x[k], depth + 1)];
  }));
}
var manualCanonical = (x) => JSON.stringify(sorted(x));
var manualQuoteDigest = (packet) => {
  const { ticket: ticket3, ...rest } = packet;
  return manualDigest(manualCanonical(rest));
};
var manualScope = (packet) => ({ action: packet.intent.action, walletId: packet.quote.walletId, hash: packet.quote.txHash, quoteDigest: manualQuoteDigest(packet), unsignedDigest: manualDigest(packet.quote.unsignedCbor), expiresAtSlot: packet.quote.expiresAtSlot });
var manualAttemptBytes = (x) => Buffer.from(JSON.stringify([nativeManualVersion, "attempt", nativeManualParent, "preprod", x.owner, x.sessionBinding, manualCanonical(x.scope), x.ticketDigest, x.signedDigest, x.witnessDigest, x.consentDigest, x.journalDigest, x.attestedAt]), "utf8");
var manualJournalDigest = (x) => manualDigest(JSON.stringify([nativeManualVersion, "journal-reserved", nativeManualParent, "https://dyad-native-wallet-preprod.vercel.app", x.owner, x.sessionBinding, x.scope.hash, x.scope.unsignedDigest, false]));
var nativeManualSigner = "https://dyad-native-wallet-preprod.vercel.app";
var nativeManualPath = "/api/v2/evergreen/native-manual-owner-intent";
var nativeManualAudience = nativeManualParent + nativeManualPath;
var nativeManualHeader = "x-dyad-native-manual-owner-oidc";
var manualRequestCap = 245e3;
var manualResponseCap = 35e4;
var scopeKeys2 = ["action", "walletId", "hash", "quoteDigest", "unsignedDigest", "expiresAtSlot"];
var integer5 = (x) => Number.isSafeInteger(x) && x >= 0;
var validScope = (x) => manualExact(x, scopeKeys2) && Object.hasOwn(actions, x.action) && ["walletId", "hash", "quoteDigest", "unsignedDigest"].every((k) => manualHash(x[k])) && integer5(x.expiresAtSlot);
var proof = (x) => manualExact(x, ["signature", "key"]) && typeof x.signature === "string" && /^(?:[a-f0-9]{2}){1,4096}$/.test(x.signature) && typeof x.key === "string" && /^(?:[a-f0-9]{2}){1,1024}$/.test(x.key);
var ticket2 = (x) => typeof x === "string" && x.length <= 206e3 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(x);
var common = ["ticket", "owner", "sessionBinding", "scope", "ticketDigest", "reservationId"];
var fields6 = { quote: ["owner", "sessionBinding", "nonce", "issuedAt", "intent", "proof"], confirm: [...common, "proof"], attempt: [...common, "consentDigest", "signedDigest", "witnessDigest", "journalDigest", "attestedAt", "attestation"], "attempt-check": [...common, "consentDigest", "signedDigest", "witnessDigest", "journalDigest"], status: ["owner", "sessionBinding", "txHash"], "pending-status": ["owner", "sessionBinding", "nonce"], "cancel-unreserved": ["owner", "sessionBinding", "nonce", "issuedAt", "proof"] };
var bodyFields = ["version", "parent", "signer", "phase", "challenge", "issuedAt", "payload"];
var rFields = ["version", "parent", "signer", "phase", "challenge", "requestDigest", "expiresAt", "result"];
var manualPhaseCompletionMs = (phase3) => phase3 === "quote" ? 35e3 : 15e3;
function validateRequest(x, now, maxAge = 15e3) {
  need14(manualExact(x, bodyFields) && x.version === nativeManualVersion && x.parent === nativeManualParent && x.signer === nativeManualSigner && manualHash(x.challenge) && integer5(x.issuedAt) && x.issuedAt <= now + 1e3 && now - x.issuedAt <= maxAge && Object.hasOwn(fields6, x.phase) && manualExact(x.payload, fields6[x.phase]));
  const p = x.payload;
  need14(manualOwner(p.owner) && manualHash(p.sessionBinding));
  if (x.phase === "quote") {
    need14(manualHash(p.nonce) && integer5(p.issuedAt) && proof(p.proof));
    manualIntent(p.intent);
  }
  if (["confirm", "attempt", "attempt-check"].includes(x.phase)) need14(ticket2(p.ticket) && manualHash(p.ticketDigest) && p.reservationId === p.ticketDigest && manualDigest(p.ticket) === p.ticketDigest && validScope(p.scope));
  if (x.phase === "confirm") need14(proof(p.proof));
  if (x.phase === "attempt-check") need14(manualHash(p.consentDigest) && manualHash(p.signedDigest) && manualHash(p.witnessDigest) && p.journalDigest === manualJournalDigest(p));
  if (x.phase === "attempt") need14(manualHash(p.consentDigest) && manualHash(p.signedDigest) && manualHash(p.witnessDigest) && p.journalDigest === manualJournalDigest(p) && integer5(p.attestedAt) && typeof p.attestation === "string" && /^[0-9a-f]{128}$/.test(p.attestation));
  if (x.phase === "status") need14(manualHash(p.txHash));
  if (x.phase === "pending-status") need14(manualHash(p.nonce));
  if (x.phase === "cancel-unreserved") need14(manualHash(p.nonce) && integer5(p.issuedAt) && proof(p.proof));
}
var reqCanon = (x) => JSON.stringify([x.version, x.parent, x.signer, x.phase, x.challenge, x.issuedAt, manualCanonical(x.payload)]);
var eq2 = (a, b) => manualHash(a) && manualHash(b) && timingSafeEqual5(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
var mac = (key, phase3, v) => createHmac5("sha256", Buffer.from(key, "hex")).update(nativeManualVersion + "\0transport-" + phase3 + "\0").update(v).digest("hex");
function makeNativeManualRequest(phase3, payload, { key, now = Date.now } = {}) {
  need14(manualHash(key));
  const body3 = { version: nativeManualVersion, parent: nativeManualParent, signer: nativeManualSigner, phase: phase3, challenge: randomBytes3(32).toString("hex"), issuedAt: now(), payload };
  validateRequest(body3, now());
  need14(Buffer.byteLength(JSON.stringify(body3)) <= manualRequestCap);
  return { body: body3, mac: mac(key, "request", reqCanon(body3)) };
}
function verifyNativeManualCompletion(envelope, { key, now = Date.now } = {}) {
  need14(manualHash(key) && manualExact(envelope, ["body", "mac"]));
  const x = envelope.body;
  validateRequest(x, now(), manualPhaseCompletionMs(x?.phase));
  need14(eq2(envelope.mac, mac(key, "request", reqCanon(x))));
  return x;
}
function validateResult(x, r) {
  const p = x.payload;
  if (x.phase === "quote") {
    need14(manualExact(r, ["network", "parent", "owner", "quote", "terms", "intent", "state", "ticket"]) && r.network === "preprod" && r.parent === nativeManualParent && r.owner === p.owner && manualCanonical(manualIntent(r.intent)) === manualCanonical(p.intent) && ticket2(r.ticket) && validScope(manualScope(r)));
    const q = r.quote, qs = ["action", "network", "scheme", "policy", "walletId", "txHash", "unsignedCbor", "expiresAtSlot", "validFromSlot", "feeLovelace", "collateralAtRiskLovelace", "collateralReturnLovelace", "collateralReturnAddress", "collateralInputLovelace", "sourceVaultRef", "priorDatumCbor", "balanceBeforeLovelace", "balanceAfterLovelace", "minimumStateLovelace", "spendableLovelace"];
    need14(manualExact(q, p.intent.action === "close" ? [...qs, "refundLovelace"] : qs) && q.action === p.intent.action && q.network === "preprod" && q.scheme === "dyad-pay-wallet-v3" && (!p.intent.walletId || p.intent.walletId === q.walletId) && integer5(q.validFromSlot) && q.expiresAtSlot - q.validFromSlot === 120 && typeof q.unsignedCbor === "string" && q.unsignedCbor.length <= 9e4 && /^(?:[0-9a-f]{2})+$/.test(q.unsignedCbor));
    need14(manualExact(r.terms, ["scheme", "network", "policy", "scriptAddress", "keeperPayment", "periodMs", "maxMandates", "maxNetworkFeeLovelace", "sharedFloorLovelace", "confirmationBlocks"]) && r.terms.policy === q.policy);
    if (p.intent.action === "open") need14(manualExact(r.state, ["state"]) && ["not-created", "closed"].includes(r.state.state) && q.sourceVaultRef === null && q.priorDatumCbor === null);
    else need14(manualExact(r.state, ["state", "confirmed", "pendingTxHash", "walletId", "txHash", "balanceLovelace"]) && r.state.state === "open" && r.state.confirmed === true && r.state.pendingTxHash === null && r.state.walletId === q.walletId && manualHash(r.state.txHash) && manualExact(q.sourceVaultRef, ["txHash", "outputIndex"]) && q.sourceVaultRef.txHash === r.state.txHash && integer5(q.sourceVaultRef.outputIndex) && typeof q.priorDatumCbor === "string" && /^(?:[0-9a-f]{2})+$/.test(q.priorDatumCbor));
  } else if (x.phase === "confirm" || x.phase === "attempt" || x.phase === "attempt-check") need14(manualExact(r, ["status", "txHash", "reservationId"]) && r.status === (x.phase === "confirm" ? "reserved" : "attempted") && r.txHash === p.scope.hash && r.reservationId === p.ticketDigest);
  else if (x.phase === "pending-status") need14(manualExact(r, ["status", "nonce", "txHash", "action", "walletId", "expiresAtSlot"]) && r.nonce === p.nonce && (["unknown", "cancelled-unreserved"].includes(r.status) ? [r.txHash, r.action, r.walletId, r.expiresAtSlot].every((v) => v === null) : ["pending", "confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(r.status) && manualHash(r.txHash) && ["open", "topup", "close"].includes(r.action) && /^[0-9a-f]{64}$/.test(r.walletId) && integer5(r.expiresAtSlot)));
  else if (x.phase === "cancel-unreserved") need14(manualExact(r, ["status", "nonce"]) && r.status === "cancelled-unreserved" && r.nonce === p.nonce);
  else need14((manualExact(r, ["status", "txHash"]) && ["pending", "confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(r.status) || manualExact(r, ["status", "txHash", "phase", "expiresAtSlot"]) && r.status === "pending" && ["reserved", "consented", "attempted"].includes(r.phase) && integer5(r.expiresAtSlot)) && r.txHash === p.txHash);
}
function verifyNativeManualResponse(envelope, request, { key, now = Date.now } = {}) {
  const x = verifyNativeManualCompletion(request, { key, now });
  need14(manualExact(envelope, ["body", "mac"]));
  const b = envelope.body;
  need14(manualExact(b, rFields) && b.version === nativeManualVersion && b.parent === nativeManualParent && b.signer === nativeManualSigner && b.phase === x.phase && b.challenge === x.challenge && b.requestDigest === manualDigest(reqCanon(x)) && integer5(b.expiresAt) && b.expiresAt > now() && b.expiresAt <= now() + 5e3 && eq2(envelope.mac, mac(key, "response", manualCanonical(b))));
  validateResult(x, b.result);
  return b.result;
}

// src/native/manual-owner-relay.mjs
import { createHash as createHash9, createHmac as createHmac6, timingSafeEqual as timingSafeEqual6 } from "node:crypto";
import { Serialization as Serialization14 } from "@cardano-sdk/core";

// src/native/manual-owner-local.mjs
import { Serialization as Serialization13 } from "@cardano-sdk/core";

// src/native/local-assembly.mjs
import { Serialization as Serialization12 } from "@cardano-sdk/core";

// src/native/tagged-assembly.mjs
import { Serialization as S } from "@cardano-sdk/core";
var demand = (x) => {
  if (!x) throw Error("native-tagged-assembly-denied");
};
var hex11 = (bytes7) => Array.from(bytes7, (b) => b.toString(16).padStart(2, "0")).join("");
function parts2(raw2, kind) {
  const r = new S.CborReader(raw2), n = kind === "array" ? r.readStartArray() : r.readStartMap();
  demand(Number.isSafeInteger(n) && n >= 0 && n <= 8);
  const header = raw2.slice(0, raw2.length - r.getBytesRemaining() * 2), items = [];
  const count = n * (kind === "map" ? 2 : 1);
  for (let i = 0; i < count; i++) items.push(hex11(r.readEncodedValue()));
  if (kind === "array") r.readEndArray();
  else r.readEndMap();
  demand(r.getBytesRemaining() === 0);
  return { header, items };
}
var cborMapHeader = (n) => new S.CborWriter().writeStartMap(n).encodeAsHex();
var cborArrayHeader = (n) => new S.CborWriter().writeStartArray(n).encodeAsHex();
function taggedVkeyAssembly(unsigned, witness) {
  const top = parts2(unsigned, "array");
  demand(top.items.length === 4 && top.items[2] === "f5");
  const set = parts2(top.items[1], "map"), entries = [], seen = /* @__PURE__ */ new Set();
  for (let i = 0; i < set.items.length; i += 2) {
    const r = new S.CborReader(set.items[i]), key = r.readUInt();
    demand(r.getBytesRemaining() === 0 && key <= 7n && !seen.has(key));
    seen.add(key);
    entries.push({ key, k: set.items[i], v: set.items[i + 1] });
  }
  const keys = S.TransactionWitnessSet.fromCbor(witness).vkeys()?.values();
  demand(keys?.length > 0 && keys.length <= 2);
  const values = keys.map((k) => k.toCbor()).join("");
  const existing = entries.find((x) => x.key === 0n);
  if (existing) {
    demand(existing.v === "80" || existing.v === "d9010280");
    existing.v = (existing.v.startsWith("d90102") ? "d90102" : "") + cborArrayHeader(keys.length) + values;
  } else {
    const at = entries.findIndex((x) => x.key > 0n);
    entries.splice(at === -1 ? entries.length : at, 0, { key: 0n, k: "00", v: "d90102" + cborArrayHeader(keys.length) + values });
  }
  const witnessHeader = existing ? set.header : cborMapHeader(entries.length);
  const witnessBytes = witnessHeader + entries.map((x) => x.k + x.v).join("");
  return top.header + top.items[0] + witnessBytes + top.items[2] + top.items[3];
}

// src/native/local-assembly.mjs
var hex64 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var bytes5 = (x) => typeof x === "string" && x.length > 0 && x.length <= 9e4 && /^(?:[0-9a-f]{2})+$/.test(x);
var demand2 = (x) => {
  if (!x) throw Error("native-local-assembly-denied");
};
var sha3 = async (x) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x))), (b) => b.toString(16).padStart(2, "0")).join("");
async function nativeLocalAssembly({ unsigned, witness, hash: hash16 }) {
  demand2(hex64(hash16) && bytes5(unsigned) && bytes5(witness));
  const before = Serialization12.Transaction.fromCbor(unsigned), keys = Serialization12.TransactionWitnessSet.fromCbor(witness);
  demand2(before.getId() === hash16 && before.isValid() === true && !before.witnessSet().vkeys()?.size() && keys.vkeys()?.size() > 0);
  const core = keys.toCore();
  demand2(core.signatures instanceof Map && core.signatures.size <= 2 && Object.entries(core).every(([k, v]) => k === "signatures" || v === void 0 || v === null || Array.isArray(v) && v.length === 0));
  const signed = taggedVkeyAssembly(unsigned, witness);
  const proof2 = await nativeValidateAssembly({ unsigned, signed, hash: hash16, witness });
  return Object.freeze({ signed, witness, ...proof2 });
}
async function nativeValidateAssembly({ unsigned, signed, hash: hash16, witness }) {
  demand2(hex64(hash16) && bytes5(unsigned) && bytes5(signed) && bytes5(witness));
  assertAssembledPreview(unsigned, signed, hash16);
  const expected2 = Serialization12.TransactionWitnessSet.fromCbor(witness).toCore().signatures, actual = Serialization12.Transaction.fromCbor(signed).witnessSet().toCore().signatures;
  demand2(expected2 instanceof Map && expected2.size > 0 && expected2.size <= 2 && actual.size === expected2.size && [...expected2].every(([pub, sig]) => actual.get(pub) === sig));
  const witnessDigest = await sha3(JSON.stringify([...expected2].sort(([a], [b]) => a.localeCompare(b))));
  const signedDigest = await sha3(signed);
  return Object.freeze({ hash: hash16, witnessDigest, signedDigest });
}

// src/native/manual-owner-local.mjs
var need15 = (x) => {
  if (!x) throw Error("native-manual-owner-denied");
};
var exact2 = (x, k) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === k.length && k.every((n) => Object.hasOwn(x, n));
var hex642 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var owner = (x) => typeof x === "string" && /^00[0-9a-f]{112}$/.test(x);
var coin2 = (x) => typeof x === "string" && /^(0|[1-9][0-9]{0,15})$/.test(x) && BigInt(x) <= 9007199254740991n;
var amount7 = (x) => coin2(x) && BigInt(x) >= 2000000n && BigInt(x) <= 50000000n;
var cbor5 = (x) => typeof x === "string" && x.length > 0 && x.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(x);
var uint2 = (x) => Number.isSafeInteger(x) && x >= 0;
var txt = new TextEncoder();
var hex12 = (x) => Array.from(x, (v) => v.toString(16).padStart(2, "0")).join("");
var sha4 = async (x) => hex12(new Uint8Array(await crypto.subtle.digest("SHA-256", txt.encode(x))));
var stable = (x) => Array.isArray(x) ? x.map(stable) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, stable(x[k])])) : x;
var canon = (x) => JSON.stringify(stable(x));
var policy = reviewedPreviewPayWalletPin.policy;
var terms = { ...payWalletTermFields, ...reviewedPreviewPayWalletPin };
var quoteFields2 = ["action", "network", "scheme", "policy", "walletId", "txHash", "unsignedCbor", "expiresAtSlot", "validFromSlot", "feeLovelace", "collateralAtRiskLovelace", "collateralReturnLovelace", "collateralReturnAddress", "collateralInputLovelace", "sourceVaultRef", "priorDatumCbor", "balanceBeforeLovelace", "balanceAfterLovelace", "minimumStateLovelace", "spendableLovelace"];
var financial = ["feeLovelace", "collateralAtRiskLovelace", "collateralReturnLovelace", "collateralInputLovelace", "balanceBeforeLovelace", "balanceAfterLovelace", "minimumStateLovelace", "spendableLovelace"];
async function manualOwnerQuote(packet, address) {
  need15(owner(address) && exact2(packet, ["network", "parent", "owner", "quote", "terms", "intent", "state", "ticket"]) && packet.network === "preprod" && packet.parent === nativePin.parent && packet.owner === address && typeof packet.ticket === "string" && packet.ticket.length <= 206e3 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(packet.ticket));
  const { quote: q, intent: i, state: s } = packet;
  need15(["open", "topup", "close"].includes(i?.action) && exact2(i, i.action === "open" ? ["action", "lovelace"] : i.action === "topup" ? ["action", "walletId", "lovelace"] : ["action", "walletId"]) && (i.action === "open" || i.action === "topup" ? amount7(i.lovelace) : true) && (i.action === "topup" || i.action === "close" ? hex642(i.walletId) : true));
  need15(exact2(q, i.action === "close" ? [...quoteFields2, "refundLovelace"] : quoteFields2) && q.network === "preprod" && q.scheme === "dyad-pay-wallet-v3" && q.policy === policy && q.action === i.action && hex642(q.walletId) && (!i.walletId || q.walletId === i.walletId) && hex642(q.txHash) && cbor5(q.unsignedCbor) && uint2(q.validFromSlot) && uint2(q.expiresAtSlot) && q.expiresAtSlot - q.validFromSlot === 120 && financial.every((k) => coin2(q[k])) && typeof q.collateralReturnAddress === "string" && /^addr_test1[02-9ac-hj-np-z]{20,120}$/.test(q.collateralReturnAddress));
  need15(BigInt(q.feeLovelace) <= 1000000n && BigInt(q.collateralAtRiskLovelace) <= 1500000n && exact2(packet.terms, Object.keys(terms)) && Object.entries(terms).every(([k, v]) => packet.terms[k] === v));
  if (i.action === "open") need15(exact2(s, ["state"]) && ["not-created", "closed"].includes(s.state) && q.sourceVaultRef === null && q.priorDatumCbor === null && q.balanceBeforeLovelace === "0" && q.balanceAfterLovelace === i.lovelace);
  else need15(exact2(s, ["state", "confirmed", "pendingTxHash", "walletId", "txHash", "balanceLovelace"]) && s.state === "open" && s.confirmed === true && s.pendingTxHash === null && s.walletId === i.walletId && hex642(s.txHash) && coin2(s.balanceLovelace) && exact2(q.sourceVaultRef, ["txHash", "outputIndex"]) && q.sourceVaultRef.txHash === s.txHash && uint2(q.sourceVaultRef.outputIndex) && cbor5(q.priorDatumCbor) && q.balanceBeforeLovelace === s.balanceLovelace);
  if (i.action === "topup") need15(BigInt(q.balanceAfterLovelace) === BigInt(q.balanceBeforeLovelace) + BigInt(i.lovelace) && BigInt(q.balanceAfterLovelace) <= 50000000n);
  if (i.action === "close") need15(coin2(q.refundLovelace) && q.balanceAfterLovelace === "0" && BigInt(q.refundLovelace) === BigInt(q.balanceBeforeLovelace) - BigInt(q.feeLovelace));
  const tx = Serialization13.Transaction.fromCbor(q.unsignedCbor), b = tx.body();
  need15(tx.getId() === q.txHash && tx.isValid() === true && !tx.witnessSet().vkeys()?.size() && b.ttl() === q.expiresAtSlot && b.validityStartInterval() === q.validFromSlot && (b.networkId() === void 0 || b.networkId() === 0) && b.outputs().every((o) => o.address().getNetworkId() === 0));
  const p = structuredClone(packet), { ticket: ticket3, ...metadata } = p;
  return Object.freeze({ packet: p, action: i.action, walletId: q.walletId, hash: q.txHash, quoteDigest: await sha4(canon(metadata)), ticketDigest: await sha4(ticket3), unsignedDigest: await sha4(q.unsignedCbor), expiresAtSlot: q.expiresAtSlot });
}
function manualOwnerIntent(i) {
  need15(["open", "topup", "close"].includes(i?.action) && exact2(i, i.action === "open" ? ["action", "lovelace"] : i.action === "topup" ? ["action", "walletId", "lovelace"] : ["action", "walletId"]) && (i.action === "open" || i.action === "topup" ? amount7(i.lovelace) : true) && (i.action === "topup" || i.action === "close" ? hex642(i.walletId) : true));
  return Object.freeze(i.action === "open" ? { action: i.action, lovelace: i.lovelace } : i.action === "topup" ? { action: i.action, walletId: i.walletId, lovelace: i.lovelace } : { action: i.action, walletId: i.walletId });
}
var manualCancelUnreservedBytes = (x) => txt.encode(JSON.stringify(["dyad-native-manual-owner-v1", "cancel-unreserved", nativePin.parent, "preprod", x.owner, x.sessionBinding, x.nonce, x.issuedAt]));
var manualQuoteConsentBytes = (x) => txt.encode(JSON.stringify(["dyad-native-manual-owner-v1", "quote-consent", nativePin.parent, "preprod", x.owner, x.sessionBinding, x.nonce, x.issuedAt, manualOwnerIntent(x.intent)]));
var manualOwnerSessionBinding = (x) => sha4(JSON.stringify(["dyad-native-session-binding-v1", "preprod", nativePin.signer, x.subject, x.sessionId, x.owner, x.credentialId, x.verificationVersion]));
var manualOwnerConsentBytes = (x) => txt.encode(JSON.stringify(["dyad-native-manual-owner-consent-v1", "preprod", nativePin.signer, nativePin.parent, x.owner, x.sessionBinding, x.scope.action, x.scope.walletId, x.scope.hash, x.scope.quoteDigest, x.scope.unsignedDigest, x.scope.expiresAtSlot, x.ticketDigest]));

// src/native/manual-owner-relay.mjs
var sha5 = (x) => createHash9("sha256").update(x).digest("hex");
var need16 = (x) => {
  if (!x) throw Error("manual-owner-relay-denied");
};
var exact3 = (x, k) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === k.length && k.every((n) => Object.hasOwn(x, n));
var hash9 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var id = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{43}$/.test(x);
var owner2 = (x) => typeof x === "string" && /^00[0-9a-f]{112}$/.test(x);
var credential2 = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{2,1366}$/.test(x);
var same4 = (a, b, ks) => !!a && !!b && ks.every((k) => a[k] === b[k]);
var scopeKeys3 = ["action", "walletId", "hash", "quoteDigest", "unsignedDigest", "expiresAtSlot"];
var bytes6 = (x) => typeof x === "string" && x.length > 0 && x.length <= 9e4 && /^(?:[a-f0-9]{2})+$/.test(x);
var validScope2 = (x) => exact3(x, scopeKeys3) && ["open", "topup", "close"].includes(x.action) && ["walletId", "hash", "quoteDigest", "unsignedDigest"].every((k) => hash9(x[k])) && Number.isSafeInteger(x.expiresAtSlot) && x.expiresAtSlot > 0;
function createManualOwnerRelay({ store, readCurrent, readStatusCurrent, authorizePasskey, verifyParentReservation, quoteParent, attemptParent, verifyParentAttempt, checkParentAttempt, statusParent, pendingStatusParent, cancelParent, proofTimeKey, provider = nativeReceiptPreprodProvider(), clock = Date.now, verifyProof = verifyWalletProof } = {}) {
  if (!hash9(proofTimeKey) || !["journalRead", "journalReserve", "journalMark"].every((k) => typeof store?.[k] === "function") || ![readCurrent, authorizePasskey, verifyParentReservation, quoteParent, attemptParent, verifyParentAttempt, checkParentAttempt, verifyProof].every((f) => typeof f === "function") || typeof provider?.submitExact !== "function") return null;
  async function live2(s, x) {
    need16(s?.origin === nativePin.signer && id(s.subject) && id(s.sessionId) && Number.isSafeInteger(s.expires) && s.expires > clock() && owner2(x?.owner) && credential2(x.credentialId) && id(x.verificationVersion));
    const c = await readCurrent(s, x);
    need16(c?.manualEnabled === true && c.parent === nativePin.parent && c.recoveryReady === true && c.passkeySessionVerified === true && c.subject === s.subject && c.sessionId === s.sessionId && same4(c, x, ["owner", "credentialId", "verificationVersion"]) && Number.isSafeInteger(c.provedAt) && Number.isSafeInteger(c.proofExpiresAt) && c.provedAt <= clock() + 1e3 && c.proofExpiresAt > clock() && clock() - c.provedAt <= 12e4 && c.proofExpiresAt <= c.provedAt + 12e4);
    return c;
  }
  const context = (x) => ({ owner: x.owner, credentialId: x.credentialId, verificationVersion: x.verificationVersion });
  const authorize = (s, x) => (c) => authorizePasskey(c, s, x.owner, clock(), x.credentialId, x.verificationVersion);
  const timeMac = (phase3, x) => createHmac6("sha256", Buffer.from(proofTimeKey, "hex")).update(JSON.stringify(["dyad-native-manual-owner-proof-time-v1", nativePin.signer, nativePin.parent, phase3, x.owner, x.sessionBinding, x.nonce, x.issuedAt, phase3 === "quote" ? manualOwnerIntent(x.intent) : null])).digest("hex");
  async function statusLive(s, x) {
    need16(typeof readStatusCurrent === "function" && s?.origin === nativePin.signer && id(s.subject) && id(s.sessionId) && Number.isSafeInteger(s.expires) && s.expires > clock() && owner2(x?.owner) && credential2(x.credentialId) && id(x.verificationVersion));
    const c = await readStatusCurrent(s, x);
    need16(c?.statusEnabled === true && c.passkeySessionVerified === true && c.subject === s.subject && c.sessionId === s.sessionId && same4(c, x, ["owner", "credentialId", "verificationVersion"]) && c.proofExpiresAt > clock());
    return c;
  }
  async function proofTime(s, x) {
    need16(exact3(x, ["owner", "credentialId", "verificationVersion", "phase", "nonce", "intent"]) && hash9(x.nonce) && ["quote", "cancel-unreserved"].includes(x.phase));
    if (x.phase === "quote") {
      manualOwnerIntent(x.intent);
      await live2(s, x);
    } else {
      need16(x.intent === null);
      await statusLive(s, x);
    }
    const sessionBinding = await manualOwnerSessionBinding({ ...s, ...x }), issuedAt = clock();
    need16(Number.isSafeInteger(issuedAt) && issuedAt > 0);
    return Object.freeze({ phase: x.phase, nonce: x.nonce, issuedAt, sessionBinding, challenge: timeMac(x.phase, { ...x, sessionBinding, issuedAt }) });
  }
  function validProofTime(phase3, x) {
    const age = clock() - x.issuedAt;
    return hash9(x.timeChallenge) && Number.isSafeInteger(x.issuedAt) && age >= -1e3 && age <= 45e3 && timingSafeEqual6(Buffer.from(x.timeChallenge, "hex"), Buffer.from(timeMac(phase3, x), "hex"));
  }
  async function quote(s, x) {
    need16(exact3(x, ["owner", "credentialId", "verificationVersion", "sessionBinding", "nonce", "issuedAt", "intent", "proof", "timeChallenge"]) && hash9(x.nonce) && hash9(x.sessionBinding) && Number.isSafeInteger(x.issuedAt) && x.issuedAt <= clock() + 1e3 && clock() - x.issuedAt <= 6e4 && exact3(x.proof, ["signature", "key"]));
    await live2(s, x);
    const sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    need16(sessionBinding === x.sessionBinding && validProofTime("quote", x));
    const request = { owner: x.owner, sessionBinding, nonce: x.nonce, issuedAt: x.issuedAt, intent: manualOwnerIntent(x.intent), proof: x.proof };
    need16(await verifyProof(x.proof, x.owner, Buffer.from(manualQuoteConsentBytes(request))) === true);
    const response = await quoteParent(s, request, context(x));
    await live2(s, x);
    const p = await manualOwnerQuote(response, x.owner);
    need16(JSON.stringify(manualOwnerIntent(p.packet.intent)) === JSON.stringify(request.intent));
    return p.packet;
  }
  async function confirm(s, x) {
    need16(exact3(x, ["owner", "credentialId", "verificationVersion", "packet", "scope", "ticketDigest", "proof"]) && validScope2(x.scope) && hash9(x.ticketDigest) && exact3(x.proof, ["signature", "key"]));
    await live2(s, x);
    const q = await manualOwnerQuote(x.packet, x.owner), sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    need16(same4(q, x.scope, scopeKeys3) && q.ticketDigest === x.ticketDigest && await verifyProof(x.proof, x.owner, Buffer.from(manualOwnerConsentBytes({ owner: x.owner, scope: x.scope, ticketDigest: x.ticketDigest, sessionBinding }))) === true);
    const request = { ticket: q.packet.ticket, owner: x.owner, sessionBinding, scope: x.scope, ticketDigest: x.ticketDigest, reservationId: x.ticketDigest, proof: x.proof };
    const r = await verifyParentReservation(s, request, context(x));
    need16(exact3(r, ["status", "txHash", "reservationId"]) && r.status === "reserved" && r.txHash === x.scope.hash && r.reservationId === x.ticketDigest);
    await live2(s, x);
    need16(await store.journalReserve(s.subject, { address: x.owner, hash: q.hash, unsigned: q.packet.quote.unsignedCbor }, authorize(s, x)) === true);
    await live2(s, x);
    const consentDigest = sha5(JSON.stringify({ key: x.proof.key, signature: x.proof.signature }));
    return Object.freeze({ phase: "reserved", reservationId: r.reservationId, sessionBinding, owner: x.owner, ...x.scope, ticketDigest: x.ticketDigest, consentDigest });
  }
  async function submit(s, x, { signal } = {}) {
    need16(signal instanceof AbortSignal && exact3(x, ["owner", "credentialId", "verificationVersion", "scope", "ticket", "ticketDigest", "reservation", "signed", "signedDigest", "witnessDigest"]) && validScope2(x.scope) && hash9(x.ticketDigest) && hash9(x.signedDigest) && hash9(x.witnessDigest) && bytes6(x.signed) && typeof x.ticket === "string" && x.ticket.length <= 206e3 && sha5(x.ticket) === x.ticketDigest && sha5(x.signed) === x.signedDigest);
    await live2(s, x);
    signal.throwIfAborted();
    const pending = await store.journalRead(s.subject, x.owner);
    need16(pending?.address === x.owner && pending.hash === x.scope.hash && pending.attempted === false && bytes6(pending.unsigned) && sha5(pending.unsigned) === x.scope.unsignedDigest);
    const tx = Serialization14.Transaction.fromCbor(x.signed), witness = tx.witnessSet().toCore().signatures;
    need16(tx.getId() === x.scope.hash && witness instanceof Map && witness.size === 1);
    const keys = new Serialization14.TransactionWitnessSet();
    keys.setVkeys(tx.witnessSet().vkeys());
    const witnessCbor = keys.toCbor();
    need16(validateSignedJournal({ address: x.owner, hash: x.scope.hash, unsigned: pending.unsigned, witness: witnessCbor }));
    const assembled = await nativeLocalAssembly({ unsigned: pending.unsigned, witness: witnessCbor, hash: x.scope.hash });
    need16(assembled.signed === x.signed && assembled.signedDigest === x.signedDigest && assembled.witnessDigest === x.witnessDigest);
    const r = x.reservation, sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    need16(r?.phase === "reserved" && same4(r, x.scope, scopeKeys3) && r.reservationId === x.ticketDigest && r.ticketDigest === x.ticketDigest && r.owner === x.owner && r.sessionBinding === sessionBinding && hash9(r.consentDigest));
    await live2(s, x);
    signal.throwIfAborted();
    const currentJournal = await store.journalRead(s.subject, x.owner);
    need16(currentJournal?.address === x.owner && currentJournal.hash === x.scope.hash && currentJournal.attempted === false && currentJournal.unsigned === pending.unsigned && sha5(currentJournal.unsigned) === x.scope.unsignedDigest);
    const attemptInput = { owner: x.owner, sessionBinding: r.sessionBinding, reservationId: r.reservationId, scope: x.scope, ticket: x.ticket, ticketDigest: x.ticketDigest, signedDigest: x.signedDigest, witnessDigest: x.witnessDigest, consentDigest: r.consentDigest };
    attemptInput.journalDigest = manualJournalDigest(attemptInput);
    const permission = await attemptParent(s, attemptInput, context(x), { signal });
    need16(await verifyParentAttempt(permission, attemptInput) === true);
    await live2(s, x);
    need16(await store.journalMark(s.subject, x.owner, x.scope.hash, authorize(s, x)) === true);
    const receipt = await provider.submitExact({ signed: x.signed, hash: x.scope.hash, expiresAtSlot: x.scope.expiresAtSlot, signal, guard: async () => {
      await live2(s, x);
      signal.throwIfAborted();
      const exactLocal = async () => {
        const p = await store.journalRead(s.subject, x.owner);
        need16(p?.address === x.owner && p.hash === x.scope.hash && p.attempted === true && p.unsigned === pending.unsigned && sha5(p.unsigned) === x.scope.unsignedDigest);
      };
      await exactLocal();
      const check9 = await checkParentAttempt(s, attemptInput, context(x), { signal });
      need16(await verifyParentAttempt(check9, attemptInput) === true);
      await exactLocal();
      await live2(s, x);
      signal.throwIfAborted();
    } });
    need16(receipt === x.scope.hash);
    return Object.freeze({ hash: receipt, status: "submitted" });
  }
  async function status2(s, x) {
    need16(typeof readStatusCurrent === "function" && typeof statusParent === "function" && exact3(x, ["owner", "credentialId", "verificationVersion", "txHash"]) && hash9(x.txHash) && s?.origin === nativePin.signer && id(s.subject) && id(s.sessionId) && s.expires > clock() && owner2(x.owner) && credential2(x.credentialId) && id(x.verificationVersion));
    const check9 = async () => {
      const c = await readStatusCurrent(s, x);
      need16(c?.statusEnabled === true && c.passkeySessionVerified === true && c.subject === s.subject && c.sessionId === s.sessionId && same4(c, x, ["owner", "credentialId", "verificationVersion"]) && c.proofExpiresAt > clock());
    };
    await check9();
    const sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    const r = await statusParent(s, { owner: x.owner, sessionBinding, txHash: x.txHash }, context(x));
    await check9();
    need16((exact3(r, ["status", "txHash"]) && ["pending", "confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(r.status) || exact3(r, ["status", "txHash", "phase", "expiresAtSlot"]) && r.status === "pending" && ["reserved", "consented", "attempted"].includes(r.phase) && Number.isSafeInteger(r.expiresAtSlot)) && r.txHash === x.txHash);
    if (r.status !== "pending" && typeof store.journalTerminal === "function") {
      const p = await store.journalRead(s.subject, x.owner);
      if (p?.hash === x.txHash) {
        await check9();
        await store.journalTerminal(s.subject, x.owner, p.hash, r.status);
      }
    }
    return Object.freeze({ ...r });
  }
  async function pendingStatus(s, x) {
    need16(typeof readStatusCurrent === "function" && typeof pendingStatusParent === "function" && exact3(x, ["owner", "credentialId", "verificationVersion", "nonce"]) && hash9(x.nonce) && s?.origin === nativePin.signer && id(s.subject) && id(s.sessionId) && s.expires > clock() && owner2(x.owner) && credential2(x.credentialId) && id(x.verificationVersion));
    const check9 = async () => {
      const c = await readStatusCurrent(s, x);
      need16(c?.statusEnabled === true && c.passkeySessionVerified === true && c.subject === s.subject && c.sessionId === s.sessionId && same4(c, x, ["owner", "credentialId", "verificationVersion"]) && c.proofExpiresAt > clock());
    };
    await check9();
    const sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    const r = await pendingStatusParent(s, { owner: x.owner, sessionBinding, nonce: x.nonce }, context(x));
    await check9();
    need16(exact3(r, ["status", "nonce", "txHash", "action", "walletId", "expiresAtSlot"]) && r.nonce === x.nonce);
    if (["unknown", "cancelled-unreserved"].includes(r.status)) need16([r.txHash, r.action, r.walletId, r.expiresAtSlot].every((v) => v === null));
    else need16(["pending", "confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(r.status) && hash9(r.txHash) && ["open", "topup", "close"].includes(r.action) && hash9(r.walletId) && Number.isSafeInteger(r.expiresAtSlot));
    return Object.freeze({ ...r });
  }
  async function cancelUnreserved(s, x) {
    need16(typeof readStatusCurrent === "function" && typeof cancelParent === "function" && exact3(x, ["owner", "credentialId", "verificationVersion", "sessionBinding", "nonce", "issuedAt", "proof", "timeChallenge"]) && hash9(x.nonce) && hash9(x.sessionBinding) && Number.isSafeInteger(x.issuedAt) && x.issuedAt <= clock() + 1e3 && clock() - x.issuedAt <= 6e4 && exact3(x.proof, ["signature", "key"]) && s?.origin === nativePin.signer && id(s.subject) && id(s.sessionId) && s.expires > clock() && owner2(x.owner) && credential2(x.credentialId) && id(x.verificationVersion));
    const check9 = async () => {
      const c = await readStatusCurrent(s, x);
      need16(c?.statusEnabled === true && c.passkeySessionVerified === true && c.subject === s.subject && c.sessionId === s.sessionId && same4(c, x, ["owner", "credentialId", "verificationVersion"]) && c.proofExpiresAt > clock());
    };
    await check9();
    const sessionBinding = await manualOwnerSessionBinding({ ...s, ...x });
    need16(sessionBinding === x.sessionBinding && validProofTime("cancel-unreserved", x));
    const request = { owner: x.owner, sessionBinding, nonce: x.nonce, issuedAt: x.issuedAt, proof: x.proof };
    need16(await verifyProof(x.proof, x.owner, Buffer.from(manualCancelUnreservedBytes(request))) === true);
    await check9();
    const r = await cancelParent(s, request, context(x));
    await check9();
    need16(exact3(r, ["status", "nonce"]) && r.status === "cancelled-unreserved" && r.nonce === x.nonce);
    return Object.freeze({ ...r });
  }
  return Object.freeze({ quote, confirm, submit, status: status2, pendingStatus, cancelUnreserved, proofTime });
}

// src/native/manual-owner-transport.mjs
import { randomBytes as randomBytes4, createPublicKey as createPublicKey8, sign as sign2 } from "node:crypto";
import { getVercelOidcToken as getVercelOidcToken3 } from "@vercel/oidc";

// src/native/manual-owner-https.mjs
import { request as httpsRequest3 } from "node:https";
var manualAudience = nativePin.parent + "/api/v2/evergreen/native-manual-owner-intent";
var manualOidcHeader = "x-dyad-native-manual-owner-oidc";
var names2 = ["content-type", "x-vercel-trusted-oidc-idp-token", "x-dyad-native-manual-owner-oidc"];
var token2 = (x) => typeof x === "string" && x.length <= 16384 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
var deny2 = () => new Error("manual-transport-denied");
function createStrictManualHttps({ request = httpsRequest3, timeoutMs = 35e3 } = {}) {
  if (typeof request !== "function" || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 35e3) throw deny2();
  return async (target, opt) => {
    if (target !== manualAudience || opt?.method !== "POST" || opt.credentials !== "omit" || opt.redirect !== "error" || opt.cache !== "no-store" || typeof opt.body !== "string" || !opt.headers || Object.keys(opt.headers).length !== names2.length || !names2.every((k) => Object.hasOwn(opt.headers, k)) || opt.headers["content-type"] !== "application/json" || !token2(opt.headers[names2[1]]) || !token2(opt.headers[names2[2]]) || opt.signal?.aborted || opt.timeoutMs !== void 0 && ![15e3, 35e3].includes(opt.timeoutMs)) throw deny2();
    const data = Buffer.from(opt.body, "utf8");
    if (data.length < 1 || data.length > 245e3) throw deny2();
    const headers3 = { "content-type": "application/json", "content-length": String(data.length), [names2[1]]: opt.headers[names2[1]], [names2[2]]: opt.headers[names2[2]] };
    return new Promise((resolve, reject) => {
      let req2, res, ended = false;
      const finish = (error, value) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        opt.signal?.removeEventListener("abort", abort);
        if (error) {
          res?.destroy();
          req2?.destroy();
          reject(deny2());
        } else resolve(value);
      };
      const abort = () => finish(true), timer = setTimeout(abort, Math.min(timeoutMs, opt.timeoutMs ?? 15e3));
      opt.signal?.addEventListener("abort", abort, { once: true });
      try {
        req2 = request(new URL(manualAudience), { method: "POST", headers: headers3, agent: false, rejectUnauthorized: true }, (incoming) => {
          res = incoming;
          if (ended) {
            res.destroy();
            return;
          }
          const status2 = res.statusCode, len = res.headers["content-length"];
          if (!Number.isInteger(status2) || status2 < 200 || status2 > 599 || status2 >= 300 && status2 < 400 || status2 === 204 || status2 === 205 || len !== void 0 && (!/^\d+$/.test(len) || Number(len) > 35e4)) {
            finish(true);
            return;
          }
          const parts3 = [];
          let size = 0;
          res.on("error", abort);
          res.on("aborted", abort);
          res.on("data", (part) => {
            if (ended) return;
            size += part.length;
            if (size > 35e4) {
              finish(true);
              return;
            }
            parts3.push(Buffer.from(part));
          });
          res.on("end", () => {
            if (ended) return;
            const contentType = res.headers["content-type"];
            if (len !== void 0 && Number(len) !== size || contentType !== void 0 && (typeof contentType !== "string" || contentType.length > 128)) {
              finish(true);
              return;
            }
            try {
              finish(false, new Response(Buffer.concat(parts3, size), { status: status2, headers: contentType === void 0 ? {} : { "content-type": contentType } }));
            } catch {
              finish(true);
            }
          });
          res.on("close", () => {
            if (!res.complete) abort();
          });
        });
        req2.on("error", abort);
        if (ended) {
          req2.destroy();
          return;
        }
        req2.end(data);
      } catch {
        finish(true);
      }
    });
  };
}

// src/native/manual-owner-transport.mjs
var hash10 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var token3 = (x) => typeof x === "string" && x.length <= 16384 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
var need17 = (x) => {
  if (!x) throw Error("manual-owner-transport-denied");
};
function createManualOwnerTransport({ key, otherSecrets, issuerPrivateKey, issuerPublicPin, otherPublicPins, assertCurrent, fetcher = createStrictManualHttps(), getTrustedSourceToken = () => getVercelOidcToken3(), getAudienceToken = (aud) => getVercelOidcToken3({ audience: aud, jti: randomBytes4(24).toString("base64url"), skipCache: true }), clock = Date.now } = {}) {
  if (nativeManualAudience !== manualAudience || nativeManualHeader !== manualOidcHeader || !hash10(key) || !Array.isArray(otherSecrets) || otherSecrets.length < 2 || otherSecrets.includes(key) || !hash10(issuerPublicPin) || !Array.isArray(otherPublicPins) || otherPublicPins.length < 2 || otherPublicPins.includes(issuerPublicPin) || issuerPrivateKey?.type !== "private" || issuerPrivateKey.asymmetricKeyType !== "ed25519" || createPublicKey8(issuerPrivateKey).export({ type: "spki", format: "der" }).subarray(-32).toString("hex") !== issuerPublicPin || typeof assertCurrent !== "function") return null;
  async function send(phase3, s, input, context, { signal } = {}) {
    const current = () => assertCurrent(s, context, phase3);
    need17(await current() === true);
    signal?.throwIfAborted();
    const [trusted, custom] = await Promise.all([getTrustedSourceToken(), getAudienceToken(nativeManualAudience)]);
    need17(token3(trusted) && token3(custom) && await current() === true);
    let payload = input;
    if (phase3 === "attempt") {
      const attestedAt = clock(), p = { ...input, attestedAt };
      payload = { ...p, attestation: sign2(null, manualAttemptBytes(p), issuerPrivateKey).toString("hex") };
    }
    const request = makeNativeManualRequest(phase3, payload, { key, now: clock });
    const timeoutMs = manualPhaseCompletionMs(phase3);
    const r = await fetcher(nativeManualAudience, { method: "POST", headers: { "content-type": "application/json", "x-vercel-trusted-oidc-idp-token": trusted, [nativeManualHeader]: custom }, body: JSON.stringify(request), cache: "no-store", credentials: "omit", redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs), timeoutMs });
    need17(r.ok && r.body && r.headers.get("content-type")?.toLowerCase().startsWith("application/json"));
    const reader = r.body.getReader(), chunks = [];
    let n = 0;
    try {
      for (; ; ) {
        const z = await reader.read();
        if (z.done) break;
        n += z.value.length;
        need17(n <= manualResponseCap);
        chunks.push(z.value);
      }
    } catch (e) {
      await reader.cancel().catch(() => {
      });
      throw e;
    } finally {
      reader.releaseLock();
    }
    const result = verifyNativeManualResponse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, n))), request, { key, now: clock });
    need17(await current() === true);
    signal?.throwIfAborted();
    return result;
  }
  return Object.freeze({
    quote: (s, x, context) => send("quote", s, x, context),
    confirm: (s, x, context) => send("confirm", s, x, context),
    attempt: (s, x, context, opt) => send("attempt", s, x, context, opt),
    attemptCheck: (s, x, context, opt) => send("attempt-check", s, x, context, opt),
    pendingStatus: (s, x, context) => send("pending-status", s, x, context),
    cancelUnreserved: (s, x, context) => send("cancel-unreserved", s, x, context),
    status: (s, x, context) => send("status", s, x, context)
  });
}

// src/native/manual-owner-http.mjs
var origin = nativePin.signer;
var prefix = "/api/native-wallet/manual-owner/";
var cap = { "proof-time": 2048, quote: 16e3, confirm: 45e4, submit: 34e4, status: 2048, "pending-status": 2048, "cancel-unreserved": 16e3 };
var headers = { "cache-control": "no-store, private", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
var answer = (x, status2 = 200) => Response.json(x, { status: status2, headers });
var need18 = (x) => {
  if (!x) throw Error("manual-owner-http-denied");
};
async function body(req2, max) {
  need18(req2.headers.get("content-type") === "application/json" && req2.body);
  const reader = req2.body.getReader(), parts3 = [];
  let length = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      need18(length <= max);
      parts3.push(value);
    }
  } catch (e) {
    await reader.cancel().catch(() => {
    });
    throw e;
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts3, length)));
}
function createManualOwnerHttp({ service, authenticateSession, enabled = false } = {}) {
  if (enabled !== true || typeof authenticateSession !== "function" || !["quote", "confirm", "submit", "status", "pendingStatus", "cancelUnreserved", "proofTime"].every((k) => typeof service?.[k] === "function")) return null;
  return async (req2) => {
    try {
      const u = new URL(req2.url), k = u.pathname.slice(prefix.length);
      need18(u.origin === origin && u.pathname === prefix + k && !u.search && Object.hasOwn(cap, k) && req2.method === "POST" && req2.headers.get("origin") === origin && req2.headers.get("sec-fetch-site") === "same-origin" && !req2.headers.has("authorization"));
      const s = await authenticateSession(req2);
      need18(s?.origin === origin && typeof s.subject === "string" && typeof s.sessionId === "string");
      const x = await body(req2, cap[k]), r = await service[k === "pending-status" ? "pendingStatus" : k === "cancel-unreserved" ? "cancelUnreserved" : k === "proof-time" ? "proofTime" : k](s, x, { signal: req2.signal });
      if (k === "proof-time") need18(r && Object.keys(r).sort().join(",") === "challenge,issuedAt,nonce,phase,sessionBinding" && ["quote", "cancel-unreserved"].includes(r.phase) && [r.nonce, r.sessionBinding, r.challenge].every((v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v)) && Number.isSafeInteger(r.issuedAt) && r.issuedAt > 0);
      if (k === "submit") need18(r?.status === "submitted" && typeof r.hash === "string" && /^[a-f0-9]{64}$/.test(r.hash) && Object.keys(r).sort().join(",") === "hash,status");
      if (k === "cancel-unreserved") need18(r && Object.keys(r).sort().join(",") === "nonce,status" && r.status === "cancelled-unreserved" && /^[a-f0-9]{64}$/.test(r.nonce));
      if (k === "pending-status") need18(r && Object.keys(r).sort().join(",") === "action,expiresAtSlot,nonce,status,txHash,walletId");
      if (k === "status") need18(r && (Object.keys(r).sort().join(",") === "status,txHash" && ["pending", "confirmed", "confirmed-invalid", "expired-unconfirmed"].includes(r.status) || Object.keys(r).sort().join(",") === "expiresAtSlot,phase,status,txHash" && r.status === "pending" && ["reserved", "consented", "attempted"].includes(r.phase) && Number.isSafeInteger(r.expiresAtSlot)) && /^[a-f0-9]{64}$/.test(r.txHash));
      need18(Buffer.byteLength(JSON.stringify(r)) <= 45e4);
      return answer(r);
    } catch {
      return answer({ code: "manual-owner-denied" }, 403);
    }
  };
}

// src/native/manual-owner-runtime.mjs
var hash11 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var sha6 = (x) => createHash10("sha256").update(x).digest("hex");
var need19 = (x) => {
  if (!x) throw Error("manual-owner-runtime-denied");
};
var owner3 = (x) => typeof x === "string" && /^00[0-9a-f]{112}$/.test(x);
function manualOwnerScope(env, pin) {
  const digest4 = env.DYAD_NATIVE_MANUAL_OWNER_DIGEST, salt = env.DYAD_NATIVE_MANUAL_OWNER_SCOPE_SALT;
  return hash11(digest4) && hash11(salt) && digest4 !== salt && hash11(pin?.ownerScopeCommitment) && salt !== env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET && salt !== env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED && sha6(JSON.stringify(["dyad-native-manual-owner-signer-owner-v1", nativePin.signer, nativePin.parent, nativePin.project, digest4, salt])) === pin.ownerScopeCommitment;
}
function issuer(seed) {
  return createPrivateKey3({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed, "hex")]), format: "der", type: "pkcs8" });
}
function createManualOwnerRuntime({ env = process.env, pin = reviewedManualOwnerSignerPin, pool: pool3, authenticateSession, clock = Date.now } = {}) {
  try {
    if (!pin || !signerStageAllowed(env) || pin.parent !== nativePin.parent || pin.signer !== nativePin.signer || !hash11(pin.ownerScopeCommitment) || !manualOwnerScope(env, pin) || !hash11(pin.issuerPublicKey) || !Array.isArray(pin.otherPublicPins) || pin.otherPublicPins.length < 2 || pin.otherPublicPins.includes(pin.issuerPublicKey) || !hash11(env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET) || !hash11(env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED) || env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET === env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED || !pool3 || typeof authenticateSession !== "function") return null;
    const other = [env.DYAD_NATIVE_TERMS_SHARED_SECRET, env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED, env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_SIGNER_SEED, env.DYAD_NATIVE_GOOGLE_CLIENT_SECRET, env.DYAD_NATIVE_BOOTSTRAP_PROBE_SECRET].filter((x) => typeof x === "string");
    const key = env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET, seed = env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED;
    if (other.length < 2 || other.includes(seed) || other.includes(key)) return null;
    const issuerPrivateKey = issuer(seed);
    need19(createPublicKey9(issuerPrivateKey).export({ type: "spki", format: "der" }).subarray(-32).toString("hex") === pin.issuerPublicKey);
    const gate = async (address, phase3) => owner3(address) && sha6(address) === env.DYAD_NATIVE_MANUAL_OWNER_DIGEST && manualOwnerScope(env, pin) && signerStageAllowed(env) && (phase3 === "status" ? env.DYAD_NATIVE_MANUAL_OWNER_STATUS_ENABLED === "1" : env.DYAD_NATIVE_MANUAL_OWNER_ENABLED === "1");
    const manualCurrent = createManualOwnerCurrent({ pool: pool3, gate, clock }), statusCurrent = createManualOwnerCurrent({ pool: pool3, gate, statusOnly: true, clock });
    const transport = createManualOwnerTransport({ key, otherSecrets: other, issuerPrivateKey, issuerPublicPin: pin.issuerPublicKey, otherPublicPins: pin.otherPublicPins, assertCurrent: async (s, x, phase3) => !!await (["status", "pending-status", "cancel-unreserved"].includes(phase3) ? statusCurrent : manualCurrent)(s, x), clock });
    if (!transport) return null;
    const service = createManualOwnerRelay({ store: nativeStore(pool3), readCurrent: manualCurrent, readStatusCurrent: statusCurrent, authorizePasskey: authorizePasskeyJournal, verifyParentReservation: transport.confirm, quoteParent: transport.quote, attemptParent: transport.attempt, verifyParentAttempt: async (r, x) => r?.status === "attempted" && r.txHash === x.scope.hash && r.reservationId === x.ticketDigest, checkParentAttempt: transport.attemptCheck, statusParent: transport.status, pendingStatusParent: transport.pendingStatus, cancelParent: transport.cancelUnreserved, proofTimeKey: key, provider: nativeReceiptPreprodProvider(), clock });
    if (!service) return null;
    return Object.freeze({ handler: createManualOwnerHttp({ service, authenticateSession, enabled: env.DYAD_NATIVE_MANUAL_OWNER_ENABLED === "1" || env.DYAD_NATIVE_MANUAL_OWNER_STATUS_ENABLED === "1" }), capabilities: async (address) => ({ manualOwnerEnabled: await gate(address, "write"), manualOwnerStatusEnabled: await gate(address, "status") }) });
  } catch {
    return null;
  }
}

// src/native/http.mjs
import { randomBytes as randomBytes7 } from "node:crypto";

// src/native/passkey-api.mjs
import { randomBytes as randomBytes6 } from "node:crypto";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";

// src/native/identity.mjs
import { createHash as createHash11, randomBytes as randomBytes5, timingSafeEqual as timingSafeEqual7 } from "node:crypto";
var random = () => randomBytes5(32).toString("base64url");
var id2 = /^[a-zA-Z0-9_-]{20,128}$/;
var addr4 = /^00[0-9a-f]{112}$/;
var same5 = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && timingSafeEqual7(Buffer.from(a), Buffer.from(b));
var subject = (claims) => createHash11("sha256").update("https://accounts.google.com\0" + claims.sub).digest("base64url");
function validatedGoogleClaims(claims, { clientId, nonce, now = Date.now() }) {
  if (!claims || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) || claims.aud !== clientId || claims.azp !== void 0 && claims.azp !== clientId || typeof claims.sub !== "string" || !/^[A-Za-z0-9._-]{1,255}$/.test(claims.sub) || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.iat * 1e3 > now + 6e4 || claims.exp * 1e3 <= now || now - claims.iat * 1e3 > 10 * 60 * 1e3 || !same5(claims.nonce, nonce)) throw Error("invalid-google-identity");
  return subject(claims);
}
async function beginGoogle({ oauthClient, store, origin: origin2, clientId, browser, now = Date.now() }) {
  if (!id2.test(browser)) throw Error("invalid-browser");
  const state2 = random(), nonce = random(), verifier = random();
  await store.createFlow({ state: state2, nonce, verifier, browser, origin: origin2, expires: now + 3e5 });
  return oauthClient.generateAuthUrl({ scope: ["openid"], response_type: "code", access_type: "online", prompt: "select_account", state: state2, nonce, code_challenge: createHash11("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", redirect_uri: origin2 + "/api/native-wallet/oauth/callback", client_id: clientId });
}
async function finishGoogle({ oauthClient, store, origin: origin2, clientId, browser, state: state2, code, now = Date.now() }) {
  if (!id2.test(browser) || !id2.test(state2) || typeof code !== "string" || code.length > 2048) throw Error("invalid-callback");
  const flow = await store.consumeFlow({ state: state2, browser, origin: origin2, now });
  if (!flow || flow.expires <= now || !same5(flow.state, state2) || !same5(flow.browser, browser) || flow.origin !== origin2) throw Error("invalid-flow");
  const { tokens } = await oauthClient.getToken({ code, codeVerifier: flow.verifier, redirect_uri: origin2 + "/api/native-wallet/oauth/callback" });
  const ticket3 = await oauthClient.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
  const sub = validatedGoogleClaims(ticket3.getPayload(), { clientId, nonce: flow.nonce, now });
  const bearer = random(), sessionId = random();
  await store.createSession({ bearer, sessionId, subject: sub, origin: origin2, expires: now + 9e5 });
  return bearer;
}
var sessionCookie = (session) => "__Host-dyad-native=" + session + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=900";
function assertSession(session, origin2, now = Date.now()) {
  if (!session || !id2.test(session.sessionId) || !id2.test(session.subject) || session.origin !== origin2 || session.expires <= now) throw Error("session-expired");
  return session;
}
async function createBindingChallenge({ store, session, origin: origin2, address, now = Date.now() }) {
  assertSession(session, origin2, now);
  if (!addr4.test(address)) throw Error("invalid-address");
  const existing = await store.getBinding(session.subject);
  if (existing && existing !== address) throw Error("restore-existing-wallet");
  const nonce = random(), message2 = Buffer.from(JSON.stringify(["Dyad native wallet binding v1", origin2, session.subject, session.sessionId, address, nonce]));
  await store.createChallenge({ nonce, subject: session.subject, session: session.sessionId, origin: origin2, address, expires: now + 12e4 });
  return { nonce, payload: message2.toString("hex") };
}
async function bindWallet({ store, session, origin: origin2, address, nonce, proof: proof2, now = Date.now() }) {
  assertSession(session, origin2, now);
  if (!addr4.test(address) || !id2.test(nonce)) throw Error("invalid-binding");
  const challenge = await store.consumeChallenge({ nonce, subject: session.subject, session: session.sessionId, origin: origin2, address, now });
  if (!challenge || challenge.expires <= now || challenge.nonce !== nonce || challenge.subject !== session.subject || challenge.session !== session.sessionId || challenge.origin !== origin2 || challenge.address !== address) throw Error("invalid-challenge");
  const message2 = Buffer.from(JSON.stringify(["Dyad native wallet binding v1", origin2, session.subject, session.sessionId, address, nonce]));
  if (!verifyWalletProof(proof2, address, message2)) throw Error("invalid-wallet-proof");
  if (!await store.bindOnce(session.subject, address, session.sessionId, origin2, now)) throw Error("restore-existing-wallet");
  return { address };
}

// src/native/passkey-api.mjs
var random2 = () => randomBytes6(32).toString("base64url");
var algorithms = [-7, -257];
var check7 = (x, keys) => {
  if (!isExactObject(x, keys)) throw Error("invalid-passkey-request");
};
var b64 = (x, max, min = 1) => {
  if (!isCanonicalB64(x, max, min)) throw Error("invalid-passkey-response");
};
function sanitizedCredential(x, type, s, challenge) {
  check7(x, ["id", "rawId", "type", "response", "clientExtensionResults"]);
  if (!isCredentialId(x.id) || x.rawId !== x.id || x.type !== "public-key") throw Error("invalid-credential");
  check7(x.clientExtensionResults, []);
  if (type === "webauthn.create") {
    check7(x.response, ["clientDataJSON", "attestationObject"]);
    b64(x.response.attestationObject, 16384);
  } else {
    const keys = ["clientDataJSON", "authenticatorData", "signature"];
    if (Object.hasOwn(x.response ?? {}, "userHandle")) keys.push("userHandle");
    check7(x.response, keys);
    b64(x.response.authenticatorData, 4096, 37);
    b64(x.response.signature, 4096);
    if (x.response.userHandle !== void 0 && x.response.userHandle !== null && x.response.userHandle !== s.subject) throw Error("wrong-user-handle");
  }
  b64(x.response.clientDataJSON, 8192);
  const c = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(x.response.clientDataJSON, "base64url")));
  if (!c || c.type !== type || c.origin !== PASSKEY_ORIGIN || c.challenge !== challenge || c.crossOrigin !== void 0 && c.crossOrigin !== false || c.topOrigin !== void 0) throw Error("wrong-passkey-context");
  return x;
}
function validCounter(x) {
  return Number.isSafeInteger(x) && x >= 0 && x <= 4294967295;
}
function validDevice(type, backup) {
  return ["singleDevice", "multiDevice"].includes(type) && typeof backup === "boolean" && (type === "multiDevice" || !backup);
}
var exactProof = (proof2, address, message2) => {
  check7(proof2, ["signature", "key"]);
  if (typeof proof2.signature !== "string" || typeof proof2.key !== "string" || proof2.signature.length > 8192 || proof2.key.length > 2048 || !verifyWalletProof(proof2, address, Buffer.from(message2))) throw Error("invalid-wallet-proof");
};
function nativePasskeyApi({ origin: origin2, store, bindingStore, managementStore, now = Date.now, webauthn = { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } }) {
  if (origin2 !== PASSKEY_ORIGIN || !store || !bindingStore) throw Error("passkey-origin-unconfigured");
  const creation = async (s, ids2, challenge) => webauthn.generateRegistrationOptions({
    rpName: "Dyad native wallet (Preprod)",
    rpID: PASSKEY_RP_ID,
    userID: Buffer.from(s.subject, "base64url"),
    userName: "Dyad " + s.subject.slice(0, 12),
    userDisplayName: "Dyad wallet",
    challenge: Buffer.from(challenge, "base64url"),
    timeout: 9e4,
    attestationType: "none",
    excludeCredentials: ids2.map((id4) => ({ id: id4 })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    // Browser converts the separate hex salt and supplies PRF evaluate bytes.
    supportedAlgorithmIDs: algorithms
  });
  const requestOptions = async (id4, challenge) => webauthn.generateAuthenticationOptions({ rpID: PASSKEY_RP_ID, allowCredentials: [{ id: id4 }], challenge: Buffer.from(challenge, "base64url"), timeout: 9e4, userVerification: "required" });
  const next = async (s, r) => {
    const ts = now();
    assertSession(s, origin2, ts);
    const flow = { ...r, id: random2(), challenge: random2(), subject: s.subject, sessionId: s.sessionId, origin: origin2, expires: Math.min(s.expires, ts + 12e4) };
    if (!await (r.phase.startsWith("revoke-") ? managementStore.createRevokeFlow(flow, ts) : store.createFlow(flow, ts))) throw Error("passkey-flow-unavailable");
    return flow;
  };
  const take = async (s, flowId, phase3) => {
    const ts = now();
    assertSession(s, origin2, ts);
    if (!isSubject(flowId)) throw Error("bad-flow-id");
    const flow = await (phase3.startsWith("revoke-") ? managementStore.consumeRevokeFlow(s, flowId, phase3, ts) : store.consumeFlow(s, flowId, phase3, ts));
    if (!flow || flow.id !== flowId || flow.phase !== phase3 || flow.subject !== s.subject || flow.sessionId !== s.sessionId || flow.origin !== origin2 || !isSubject(flow.challenge) || !isHex(flow.prfSalt, 64) || flow.expires <= ts) throw Error("expired-passkey-flow");
    return flow;
  };
  const owner4 = async (s) => bindingStore.getBinding(s.subject);
  const verifyAssertion = async (s, flow, wire, stored) => {
    const response = sanitizedCredential(wire, "webauthn.get", s, flow.challenge);
    if (flow.credentialId !== response.id || stored.id !== response.id || !validCounter(stored.counter) || !isCanonicalB64(stored.publicKey, 3072)) throw Error("wrong-credential");
    const result = await webauthn.verifyAuthenticationResponse({ response, expectedChallenge: flow.challenge, expectedOrigin: origin2, expectedRPID: PASSKEY_RP_ID, credential: { id: stored.id, publicKey: Buffer.from(stored.publicKey, "base64url"), counter: stored.counter }, expectedType: "webauthn.get", requireUserVerification: true });
    const a = result.authenticationInfo;
    if (result.verified !== true || !a || a.userVerified !== true || a.credentialID !== stored.id || a.origin !== origin2 || a.rpID !== PASSKEY_RP_ID || !validCounter(a.newCounter) || !validDevice(a.credentialDeviceType, a.credentialBackedUp) || a.credentialDeviceType === "multiDevice" !== stored.multiDevice || (stored.counter !== 0 || a.newCounter !== 0) && a.newCounter <= stored.counter) throw Error("invalid-passkey-assertion");
    return { counter: a.newCounter, backupState: a.credentialBackedUp };
  };
  const proofContext = (s, f, address, id4, digest4) => ({ origin: origin2, subject: s.subject, sessionId: s.sessionId, address, credentialId: id4, flowId: f.id, challenge: f.challenge, envelopeDigest: digest4 });
  return async function handle(s, action, input) {
    assertSession(s, origin2, now());
    if (action === "list") {
      const records = await store.list(s.subject);
      if (!Array.isArray(records) || records.length > 5) throw Error("invalid-passkey-list");
      const state2 = managementStore ? await managementStore.state(s, now()) : null;
      return { enabled: true, credentials: records.map((r) => {
        if (!isCredentialId(r.id) || !isHex(r.prfSalt, 64) || !isAddress(r.address)) throw Error("invalid-passkey-list");
        return { id: r.id, prfSalt: r.prfSalt, address: r.address, ...managementStore ? { recoveryVerified: r.recoveryVerified === true } : {} };
      }), ...state2 ? { recoveryReady: state2.recoveryReady, stateVersion: state2.stateVersion } : {} };
    }
    if (action === "register/start") {
      check7(input, []);
      const records = await store.list(s.subject);
      if (!Array.isArray(records) || records.length >= 5) throw Error("passkey-limit");
      const f = await next(s, { phase: "register-create", prfSalt: randomBytes6(32).toString("hex") });
      const options = await creation(s, records.map((r) => r.id), f.challenge);
      if (options.challenge !== f.challenge) throw Error("invalid-registration-challenge");
      return { flowId: f.id, options, prfSalt: f.prfSalt };
    }
    if (action === "register/credential") {
      check7(input, ["flowId", "credential"]);
      const f = await take(s, input.flowId, "register-create");
      const response = sanitizedCredential(input.credential, "webauthn.create", s, f.challenge);
      const result = await webauthn.verifyRegistrationResponse({ response, expectedChallenge: f.challenge, expectedOrigin: origin2, expectedRPID: PASSKEY_RP_ID, expectedType: "webauthn.create", requireUserPresence: true, requireUserVerification: true, supportedAlgorithmIDs: algorithms });
      const a = result.registrationInfo, c = a?.credential;
      if (result.verified !== true || !a || a.fmt !== "none" || a.userVerified !== true || a.origin !== origin2 || a.rpID !== PASSKEY_RP_ID || c?.id !== response.id || !validCounter(c.counter) || !(c.publicKey instanceof Uint8Array) || c.publicKey.byteLength < 1 || c.publicKey.byteLength > 3072 || !validDevice(a.credentialDeviceType, a.credentialBackedUp)) throw Error("invalid-passkey-registration");
      if (await store.getCredential(s.subject, c.id)) throw Error("existing-credential");
      const n = await next(s, { phase: "register-assert", prfSalt: f.prfSalt, credentialId: c.id, publicKey: Buffer.from(c.publicKey).toString("base64url"), counter: c.counter, multiDevice: a.credentialDeviceType === "multiDevice", backupState: a.credentialBackedUp });
      const options = await requestOptions(c.id, n.challenge);
      if (options.challenge !== n.challenge) throw Error("invalid-registration-challenge");
      return { flowId: n.id, options, prfSalt: n.prfSalt, credentialId: c.id, challenge: n.challenge };
    }
    if (action === "register/finish") {
      check7(input, ["flowId", "credential", "address", "envelope", "proof"]);
      const f = await take(s, input.flowId, "register-assert");
      const e = validatePasskeyEnvelope(input.envelope), address = input.address;
      if (!isAddress(address) || e.address !== address || e.subject !== s.subject || e.credentialId !== f.credentialId || e.prfSalt !== f.prfSalt) throw Error("wrong-envelope-binding");
      const current = await owner4(s);
      if (current && current !== address) throw Error("restore-existing-wallet");
      const a = await verifyAssertion(s, f, input.credential, { id: f.credentialId, publicKey: f.publicKey, counter: f.counter, multiDevice: f.multiDevice });
      exactProof(input.proof, address, passkeyEnrollmentMessage(proofContext(s, f, address, f.credentialId, await passkeyEnvelopeDigest(e))));
      if (!await store.enroll(s, { id: e.credentialId, address, publicKey: f.publicKey, counter: a.counter, multiDevice: f.multiDevice, backupState: a.backupState, prfSalt: e.prfSalt, envelope: e }, now())) throw Error("passkey-registration-conflict");
      return { address, credentialId: e.credentialId };
    }
    if (action === "unlock/start") {
      check7(input, ["id"]);
      if (!isCredentialId(input.id)) throw Error("bad-credential-id");
      const c = await store.getCredential(s.subject, input.id);
      if (!c || c.subject !== s.subject || c.id !== input.id || !isAddress(c.address) || c.address !== await owner4(s)) throw Error("unknown-passkey");
      const f = await next(s, { phase: "unlock", prfSalt: c.prfSalt, credentialId: c.id, address: c.address });
      const options = await requestOptions(c.id, f.challenge);
      if (options.challenge !== f.challenge) throw Error("bad-unlock-challenge");
      return { flowId: f.id, options, credentialId: c.id, prfSalt: c.prfSalt, challenge: f.challenge };
    }
    if (action === "unlock/finish") {
      check7(input, ["flowId", "credential"]);
      const f = await take(s, input.flowId, "unlock");
      const c = await store.getCredential(s.subject, f.credentialId);
      if (!c || c.subject !== s.subject || c.address !== f.address || c.prfSalt !== f.prfSalt || c.address !== await owner4(s)) throw Error("unknown-passkey");
      const a = await verifyAssertion(s, f, input.credential, c);
      const e = validatePasskeyEnvelope(c.envelope);
      if (e.address !== c.address || e.subject !== s.subject || e.prfSalt !== c.prfSalt || e.credentialId !== c.id) throw Error("invalid-stored-envelope");
      if (!await store.advanceCounter(s, c, a, now())) throw Error("passkey-counter-conflict");
      const digest4 = await passkeyEnvelopeDigest(e);
      const n = await next(s, { phase: "unlock-prove", prfSalt: c.prfSalt, credentialId: c.id, address: c.address, envelopeDigest: digest4 });
      return { address: c.address, envelope: e, flowId: n.id, challenge: n.challenge, envelopeDigest: digest4 };
    }
    if (action === "unlock/prove") {
      check7(input, ["flowId", "proof"]);
      const f = await take(s, input.flowId, "unlock-prove");
      const c = await store.getCredential(s.subject, f.credentialId);
      if (!c || c.subject !== s.subject || c.address !== f.address || c.prfSalt !== f.prfSalt || c.address !== await owner4(s) || await passkeyEnvelopeDigest(c.envelope) !== f.envelopeDigest) throw Error("recovery-binding-conflict");
      exactProof(input.proof, c.address, passkeyRecoveryMessage(proofContext(s, f, c.address, c.id, f.envelopeDigest)));
      assertSession(s, origin2, now());
      if (managementStore && !await managementStore.recordRecovery(s, f, now())) throw Error("recovery-proof-conflict");
      return { address: c.address, verified: true };
    }
    if (action.startsWith("revoke/")) {
      if (!managementStore) throw Error("passkey-management-paused");
      if (action === "revoke/start") {
        check7(input, ["targetId", "authorizerId", "stateVersion"]);
        if (!isCredentialId(input.targetId) || !isCredentialId(input.authorizerId) || input.targetId === input.authorizerId || !isHex(input.stateVersion, 64)) throw Error("invalid-revocation-target");
        const c = await store.getCredential(s.subject, input.authorizerId);
        if (!c || c.subject !== s.subject || c.address !== await owner4(s)) throw Error("unknown-passkey");
        const f = await next(s, { phase: "revoke-assert", prfSalt: c.prfSalt, credentialId: c.id, address: c.address, targetId: input.targetId, stateVersion: input.stateVersion });
        const options = await requestOptions(c.id, f.challenge);
        if (options.challenge !== f.challenge) throw Error("bad-revoke-challenge");
        return { flowId: f.id, options, credentialId: c.id, prfSalt: c.prfSalt, challenge: f.challenge, targetId: f.targetId, stateVersion: f.stateVersion };
      }
      if (action === "revoke/finish") {
        check7(input, ["flowId", "credential"]);
        const f = await take(s, input.flowId, "revoke-assert");
        const c = await store.getCredential(s.subject, f.credentialId);
        if (!c || c.subject !== s.subject || c.address !== f.address || c.prfSalt !== f.prfSalt || c.address !== await owner4(s)) throw Error("unknown-passkey");
        const a = await verifyAssertion(s, f, input.credential, c), e = validatePasskeyEnvelope(c.envelope);
        if (e.address !== c.address || e.subject !== s.subject || e.prfSalt !== c.prfSalt || e.credentialId !== c.id) throw Error("invalid-stored-envelope");
        if (!await store.advanceCounter(s, c, a, now())) throw Error("passkey-counter-conflict");
        const digest4 = await passkeyEnvelopeDigest(e);
        const n = await next(s, { phase: "revoke-prove", prfSalt: c.prfSalt, credentialId: c.id, address: c.address, envelopeDigest: digest4, targetId: f.targetId, stateVersion: f.stateVersion });
        return { address: c.address, envelope: e, flowId: n.id, challenge: n.challenge, envelopeDigest: digest4, targetId: n.targetId, stateVersion: n.stateVersion, credentialId: c.id };
      }
      if (action === "revoke/prove") {
        check7(input, ["flowId", "proof"]);
        const f = await take(s, input.flowId, "revoke-prove");
        const c = await store.getCredential(s.subject, f.credentialId);
        if (!c || c.subject !== s.subject || c.address !== f.address || c.prfSalt !== f.prfSalt || c.address !== await owner4(s) || await passkeyEnvelopeDigest(c.envelope) !== f.envelopeDigest) throw Error("recovery-binding-conflict");
        exactProof(input.proof, c.address, passkeyRevocationMessage({ ...proofContext(s, f, c.address, c.id, f.envelopeDigest), targetId: f.targetId, stateVersion: f.stateVersion }));
        if (!await managementStore.revoke(s, f, now())) throw Error("passkey-revocation-conflict");
        return { revoked: true, reauthenticate: true };
      }
    }
    throw Error("unknown-passkey-route");
  };
}

// src/native/journal-terminal.mjs
import { Serialization as Serialization15 } from "@cardano-sdk/core";
var base5 = "https://preprod.koios.rest/api/v1/";
var hex643 = /^[a-f0-9]{64}$/;
var int4 = (v) => Number.isSafeInteger(v) && v >= 0;
var check8 = (x) => {
  if (!x) throw Error("pending-chain-proof");
};
var empty3 = (x) => Array.isArray(x) && x.length === 0;
var applied3 = (x) => x && (!Object.hasOwn(x, "valid_contract") || x.valid_contract === true) && Array.isArray(x.plutus_contracts) && Array.isArray(x.collateral_inputs) && Object.hasOwn(x, "collateral_output") && Array.isArray(x.native_scripts) && (empty3(x.plutus_contracts) ? empty3(x.collateral_inputs) && x.collateral_output === null && empty3(x.native_scripts) : x.plutus_contracts.every((s) => s?.valid_contract === true) && x.collateral_inputs.length > 0);
var failed2 = (x) => x && Array.isArray(x.plutus_contracts) && x.plutus_contracts.length > 0 && x.plutus_contracts.every((s) => typeof s?.valid_contract === "boolean") && x.plutus_contracts.some((s) => s.valid_contract === false) && Array.isArray(x.collateral_inputs) && x.collateral_inputs.length > 0 && Object.hasOwn(x, "collateral_output") && (!Object.hasOwn(x, "valid_contract") || x.valid_contract === false);
var ref6 = (i) => String(i.transactionId()) + "#" + String(i.index());
function nativeJournalTerminal(fetcher = fetch, now = Date.now) {
  async function query(path, body3) {
    check8(["genesis", "tip", "tx_info", "utxo_info"].includes(path) || /^address_txs\?order=block_height\.desc,tx_hash\.asc&limit=100&offset=(0|100|200)$/.test(path));
    const r = await fetcher(base5 + path, { method: body3 ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), ...body3 ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body3) } : {} });
    check8(r.ok);
    const rows = await r.json();
    check8(Array.isArray(rows));
    return rows;
  }
  async function tip() {
    const rows = await query("tip"), x = rows[0];
    check8(rows.length === 1 && int4(x.block_no) && int4(x.abs_slot) && int4(x.block_time) && now() / 1e3 - x.block_time >= -10 && now() / 1e3 - x.block_time <= 120);
    return { height: x.block_no, slot: x.abs_slot };
  }
  const txInfo = (ids2) => query("tx_info", { _tx_hashes: ids2, _inputs: true, _assets: true, _scripts: true, _metadata: true, _withdrawals: true, _certs: true, _governance: true });
  function confirmed(x, head, h) {
    return x?.tx_hash === h && int4(x.block_height) && head.height - x.block_height >= 6 && int4(x.absolute_slot) && x.absolute_slot <= head.slot;
  }
  async function spentByOther(source, head, hash16) {
    const seen = /* @__PURE__ */ new Set();
    let prev = null;
    for (let offset = 0; offset < 300; offset += 100) {
      const rows = await query("address_txs?order=block_height.desc,tx_hash.asc&limit=100&offset=" + offset, { _addresses: [source.address], _after_block_height: source.height });
      check8(rows.length <= 100);
      for (const r of rows) {
        check8(hex643.test(r.tx_hash) && int4(r.block_height) && r.block_height >= source.height && r.block_height <= head.height && !seen.has(r.tx_hash) && (!prev || r.block_height < prev.block_height || r.block_height === prev.block_height && r.tx_hash > prev.tx_hash));
        seen.add(r.tx_hash);
        prev = r;
      }
      const selected = rows.filter((r) => head.height - r.block_height >= 6 && r.tx_hash !== source.txHash && r.tx_hash !== hash16);
      for (let i = 0; i < selected.length; i += 20) {
        const batch = selected.slice(i, i + 20), history = await txInfo(batch.map((x) => x.tx_hash));
        check8(history.length === batch.length && new Set(history.map((x) => x.tx_hash)).size === batch.length);
        for (const row of batch) {
          const t = history.find((x) => x.tx_hash === row.tx_hash);
          check8(confirmed(t, head, row.tx_hash) && t.block_height === row.block_height);
          if (applied3(t) && Array.isArray(t.inputs) && t.inputs.some((x) => x.tx_hash === source.txHash && x.tx_index === source.index && x.payment_addr?.bech32 === source.address)) return true;
        }
      }
      if (rows.length < 100) break;
    }
    return false;
  }
  return async (record) => {
    try {
      check8(hex643.test(record.hash) && typeof record.unsigned === "string" && record.unsigned.length <= 9e4);
      const tx = Serialization15.Transaction.fromCbor(record.unsigned), b = tx.body(), ttl = b.ttl();
      check8(tx.getId() === record.hash && int4(ttl));
      const genesis = await query("genesis");
      check8(genesis.length === 1 && String(genesis[0].networkmagic) === "1" && genesis[0].networkid === "Testnet" && Number(genesis[0].systemstart) === 1654041600);
      const head = await tip(), history = await txInfo([record.hash]);
      check8(history.length <= 1);
      if (history.length) {
        if (!confirmed(history[0], head, record.hash)) return null;
        if (applied3(history[0])) return "confirmed";
        if (failed2(history[0])) return "confirmed-invalid";
        return null;
      }
      if (head.slot <= ttl + 120) return null;
      const refs = b.inputs().values().map(ref6);
      check8(refs.length >= 1 && refs.length <= 32 && new Set(refs).size === refs.length);
      const sources = [];
      const ids2 = [...new Set(refs.map((x) => x.split("#")[0]))];
      for (let i = 0; i < ids2.length; i += 20) {
        const batch = ids2.slice(i, i + 20), rows2 = await txInfo(batch);
        check8(rows2.length === batch.length && new Set(rows2.map((x) => x.tx_hash)).size === batch.length);
        for (const id4 of batch) {
          const t = rows2.find((x) => x.tx_hash === id4);
          check8(confirmed(t, head, id4) && applied3(t) && Array.isArray(t.outputs));
          for (const r of refs.filter((x) => x.startsWith(id4 + "#"))) {
            const index2 = Number(r.split("#")[1]), o = t.outputs.filter((x) => x.tx_index === index2);
            check8(o.length === 1 && /^addr_test1/.test(o[0].payment_addr?.bech32 ?? ""));
            sources.push({ txHash: id4, index: index2, address: o[0].payment_addr.bech32, height: t.block_height });
          }
        }
      }
      const rows = await query("utxo_info", { _utxo_refs: refs, _extended: false });
      check8(rows.length === refs.length && new Set(rows.map((x) => x.tx_hash + "#" + x.tx_index)).size === refs.length && sources.length === refs.length);
      const spent = [];
      for (const s of sources) {
        const r = rows.find((x) => x.tx_hash === s.txHash && x.tx_index === s.index);
        check8(typeof r?.is_spent === "boolean");
        if (r.is_spent) spent.push(s);
      }
      if (spent.length) {
        let conflict = false;
        for (const s of spent) {
          try {
            if (await spentByOther(s, head, record.hash)) {
              conflict = true;
              break;
            }
          } catch {
          }
        }
        check8(conflict);
      }
      const fresh = await tip();
      check8(fresh.height >= head.height && fresh.slot >= head.slot && fresh.slot > ttl + 120);
      const again = await txInfo([record.hash]);
      check8(again.length <= 1);
      if (again.length) return null;
      return "expired-unconfirmed";
    } catch {
      return null;
    }
  };
}

// src/native/reservation-proof.mjs
var kinds = {
  "pay-wallet-v3": /* @__PURE__ */ new Set(["open", "topup", "withdraw", "mandate", "cancel", "close"]),
  "wallet-preparation": /* @__PURE__ */ new Set(["prepare"]),
  "stake-to-perk": /* @__PURE__ */ new Set(["join", "exit", "register", "delegate"])
};
function reservationMessage({ origin: origin2, sessionId, address, hash: hash16, kind, action, credentialId, verificationVersion }) {
  if (typeof origin2 !== "string" || !origin2.startsWith("https://") || !/^[a-zA-Z0-9_-]{20,128}$/.test(sessionId) || !/^00[0-9a-f]{112}$/.test(address) || !/^[0-9a-f]{64}$/.test(hash16) || !kinds[kind]?.has(action)) throw Error("invalid-journal-proof");
  if (credentialId !== void 0 || verificationVersion !== void 0) {
    if (typeof credentialId !== "string" || !/^[A-Za-z0-9_-]{2,1366}$/.test(credentialId) || typeof verificationVersion !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(verificationVersion)) throw Error("invalid-passkey-journal-proof");
    return new TextEncoder().encode(JSON.stringify(["Dyad native signing reservation v2", origin2, sessionId, address, hash16, kind, action, credentialId, verificationVersion]));
  }
  return new TextEncoder().encode(JSON.stringify(["Dyad native signing reservation v1", origin2, sessionId, address, hash16, kind, action]));
}

// src/native/http.mjs
import { OAuth2Client } from "google-auth-library";
var id3 = /^[a-zA-Z0-9_-]{20,128}$/;
var hex13 = /^(?:[a-f0-9]{2})+$/;
var headers2 = { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
var json = (v, status2 = 200, additional = {}) => Response.json(v, { status: status2, headers: { ...headers2, ...additional } });
var flowCookie = (v) => "__Host-dyad-native-flow=" + v + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=300";
var clearCookie = (name) => name + "=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0";
function cookie(req2, name) {
  const matches = (req2.headers.get("cookie") ?? "").split(";").map((s) => s.trim()).filter((s) => s.startsWith(name + "="));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : "";
  return id3.test(value) ? value : null;
}
async function bounded2(req2, max = 2e5) {
  if (req2.headers.get("content-type") !== "application/json") throw Error("invalid-request");
  const reader = req2.body?.getReader();
  if (!reader) throw Error("invalid-request");
  let n = 0, parts3 = [];
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel();
      throw Error("large-request");
    }
    parts3.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(parts3).toString("utf8"));
}
function only(o, keys) {
  if (!o || typeof o !== "object" || Array.isArray(o) || Object.keys(o).sort().join(",") !== [...keys].sort().join(",")) throw Error("invalid-request");
}
function nativeHttp({ origin: origin2, clientId, clientSecret, store, oauthClient, now = Date.now, proveTerminal = nativeJournalTerminal(), merchantTerms, chainRead, transactionsEnabled = false, signingEnabled = false, passkeysEnabled = false, passkeyStore, managementStore, authorizePasskeyJournal: authorizePasskeyJournal2, readHandoff, publicReadHandoff, manualOwner: manualOwner2, payProduct, stpProduct }) {
  const prefix2 = "/api/native-wallet/";
  const redirect = origin2 + prefix2 + "oauth/callback";
  if (new URL(origin2).origin !== origin2 || !origin2.startsWith("https://") || !clientId || !clientSecret || !store) throw Error("native-wallet-unconfigured");
  const passkeys = passkeysEnabled === true ? nativePasskeyApi({ origin: origin2, store: passkeyStore, bindingStore: store, managementStore, now }) : null;
  const oauth = oauthClient ?? new OAuth2Client({ clientId, clientSecret, redirectUri: redirect });
  return async (req2) => {
    const url = new URL(req2.url);
    if (url.origin !== origin2 || !url.pathname.startsWith("/api/native-wallet/")) return json({ code: "not-found" }, 404);
    if (url.pathname === prefix2 + "handoff/start-check") return readHandoff ? readHandoff.startCheck(req2) : json({ code: "native-handoff-paused" }, 503);
    if (url.pathname === prefix2 + "handoff/public/start-check") return publicReadHandoff ? publicReadHandoff.startCheck(req2) : json({ code: "native-handoff-paused" }, 503);
    if (url.pathname === prefix2 + "handoff/redeem") return readHandoff ? readHandoff.redeem(req2) : json({ code: "native-handoff-paused" }, 503);
    if (url.pathname === prefix2 + "handoff/public/redeem") return publicReadHandoff ? publicReadHandoff.redeem(req2) : json({ code: "native-handoff-paused" }, 503);
    if (req2.method === "POST" && (req2.headers.get("origin") !== origin2 || req2.headers.get("sec-fetch-site") !== "same-origin")) return json({ code: "origin" }, 403);
    if (url.pathname.startsWith(prefix2 + "manual-owner/")) return manualOwner2?.handler ? manualOwner2.handler(req2) : json({ code: "manual-owner-paused" }, 503);
    try {
      if (url.pathname === prefix2 + "oauth/start" && req2.method === "POST") {
        only(await bounded2(req2, 100), []);
        const browser = randomBytes7(32).toString("base64url");
        const target = await beginGoogle({ oauthClient: oauth, store, origin: origin2, clientId, browser, now: now() });
        const u = new URL(target);
        if (u.origin !== "https://accounts.google.com") throw Error("oauth-endpoint");
        return json({ url: target }, 200, { "Set-Cookie": flowCookie(browser) });
      }
      if (url.pathname === new URL(redirect).pathname && req2.method === "GET") {
        if (url.searchParams.getAll("state").length !== 1 || url.searchParams.getAll("code").length !== 1) throw Error("invalid-callback");
        const browser = cookie(req2, "__Host-dyad-native-flow");
        const bearer2 = await finishGoogle({ oauthClient: oauth, store, origin: origin2, clientId, browser, state: url.searchParams.get("state"), code: url.searchParams.get("code"), now: now() });
        const old = cookie(req2, "__Host-dyad-native");
        if (old) await store.revokeSession(old, origin2);
        const h = new Headers({ ...headers2, Location: origin2 + "/wallet" });
        h.append("Set-Cookie", sessionCookie(bearer2));
        h.append("Set-Cookie", clearCookie("__Host-dyad-native-flow"));
        return new Response(null, { status: 303, headers: h });
      }
      const bearer = cookie(req2, "__Host-dyad-native");
      if (!bearer) return json({ code: "unauthenticated" }, 401);
      const session = await store.getSession(bearer, origin2, now());
      if (!session) return json({ code: "unauthenticated" }, 401, { "Set-Cookie": clearCookie("__Host-dyad-native") });
      assertSession(session, origin2, now());
      if (url.pathname === prefix2 + "logout" && req2.method === "POST") {
        only(await bounded2(req2, 100), []);
        await store.revokeSession(bearer, origin2);
        return json({ ok: true }, 200, { "Set-Cookie": clearCookie("__Host-dyad-native") });
      }
      const address = await store.getBinding(session.subject);
      const management = !!passkeys && !!managementStore && typeof authorizePasskeyJournal2 === "function";
      const recovery2 = management ? await managementStore.state(session, now()) : null;
      const managedSigning = signingEnabled === true && (origin2 !== PASSKEY_ORIGIN && !passkeys || management && recovery2?.recoveryReady === true && recovery2?.passkeySessionVerified === true);
      const authorize = (data2) => management ? (c) => authorizePasskeyJournal2(c, session, address, now(), data2.credentialId, data2.verificationVersion) : void 0;
      const journalFields = management ? ["credentialId", "verificationVersion"] : [];
      const assertTicket = (data2) => {
        if (management && (!isCredentialId(data2.credentialId) || !isSubject(data2.verificationVersion) || data2.credentialId !== recovery2.passkeyVerifiedCredentialId || data2.verificationVersion !== recovery2.passkeyVerificationVersion)) throw Error("stale-passkey-authorization");
      };
      if (url.pathname === prefix2 + "session" && req2.method === "GET") {
        const identityOnly = url.search === "?identity=1";
        if (url.search && !identityOnly) return json({ code: "invalid-request" }, 400);
        const [manualCaps, payCaps, stpCaps] = identityOnly ? [{}, {}, {}] : await Promise.all([manualOwner2 && management && address ? manualOwner2.capabilities(address) : {}, payProduct ? payProduct.capability(address, recovery2) : {}, stpProduct ? stpProduct.capability(address, recovery2) : {}]);
        return json({ ...manualCaps, ...payCaps, ...stpCaps, subject: session.subject, sessionId: session.sessionId, bound: !!address, address, signingEnabled: managedSigning, transactionsEnabled: managedSigning && transactionsEnabled === true, passkeysEnabled: passkeys !== null, passkeyRecoveryManagementEnabled: management, passkeyRecoveryReady: recovery2?.recoveryReady === true, passkeySessionVerified: recovery2?.passkeySessionVerified === true, passkeyVerifiedCredentialId: recovery2?.passkeyVerifiedCredentialId ?? null, passkeyVerificationVersion: recovery2?.passkeyVerificationVersion ?? null, ...readHandoff ? { readHandoffEnabled: readHandoff.enabled === true } : {}, ...publicReadHandoff ? { publicReadHandoffEnabled: publicReadHandoff.enabled === true } : {} });
      }
      if (url.pathname === prefix2 + "handoff/complete") return readHandoff ? readHandoff.complete(req2, { session, address, recovery: recovery2, management }) : json({ code: "native-handoff-paused" }, 503);
      if (url.pathname === prefix2 + "handoff/public/complete") return publicReadHandoff ? publicReadHandoff.complete(req2, { session, address, recovery: recovery2, management }) : json({ code: "native-handoff-paused" }, 503);
      if (url.pathname === prefix2 + "stp-terms" && req2.method === "GET") {
        if (!managedSigning || !address || typeof merchantTerms !== "function") return json({ code: "native-terms-unavailable" }, 503);
        const product = payProduct ? await payProduct.capability(address, recovery2) : {}, stake = stpProduct ? await stpProduct.capability(address, recovery2) : {};
        if (product.nativePayProductWriteEnabled === true || stake.nativeStpProductWriteEnabled === true) {
          const terms2 = await (stake.nativeStpProductWriteEnabled === true ? stpProduct : payProduct).merchantTerms(address, recovery2);
          const fresh = await store.getSession(bearer, origin2, now());
          assertSession(fresh, origin2, now());
          if (fresh.subject !== session.subject || fresh.sessionId !== session.sessionId || await store.getBinding(fresh.subject) !== address) throw Error("stale-chain-read");
          const verified = await managementStore.state(fresh, now());
          if (!verified.passkeySessionVerified || verified.passkeyVerifiedCredentialId !== recovery2.passkeyVerifiedCredentialId || verified.passkeyVerificationVersion !== recovery2.passkeyVerificationVersion) throw Error("stale-chain-read");
          return json(terms2);
        }
        return json(await merchantTerms());
      }
      if (url.pathname === prefix2 + "passkeys" && req2.method === "GET") return json(passkeys ? await passkeys(session, "list") : { enabled: false, credentials: [] });
      if (req2.method !== "POST") return json({ code: "method" }, 405);
      if (url.pathname.startsWith(prefix2 + "passkeys/")) {
        if (!passkeys) return json({ code: "native-passkeys-paused" }, 503);
        const action = url.pathname.slice((prefix2 + "passkeys/").length);
        const value = await passkeys(session, action, await bounded2(req2, 48e3));
        return action === "revoke/prove" && value.revoked === true ? json(value, 200, { "Set-Cookie": clearCookie("__Host-dyad-native") }) : json(value);
      }
      if (url.pathname === prefix2 + "chain-read") {
        if (origin2 !== PASSKEY_ORIGIN || !management || !managedSigning || !address || typeof chainRead !== "function") return json({ code: "native-chain-read-paused" }, 503);
        const input = await bounded2(req2, 16384);
        only(input, ["path", "body", "address", "credentialId", "verificationVersion"]);
        assertTicket(input);
        if (input.address !== address) throw Error("wrong-wallet");
        const rows = await chainRead({
          path: input.path,
          body: input.body,
          address,
          ...stpProduct ? {
            merchantTermsOverride: async () => {
              const stpTerms = typeof stpProduct.tryMerchantTerms === "function" ? await stpProduct.tryMerchantTerms(address, recovery2) : (await stpProduct.capability(address, recovery2)).nativeStpProductWriteEnabled === true ? await stpProduct.merchantTerms(address, recovery2) : null;
              if (stpTerms) return stpTerms;
              if (typeof merchantTerms !== "function") throw Error("native-chain-read-denied");
              return merchantTerms();
            }
          } : {}
        });
        const fresh = await store.getSession(bearer, origin2, now());
        assertSession(fresh, origin2, now());
        if (fresh.subject !== session.subject || fresh.sessionId !== session.sessionId || await store.getBinding(fresh.subject) !== address) throw Error("stale-chain-read");
        const state2 = await managementStore.state(fresh, now());
        if (!state2.recoveryReady || !state2.passkeySessionVerified || state2.passkeyVerifiedCredentialId !== input.credentialId || state2.passkeyVerificationVersion !== input.verificationVersion) throw Error("stale-chain-read");
        return json(rows);
      }
      if (url.pathname.startsWith(prefix2 + "stp-product/")) {
        if (!stpProduct || !management || !address || !recovery2?.passkeySessionVerified || url.search || !["current", "current-read", "resolve", "quote", "challenge", "reserve", "prepare", "attempt", "dispatch", "status", "pending"].includes(url.pathname.slice((prefix2 + "stp-product/").length))) return json({ code: "native-stp-product-paused" }, 503);
        const pathAction = url.pathname.slice((prefix2 + "stp-product/").length), action = pathAction === "current-read" ? "currentRead" : pathAction, data2 = await bounded2(req2, 425e3);
        const identity = data2.scope ?? data2;
        assertTicket(identity);
        if (identity.owner !== address) throw Error("wrong-wallet");
        return json(await stpProduct.request(action, data2, { session, address, signal: req2.signal }));
      }
      if (url.pathname.startsWith(prefix2 + "pay-product/")) {
        if (!payProduct || !management || !address || !recovery2?.passkeySessionVerified || url.search || !["current", "current-read", "quote", "challenge", "reserve", "prepare", "attempt", "dispatch", "status", "pending"].includes(url.pathname.slice((prefix2 + "pay-product/").length))) return json({ code: "native-pay-product-paused" }, 503);
        const pathAction = url.pathname.slice((prefix2 + "pay-product/").length), action = pathAction === "current-read" ? "currentRead" : pathAction, data2 = await bounded2(req2, 425e3);
        const identity = data2.scope ?? data2;
        assertTicket(identity);
        if (identity.owner !== address) throw Error("wrong-wallet");
        const result = await payProduct.request(action, data2, { session, address, signal: req2.signal });
        return json(result);
      }
      const data = await bounded2(req2);
      if (url.pathname === prefix2 + "binding/challenge") {
        if (passkeys && !address) return json({ code: "passkey-enrollment-required" }, 503);
        only(data, ["address"]);
        return json(await createBindingChallenge({ store, session, origin: origin2, address: data.address, now: now() }));
      }
      if (url.pathname === prefix2 + "binding/verify") {
        if (passkeys && !address) return json({ code: "passkey-enrollment-required" }, 503);
        only(data, ["address", "nonce", "proof"]);
        return json(await bindWallet({ store, session, origin: origin2, ...data, now: now() }));
      }
      if (!address) return json({ code: "binding-required" }, 409);
      if (url.pathname === prefix2 + "journal/read") {
        only(data, ["address"]);
        if (data.address !== address) throw Error("wrong-wallet");
        const pending = await store.journalRead(session.subject, address);
        if (pending) {
          const terminal = await proveTerminal(pending);
          if (terminal && await store.journalTerminal(session.subject, address, pending.hash, terminal)) return json({ pending: null, terminal });
        }
        return json({ pending: pending ? { address: pending.address, hash: pending.hash, attempted: pending.attempted } : null });
      }
      if (url.pathname === prefix2 + "journal/reserve") {
        if (!managedSigning || origin2 === PASSKEY_ORIGIN && transactionsEnabled !== true) return json({ code: "native-signing-paused" }, 503);
        only(data, ["address", "hash", "unsigned", "witness", "kind", "action", "proof", ...journalFields]);
        assertTicket(data);
        if (data.address !== address || !/^[a-f0-9]{64}$/.test(data.hash) || typeof data.unsigned !== "string" || data.unsigned.length > 9e4 || !hex13.test(data.unsigned) || typeof data.witness !== "string" || data.witness.length > 1e4 || !hex13.test(data.witness) || !validateSignedJournal(data) || !verifyWalletProof(data.proof, address, Buffer.from(reservationMessage({ origin: origin2, sessionId: session.sessionId, address, hash: data.hash, kind: data.kind, action: data.action, credentialId: data.credentialId, verificationVersion: data.verificationVersion })))) throw Error("invalid-journal");
        return json({ ok: await store.journalReserve(session.subject, data, authorize(data)) });
      }
      if (url.pathname === prefix2 + "journal/attempt") {
        if (!managedSigning || origin2 === PASSKEY_ORIGIN && transactionsEnabled !== true) return json({ code: "native-signing-paused" }, 503);
        only(data, ["address", "hash", ...journalFields]);
        assertTicket(data);
        if (address !== data.address || !/^[a-f0-9]{64}$/.test(data.hash)) throw Error("wrong-wallet");
        return json({ ok: await store.journalMark(session.subject, address, data.hash, authorize(data)) });
      }
      return json({ code: "not-found" }, 404);
    } catch (e) {
      const safeNativeErrorCodes = /* @__PURE__ */ new Set(["native-pay-product-transport-denied", "native-pay-product-paused", "native-pay-product-denied", "native-stp-product-denied", "native-stp-product-proof-denied", "native-stp-product-parent-proof-denied", "native-product-different-rail-pending", "native-pay-journal-conflict", "native-chain-read-denied", "stale-passkey-authorization", "stale-chain-read", "wrong-wallet", "invalid-journal", "invalid-passkey-envelope", "invalid-callback", "oauth-endpoint", "invalid-request", "large-request"]);
      const safePath = url.pathname.startsWith(prefix2) ? url.pathname.slice(prefix2.length).replace(/[^a-z0-9/_-]/gi, "").slice(0, 40) : "other";
      const safeReason = typeof e?.message === "string" && safeNativeErrorCodes.has(e.message) ? e.message : "unknown";
      console.warn("native-wallet-denied", safePath, safeReason);
      return json({ code: "native-wallet-denied" }, 403);
    }
  };
}

// src/native/chain-read.mjs
import { Cardano as Cardano6 } from "@cardano-sdk/core";
var BASE3 = "https://preprod.koios.rest/api/v1/";
var hash12 = (x) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
var pool2 = (x) => typeof x === "string" && /^pool1[0-9a-z]{51}$/.test(x);
var integer6 = (x) => Number.isSafeInteger(x) && x >= 0;
var epoch = /^(0|[1-9][0-9]{0,5})$/;
var ref7 = (x) => typeof x === "string" && /^[0-9a-f]{64}#(0|[1-9][0-9]{0,4})$/.test(x) && Number(x.split("#")[1]) <= 65535;
var unique2 = (xs, max, test) => Array.isArray(xs) && xs.length >= 1 && xs.length <= max && xs.every(test) && new Set(xs).size === xs.length;
var fail2 = () => {
  throw Error("native-chain-read-denied");
};
var req = (x) => {
  if (!x) fail2();
};
var bech4 = (x) => Cardano6.Address.fromBytes(x).toBech32();
var reward2 = (x) => bech4("e0" + x.slice(58));
var basic = ["_tx_hashes", "_inputs", "_assets", "_scripts"];
var full = [...basic, "_metadata", "_withdrawals", "_certs", "_governance"];
var maxResponse = 2 * 1024 * 1024;
async function boundedRows2(response, maxRows) {
  req(response.ok && /^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? ""));
  const len = response.headers.get("content-length");
  if (len !== null) req(/^\d+$/.test(len) && Number(len) <= maxResponse);
  const reader = response.body?.getReader();
  req(reader);
  let size = 0;
  const chunks = [];
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResponse) {
        await reader.cancel();
        fail2();
      }
      chunks.push(value);
    }
    const rows = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size)));
    req(Array.isArray(rows) && rows.length <= maxRows);
    return rows;
  } finally {
    reader.releaseLock();
  }
}
function nativeChainRead({ fetcher = fetch, merchantTerms } = {}) {
  return async ({ path, body: body3, address, merchantTermsOverride }) => {
    req(isAddress(address) && typeof path === "string" && path.length <= 160);
    const owner4 = bech4(address);
    let maxRows = 1, allowed = false;
    if (body3 === null) {
      allowed = path === "genesis" || path === "tip";
      const epochPath = /^epoch_(params|info)\?_epoch_no=([^&]+)$/.exec(path);
      if (epochPath) allowed = epoch.test(epochPath[2]);
      const poolPath = /^pool_history\?_pool_bech32=([^&]+)&epoch_no=lte\.([^&]+)&order=epoch_no\.desc&limit=6$/.exec(path);
      if (poolPath) {
        allowed = pool2(poolPath[1]) && epoch.test(poolPath[2]);
        maxRows = 6;
      }
    } else {
      if (path === "address_info") allowed = isExactObject(body3, ["_addresses"]) && Array.isArray(body3._addresses) && body3._addresses.length === 1 && body3._addresses[0] === owner4;
      if (/^address_txs\?order=block_height\.desc,tx_hash\.asc&limit=100&offset=(0|100|200)$/.test(path)) {
        allowed = isExactObject(body3, ["_addresses", "_after_block_height"]) && Array.isArray(body3._addresses) && body3._addresses.length === 1 && body3._addresses[0] === owner4 && integer6(body3._after_block_height);
        maxRows = 100;
      }
      if (path === "tx_info") {
        const shape = isExactObject(body3, basic) ? basic : isExactObject(body3, full) ? full : null;
        allowed = !!shape && unique2(body3._tx_hashes, 32, hash12) && shape.slice(1).every((k) => body3[k] === true);
        maxRows = allowed ? body3._tx_hashes.length : 0;
      }
      if (path === "utxo_info") {
        allowed = isExactObject(body3, ["_utxo_refs", "_extended"]) && unique2(body3._utxo_refs, 32, ref7) && typeof body3._extended === "boolean";
        maxRows = allowed ? body3._utxo_refs.length : 0;
      }
      if (path === "pool_info") allowed = isExactObject(body3, ["_pool_bech32_ids"]) && unique2(body3._pool_bech32_ids, 1, pool2);
      if (path === "account_info" && isExactObject(body3, ["_stake_addresses"]) && Array.isArray(body3._stake_addresses) && body3._stake_addresses.length === 1) {
        const stake = body3._stake_addresses[0];
        req(typeof stake === "string" && /^stake_test1[0-9a-z]{39,64}$/.test(stake));
        if (stake === reward2(address)) allowed = true;
        else {
          const read = merchantTermsOverride ?? merchantTerms;
          req(typeof read === "function");
          const data = await read();
          req(Array.isArray(data?.listings) && data.listings.length <= 80);
          allowed = data.listings.some((x) => isAddress(x?.stakeRecipientAddress) && reward2(x.stakeRecipientAddress) === stake);
        }
      }
    }
    req(allowed);
    const response = await fetcher(BASE3 + path, { method: body3 === null ? "GET" : "POST", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), headers: { accept: "application/json", ...body3 === null ? {} : { "content-type": "application/json" } }, ...body3 === null ? {} : { body: JSON.stringify(body3) } });
    return boundedRows2(response, maxRows);
  };
}

// src/native/passkey-store.mjs
var credentialCols = 'credential_id as "id",subject,address,public_key as "publicKey",counter,multi_device as "multiDevice",backup_state as "backupState",prf_salt as "prfSalt",envelope';
var flowCols = 'id,subject,session_id as "sessionId",origin,phase,challenge,prf_salt as "prfSalt",expires,credential_id as "credentialId",public_key as "publicKey",counter,multi_device as "multiDevice",backup_state as "backupState",address,envelope_digest as "envelopeDigest"';
var exactly2 = (r) => r.rows.length === 1;
var normalize = (x) => x && { ...x, ...x.counter == null ? {} : { counter: Number(x.counter) }, ...x.expires == null ? {} : { expires: Number(x.expires) } };
var first3 = (r) => normalize(r.rows[0] ?? null);
function nativePasskeyStore(pool3, { management = false } = {}) {
  const active2 = management ? " and not exists(select 1 from dyad_native.passkey_revocations v where v.credential_id=p.credential_id)" : "";
  const withTx = async (fn) => {
    const c = await pool3.connect();
    try {
      await c.query("begin");
      const r = await fn(c);
      if (r === false) {
        await c.query("rollback");
        return false;
      }
      await c.query("commit");
      return r;
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      if (e.code === "23505" || e.code === "23503") return false;
      throw e;
    } finally {
      c.release();
    }
  };
  const live2 = async (c, s, now) => exactly2(await c.query("select 1 from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4", [s.sessionId, s.subject, s.origin, now]));
  const lock = async (c, s) => c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", ["dyad-native-passkey:" + s.subject]);
  return {
    async list(subject2) {
      if (management) return activePasskeyList(pool3, subject2);
      return (await pool3.query('select credential_id as id,prf_salt as "prfSalt",address from dyad_native.passkey_credentials where subject=$1 order by created_at,credential_id limit 5', [subject2])).rows;
    },
    async createFlow(r, now) {
      if (!Number.isSafeInteger(now) || !Number.isSafeInteger(r.expires) || r.expires <= now || r.expires > now + 12e4) return false;
      return withTx(async (c) => {
        await lock(c, r);
        if (!await live2(c, r, now)) return false;
        await c.query("delete from dyad_native.passkey_flows where id in (select id from dyad_native.passkey_flows where expires<=$1 limit 100)", [now]);
        const n = first3(await c.query("select count(*) as n from dyad_native.passkey_flows where subject=$1", [r.subject]));
        if (Number(n.n) >= 12) return false;
        return exactly2(await c.query(
          `insert into dyad_native.passkey_flows(id,subject,session_id,origin,phase,challenge,prf_salt,expires,credential_id,public_key,counter,multi_device,backup_state,address,envelope_digest)
    select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 where exists(select 1 from dyad_native.sessions where session_id=$3 and subject=$2 and origin=$4 and expires>$16 and expires>=$8) returning id`,
          [r.id, r.subject, r.sessionId, r.origin, r.phase, r.challenge, r.prfSalt, r.expires, r.credentialId ?? null, r.publicKey ?? null, r.counter ?? null, r.multiDevice ?? null, r.backupState ?? null, r.address ?? null, r.envelopeDigest ?? null, now]
        ));
      });
    },
    async consumeFlow(s, id4, phase3, now) {
      return first3(await pool3.query(`delete from dyad_native.passkey_flows where id=$1 and phase=$2 and subject=$3 and session_id=$4 and origin=$5 and expires>$6 and exists
   (select 1 from dyad_native.sessions where session_id=$4 and subject=$3 and origin=$5 and expires>$6) returning ${flowCols}`, [id4, phase3, s.subject, s.sessionId, s.origin, now]));
    },
    async getCredential(subject2, id4) {
      return first3(await pool3.query(`select ${credentialCols} from dyad_native.passkey_credentials p where subject=$1 and credential_id=$2${active2}`, [subject2, id4]));
    },
    async enroll(s, r, now) {
      return withTx(async (c) => {
        await lock(c, s);
        if (!await live2(c, s, now)) return false;
        const n = first3(await c.query("select count(*) as n from dyad_native.passkey_credentials p where subject=$1" + active2, [s.subject]));
        if (Number(n.n) >= 5) return false;
        if (management && Number(first3(await c.query("select count(*) as n from dyad_native.passkey_revocations where subject=$1", [s.subject])).n) + Number(n.n) >= 50) return false;
        await c.query(`insert into dyad_native.bindings(subject,address) select $1,$2 where exists(select 1 from dyad_native.sessions where session_id=$3 and subject=$1 and origin=$4 and expires>$5) on conflict(subject) do nothing`, [s.subject, r.address, s.sessionId, s.origin, now]);
        const bound = first3(await c.query("select address from dyad_native.bindings where subject=$1", [s.subject]));
        if (bound?.address !== r.address) return false;
        const x = await c.query(
          `insert into dyad_native.passkey_credentials(credential_id,subject,address,public_key,counter,multi_device,backup_state,prf_salt,envelope,created_at)
     select $1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10 where exists(select 1 from dyad_native.sessions where session_id=$11 and subject=$2 and origin=$12 and expires>$10) returning credential_id`,
          [r.id, s.subject, r.address, r.publicKey, r.counter, r.multiDevice, r.backupState, r.prfSalt, JSON.stringify(r.envelope), now, s.sessionId, s.origin]
        );
        return exactly2(x);
      });
    },
    async advanceCounter(s, credential3, assertion, now) {
      if (!Number.isSafeInteger(assertion.counter) || assertion.counter < 0 || assertion.counter > 4294967295 || !Number.isSafeInteger(credential3.counter) || assertion.counter < credential3.counter || typeof assertion.backupState !== "boolean" || assertion.backupState && !credential3.multiDevice) return false;
      const run = async (c) => exactly2(await c.query(
        `update dyad_native.passkey_credentials p set counter=$1,backup_state=$2 where subject=$3 and credential_id=$4 and address=$5 and counter=$6 and multi_device=$7${active2} and exists(select 1 from dyad_native.sessions where session_id=$8 and subject=$3 and origin=$9 and expires>$10) returning credential_id`,
        [assertion.counter, assertion.backupState, s.subject, credential3.id, credential3.address, credential3.counter, credential3.multiDevice, s.sessionId, s.origin, now]
      ));
      return management ? withTx(async (c) => {
        await lock(c, s);
        if (!await live2(c, s, now)) return false;
        return run(c);
      }) : run(pool3);
    }
  };
}

// src/native/read-handoff-http.mjs
import { randomBytes as randomBytes8, createHash as createHash12, createPrivateKey as createPrivateKey4, createPublicKey as createPublicKey10, sign as sign3, verify as verify6 } from "node:crypto";

// src/native/read-handoff-protocol.mjs
var hash13 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var signature = (x) => typeof x === "string" && /^[a-f0-9]{128}$/.test(x);
var validAddress = (x) => typeof x === "string" && /^00[a-f0-9]{112}$/.test(x);
var require4 = (x) => {
  if (!x) throw Error("native-handoff-invalid");
};
function readHandoffFlow(x, now = Date.now(), browserSkew = 0) {
  require4(x && hash13(x.state) && hash13(x.challenge) && signature(x.startAuth) && ["connect", "switch"].includes(x.mode) && Number.isSafeInteger(x.expiresAt) && x.expiresAt > now - browserSkew && x.expiresAt <= now + 6e5 + browserSkew);
  return Object.freeze({ state: x.state, challenge: x.challenge, expiresAt: x.expiresAt, startAuth: x.startAuth, mode: x.mode });
}
function readHandoffMessage(flow, address, sessionBinding, credentialBinding, now = Date.now(), pin = nativePin, browserSkew = 0) {
  const f = readHandoffFlow(flow, now, browserSkew);
  require4(validAddress(address) && hash13(sessionBinding) && hash13(credentialBinding) && pin.parent !== pin.signer && pin.parent.startsWith("https://") && pin.signer.startsWith("https://"));
  return new TextEncoder().encode(JSON.stringify(["dyad-native-read-handoff-v1", pin.parent, pin.signer, f.state, f.challenge, address, f.expiresAt, sessionBinding, credentialBinding]));
}
var handoffStartMessage = (f, pin = nativePin) => new TextEncoder().encode(JSON.stringify(["dyad-native-read-handoff-start-v1", pin.parent, pin.signer, f.state, f.challenge, f.expiresAt, f.mode]));
var handoffIssuerMessage = (r, codeHash, proofHash, pin = nativePin) => new TextEncoder().encode(JSON.stringify(["dyad-native-read-handoff-issued-v1", pin.parent, pin.signer, r.state, r.challenge, r.address, r.expiresAt, r.sessionBinding, r.credentialBinding, codeHash, proofHash, r.attestedAt]));
var handoffSessionInput = (f, s, address, pin = nativePin) => JSON.stringify(["dyad-native-read-handoff-v1", "session", pin.signer, f.state, s.subject, s.sessionId, address]);
var handoffCredentialInput = (f, credentialId, verificationVersion, address, pin = nativePin) => JSON.stringify(["dyad-native-read-handoff-v1", "credential", pin.signer, f.state, credentialId, verificationVersion, address]);

// src/native/read-handoff-http.mjs
var hash14 = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
var exact4 = (x, keys) => x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === [...keys].sort().join(",");
var proofShape = (x) => exact4(x, ["signature", "key"]) && typeof x.signature === "string" && x.signature.length <= 8192 && /^(?:[a-f0-9]{2})+$/.test(x.signature) && typeof x.key === "string" && x.key.length <= 2048 && /^(?:[a-f0-9]{2})+$/.test(x.key);
var sha7 = (x) => createHash12("sha256").update(x).digest("hex");
var need20 = (x) => {
  if (!x) throw Error("native-handoff-denied");
};
async function body2(req2, max) {
  need20(req2.headers.get("content-type") === "application/json" && req2.body);
  const reader = req2.body.getReader(), pieces = [];
  let n = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel();
      throw Error("native-handoff-size");
    }
    pieces.push(value);
  }
  return JSON.parse(Buffer.concat(pieces).toString("utf8"));
}
function createReadHandoffHttp({ store, pin = nativePin, publicReadOnly = false, now = Date.now, verifyProof = verifyWalletProof, parentPublicKey, signerSeed, signerPublicPin, enabled = false, preflight } = {}) {
  need20(typeof preflight === "function" && typeof enabled === "boolean" && typeof store?.issue === "function" && typeof store?.redeem === "function" && hash14(parentPublicKey) && hash14(signerSeed) && hash14(signerPublicPin) && parentPublicKey !== signerPublicPin);
  if (publicReadOnly) need20(pin.parent === publicReadPin.parent && pin.signer === publicReadPin.signer);
  const route = "/api/native-wallet/handoff/" + (publicReadOnly ? "public/" : "");
  const publicKey = createPublicKey10({ format: "der", type: "spki", key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(parentPublicKey, "hex")]) });
  const privateKey = createPrivateKey4({ format: "der", type: "pkcs8", key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(signerSeed, "hex")]) });
  need20(createPublicKey10(privateKey).export({ format: "der", type: "spki" }).subarray(-32).toString("hex") === signerPublicPin);
  const authenticated = (f) => {
    const checked = readHandoffFlow(f, now());
    need20(verify6(null, Buffer.from(handoffStartMessage(checked, pin)), publicKey, Buffer.from(checked.startAuth, "hex")));
    return checked;
  };
  const headers3 = { "cache-control": "no-store, private", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
  const cors = { ...headers3, "access-control-allow-origin": pin.parent, "vary": "Origin" };
  const answer2 = (x, status2 = 200, h = headers3) => Response.json(x, { status: status2, headers: h });
  async function startCheck(req2) {
    try {
      const u = new URL(req2.url);
      need20(u.origin === pin.signer && u.pathname === route + "start-check" && !u.search && req2.method === "POST" && req2.headers.get("origin") === pin.signer && req2.headers.get("sec-fetch-site") === "same-origin");
      const x = await body2(req2, 1024);
      need20(exact4(x, ["state", "challenge", "expiresAt", "startAuth", "mode"]));
      const f = authenticated(x);
      need20(await preflight() === true);
      return answer2({ ok: true, state: f.state, preflight: true, enabled });
    } catch {
      return answer2({ code: "native-handoff-denied" }, 403);
    }
  }
  async function complete(req2, { session, address, recovery: recovery2, management }) {
    try {
      const u = new URL(req2.url);
      need20(u.origin === pin.signer && u.pathname === route + "complete" && !u.search && req2.method === "POST" && req2.headers.get("origin") === pin.signer && req2.headers.get("sec-fetch-site") === "same-origin");
      const x = await body2(req2, 16e3);
      need20(exact4(x, ["state", "challenge", "expiresAt", "startAuth", "mode", "address", "credentialId", "verificationVersion", "sessionBinding", "credentialBinding", "proof"]));
      const f = authenticated(x);
      need20(enabled && await preflight() === true && management && session?.expires > now() && address === x.address && recovery2?.passkeySessionVerified === true && isCredentialId(x.credentialId) && isSubject(x.verificationVersion) && recovery2.passkeyVerifiedCredentialId === x.credentialId && recovery2.passkeyVerificationVersion === x.verificationVersion && proofShape(x.proof));
      const sessionBinding = sha7(handoffSessionInput(f, session, address, pin)), credentialBinding = sha7(handoffCredentialInput(f, x.credentialId, x.verificationVersion, address, pin));
      need20(x.sessionBinding === sessionBinding && x.credentialBinding === credentialBinding && await verifyProof(x.proof, address, Buffer.from(readHandoffMessage(f, address, sessionBinding, credentialBinding, now(), pin))) === true);
      const code = randomBytes8(32).toString("hex");
      need20(await store.issue({ ...f, code, address, sessionBinding, credentialBinding, credentialId: x.credentialId, verificationVersion: x.verificationVersion, proof: x.proof, subject: session.subject, sessionId: session.sessionId, origin: session.origin }, now()));
      return answer2({ ok: true, state: f.state, code });
    } catch {
      return answer2({ code: "native-handoff-denied" }, 403);
    }
  }
  async function redeem(req2) {
    const u = new URL(req2.url);
    if (u.origin !== pin.signer || u.pathname !== route + "redeem" || u.search || req2.headers.get("origin") !== pin.parent || req2.headers.has("cookie") || req2.headers.has("authorization")) return answer2({ code: "native-handoff-denied" }, 403);
    if (req2.method === "OPTIONS") {
      if (req2.headers.get("access-control-request-method") !== "POST" || req2.headers.get("access-control-request-headers")?.toLowerCase() !== "content-type") return answer2({ code: "native-handoff-denied" }, 403, cors);
      return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "POST", "access-control-allow-headers": "Content-Type", "access-control-max-age": "0" } });
    }
    try {
      need20(enabled && req2.method === "POST");
      const x = await body2(req2, 1024);
      need20(exact4(x, ["state", "verifier", "code"]) && hash14(x.state) && hash14(x.verifier) && hash14(x.code) && await preflight() === true);
      const r = await store.redeem(x, now());
      need20(exact4(r, ["state", "challenge", "address", "expiresAt", "startAuth", "mode", "sessionBinding", "credentialBinding", "proof"]) && r.state === x.state && r.challenge === createHash12("sha256").update(x.verifier).digest("hex") && proofShape(r.proof));
      const f = authenticated(r);
      need20(await verifyProof(r.proof, r.address, Buffer.from(readHandoffMessage(f, r.address, r.sessionBinding, r.credentialBinding, now(), pin))) === true);
      const issued = { state: r.state, challenge: r.challenge, address: r.address, expiresAt: r.expiresAt, sessionBinding: r.sessionBinding, credentialBinding: r.credentialBinding, proof: { signature: r.proof.signature, key: r.proof.key }, attestedAt: now() };
      const issuerSignature = sign3(null, Buffer.from(handoffIssuerMessage(issued, sha7(x.code), sha7(JSON.stringify([issued.proof.signature, issued.proof.key])), pin)), privateKey).toString("hex");
      return answer2({ ...issued, issuerSignature }, 200, cors);
    } catch {
      return answer2({ code: "native-handoff-denied" }, 403, cors);
    }
  }
  return Object.freeze({ startCheck, complete, redeem, enabled });
}

// src/native/read-handoff-store.mjs
import { createHash as createHash13 } from "node:crypto";
var hash15 = (x) => createHash13("sha256").update(x).digest("hex");
var first4 = (r) => r.rows[0] ?? null;
var freshClock = async (c, requested) => Math.max(requested, Number(first4(await c.query("select floor(extract(epoch from clock_timestamp())*1000)::bigint as t")).t));
function createReadHandoffStore(pool3, { publicReadOnly = false } = {}) {
  const stateKey = (x) => hash15(publicReadOnly ? "dyad-native-public-read-handoff-v1\0state\0" + x : x);
  const codeKey = (x) => hash15(publicReadOnly ? "dyad-native-public-read-handoff-v1\0code\0" + x : x);
  const tx = async (fn) => {
    const c = await pool3.connect();
    try {
      await c.query("begin");
      const x = await fn(c);
      await c.query(x ? "commit" : "rollback");
      return x;
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {
      }
      throw e;
    } finally {
      c.release();
    }
  };
  async function current(c, r, now) {
    const s = { sessionId: r.sessionId, subject: r.subject, origin: r.origin };
    if (!(await c.query("select 1 from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4", [s.sessionId, s.subject, s.origin, now])).rows.length) return false;
    if (!(await c.query("select 1 from dyad_native.bindings where subject=$1 and address=$2", [s.subject, r.address])).rows.length) return false;
    const p = await passkeySessionState(c, s, now);
    return p.passkeySessionVerified === true && p.passkeyVerifiedCredentialId === r.credentialId && p.passkeyVerificationVersion === r.verificationVersion && (await c.query("select 1 from dyad_native.passkey_session_proofs where session_id=$1 and subject=$2 and origin=$3 and address=$4 and expires>$5", [s.sessionId, s.subject, s.origin, r.address, now])).rows.length === 1;
  }
  return {
    async issue(r, now) {
      return tx(async (c) => {
        await passkeySubjectLock(c, r.subject);
        now = await freshClock(c, now);
        if (r.expiresAt <= now || !await current(c, r, now)) return false;
        await c.query("select pg_advisory_xact_lock(hashtextextended('dyad-native-read-handoff-global',0))");
        await c.query("delete from dyad_native.read_handoffs where state_hash in(select state_hash from dyad_native.read_handoffs where expires_at<=$1 limit 100)", [now]);
        if (Number(first4(await c.query("select count(*) as n from dyad_native.read_handoffs where subject=$1 and expires_at>$2", [r.subject, now])).n) >= 8 || Number(first4(await c.query("select count(*) as n from dyad_native.read_handoffs")).n) >= 512) return false;
        return (await c.query(`insert into dyad_native.read_handoffs(state_hash,code_hash,challenge,expires_at,subject,session_id,origin,address,credential_id,proof_version,proof,start_auth,session_binding,credential_binding,mode)
    select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 where exists(select 1 from dyad_native.sessions where session_id=$6 and subject=$5 and origin=$7 and expires>$16)
    on conflict(state_hash) do nothing returning state_hash`, [stateKey(r.state), codeKey(r.code), r.challenge, r.expiresAt, r.subject, r.sessionId, r.origin, r.address, r.credentialId, r.verificationVersion, JSON.stringify(r.proof), r.startAuth, r.sessionBinding, r.credentialBinding, r.mode, now])).rows.length === 1;
      });
    },
    async redeem({ state: state2, verifier, code }, now) {
      return tx(async (c) => {
        const id4 = stateKey(state2), challenge = hash15(verifier), codeHash = codeKey(code), peek = first4(await c.query("select subject from dyad_native.read_handoffs where state_hash=$1 and challenge=$2 and code_hash=$3 and expires_at>$4 and consumed=false", [id4, challenge, codeHash, now]));
        if (!peek) return null;
        await passkeySubjectLock(c, peek.subject);
        now = await freshClock(c, now);
        const r = first4(await c.query(`select subject,session_id as "sessionId",origin,address,credential_id as "credentialId",proof_version as "verificationVersion",expires_at as "expiresAt",challenge,proof,start_auth as "startAuth",session_binding as "sessionBinding",credential_binding as "credentialBinding",mode
    from dyad_native.read_handoffs where state_hash=$1 and challenge=$2 and code_hash=$3 and expires_at>$4 and consumed=false for update`, [id4, challenge, codeHash, now]));
        if (!r || r.subject !== peek.subject || !await current(c, r, now)) return null;
        if ((await c.query("update dyad_native.read_handoffs set consumed=true,proof=null where state_hash=$1 and consumed=false returning state_hash", [id4])).rows.length !== 1) return null;
        return { state: state2, challenge, address: r.address, expiresAt: Number(r.expiresAt), startAuth: r.startAuth, mode: r.mode, sessionBinding: r.sessionBinding, credentialBinding: r.credentialBinding, proof: r.proof };
      });
    }
  };
}

// src/native/read-handoff-preflight.mjs
var readHandoffAclSql = `select
 current_user='dyad_native_login' and session_user='dyad_native_login' and current_database()='postgres'
 and exists(select 1 from pg_roles where rolname=current_user and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
 and pg_has_role(current_user,'dyad_native_runtime','USAGE')
 and has_schema_privilege(current_user,'dyad_native','USAGE')
 and not has_schema_privilege(current_user,'dyad_native','CREATE')
 and has_table_privilege(current_user,'dyad_native.read_handoffs','SELECT')
 and has_table_privilege(current_user,'dyad_native.read_handoffs','DELETE')
 and not has_table_privilege(current_user,'dyad_native.read_handoffs','INSERT,UPDATE,TRUNCATE,REFERENCES,TRIGGER')
 and not has_function_privilege(current_user,'dyad_native.read_handoff_guard()','EXECUTE')
 and not exists(select 1 from pg_attribute a where a.attrelid='dyad_native.read_handoffs'::regclass and a.attnum>0 and not a.attisdropped and (
   has_column_privilege(current_user,'dyad_native.read_handoffs',a.attname,'UPDATE')<>(a.attname in ('consumed','proof'))
   or has_column_privilege(current_user,'dyad_native.read_handoffs',a.attname,'INSERT')<>(a.attname<>'consumed')
   or not has_column_privilege(current_user,'dyad_native.read_handoffs',a.attname,'SELECT')))
 and (select relrowsecurity and relforcerowsecurity from pg_class where oid='dyad_native.read_handoffs'::regclass)
 and (select count(*) from pg_policy where polrelid='dyad_native.read_handoffs'::regclass)=1
 and (select count(*) from pg_policy where polrelid='dyad_native.read_handoffs'::regclass and polname='native_private_runtime' and polroles=array[(select oid from pg_roles where rolname='dyad_native_runtime')] and polcmd='*' and polpermissive and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')=1
 and (select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid where t.tgrelid='dyad_native.read_handoffs'::regclass and not t.tgisinternal and t.tgname='read_handoff_guard' and t.tgenabled='O' and p.oid='dyad_native.read_handoff_guard()'::regprocedure and not p.prosecdef)=1
 and (select count(*) from pg_constraint where conrelid='dyad_native.read_handoffs'::regclass and contype='f' and confrelid='dyad_native.bindings'::regclass)=1
 and (select count(*) from pg_constraint where conrelid='dyad_native.read_handoffs'::regclass and contype='f' and confrelid='dyad_native.sessions'::regclass)=0 as ok`;
var readHandoffSelectSql = "select count(*)<=512 as ok from (select 1 from dyad_native.read_handoffs limit 513) as bounded";
function createReadHandoffPreflight(pool3, { clock = Date.now } = {}) {
  let inFlight = null, cached2 = null;
  const ok = (r) => r?.rows?.length === 1 && r.rows[0]?.ok === true && Object.keys(r.rows[0]).length === 1;
  async function check9() {
    let c;
    try {
      c = await pool3.connect();
      if (!ok(await c.query(readHandoffAclSql))) return false;
      return ok(await c.query(readHandoffSelectSql));
    } catch {
      return false;
    } finally {
      c?.release();
    }
  }
  return async () => {
    const now = clock();
    if (cached2 && now >= cached2.at && now < cached2.until) return cached2.value;
    if (inFlight) return inFlight;
    inFlight = check9().then((value) => {
      const at = clock();
      cached2 = { value, at, until: at + (value ? 3e4 : 5e3) };
      return value;
    }).finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}

// src/native/runtime.mjs
var approvedSignerOrigin = nativePin.signer;
var approvedParentOrigin = nativePin.parent;
var cached = null;
function nativeRuntime(env = process.env) {
  if (!signerStageAllowed(env)) return null;
  if (cached) return cached;
  const pool3 = scopedPool(new pg.Pool(nativeDbConfig(env, nativePin)));
  const merchantTerms = async () => {
    const token4 = await getVercelOidcToken4();
    if (!token4) throw Error("native-trusted-source-unavailable");
    const r = await fetch(approvedParentOrigin + "/api/v2/evergreen/native-terms", { method: "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(1e4), headers: { "x-vercel-trusted-oidc-idp-token": token4, "x-dyad-native-terms-token": env.DYAD_NATIVE_TERMS_SHARED_SECRET } });
    if (!r.ok) throw Error("native-terms-unavailable");
    const data = await r.json();
    if (!Array.isArray(data.listings) || data.listings.length > 80 || data.network !== "preprod") throw Error("native-terms-invalid");
    return { listings: data.listings };
  };
  const store = nativeStore(pool3);
  const manualOwner2 = createManualOwnerRuntime({ env, pool: pool3, authenticateSession: async (req2) => {
    const matches = (req2.headers.get("cookie") ?? "").split(";").map((x) => x.trim()).filter((x) => x.startsWith("__Host-dyad-native="));
    const bearer = matches.length === 1 ? matches[0].slice("__Host-dyad-native=".length) : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(bearer)) return null;
    return store.getSession(bearer, approvedSignerOrigin, Date.now());
  } });
  const payProduct = nativePayProductRuntime({ env, pool: pool3, merchantTerms }), stpProduct = nativeStpProductRuntime({ env, pool: pool3 });
  const handoffScope = readHandoffScope(env), publicScope = publicReadHandoffScope(env);
  const preflight = createReadHandoffPreflight(pool3);
  const management = env.DYAD_NATIVE_PASSKEYS_ENABLED === "1" && env.DYAD_NATIVE_PASSKEY_RECOVERY_MANAGEMENT_ENABLED === "1";
  return cached = nativeHttp({ origin: approvedSignerOrigin, clientId: env.DYAD_NATIVE_GOOGLE_CLIENT_ID, clientSecret: env.DYAD_NATIVE_GOOGLE_CLIENT_SECRET, store, manualOwner: manualOwner2, payProduct, stpProduct, merchantTerms, chainRead: nativeChainRead({ merchantTerms }), transactionsEnabled: false, signingEnabled: management && env.DYAD_NATIVE_SIGNING_ENABLED === "1", passkeysEnabled: env.DYAD_NATIVE_PASSKEYS_ENABLED === "1", passkeyStore: env.DYAD_NATIVE_PASSKEYS_ENABLED === "1" ? nativePasskeyStore(pool3, { management }) : void 0, managementStore: management ? nativePasskeyManagementStore(pool3) : void 0, authorizePasskeyJournal: management ? authorizePasskeyJournal : void 0, readHandoff: handoffScope && management ? createReadHandoffHttp({ store: createReadHandoffStore(pool3), ...handoffScope, preflight }) : void 0, publicReadHandoff: publicScope && management ? createReadHandoffHttp({ store: createReadHandoffStore(pool3, { publicReadOnly: true }), ...publicScope, preflight }) : void 0 });
}
export {
  nativeRuntime
};
