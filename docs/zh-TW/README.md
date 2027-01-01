# 共同協議討論入口｜繁體中文

[自架 Preprod 與 Go 對照案例](API.md#portable) · [英文移植清單](../../website/PROTOCOL-PORTABILITY.md#portable-preprod-kit)

[共同會議草案與待決議事項](meeting-discussion.md)

給 Jim、Leo、Martin 與開發者。Dyad 與 Ouro Pass 的共同介面仍待討論，沒有預設對方的程式架構。先讀[永久終止與結算](reward-settlement.md)，再看[收益權與押金](reward-rights.md)、[經濟試算](reward-economics.md)與[Preprod API 操作手冊](API.md)。

**會議先決定兩件事**。商家是否接受正式終止後放棄所有未結算收益？商家失聯時，誰有權在何種公開條件下終止？A 是 Jim 的首版提案，待 Leo、Martin 確認。Preprod 官網已提供新合約部位的[收益權查詢與結算介面](API.md#reward-api)。真實跨期收益分配與永久終止仍待驗收，舊部位維持原條款。

## 可移植核心與分工建議

依[英文清單](../../website/PROTOCOL-PORTABILITY.md)分層，以下為 repo 根目錄相對路徑。這是工作分界提案，尚未搬移或指定負責人。

| 共同 repo 建議位置 | 現有檔案與責任 |
|---|---|
| spec | `spec/`、`website/*API*.md`。共同確認欄位、網路、身分、終止與相容性 |
| contracts | `on-chain/validators/merchant_registry.ak` 經 CIP-57 blueprint 交付。隔離的 `experiments/reward-rights/` 不進正式建構 |
| core | `website/core/scripts/` 下的 `evergreen-policy.mjs`、`registry-position.mjs`。保留證據與商家授權決策的分界 |
| sdk | `website/extras/` 的商家、Registry、訂閱與證據模組，呼叫方式見手冊 |
| tests | `website/checks/`、`off-chain/scripts/merchant-registry.test.mjs` 與 Aiken 範例。共同維護正反例、舊格式與歷史退出 |
| adapters | `off-chain/scripts/merchant-registry.mjs`、`website/core/scripts/registry-tx.mjs` 的 Mesh、Koios 與資料讀取可替換。Vercel 路由、儲存、重放防護及 `website/extras/v2.mjs` 留給部署方 |

`protocol-api.mjs`、`evergreen-core.mjs`、`evergreen-chain.mjs`、`evergreen-policy.mjs` 混有平台或資料依賴，拆出純規則前先核對相依性。STP 與凍結錢包共用交易建構程式，不整份搬走。各平台負責自己的錢包核准、送出與收錄追蹤。商家保存品牌資料並決定權益。共同治理與金庫尚待協議。

<a id="sync"></a>
## 語言同步

英文技術文件與繁中版以同一 Git commit 為版本。改 API、狀態、費率或驗證界線時同步更新兩版，保留 identifiers、JSON、URL、hash 與單位。格式不一致時先依同版英文規格與實作核對，暫停有疑義的簽署。交易與發布證據只維護在[英文日誌](../../website/API-GUIDE.md#daily-changelog)。候選文件不代表服務已上線。
