# Preprod 核心 API 操作手冊

[中文入口與分工](README.md) · [英文指南](../../website/API-GUIDE.md) · [驗收與版本日誌](../../website/API-GUIDE.md#daily-changelog)

只適用 Cardano Preprod。API 根網址為 `https://stake-to-perk-preprod.vercel.app`，下文相對端點統一接在 `/api/protocol/v1` 後，Partner 另列。GET 公開可讀，POST 使用 JSON。從自家 HTTPS 網站載入同版 SDK 與相依模組，允許 CSP `connect-src`。不用 Dyad 帳號，不交出私鑰。請在錢包確認 Preprod（magic 1），`networkId:0` 也涵蓋其他測試網。

## 先查資料

```sh
BASE=https://stake-to-perk-preprod.vercel.app/api/protocol/v1
curl -fsS "$BASE/merchants"
curl -fsS "$BASE/registry/merchants"
curl -fsS "$BASE/positions/d21740ef43425db056df2129a2177e83fab240324a7f674077c50fbf7298cc4a/0"
```

| GET | 成功回應與使用方式 |
|---|---|
| `/merchants`、`/merchants/{merchantId}` | `merchants[]`、`merchant`。鏈下目錄 32 碼十六進位 ID，`onChainRegistry:false` |
| `/registry/merchants`、`/registry/merchants/{registryId}` | `entries[]`、`entry`。鏈上識別碼 120 碼，包含停用紀錄 |
| `/positions/{txHash}/{outputIndex}` | `position`。64 碼交易雜湊與整數索引組成唯一輸出，不能只存雜湊 |
| `/subscriptions/receipts/{txHash}/{expiresAtSlot}` | 依本次報價追蹤收錄，退出要用退出交易自己的雜湊 |

核對 HTTP 200、`apiVersion:"1"`、`network:"preprod"`。[公開部位](../../website/PROTOCOL-READ-API.md)的 `status` 為 pending、unspent 或 spent。少於兩個後續區塊仍待確認。`rewardStatus` 為 pending、snapshot-verified、unverified 或 spent。快照不代表已領收益。公開查詢無法證明本人持有。保留歷史 `offerId` 與 `declaredOfferId`，現行比對看 `currentOfferId`、`meetsCurrentOffer`，Registry 歷史引用的兩個現行欄位為 null。`observedAt` 是回應生成時間。

## 鏈下商家

[簽署規格](../../website/MERCHANT-PROTOCOL.md#minimal-site-integration)。在 `/v2/merchant` 或外站使用同一個 CIP-30 帳戶。首次註冊需已註冊及委託的 stake key，最近八筆池委託之一需有同一付款金鑰的支出輸入與委託憑證，且已有兩個後續區塊。只簽訊息不能補足關聯。

```js
import {merchantOperation,newStakeOfferId} from './merchant.protocol.mjs';
const base = 'https://stake-to-perk-preprod.vercel.app';
const api = await window.cardano.utxos.enable(); // 可換成使用者選的 CIP-30
const act = body => merchantOperation(api, body, base);
const ref = p => ({merchantId:p.merchantId, revision:p.revision});
let p = await act({operation:'profile'});
// 下列每一行寫入各自綁定按鈕，先預覽，勿整段自動執行
// p = await act({operation:'register', name:'Sample Studio'});
// const offers = [{id:newStakeOfferId(),name:'Club',lovelace:'10000000'}];
// p = await act({operation:'configure',...ref(p),offers});
// p = await act({operation:'publish',...ref(p)});
// p = await act({operation:'unlist',...ref(p),scope:'stake'});
```

每次 POST `/merchant/challenge` 傳操作與 `address`（00 加兩個金鑰雜湊），檢查來源、網路、完整內容、nonce、期限後以 `signData` 簽署。90 秒內由同一來源 POST `/merchant/prove` 傳 `{challenge,signature}`。200 回 `profile`，未註冊為 null。無須 bearer、cookie 或鏈上交易。商家名稱固定。每次編輯沿用最新 revision，衝突時重讀。

`configure` 取代完整 Stake 清單，已上架者立即生效。方案名稱自訂、簡介選填、門檻可相同或非遞增。新增才產生 ID，改名沿用，停用設 `enabled:false`。最多 24 列含停用，仍受訊息大小限制。`configure` 或 `publish` 可傳布林 `activationFee`。一般上架與下架影響共用 Pay 可見性，只停用 Stake 用上述 scope，重上架須明示啟用。

## Registry 商家

[鏈上識別與狀態](../../spec/merchant-registry.md#identity-and-state) · [自架讀取](../../spec/merchant-registry.md#rebuild-the-directory) · [自架交易](../../spec/merchant-registry.md#transaction-adapter)

使用獨立商家管理及質押金鑰、已委託的 base address、索引 0 的普通種子、獨立至少 5 tADA 純幣抵押品，並提供同地址可用找零。註冊需付款與質押雙見證。更新及停用需原管理金鑰與相符帳戶。先檢查鎖定額、最低 ADA、抵押風險、找零、池及雜湊。停用不退押金，更新可重新啟用，與[提議的永久終止](reward-settlement.md)不同。

固定 policy `9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993` 加種子交易雜湊即 registryId。自架時以同版完整 blueprint、Node 24 與 Aiken 1.1.24 依上方步驟建構，掛載 `registryFetch`，替換提供者時一併提供 UTxO、交易、帳戶、協議參數。用 `registryDirectory` 核對唯一 token、腳本地址、未花費輸出、inline datum、revision 與 active。HTTP 投影供顯示。品牌、實際委託與會員資格另驗，不從同名舊商家自動遷移。來源故障須顯示未知。

保留 `registryMenu` 的原始 UTF-8 manifest，驗 SHA-256。最多 168 bytes 可內嵌公開，較長內容自行保存與提供。預設讀取器不抓任意外部 URL。`metadata.status` 只有 verified 才顯示標籤，unavailable、invalid、mismatch 時顯示 ID。方案規則以 datum 為準，1–24 列，保留穩定 offerId。

```js
import {readRegistry,registryMenu,registryRef,quoteRegistry,assembleRegistry}
  from './merchant.registry.mjs';
import {quoteSubscription,assembleSubscription,subscriptionReceipt}
  from './v2.subscription.mjs';
// 沿用上例 base、api、newStakeOfferId。會員使用自己獨立連線的 api
async function walletOf(api, exit=false) {
  return {networkId:await api.getNetworkId(),
    changeAddress:(await api.getChangeAddress()).toLowerCase(),
    ...(exit ? {} : {utxos:await api.getUtxos() ?? []})};
}
const plans = [{offerId:newStakeOfferId(),name:'Club',minimumLovelace:'10000000'}];
const menu = await registryMenu('Studio',plans);
const preview = async (api,intent) =>
  quoteRegistry(await walletOf(api,intent.action==='exit'),intent,base);
// 註冊預覽 await preview(api,{action:'register',...menu})
async function intents(registryId, savedPosition, editedMenu) {
  const {entry} = await readRegistry(base,registryId);
  const r = registryRef(entry);
  const o = entry.state.offers.find(x=>x.enabled);
  return {
    update:editedMenu && {action:'update',...r,...editedMenu}, // 編輯時以原 ID 重建完整 menu
    deactivate:{action:'deactivate',...r},
    join:entry.state.active && o && {action:'join',...r,offerId:o.offerId,
      minimumLovelace:o.minimumLovelace,principalLovelace:'12345678'},
    exit:{action:'exit',registryId,...savedPosition}
  };
}
```

每次只選一項操作。POST `/registry/quote` 傳 `{network:"preprod",wallet,intent}`。編輯先重讀並核對 `registryRef` 的 registryId、txHash、outputIndex、revision、depositLovelace、metadataHash、state。會員另用本人帳戶，須有啟用方案和相符委託池。訂閱引用當時的狀態輸出，若已被更新須重新預覽。Registry v1 無啟用費。退出可直接用 `{action:'exit',registryId,...savedPosition}`，即使目錄失效也不必先查 intents。

## 訂閱、簽署與收據

[鏈下商家訂閱](../../website/API-GUIDE.md#stake-subscriptions)使用 POST `/subscriptions/quote`，傳 network、wallet 和頂層操作欄位。輸入為已確認普通資金，最多 32 筆 CIP-30 CBOR hex、共 64000 bytes。舊目錄支援同付款金鑰的 enterprise 地址，Registry 加入限所提供的 base address。勿混入其他商家部位。

```js
async function catalogJoin(api,merchant,offer) {
  return quoteSubscription(await walletOf(api),{action:'join',
    merchantId:merchant.merchantId,offerId:offer.offerId,
    lovelace:offer.minimumLovelace,principalLovelace:'12345678'},base);
}
// 退出預覽 await quoteSubscription(await walletOf(api,true),
//   {action:'exit',merchantId:saved.merchantId,...saved.position},base)
async function approved(api,q,registry,expectedAddress,save) {
  const check = async () => {
    if (await api.getNetworkId()!==0 ||
        (await api.getChangeAddress()).toLowerCase()!==expectedAddress)
      throw Error('Account changed');
  };
  await check();
  const witness = await api.signTx(q.unsignedCbor,true);
  const tx = registry ? await assembleRegistry(q,witness)
                      : await assembleSubscription(q,witness,base);
  await check();
  await save({txHash:q.txHash,expiresAtSlot:q.expiresAtSlot,
    position:q.position,registryId:q.registryId ?? q.registry?.registryId,merchantId:q.merchantId});
  return api.submitTx(tx.signedCbor);
}
// 使用者核准後才呼叫 approved。背景查詢 await subscriptionReceipt(q,base)
```

1. Lovelace 用不帶前導零的十進位字串，ADA 最多六位小數，範圍 2 至 1,000,000 tADA。用 BigInt 換算。鏈下商家 `lovelace` 原樣傳現行門檻，省略 `principalLovelace` 即最低額。10 tADA 方案可選 12.345678，不會自動升級或加碼舊部位。
2. 比對原始地址、輸入、商家、方案、`minimumLovelace`、`principalLovelace`、`feeLovelace`、適用的 `activationLovelace` 與找零。保留原地址作 expectedAddress。改額或換帳戶須重報。鏈下 ticket 最長 120 秒或到期 slot，取較早者。Registry 最長 180 slots。
3. 使用者滑動確認才要求簽章。鏈下 POST `/subscriptions/assemble` 傳 network、ticket、txHash、merchantId、position、witness。Registry POST `/registry/assemble` 重送原請求加 txHash、expiresAtSlot、witness。SDK 核對組裝內容，錢包送出一次。只使用可信 HTTPS 服務。save 由整合方實作，保存非機密追蹤資訊，不存簽名。
4. 關閉預覽後背景查收據。awaiting-index 尚無結論，included 回 block，expired 表示超過有效期。送出結果不明先查原交易，不自動重送。寫入後重查狀態，加入後保留 `position:{txHash,outputIndex}`。退出只花該輸出，本金扣網路費回本人。鏈下目錄若只剩輸出參照可省略 merchantId 復原。
5. 400 檢查格式、見證或抵押品，403 核對來源和身分，409 檢查過期、價格、revision 或重放，429 等候額度，503 不推定成功。遇 no-funds 先核對普通資金及合法找零，勿挪用其他訂閱。失敗後重新核准，不能沿用舊見證。

## 雙層證據與合作方授權

[證據介面](../../website/API-GUIDE.md#two-level-evidence)。以下由會員帳戶提供 1–12 筆 `{txHash,outputIndex}`，不傳自報金額。merchantId 使用目標目錄 ID 或 Registry unit。

```js
import {membershipEvidence} from './v2.evidence.mjs';
async function evidence(api,poolId,merchantId,outpoints) {
  const r = await membershipEvidence(api,{
    address:(await api.getChangeAddress()).toLowerCase(),poolId,merchantId,outpoints},base);
  if (r.status!=='verified' || !r.ownershipVerified) throw Error('Unknown');
  return r.totals;
}
```

POST `/evidence/challenge` 傳上述四欄加 network，依首次出現順序去重。核對訊息的 API 與呼叫端來源、網路、憑證、池、商家、輸出、nonce 與期限。90 秒內以 base 及 `e0 + stake hash` 各簽相同訊息。同來源 POST `/evidence/verify` 傳 `{challenge,paymentProof,stakeProof}`，各為 CIP-8 COSE 金鑰與簽名。每次本文上限 20000 bytes。服務失敗須取新挑戰。後端授權自行查驗並綁定工作階段，不接受瀏覽器轉傳結果作證明。

同一組付款與質押憑證、同池、同一生效 Set epoch，依所選輸出去重。direct 為本人 base address 的普通 ADA；assigned 須驗證付款金鑰、商家質押憑證及資金來源關聯。至少一個輸入來自本人 base，其餘限同地址或同付款金鑰 enterprise。只計 active。至少兩個後續區塊、建立於 E−1 開始前、快照池與當前池一致、可涵蓋成熟輸出等條件用來推定生效，不能證明已獲獎勵。

| 生效後，單位 ADA | direct | 指定商家 assigned | L1 | L2 |
|---|---:|---:|---:|---:|
| A 原 10000 轉 5000 | 5000 | 5000 | 10000 | 5000 |
| B 原 5000 另加 5000 | 5000 | 5000 | 10000 | 5000 |
| C 本人原委託別池，僅指定商家在 Leo 池 | 0 | 5000 | 5000 | 5000 |

`directLovelace`、`assignedLovelace`、`level1Lovelace`、`level2Lovelace` 都是字串。L2 是 L1 子集，不相加。同池其他商家只計 L1。案例 C 是否要求另有直接委託由商家決定。只算 selected-outpoints，不代表全帳戶。`creationEpoch` 為建立期，`snapshotEpoch` 為生效期，`snapshotPoolId` 為該期池。pending、exited 不計，unknown 時 `totals:null`。無保證倒數。分拆後舊輸出已花、新輸出未生效時 L1 是否連續仍待討論。多錢包與 Google 身分尚未提供。

**收益權腳本部位（候選）** 選取加入交易的 `joinHash#0`，不選收據或找零。核對原始 Registry、開放中的生命週期引用、方案門檻、池、本人 base 地址資金來源、收據鑄造、現行唯一狀態及重新計算的腳本雜湊。公開 GET 和本機 observeSelected 均為 `ownershipVerified:false`，正式身分仍需付款與質押雙簽。

`terminal:true` 時商家不再享有收益，L2 不計。尚未退出且同池快照已生效的本金仍計入 assigned 與 L1 池權重，不改列直接委託，也不自動授予福利。缺少證據不授權。epoch 335 唯讀核對 ALFA 4 tADA 為 pending，可領 0。腳本生效、終止與退出僅模擬，未實測跨期分帳或 Go 對接。

[Partner v1](../../website/PARTNER-MEMBERSHIP-API.md)另用伺服器 bearer，不帶瀏覽器 Origin。依序 POST `/api/partner/v1/challenge`（subject、address）、`/api/partner/v1/verify`（subject、challenge、signature）、`/api/partner/v1/check`（subject、session）。session 留在後端。核對同一主體、active、eligible 為 true、validUntil 未過期及 accessBasis 白名單。snapshot 表示快照條件，activation-paid 已付啟用費，instant-waived 為免付即時權益。高價值權益排除免付，未知、缺值或失敗拒絕授權。後兩者都不能視為快照收益。

## 真實驗收界線

[永久終止與收益轉向](reward-settlement.md#local-a)已通過本機 Aiken 與[已簽署 CBOR 模擬帳本檢查](reward-settlement.md#離線交易驗證)，收益由模擬器注入，實際分帳仍待驗證，Preprod 端點見下節。Registry 停用不能當作永久終止。
參閱[小額提領與押金安全](reward-settlement.md#小額提領與押金安全)。本機可延後或自願補差額，未開放註銷退款。
[ALFA 唯讀預覽與風險上限](reward-settlement.md#preprod-未簽署交易預覽)只建構未簽署 CBOR，四筆預估占用 9.939180 tADA，獨立測試金庫已參與共同鑄造，未實際提領。
[押金收據](reward-settlement.md#押金收據)新版[本機差額回收](reward-settlement.md#收據差額回收)示例另留 1.913640 ADA，與 2 ADA 質押押金分開，無退款 API。

Preprod 已驗註冊、委託及準備會員資金，Registry 註冊、更新、會員訂閱、停用及退出。12.345678 tADA 退出實退 12.180133，保留 revision 1 歷史引用。六筆共費 1.514105 tADA。候選 SDK 搭配獨立測試簽章器上鏈，部署後 HTTP 唯讀核對。瀏覽器錢包操作為模擬，未跨 epoch，沒有驗證主網、真實收益分配、永久終止或 Ouro Pass 整合。

<a id="reward-api"></a>

## 收益權查詢與結算（Preprod 已發布）

收益收據核對區塊、交易雜湊、有效期限及 CBOR 有效旗標。確認腳本第二階段失敗時回 HTTP 200 與 `failed`，結束等待。缺少 CBOR 或明示的 `valid_contract` 與 CBOR 矛盾時回 503，只重查收據，勿重送交易。舊收據路徑維持原行為。

沿用商家管理及我的訂閱頁的「收益權」，輸入 Registry ID 與加入交易雜湊。公開查詢不必連接錢包。原站（`origin` 為 `https://stake-to-perk-preprod.vercel.app`）已提供 [Registry SDK](../../website/extras/merchant.registry.mjs) 及結算介面。以下新合約部位已實測加入及查詢，尚未跨期驗證真實收益分帳、永久終止或本金退出。舊雙金鑰部位沿用原流程。下列識別碼只供唯讀查詢。

```js
import {readRewards, rewardIntent, quoteRegistry, assembleRegistry, rewardReceipt}
  from './merchant.registry.mjs'
const registryId = '9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a99931f810d565424b15d1b2735809589525ba59b973458a97ac750392386e229c5d3'
const joinHash = '7b4a89f8f3704f8803bec365e1e45bea6258a27f593fc2895a229268a46cfc25'
const e = await readRewards(registryId, joinHash, origin)
console.log(e.terminal, e.stakeStatus, e.snapshotEpoch, e.availableLovelace)

// Separate user-approved actions only. No automatic signing or retries.
async function preview(action, wallet, evidence) {
  return quoteRegistry(wallet, rewardIntent(action, evidence), origin)
}
async function assemble(q, cip30WitnessHex) {
  return (await assembleRegistry(q, cip30WitnessHex)).signedCbor
}
async function checkSubmission(q) {
  return rewardReceipt(q, origin)
}
```

路徑以 `/api/protocol/v1/registry/` 為前綴，均採 POST JSON。

1. `rewards` 帶 network="preprod"、registryId、joinHash。核對 account、lifecycle、receipt、position、terminal、stakeStatus、snapshotEpoch 及 availableLovelace。未知為 null，零為字串 "0"，兩者都不可提領。
2. `quote` 帶 network、wallet、intent。錢包提供 networkId 0、base changeAddress 十六進位與 utxos CBOR 十六進位陣列。腳本交易須同一找零地址的普通費用輸入與獨立抵押品。只有退出可省略 utxos。
3. `reward-withdraw` 在未終止時由原管理者簽章，終止後由會員簽章。金額太小收到 `accumulate-rewards` 時等待累積。`reward-close` 由原管理者永久終止整個方案，所有會員未結與未來收益歸各會員。`reward-exit` 僅花費該會員 joinHash#0，原地址收回本金扣費，不註銷、不退押金。
4. 核對預覽及風險，使用者同意後才呼叫 CIP-30 signTx(unsignedCbor, true)。`assemble` 重送原請求並加 txHash、expiresAtSlot、witness。錢包自行 submitTx(signedCbor)。`reward-receipt` 帶 network、txHash、expiresAtSlot，回報 awaiting-index、included、failed 或 expired。結果不明勿重送，收錄後重新查驗。

[四筆交易完整雜湊、區塊及費用](../../website/API-GUIDE.md#2027-01-01)均已確認。Epoch 335 唯讀查核仍 pending，可提領 0。[結算規格](reward-settlement.md#結算介面)只完成本機模擬，未實領或退出。

<a id="portable"></a>
## 自架 Preprod 與 Go 對照案例（2027/1/1 已合併）

匯出工具與向量已納入 main，尚未與 Martin 實測 Go 或 Ouro Pass 對接。

維護者從專案根目錄用 Aiken v1.1.24 和 Node 24 建構。匯出路徑必須尚未存在，兩份 CIP-57 檔案的 SHA-256 都要符合版本。拿到匯出目錄的人只需 Node，從該目錄的 npm ci 開始，保留開發依賴。

```sh
(cd on-chain && aiken build)
mkdir -p blueprint
cp on-chain/plutus.json blueprint/plutus.json
(cd experiments/reward-rights && aiken build)
node portable/export.mjs ../stp-v1
cd ../stp-v1
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
node check.mjs --live
```

npm test 使用模擬資料走原 SDK、路由及建構器，解碼未簽署註冊 CBOR。最後一行在程序內啟動同一處理器，只讀公開鏈資料。epoch 335 查到 Registry revision 0、4 tADA 仍 pending、可領 0、舊 10 tADA 尚在、另一筆 12.345678 tADA 已退出。沒有簽名、送交易或跨期驗收。

把 stp.mjs 匯出的 registryFetch 掛到自己的 HTTPS Fetch 主機，沿用 /api/protocol/v1/registry/* 及 GET /api/protocol/v1/subscriptions/receipts/*。用 scripts/merchant.registry.mjs 時務必明傳自己的 HTTPS origin，省略可能連至官網。每個程序在載入前可設定 STP_KOIOS_BASE，須為結尾有 / 的 HTTPS Koios 相容 Preprod API。可用 `STP_KOIOS_BASE=https://fixture.invalid/v1/ npm test` 離線測試替換。其他資料格式需轉接，仍須信任來源的完整性與最終性。

observeSelected 使用[共同請求格式](../../website/membership-evidence.schema.json)與鏈上 Registry ID，回傳 ownershipVerified:false。沒有目錄對照的舊商家歸屬維持 unknown。正式驗證須自行提供 evidenceApi 的來源綁定、挑戰封裝、單次 nonce 原子消耗與兩份 CIP-8 驗證。套件不含舊私有目錄、Partner 權限或全帳戶搜尋。

Go 端讀取[九組向量](../../portable/vectors.json)，每案用 refs 指向 positions，取代範例 request.outpoints 的交易雜湊及索引。模擬列只供測試，不接受客戶端自報金額。相同會員雙憑證下先依 outpoint 去重，同池同 Set epoch 才認列，使用任意精度整數比較 expected。原一萬拆五千與原五千再加五千皆為一級一萬、二級五千。直接委託別池時兩級各五千。pending、exited 不計，unknown 或有效期別矛盾時 totals 為 null。其他商家的同池部位只進第一級。詳見[移植分工](../../website/PROTOCOL-PORTABILITY.md#go-interoperability-checklist)。
