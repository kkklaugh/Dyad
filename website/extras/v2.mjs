import {rewardReceipt,readRewards,rewardIntent,registryMenu,registryRef,quoteRegistry,assembleRegistry} from '/merchant.registry.mjs';
import {quoteSubscription,assembleSubscription,subscriptionReceipt} from '/v2.subscription.mjs';
import {readRegistry,merchantOperation,newStakeOfferId} from '/merchant.protocol.mjs';
import {stpSelection,stpCapability,stpModeAllows,stpPending,stpReceipt} from '/v2.stp-product-wire.mjs';
import {bindPullRefresh} from '/v2.pull-refresh.mjs';
import {bindWalletDirectory} from '/v2.wallet-directory.mjs';
import {bindPayWalletV3} from '/v2.pay-wallet.mjs';
import {bindWalletPreparation} from '/v2.prepare-wallet-actions.mjs';
import {bindV3OwnerActions,approvedPayWalletOrigin,sameNativePayOwner} from '/v2.pay-wallet-actions.mjs';
import {makeIndependentV3Guard} from '/v2.pay-wallet-ledger.mjs';
import {createParentChainReadFetcher} from '/v2.chain-read.mjs';
import {walletControls} from '/wallet-controls.mjs';
import {bindSlideSign} from '/slide-sign.mjs';
import {walletProviderID,prepareHostedWallet,getHostedWalletProvider,clearHostedConnection} from '/google/google-wallet.mjs';
import {WalletSession} from '/wallet.mjs';
import {nativeWalletAvailable,nativeWalletId,getNativeWalletProvider,clearNativeConnection,focusNativeConnection} from '/native-wallet-bridge.mjs';
import {createNativeHandoffClient,nativePublicWalletId} from '/v2.native-handoff.mjs';
import {mergeWitness} from '/parity/merge-witness.mjs';
import {assertAssembledPreview,assertAutopayQuoteRisk,assertPinnedAutopayTerms,assertAutopayWalletIntent} from '/autopay-assemble-guard.mjs';
import {memberFeeScheme,memberFeeTerms,memberFeeRecord,memberFeeBudget,validMemberFeeOpenQuote,validMemberFeeCancelQuote,memberFeePosition} from '/v2.member-fee.mjs';
import {displayWalletAddress} from '/wallet-address.mjs';
import {fixedStakeMenu,maxStakeOffers,getTier,opaqueOffer,hash32,merchantId,tiers,version,walletIdentity,estimateEpochReward} from '/evergreen-policy.mjs';

const copy = {
  navWallet:['錢包','Wallet'],mobileWallet:['錢包','Wallet'],backSettings:['返回設定','Back to Settings'],walletMerchantSettingNote:['管理方案與商家收益。','Manage plans and merchant revenue.'],walletAccountDetails:['帳戶資訊','Account details'],walletPageIntro:['查看錢包資產、支付與個人委託。','Your wallet, payments and personal delegation.'],walletPageConnected:['已連接','Connected'],walletPageBalanceNote:['不含訂閱質押與 Pay 資金。','Excludes staked principal and Pay funds.'],walletPageEmptyTitle:['連接錢包','Connect wallet'],walletPageEmptyNote:['登入後查看餘額、收款地址及個人委託。','Sign in to view your balance, receiving address and personal delegation.'],walletDelegation:['委託與治理','Staking & governance'],walletDelegationNote:['個人錢包的委託與 Stake to Perk 會員部位分開。','Personal wallet delegation is separate from Stake to Perk membership positions.'],walletStakeAddress:['質押地址','Stake address'],walletPoolTitle:['質押池','Stake pool'],walletPoolNote:['探索已註冊的 Cardano 質押池。','Explore registered Cardano stake pools.'],walletCurrentPool:['目前委託','Current pool'],walletPoolBrowse:['瀏覽質押池','Explore pools'],walletDrepTitle:['治理代表','Governance DRep'],walletDrepNote:['探索已註冊的 Cardano 治理代表。','Explore registered Cardano DReps.'],walletCurrentDrep:['目前代表','Current DRep'],walletDrepBrowse:['瀏覽 DRep','Explore DReps'],walletDelegationLimit:['目前僅供查閱，尚未開放委託。','Read-only; delegation not yet available.'],walletDelegationNotChecked:['尚未核對個人委託','Delegation not checked'],walletDelegationConnect:['連接錢包後可確認目前委託。','Connect a wallet to check current delegation.'],walletDelegationVerified:['已核對委託','Delegation verified'],walletDelegationUnsupported:['此錢包地址類型目前無法核對個人委託。','Personal delegation checks are not available for this address type.'],walletStakeUnregistered:['尚未註冊質押憑證','Stake key not registered'],walletNotDelegated:['尚未委託','Not delegated'],walletDrepAbstain:['永遠棄權','Always abstain'],walletDrepNoConfidence:['不信任票','Always no confidence'],walletDirectorySearch:['搜尋','Search'],walletDirectoryPrev:['上一頁','Previous'],walletDirectoryNext:['下一頁','Next'],walletDirectoryPage:['第','Page'],walletDirectorySelected:['選擇目標 · 未委託','Selected · not delegated'],walletDirectoryCopy:['複製 ID','Copy ID'],walletDelegateUnavailable:['委託（尚未開放）','Delegate · not available'],walletDirectoryUnavailable:['查詢暫時無法完成，請重新搜尋或更新。','Could not verify directory data. Search or refresh again.'],walletDirectoryInvalid:['請輸入英數文字（最多 58 字元）。','Enter letters or digits, up to 58 characters.'],walletDirectoryEmpty:['沒有符合的已註冊項目。','No matching registered results.'],walletPoolSearchNote:['搜尋質押池代號或 Pool ID 前綴。這是已註冊池名錄，並非報酬保證。','Search ticker or pool ID prefix. Registration is not a reward guarantee.'],walletDrepSearchNote:['搜尋 DRep ID 前綴。名錄僅供查閱。','Search a DRep ID prefix. Directory is for reference only.'],walletPoolSearchPlaceholder:['Ticker 或 pool1…','Ticker or pool1…'],walletDrepSearchPlaceholder:['drep1…','drep1…'],walletSmartTitle:['Pay 智慧錢包','Pay Smart Wallet'],walletSmartUnavailable:['目前無法讀取，請稍後更新。','Unavailable. Refresh later.'],
  nativeTxCurrentIdentity:['錢包身分資料核對未完成，原登入保留。請先確認訂閱狀態。','Wallet identity verification did not complete. Sign-in retained; check subscription status.'],
  nativeTxCurrentCapability:['錢包交易權限核對未完成，原登入保留。請先確認訂閱狀態。','Wallet transaction capability verification did not complete. Sign-in retained; check subscription status.'],
  nativeTxCurrentHidden:['錢包視窗未保持前景，原登入保留。請先確認訂閱狀態。','Wallet window was not in the foreground. Sign-in retained; check subscription status.'],
  nativeTxCurrentAborted:['錢包確認已中斷，原登入保留。請先確認訂閱狀態。','Wallet verification was interrupted. Sign-in retained; check subscription status.'],
  nativeTxCurrentBinding:['錢包連線資料核對失敗，原登入保留。請先確認訂閱狀態。','Wallet connection verification failed. Sign-in retained; check subscription status.'],
  nativeTxDenied:['錢包服務未允許本次請求，原登入保留。請先查詢訂閱狀態，勿重送。','Wallet service denied this request. Sign-in retained; check subscription status before sending again.'],
  nativeTxService:['錢包服務暫時無法使用，原登入保留。請先查詢訂閱狀態，勿重送。','Wallet service is unavailable. Sign-in retained; check subscription status before sending again.'],
  nativeTxFinalizing:['上一筆交易已上鏈，正等待 6 個區塊最終確認（約 2 分鐘）後即可進行下一筆。','Previous transaction is on-chain; wait for 6-block finality (~2 min) before starting the next one.'],
  nativeTxTimeout:['錢包服務處理逾時，原登入保留。結果未確認，請先查詢訂閱狀態。','Wallet service timed out. Sign-in retained; check subscription status.'],
  nativeTxClock:['無法確認交易有效時間，原登入保留。請先查詢訂閱狀態，勿重送。','Could not verify transaction time. Sign-in retained; check subscription status before sending again.'],
  nativeTxChain:['鏈上資料暫時無法確認，原登入保留。請先查詢訂閱狀態，勿重送。','Chain data unavailable. Sign-in retained; check subscription status before sending again.'],
  nativeTxNotStarted:['尚未送出交易請求，原登入保留。','No transaction request was sent. Sign-in retained.'],
  nativeTxConnecting:['正在準備錢包確認…','Preparing wallet confirmation…'],
  nativeTxPreparing:['正在核對方案及鏈上資料，請保持錢包視窗開啟，等候交易確認。','Checking the plan and chain data. Keep the wallet window open for transaction review.'],nativeTxDisconnected:['交易視窗已中斷，原登入保留。交易結果未確認，請先查詢訂閱狀態，勿重送。','Transaction window disconnected. Your sign-in is retained. Outcome not confirmed; check subscription status before sending again.'],
  nativeSameTabReturning:['正在完成 Google 錢包登入…','Finishing Google wallet sign-in…'],nativeSameTabReturningCompact:['登入中…','Signing in…'],nativeSameTabFailed:['登入未完成，請使用原本的 Google 帳號及 Passkey 重試。','Sign-in did not finish. Retry with your original Google account and passkey.'],nativeSameTabExpired:['唯讀登入已到期，請重新登入。','Read-only session expired. Sign in again.'],nativeSameTabFailedTitle:['Google 登入尚未完成','Google sign-in incomplete'],nativeSameTabReadOnly:['此交易目前未開放。','This transaction is currently unavailable.'],nativeSameTabSwitch:['切換 Google 帳號','Switch Google account'],nativeSameTabLabel:['Dyad 錢包','Dyad Wallet'],nativeGoogleSignIn:['使用 Google 登入','Sign in with Google'],nativeGoogleComing:['正在確認 Google 登入服務…','Checking Google sign-in…'],nativeGoogleUnavailable:['Google 登入暫時無法使用。其他錢包不受影響。','Google sign-in is temporarily unavailable. Other wallets remain available.'],nativeReadBadge:['Google + Passkey','Google + Passkey'],nativeCip30Label:['CIP-30 錢包（支援交易）','CIP-30 wallets (transactions)'],nativeChooserNote:['使用 Google 與 Passkey 連接自己的 Dyad 錢包。僅限 Preprod。','Connect your own Dyad Wallet with Google and passkey. Preprod only.'],nativeTransactionNote:['交易可使用 CIP-30 或既有 UTXOS Google 錢包；不同地址為不同帳戶，資產不會自動移轉。','Use a CIP-30 wallet or your existing UTXOS Google wallet for transactions. Different addresses are separate accounts; assets are not moved.'],nativeReadTitle:['Dyad 錢包 · 已連線','Dyad Wallet · Connected'],nativeReadNote:['可查詢錢包與訂閱。交易依方案開放，須另行確認。','View your wallet and subscriptions. Available transactions require confirmation.'],nativeUseCip30:['連接交易錢包','Use transaction wallet'],nativeReconnect:['重新登入','Sign in again'],nativeLegacyChoice:['UTXOS Google 錢包','UTXOS Google wallet'],nativeLegacyName:['UTXOS · Google','UTXOS · Google'],nativeLegacyTx:['交易','Transactions'],nativeLegacyNote:['既有 UTXOS 帳戶；使用原本的登入流程，可能另開視窗。','Existing UTXOS account; the original sign-in flow may open a separate window.'],nativeLegacyLoading:['正在確認既有 UTXOS 錢包…','Checking existing UTXOS wallet…'],nativeLegacyUnavailable:['UTXOS 錢包目前無法使用，仍可連接 CIP-30 錢包。','UTXOS is currently unavailable. You can still use a CIP-30 wallet.'],
  payAutoRefund:['預計退款（不含手續費）','Refund (before network fee)'],payAutoDeposit:['預存總額','Total deposit'],
  payAutoLedger:['可退回的鏈上保留額','Refundable ledger reserve'],payAutoCollateral:['獨立抵押輸入（非費用）','Separate collateral input (not a fee)'],payAutoCollateralRisk:['交易失敗最高抵押損失','Maximum collateral at risk'],payAutoCollateralReturn:['抵押返還額','Collateral return'],
  payAutoRemaining:['未使用訂閱費','Unused subscription funds'],payBudgetNetwork:['可退手續費預算','Refundable fee budget'],payBudgetNetworkCap:['每次扣款最多 1 tADA','Up to 1 tADA per charge'],payAutoFeeRemaining:['剩餘手續費預算','Unused fee budget'],payAutoFeePaid:['已確認扣款手續費','Confirmed charge fees'],payAutoRefundable:['可退回總額（含保留額）','Total refundable (incl. reserve)'],payAutoWalletFee:['本次錢包交易費','Wallet transaction fee'],payAutoLegacy:['舊版授權 · 僅供退款','Legacy authorization · recovery only'],payAutoUnknownFees:['手續費資料尚未確認','Fee details not verified'],payAutoPeriodsLeft:['剩餘期數','Periods remaining'],payAutoPaidUntil:['已付資格至','Paid access until'],
  payAutoPending:['等待首期確認','Waiting for first confirmed payment'],payAutoDue:['等待定期扣款','Waiting for scheduled charge'],payAutoExhausted:['預存用完','Budget exhausted'],payAutoInactive:['會員尚未生效','Membership not active'],
  payAutoExpired:['授權到期','Authorization expired'],payAutoCancelled:['已取消授權','Authorization canceled'],payAutoDownload:['匯出退款復原收據','Export recovery receipt'],
  payAutoOpenPending:['已有自動續訂授權；請到我的訂閱管理。','An authorization exists. Manage it in My subscriptions.'],
  payAutoActiveManual:['已有生效的單次付款會員，請到期後再建立自動續訂。','A one-time membership is active. Start auto-renew after it expires.'],
  'pay-autopay-required':['Pay 已統一自動續訂，請重新開啟方案。','Pay now uses auto-renew. Reopen the plan to continue.'],
  'pay-mode-conflict':['這家商家已有有效或待確認的其他付款方式，請先處理現有訂閱。','This merchant has an active or pending payment in another mode. Manage that subscription first.'],
  'autopay-fee-budget':['交易費或抵押風險超出安全上限，目前不能簽署。','The fee or collateral exposure exceeds the safe limit. Signing is unavailable.'],
  payFundingLayoutTitle:['需要獨立的 5 tADA 抵押','Separate collateral needed (5 tADA)'],payFundingMinimum:['最低額（另加費用與找零）','Minimum before fees/change'],payFundingMinimumHelp:['存入額 + 5 tADA 抵押，非費用。','Deposit + 5 tADA collateral, not a fee.'],payFundingRetry:['重新試算','Retry review'],payFundingNoCharge:['試算未送出交易或扣費。','No transaction or fee was incurred.'],payFundingAddress:['你的 Preprod 收款地址','Your Preprod receiving address'],payFundingCopy:['複製地址','Copy address'],payFundingCopied:['已複製','Copied'],payFundingCopyManual:['請長按地址複製','Press and hold the address to copy'],payFundingSteps:['餘額足夠時，另轉 5 tADA 至自己的收款地址，保留另一筆足額純 tADA 付款。','Send 5 tADA to your own Preprod address separately; keep enough plain tADA for payment.'],payFundingGoogle:['若 Google 錢包無法轉帳，從另一個 Preprod 錢包轉入 tADA。','No send option in Google wallet? Send from another Preprod wallet.'],payFundingWait:['鏈上確認後重新試算。僅限 Preprod 測試 tADA。','Wait for confirmation, then retry. Preprod test tADA only.'],payFundingLowHelp:['補充純 tADA，並預留開啟費用與找零；總餘額可能包含其他資產。','Add plain tADA plus opening fee/change. Total balance may include other assets.'],payFundingPendingHelp:['剛拆分或轉入的資金可能尚未確認，請等候同步。','Recent funds may be unconfirmed or not yet synced.'], 'autopay-funding-shortfall':['可用純 tADA 不足以支付存入額及獨立抵押。','Confirmed plain tADA is below the deposit plus separate collateral.'],
  'autopay-collateral':['需要兩筆獨立的已確認 tADA 輸出，其中一筆至少 5 tADA 作抵押。','Two confirmed pure tADA outputs are required, one at least 5 tADA for collateral.'],
  'autopay-open-pending':['已有未完成的自動續訂授權。','An authorization is already pending.'],
  'autopay-state-changed':['鏈上狀態已更新，請重新預覽交易。','On-chain state has changed; review a fresh transaction.'],
  'autopay-not-spendable':['等待鏈上確認後才能退款。','Wait for confirmation before refunding.'],
  'autopay-enrollment-paused':['自動續訂暫停接受新授權。現有訂閱查詢與退款仍可使用。','New auto-renew authorizations are paused. Existing subscriptions and refunds remain available.'],
  'autopay-unavailable':['自動續訂狀態暫時無法確認，請稍後再試。','Auto-renew could not be verified. Try again later.'],
  payChooseMethod:['設定自動續訂','Set up auto-renew'],payMethodAuto:['自動續訂','Auto-renew'],payMethodManual:['單次付款','One-time payment'],
  payBudgetPeriods:['預存期數','Periods funded'],payBudgetHint:['自訂本次授權上限','Set your authorization limit'],
  payBudgetTotal:['訂閱費預算','Subscription budget'],payBudgetExplain:['商家收到完整訂閱費；每次扣款只從手續費預算扣除實際鏈上費用。未使用款項均可退回。開通交易費另計。','The merchant receives the full plan price. Each charge uses only its actual network fee from the fee budget. Unused funds are refundable. Opening fees are separate.'],
  payManualExplain:['單次簽名與付款；到期後需自行續訂。','Sign and pay once; renew manually when it expires.'],payMethodContinue:['確認並預覽交易','Review transaction'],
  payRate:['每期費用','Price per period'],payAutoReserve:['可退回的鏈上保留額','Refundable ledger reserve'],payAutoNext:['下次扣款','Next payment'],payAutoCancel:['取消自動續訂並退款','Cancel and refund'],
  payAutoReview:['確認自動續訂授權','Review auto-renew authorization'],payAutoCancelReview:['確認取消授權','Review cancellation'],
  payAutoOpenHelp:['只有已確認的扣款才會開通會員；商家收到完整訂閱費，未使用手續費與保留額可退回。','Membership starts after a confirmed charge. The merchant receives the full price; unused fees and the reserve are refundable.'],
  payAutoCancelHelp:['取消後退回未用訂閱費、未用手續費及保留額；已付款資格保留至到期。退款交易費由錢包另付。','Cancellation refunds unused subscription funds, unused fees and the reserve. Paid access lasts until expiry. The wallet pays the cancellation fee separately.'],payAutoCancelHelpLegacy:['取消確認後退回未用款項與保留額；已付款資格保留至到期。退款交易費另計。','Cancellation refunds unused funds and reserve. Paid access lasts until expiry. Network fees are separate.'],
  payAutoPrepared:['自動續訂授權','Auto-renew authorization'],payAutoCancelSuccess:['已取消自動續訂','Auto-renew canceled'],
  payAutoOpenSuccess:['自動續訂授權已確認','Auto-renew authorized'],payAutoOpenSuccessHelp:['已確認預存授權，付款資格以鏈上實際扣款為準。','Your funding authorization is confirmed. Access depends on the actual confirmed payment.'],
  payAutoCancelSuccessHelp:['已取消未來扣款，退款以鏈上交易為準。','Future charges are canceled; refund is recorded on-chain.'],

  portfolioOverview:['訂閱總覽','Subscription overview'],portfolioTotal:['總訂閱金額','Total subscription amount'],
  portfolioTotalNote:['當期 Pay 費用 ＋ Stake 本金（非總支出）','Current Pay fees + Stake principal (not total spending)'],
  portfolioCount:['訂閱數量','Subscriptions'],portfolioCountNote:['有效及待確認方案','Active and pending plans'],
  portfolioPay:['當期已付費用','Current paid fees'],portfolioStake:['質押本金','Stake principal'],portfolioYield:['收益部位','Yield positions'],
  yieldNotLive:['尚未開放 Yield 訂閱。','Yield subscriptions are not yet available.'],
  portfolioRetry:['重試登入驗證','Retry wallet verification'],portfolioConnecting:['正在確認錢包身份…','Verifying wallet identity…'],
  portfolioRetryHint:['登入驗證未完成。請重試，才能查看私人 Pay 訂閱。','Wallet verification did not complete. Retry to view private Pay memberships.'],
  nativeProofReady:['錢包已連接，確認身分','Wallet connected · verify identity'],
  nativeProofReadyNote:['只需確認一次唯讀會員訊息，不會花費 tADA。','Confirm one read-only membership message. No tADA will be spent.'],
  nativeProofChallenge:['正在準備身分驗證','Preparing identity verification'],
  nativeProofReview:['等待錢包確認','Waiting for wallet confirmation'],
  nativeProofReviewNote:['請切回原先開啟的 Dyad 錢包分頁，確認唯讀會員訊息；不要關閉分頁。','Switch back to the existing Dyad wallet tab and confirm the read-only membership message. Keep both tabs open.'],
  nativeProofFocus:['回到錢包確認','Return to wallet'],
  nativeProofFinishing:['正在驗證唯讀訊息','Verifying read-only message'],
  nativeProofTimeout:['驗證等候逾時，請重新連接','Verification timed out · reconnect'],
  nativeProofTimeoutNote:['使用原有 Passkey 重新連接即可，不需建立新錢包。','Reconnect with your existing passkey. Do not create a new wallet.'],
  nativeProofReconnect:['重新連接','Reconnect'],
  nativeProofClosed:['錢包連線已中斷','Wallet connection closed'],
  nativeSameTabReturning:['正在完成錢包登入…','Finishing wallet sign-in…'],nativeSameTabReturningCompact:['登入中…','Signing in…'],nativeSameTabFailed:['登入未完成，請用原本的 Google 帳號與 Passkey 重新連接。','Sign-in was not completed. Reconnect using your original Google account and passkey.'],nativeSameTabReadOnly:['此交易目前未開放。','This transaction is currently unavailable.'],nativeSameTabSwitch:['切換 Google 帳號','Switch Google account'],nativeSameTabLabel:['Dyad 錢包','Dyad Wallet'],
  payEventExpiry:['會員資格到期日','Membership expires'],payEventPending:['付款待確認','Payment pending'],payEventActive:['會員付款已確認','Membership payment confirmed'],

  payRevenueTitle:['Pay 已確認收款','Confirmed Pay receipts'],payRevenueNote:['累計鏈上確認的直接付款，不包含質押本金或手續費。','Cumulative confirmed direct payments, excluding stake principal and network fees.'],
  payRevenueMembers:['有效 Pay 會員','Active Pay members'],payRevenueMembersNote:['目前仍在已付費期間的會員。','Memberships within their paid access period.'],
  payRevenuePartial:['歷史資料僅涵蓋已保留及新增的確認收款。','Historical coverage includes retained and new confirmed receipts only.'],
  payVerify:['驗證錢包','Verify wallet'],payVerifyHint:['簽署一次訊息即可查看私人的 Pay 訂閱與收款，不花費 ADA。','Sign one message to view your private Pay memberships and receipts. No ADA is spent.'],
  payRevenueAuth:['驗證錢包後查看 Pay 的實收費用與有效會員。','Verify your wallet to view confirmed Pay receipts and active members.'],
  payStale:['需要重新驗證才可更新會員資訊。','Verify again to refresh membership information.'],
  modePayTitle:['按月付費','Pay membership'],modePayBody:['直接付款給商家，確認後享有 30 天會員資格。','Pay the merchant directly. Access lasts 30 days after confirmation.'],
  modeStakeTitle:['質押換會員','Stake membership'],modeStakeBody:['質押本金仍由你掌控，收益轉讓給商家。','Keep control of your principal and share staking rewards.'],
  modeYieldTitle:['收益換會員','Yield membership'],modeYieldBody:['規劃中，尚未開放。','In development, not available yet.'],
  modePayUnit:['每 30 天','Per 30 days'],modeStakeUnit:['質押本金','Stake principal'],modeYieldUnit:['即將推出','Coming later'],
  customStakeHelp:['新增方案並設定最低質押額，會員可自行提高本金。取消勾選即可停用，既有部位仍可退出。','Add plans and set minimum stakes. Members may stake more. Uncheck a plan to disable it. Existing positions can still exit.'],
  customPayHelp:['自訂各檔位每 30 天費用及福利，可分別啟用。每次付款需要簽名。','Set a price and perks for each 30-day membership. Each payment requires approval.'],
  stakeAmountLabel:['最低質押本金','Minimum stake'],payAmountLabel:['每期費用','Price per term'],
  amountInvalid:['請輸入 2 至 1,000,000 tADA，最多六位小數。','Enter 2 to 1,000,000 tADA, with up to six decimal places.'],
  stakeRequote:['更新預覽','Update preview'],
  stakeMinimum:['質押金額 · 最低 ','Stake amount · Minimum '],
  stakeAmountHelp:['增加本金不會升級方案。','Extra principal does not upgrade your offer.'],
  'invalid-principal':['請輸入 2–1,000,000 tADA，最多 6 位小數。','Enter 2–1,000,000 tADA with up to 6 decimals.'],
  'below-minimum':['金額低於方案門檻。','Amount below the offer minimum.'],
  addPlan:['＋ 新增方案','+ Add plan'],
  planName:['方案名稱','Plan name'],
  planEnabled:['啟用方案','Enable plan'],
  planDescription:['簡介（選填）','Description (optional)'],
  planRequired:['請填寫方案名稱。','Enter a plan name.'],
  planWallet:['此方案請使用支援 CIP-30 的外部錢包。','Use an external CIP-30 wallet for this plan.'],
  planSize:['方案資料過長，請縮短名稱或簡介。','Plan details are too long. Shorten names or descriptions.'],
  perksRequired:['請填寫已啟用檔位的會員福利。','Describe the perks for each enabled tier.'],
  unlistMode:['下架此類方案','Unlist this product'],
  'price-changed':['商家已調整金額。請重新開啟方案確認。','The merchant changed the price. Reopen the offer to review it.'],
  'pay-pending':['已有一筆付款正在確認，請先等待該筆交易。','A payment is already being verified. Wait for it before starting another.'],
  'pay-not-found':['此付款尚無可核對紀錄，請重新查詢付款狀態。','Payment record not found. Refresh payment status.'],
  payMemberships:['Pay 會員','Pay memberships'],payJoinHeading:['確認會員付款','Review membership payment'],
  payPrice:['商家實收會員費','Membership payment'],payReview:['這是直接付款，不是可退回的質押本金。交易確認達六個區塊後開通 30 天。','This is a direct payment, not refundable stake principal. Access opens for 30 days after six blocks of confirmation.'],
  paySuccess:['會員付款已確認','Membership payment confirmed'],paySuccessHelp:['付款已核對，請查看會員狀態及有效期限。','Your payment was verified. Check membership status and expiry.'],
  payExpires:['有效期限','Expires'],payRenew:['續訂 30 天','Renew for 30 days'],payExpired:['已到期','Expired'],payActive:['會員已生效','Active membership'],
  payPending:['等待付款確認','Awaiting payment confirmation'],payUnavailable:['付款服務尚未就緒，請稍後再試。','Payment service is not available yet. Try again later.'],
  payEmpty:['尚無開放 Pay 訂閱的商家。','No merchants offer Pay memberships yet.'],
  payNoMemberships:['尚無 Pay 訂閱。','No Pay memberships yet.'],
  allMembershipHelp:['在這裡查看直接付費或質押會員資格。','Track paid and stake memberships here.'],
  payApprovalPending:['需待 6 個區塊確認才會開通會員。','Membership opens after six blocks of confirmation.'],

  mobileCatalog:['商家','Shop'],mobileSubscriptions:['訂閱','Subs'],mobileTechnology:['Dyad','Dyad'],mobileMerchant:['商家端','Merchant'],mobileSettings:['設定','Settings'],
  stakeTotal:['目前訂閱本金','Subscription principal'],principalStillYours:['本金仍由你掌控 · Preprod','Still under your control · Preprod'],positionCount:['筆訂閱部位','positions'],
  eventsHeading:['近期狀態','Recent activity'],eventsCurrent:['鏈上查核','Chain status'],eventsNote:['列出目前訂閱的鏈上狀態；質押預估日期不代表收益入帳。','Current subscription chain status. Estimated stake dates do not imply payout.'],
  eventVerified:['已核對會員資格','Membership verified'],eventWaiting:['等待快照／鏈上核對','Awaiting snapshot / verification'],eventUnconfirmed:['交易待確認','Awaiting confirmation'],eventInactive:['目前未符合資格','Currently ineligible'],eventWindow:['預估本期收益計算截止','Estimated end of reward window'],eventEstimate:['預估','Estimate'],

  navCatalog:['商家總覽','Marketplace'],
  navTechnology:['Dyad','Dyad'],
  brandUniverse:['品牌設計','Brand design'],
  brandLogoAlt:['Dyad 雙半圓標誌','Dyad two-half logo'],
  brandTitleOne:['兩個半圓。','Two halves.'],
  brandTitleTwo:['一個完整的 Dyad。','One Dyad.'],
  brandIntro:['在獨立與連結之間，找出新的訂閱方式。','A new way to subscribe, built on independence and connection.'],
  brandSignature:['雙憑證 · 一個連結','Two credentials · One connection'],
  brandLab:['設計實驗室','Identity lab'],
  brandIdentity:['讓識別動起來','Identity in motion'],
  brandLabNote:['切換品牌配色，體驗兩半分離、重合與旋轉。','Explore our palette and bring the two halves into motion.'],
  brandPalette:['色彩','Palette'],brandPalettePrimary:['經典','Signature'],brandPaletteWallet:['錢包','Wallet'],brandPaletteInverse:['深綠','Forest'],
  brandMotion:['動態','Motion'],brandStill:['靜止','Still'],brandSplit:['拆分','Split'],brandRejoin:['重合','Rejoin'],brandSpin:['旋轉','Spin'],
  brandGeometry:['幾何的平衡','Geometry in balance'],
  brandGeometryBody:['相同的半圓比例，以中心為軸，形成一個完整圖形。','Two equal semicircles share a central axis, forming one complete mark.'],
  brandSeparation:['獨立，也能連結','Independent, yet connected'],
  brandRhythm:['有意義的動態','Motion with purpose'],
  brandRhythmBody:['拆分象徵權利可以分離；重合象徵彼此連結。旋轉則延續 Dyad 處理中的等待動畫。','Separation expresses distinct rights. Reunion expresses connection. Rotation continues Dyad’s waiting animation.'],
  brandTechnology:['探索 Dyad 的技術原理','Explore the technology behind Dyad'],

  navSettings:['設定','Settings'],
  menu:['選單','Menu'],
  settingLanguage:['顯示語言','Display language'],
  settingLanguageNote:['整個 Dyad 工作區使用相同的語言。','Language is shared throughout the Dyad workspace.'],
  settingNetwork:['目前網路','Network'],
  settingWallet:['錢包管理','Wallet management'],
  settingWalletNote:['同一個錢包可以同時是商家和會員。','One wallet can be both a merchant and a member.'],
  settingDyadWallet:['Dyad 錢包','Dyad Wallet'],
  settingDyadWalletNote:['管理通行密鑰、備份與錢包復原。','Manage passkeys, backups and wallet recovery.'],
  settingDyadWalletOpen:['錢包設定','Wallet settings'],
  manageWallet:['管理錢包','Manage wallet'],
  techIntro:['將付款權與質押權分離，讓會員用未來的質押獎勵換取服務。','Separate payment and staking credentials to access services with future staking rewards.'],
  techPrincipalTitle:['本金自主掌控','Keep control of principal'],
  techPrincipalBody:['ADA 的付款憑證仍然屬於會員。','The member retains the payment credential and control of their ADA.'],
  techStakeTitle:['質押權交給商家','Share staking rights'],
  techStakeBody:['雙憑證地址將質押權交給商家的質押憑證。','A dual-credential address directs staking rights to the merchant credential.'],
  techRewardTitle:['涓流收益','Streaming rewards'],
  techRewardBody:['鏈上訂閱確認即可取得資格；質押收益依 Cardano 快照及入帳週期發放。','Membership opens after verification; rewards follow Cardano snapshot and payout cycles.'],
  title:['V2 Preprod 商家目錄','V2 Preprod marketplace'],
  directory:['商家與會員檔位','Merchants and tiers'],
  creatorEntry:['商家入口','Merchant'],
  backDirectory:['返回商家目錄','Back to marketplace'],
  merchantManageTab:['方案管理','Manage plans'],
  merchantRevenueTab:['收益管理','Revenue'],
  revenueConnect:['連接已註冊的商家錢包，即可查看鏈上收益。','Connect a registered merchant wallet to view revenue.'],
  revenueEmpty:['此錢包尚未註冊商家。','This wallet is not registered as a merchant.'],
  revenueAvailable:['可提領質押獎勵','Available staking rewards'],
  revenueAccountNote:['整個質押帳戶，包含非 Dyad 收益；由錢包提領。','Full stake account, including non-Dyad rewards. Withdraw in your wallet.'],
  revenueActivation:['啟用費已入帳','Activation fees received'],
  revenueActivationNote:['V2 已核對的直接付款累計','Verified cumulative V2 direct payments'],
  revenueStake:['目前質押與會員','Current stake and members'],
  revenueActive:['已生效質押','Verified active stake'],revenuePending:['等待快照','Awaiting snapshot'],revenueUnknown:['待鏈上核對','Awaiting verification'],
  revenueApr:['質押池歷史年化','Pool historical APR'],
  revenueTiers:['各檔位會員','Members by tier'],
  revenueLifetime:['歷史確認訂閱（筆）','Confirmed joins (all time)'],
  revenueTierNote:['每個付款憑證只計一次，重複部位採最高檔位。','Unique payment credentials; duplicates use highest tier.'],
  revenueSettlement:['入帳與提領紀錄','Reward accounting'],
  revenueEarned:['帳戶累計獎勵','Account lifetime rewards'],
  revenueWithdrawn:['帳戶累計提領','Account lifetime withdrawals'],
  revenueSettlementNote:['以上為鏈上帳戶總額。Dyad 訂閱專屬獎勵需按歷史快照核對後月結，不與預估涓流相加。','On-chain account totals. Dyad-only reward attribution requires historical snapshot reconciliation; not added to streaming estimates.'],
  revenueMemberUnit:['位會員','members'],
  revenueUpdated:['更新','Updated'],
  revenueEstimateNote:['只估算目前仍持有且已核對生效的部位，本期非實際入帳。','Estimate for verified active positions still held; not a credited reward.'],
  merchantSettings:['商家錢包','Merchant wallet'],
  portalIntro:['商家只需選擇開放的檔位與各檔福利。','Choose which tiers to offer and describe their perks.'],
  managePlans:['會員方案設定','Membership plans'],
  planHelp:['公開後會顯示於商家目錄。','Published plans appear in the directory.'],
  merchantName:['商家名稱','Merchant name'],
  backHome:['返回首頁','Back to home'],
  registerMerchant:['簽名完成商家註冊','Sign to register merchant'],
  merchantRegistered:['商家已註冊','Merchant registered'],
  merchantUnregistered:['尚未註冊商家','Merchant not registered'],
  merchantNameInput:['註冊後名稱將綁定此錢包。','Your name will be bound to this wallet.'],
  merchantNameLocked:['名稱已鎖定。未來改名須支付 100 ADA。','Name locked. Future changes require a 100 ADA fee.'],
  nameRequired:['請先輸入商家名稱。','Enter a merchant name first.'],
  'merchant-unregistered':['請先在左側完成商家註冊。','Register your merchant on the left first.'],
  'already-registered':['此錢包已註冊。請載入既有商家設定。','This wallet is already registered. Load its merchant settings.'],
  'merchant-name-locked':['商家名稱已鎖定，不能免費更改。','The merchant name is locked; free renaming is not allowed.'],
  publishSuccess:['方案已公開上架','Plans published'],
  publishSuccessHelp:['會員現在可在商家目錄找到你的方案。','Members can now find your plans in the marketplace.'],
  registerSuccess:['商家註冊成功','Merchant registered'],
  registerSuccessHelp:['名稱已綁定錢包，接下來可選擇你要公開的會員檔位。','Your name is bound to your wallet. Choose which membership tiers to publish next.'],
  unlistSuccess:['方案已下架','Plans unlisted'],
  unlistSuccessHelp:['商家名稱及其他訂閱方式仍保留，既有訂閱可繼續查詢。','Your merchant name and other products remain. Existing subscriptions can still be checked.'],
  stakeHelp:['上架前須在 Preprod 註冊並委託。若過去的委託使用其他付款憑證，可從目前錢包重新委託以核對歸屬。','Register and delegate on Preprod before listing. If your old delegation used another payment credential, delegate again from this account to verify ownership.'],
  stakeSetup:['註冊並委託','Register and delegate'],
  delegate:['委託或重新驗證','Delegate or verify again'],
  reloadMerchant:['請先按「載入商家設定」取得最新版本，再編輯 Stake 方案。','Load merchant settings to get the latest revision before editing Stake plans.'],
  loadProfile:['載入商家設定','Load merchant settings'],
  publish:['簽名並公開上架','Sign and publish publicly'],
  unlist:['簽名並下架','Sign and unlist'],
  listed:['已上架。','Listing is public.'],
  unlisted:['已下架。既有會員仍可查詢或退出。','Unlisted. Existing members can still check their status or exit.'],
  noProfile:['此錢包尚無 V2 商家設定。','This wallet has no V2 merchant profile.'],
  perks:['福利簡介','Perks'],
  mainnetRule:['主網規格（尚未開放）','Mainnet specification (unavailable)'],
  join:['選擇訂閱','Choose tier'],
  statusLabel:['狀態','Status'], merchantLabel:['商家','Merchant'],
  activationFee:['一次性啟用費','One-time activation fee'],
  activationSetting:['收取一次性啟用費','Charge one-time activation fee'],
  activationHelpIcon:['?','?'],
  activationHelp:['補償質押生效前的服務，依質押池歷史年化估算；低於鏈上最低付款額則免收。會員立即解鎖，本金不扣款。','Covers service before stake becomes active, estimated from pool historical APR. Waived below the on-chain minimum. Access starts immediately; principal is unchanged.'],
  activationWaived:['免收（低於鏈上最低額）','Waived (below on-chain minimum)'],
  activationOff:['免收','No activation fee'],
  activationPaidHint:['啟用費直接支付商家，不退還；本金仍由你控制。','Activation fee goes directly to the merchant and is non-refundable; you control your principal.'],
  activeWaitingReward:['訂閱中 · 等待質押生效','Active · staking pending'],
  'activation-unavailable':['暫時無法取得可靠的啟用費試算，請稍後再試。','Activation fee estimate is unavailable. Try again shortly.'],
  'epoch-transition':['質押週期即將切換，請稍後重新預覽。','An epoch is changing. Prepare a fresh quote shortly.'],
  pendingSnapshot:['等待質押快照生效','Awaiting stake snapshot'],
  pendingConfirmation:['交易尚在鏈上確認','Awaiting transaction confirmation'],
  pendingEvidence:['等待鏈上質押資料核對','Awaiting on-chain stake verification'],
  notAvailable:['檔位已停止提供或不符合資格','Tier unavailable or not eligible'],
  updateFailed:['暫時無法取得最新鏈上狀態，會自動重試。','Latest on-chain status unavailable; retrying automatically.'],
  autoUpdate:['狀態會自動更新','Status updates automatically'],
  longWait:['鏈上資料查詢與確認可能需要一些時間，請耐心等候。','On-chain updates can take a little while. Please wait.'],
  backgroundWait:['背景繼續查詢','Continue in background'],
  subscriptionSuccess:['訂閱交易成功','Subscription confirmed'],
  subscriptionSuccessHelp:['質押權已轉移；鏈上確認後即可取得會員權益，收益較晚入帳。','Staking rights transferred. Member access opens after chain confirmation; rewards arrive later.'],
  accessSuccess:['會員資格已生效','Membership is active'],
  accessSuccessHelp:['已核對有效鏈上會員部位，可使用此檔位的會員權益。','Your active on-chain membership is verified. Your tier benefits are available.'],
  dismiss:['完成','Done'],
  selectedTier:['選擇的檔位','Selected tier'],
  shopUnknown:['未選擇商家','Select a merchant'],
  noPosition:['目前沒有會員部位','No membership position'],
  receiptWaiting:['等待交易收錄','Waiting for transaction confirmation'],
  islandWaiting:['背景處理中','Working in background'],
  islandChecking:['正在自動更新狀態','Updating automatically'],
  islandFinished:['背景處理已結束','Background task finished'],
  islandFinishedHelp:['可查看最新狀態。','Check the latest status.'],
  islandError:['請查看更新狀態','Check update status'],
  islandErrorHelp:['可稍後重試，請勿重複送出交易。','Try again when ready. Do not resubmit a pending transaction.'],
  islandExpand:['開啟等待狀態','Show progress'],
  islandExpired:['交易已逾期','Transaction expired'],
  islandExpiredHelp:['未確認收錄，可重新預覽交易。','Not confirmed; prepare a new preview.'],
  recheck:['重新查詢','Check again'],
  verifyAccess:['簽署訊息驗證會員資格','Sign message to verify access'],
  rewardHeading:['預估涓流費用','Estimated streaming fee'],
  rewardRate:['質押池歷史年化','Pool historical APR'],
  rewardRateUnavailable:['暫無可靠的質押池收益資料','Pool yield data unavailable'],
  rewardBasis:['依已結算 Epoch 的實際委託獎勵估算；每期重計，非實際入帳。','Based on finalized epoch delegation rewards. Resets each epoch; not actual rewards.'],
  rewardInfo:['了解涓流費用','About streaming fees'],
  rewardWaiting:['質押尚未核對生效，暫不累計','Accrual starts after the stake snapshot is verified'],
  rewardDaily:['生效後每日試算','Estimated daily yield once active'],
  rewardUnavailable:['暫時無法估算本期收益','Current epoch estimate unavailable'],
  rewardStale:['等待更新鏈上狀態，暫停計數','Waiting for chain refresh · counter paused'],
  rewardActive:['依本期經核對的質押部位估算','Estimated from verified active stake for this epoch'],
  positionHeading:['訂閱','Subscriptions'],
  'already-subscribed':['你已訂閱此商家。若要變更檔位，請先退出現有訂閱。','You already subscribe to this merchant. Exit the current membership before changing tiers.'],
  'join-pending':['此商家已有待確認的訂閱交易，請稍候。','A subscription transaction is still pending for this merchant. Please wait.'],
  subscribed:['已訂閱','Subscribed'],
  noMemberships:['目前沒有訂閱部位。','You have no subscription positions.'],
  membershipCount:['個商家','merchants'],
  positionHelp:['本金仍由你掌控。訂閱交易確認即生效，質押獎勵待快照後入帳。','You control the principal. Access starts after confirmation; staking rewards arrive later.'],
  recoverPosition:['使用加入交易找回退出入口','Recover an exit from a join transaction'],
  outpointLabel:['加入交易雜湊與輸出編號（hash#index）','Join transaction and output (hash#index)'],
  exit:['準備退出交易','Prepare exit'],
  checking:['正在查詢 Preprod…','Checking Preprod…'],
  pending:['等待 Cardano 質押快照或索引確認。','Waiting for the Cardano stake snapshot or index confirmation.'],
  eligible:['已核對有效會員檔位','Verified eligible tier'],
  inactive:['目前沒有符合門檻的有效部位。','No qualifying position is active.'],
  selectShop:['選擇商家與檔位後即可查詢。','Select a merchant tier to check your position.'],
  emptyDirectory:['目前沒有已公開的 V2 商家。','No V2 merchants are publicly listed yet.'],
  directoryError:['V2 目前無法核對公開目錄。稍後再試。','The V2 directory is unavailable. Check again later.'],
  reviewHeading:['確認交易','Review transaction'],
  joinHeading:['確認訂閱','Review subscription'],
  exitHeading:['確認退出訂閱','Review exit'],
  stakeHeading:['確認質押註冊','Review delegation'],
  technicalDetails:['查看鏈上交易詳情','On-chain transaction details'],
  nativeStpJoinPreview:['訂閱預覽','Subscription preview'],
  nativeStpExitPreview:['退出預覽','Exit preview'],
  nativeStpFeeEstimate:['預估交易手續費','Estimated network fee'],
  nativeStpTotalEstimate:['預估交易總額（含本金）','Estimated total (including principal)'],
  nativeStpRefundEstimate:['預估返還','Estimated return'],
  nativeStpEstimateLoading:['正在依目前鏈上資料試算費用…','Calculating fees from current chain data…'],
  nativeStpEstimateFailed:['暫時無法取得可靠的費用試算，請重新試算。','A verified fee estimate is unavailable. Please try again.'],
  nativeStpEstimateExpired:['費用試算已過期，請重新試算。','The fee estimate has expired. Review a fresh estimate.'],
  nativeStpEstimateRetry:['重新試算','Recalculate'],
  nativeStpEstimateRequired:['先完成費用試算','Review the fee estimate first'],
  nativeStpPreviewHelp:['金額依目前鏈上資料試算，尚未簽名或送出。滑動開啟 Dyad 錢包，必要時使用 Passkey 解鎖；請核對錢包重新計算的實際交易與費用，再確認送出。','Amounts are estimated from current chain data; nothing has been signed or submitted. Slide to open Dyad Wallet and unlock with a passkey if needed. Review the actual transaction and recalculated fees before approving submission.'],
  slideSign:['滑動以開啟錢包簽名','Slide to open wallet'],
  slideHint:['滑到底端後放開，或聚焦後按 Enter 開啟錢包。','Release at the end, or press Enter when focused.'],
  walletSignPending:['等待錢包確認','Waiting for wallet confirmation'],
  exitPrincipal:['退出部位','Position to exit'],
  joinReview:['本金由你掌控。符合啟用條件並確認入鏈後可使用會員服務，否則須等待質押快照驗證。','You retain control of principal. Access opens after confirmation if activation conditions are met; otherwise it waits for a verified stake snapshot.'],
  exitReview:['從這筆雙憑證部位取回測試 ADA，扣除該筆交易費用。','Return test ADA from this dual-credential position, less the transaction fee.'],
  setupReview:['向 Preprod 註冊或委託這個商家的質押憑證。請先核對錢包顯示的憑證、質押池和費用。','Register or delegate this merchant stake credential on Preprod. Check the credential, pool and fee in your wallet.'],
  fee:['交易手續費','Transaction fee'],
  principal:['會員部位','Membership principal'],
  sign:['開啟錢包簽名','Open wallet to sign'],
  cancel:['返回','Back'],
  receiptArchive:['交易紀錄','Transaction records'],
  receiptArchiveNote:['此瀏覽器中目前錢包最近 1,000 筆 Dyad V2 紀錄，可匯出備份。','Export up to 1,000 recent Dyad V2 records saved in this browser for the connected wallet.'],
  receiptArchiveEmpty:['尚無本機交易紀錄。','No locally saved transaction records yet.'],
  receiptArchiveCount:['筆紀錄','records'],
  exportReceipts:['匯出 JSON','Export JSON'],
  exportFailed:['目前無法匯出交易紀錄，請稍後重試。','Unable to export transaction records. Try again.'],
  exitSuccess:['退出訂閱成功','Membership ended'],
  exitSuccessHelp:['鏈上交易已確認，會員資格將更新。','The transaction is confirmed and membership status will update.'],
  stakeSuccess:['質押設定已確認','Stake setup confirmed'],
  stakeSuccessHelp:['委託交易已收錄，可繼續商家設定。','The transaction is included. Continue your merchant setup.'],
  receiptHeading:['測試網交易收據','Testnet receipt'],
  receiptLink:['查看鏈上交易','View transaction'],
  awaiting:['正在等待鏈上確認，請勿重複送出。','Awaiting on-chain confirmation. Do not resubmit.'],
  included:['Preprod 已收錄交易。','Transaction included on Preprod.'],
  receiptExpired:['交易已過期且查無收錄，可重新預覽。','The transaction expired without confirmation. You can start a new preview.'],
  legacy:['原有限期會員與退出入口（V1）','Original fixed-term memberships and exit (V1)'],
  connect:['連接錢包','Connect wallet'], reconnect:['重新連接','Reconnect'],
  noWallet:['請先連接 Preprod 錢包。','Connect a Preprod wallet first.'],
  connecting:['等待錢包授權','Waiting for wallet approval'], connected:['錢包已連接','Wallet connected'],
  denied:['已拒絕或取消錢包授權。','Wallet access was declined or cancelled.'],
  changed:['錢包帳戶已變更，請重新連接。','The wallet account changed. Reconnect to continue.'],
  wrong:['請切換到 Cardano Preprod。','Switch to Cardano Preprod.'],
  missing:['找不到可用的擴充錢包。','No supported wallet extension found.'],
  error:['錢包或 Preprod 暫時無法完成查詢。','The wallet or Preprod could not complete the request.'],
  googleFailed:['Google 錢包未能連線。','Google wallet could not connect.'],nativeChainUnavailable:['Passkey 已驗證，但 Cardano Preprod 鏈上資料暫時無法讀取。請稍後重新連線，不必重新建立錢包或 Passkey。','Passkey verified, but Cardano Preprod data is temporarily unavailable. Reconnect later; do not recreate the wallet or passkey.'],
  googlePrimary:["登入 Google","Continue with Google"],googleSecondary:["其他 Cardano 錢包","Other Cardano wallets"],google:['使用 Google 錢包','Use Google wallet'], googleName:['Google 錢包','Google wallet'],
  googleComing:['正在查詢 Google 錢包。','Checking Google wallet.'],
  googleUnavailable:['這個網址尚無 Google 錢包設定。','Google wallet is not configured for this origin.'],
  installed:['已安裝','Installed'], switchWallet:['切換錢包','Switch wallet'], disconnect:['中斷連線','Disconnect'],
  closeWallet:['關閉錢包選單','Close wallet menu'], walletBalance:['一般錢包餘額','Wallet balance'], walletAddress:['錢包地址','Wallet address'],
  balanceUnavailable:['餘額暫無法查詢','Balance unavailable'], copyAddress:['複製','Copy'],
  copied:['已複製地址','Address copied'], copyFailed:['無法複製地址','Could not copy address'],
  walletNetworkHelp:['僅接受 Cardano Preprod 測試錢包。','Cardano Preprod test wallets only.'],
  member:['會員','Member'], creator:['商家','Merchant'], unknown:['未能核對','Unverified'],
  delegated:['已註冊並委託','Registered and delegated'],
  registered:['已註冊，尚未委託','Registered, not delegated'],
  unregistered:['尚未註冊質押憑證','Stake credential not registered'],
  retry:['重新整理目錄','Refresh directory'],
  connectCompact:['連接','Connect'],reconnectCompact:['重連','Reconnect'],
  pullRefresh:['下拉更新','Pull to refresh'],pullRelease:['放開更新','Release to refresh'],pullRefreshing:['更新中…','Refreshing…'],
  'same-role':['不能訂閱自己的商家。請切換到另一個帳戶。','Switch to a separate account to subscribe.'],
  'stake-registration':['商家須先完成質押註冊與委託。','The merchant needs confirmed registration and delegation.'],
  'merchant-proof':['目前付款憑證沒有可核對的委託收據。請重新委託並等鏈上確認。','A delegation receipt for this payment credential is missing. Delegate again and wait for confirmation.'],
  'stake-query-unavailable':['Preprod 委託查詢暫時無法取得資料，已保留你的商家設定；請稍後再簽名上架。','Preprod stake lookup is temporarily unavailable. Your merchant is still registered; try publishing again shortly.'],
  'preprod-unavailable':['Preprod 鏈上查詢暫時無法完成；請稍後再試。','Preprod chain lookup is temporarily unavailable. Try again shortly.'],
  'directory-unavailable':['商家目錄儲存暫時無法讀寫。已註冊名稱不需重做。','Merchant directory storage is temporarily unavailable. No need to register again.'],
  'proof':['錢包訊息簽名驗證失敗或授權已逾期。請確認目前是註冊商家的同一錢包後重試。','Message signature verification failed or authorization expired. Use the registered wallet and try again.'],
  'expired':['簽名授權已逾期，請重新簽名。','The signature authorization expired. Please sign again.'],
  'used':['這次授權已使用，請先確認公開目錄是否已更新。','Authorization has already been used. Check whether the directory was updated.'],
  'busy':['商家目錄寫入版本衝突，已自動重試。請稍後再試。','Directory version conflict. Automatic retries were attempted. Try again shortly.'],
  'directory-rate-limit':['短時間內操作過多，請等候一分鐘再試。','Too many recent directory changes. Wait a minute and try again.'],
  'directory-full':['商家目錄暫時已達容量上限。','The merchant directory is at capacity.'],
  'origin':['請從 Dyad 的公開 Preprod 網址操作。','Use Dyad’s public Preprod URL.'],
  'sign-cancelled':['錢包簽名已取消，沒有上架。','Wallet signature was cancelled. Nothing was published.'],
  'sign-failed':['錢包無法產生訊息簽名。請確認錢包帳戶未切換後重試。','The wallet could not sign the message. Confirm the account has not changed and retry.'],
  'request-timeout':['連線逾時，請先確認公開目錄是否已更新，再重試。','The connection timed out. Check the directory before trying again.'],
  'merchant-wallet':['這個質押憑證已屬於另一個已驗證的商家付款錢包。','This stake credential belongs to another verified merchant payment wallet.'],
  'no-funds':['可用的已確認純 tADA 不足。自動續訂請保留獨立 5 tADA 抵押輸出，並另外預留存入金額以外的找零及暫估手續費空間；暫估額不是實際收費。報價失敗尚未扣費。','Not enough confirmed plain tADA. For auto-renew, keep a separate 5 tADA collateral output and extra spendable tADA beyond the deposit for change and provisional network fees. The provisional buffer is not a charge; a failed quote does not charge you.'],
  'unverified-wallet':['錢包與鏈上輸出還未同步。請等入帳後再試。','The wallet and chain are not in sync. Retry after the input confirms.'],
  'wallet-address':['請使用具有付款與質押憑證的 Preprod 帳戶。','Use a Preprod account with both payment and stake credentials.'],
  'bad-request':['請核對商家名稱、福利簡介或輸入資料後再試。','Check the merchant name, perks or other inputs.'],
  'perks-too-long':['福利文字太長，請縮短後再簽名。','Shorten the perk descriptions before signing.'],
  'not-listed':['這個商家或檔位已停止上架。','This merchant or tier is no longer listed.'],
  'exit-output':['這筆輸出不屬於此錢包的 V2 會員。請核對交易雜湊、輸出編號與帳戶。','This output is not a V2 position for this wallet. Check the hash, output index and account.'],
  'no-stake':['這筆會員輸出已不在未花用清單。','This membership output is no longer unspent.'],
  'subscription-declined':['已取消簽名，交易未送出。','Signing cancelled. No transaction was submitted.'],
  'preview-expired':['交易預覽已過期。請重新預覽。','The preview expired. Prepare a new one.'],
  'witness-incomplete':['錢包未簽署所需付款憑證。請確認錢包能簽署該會員輸出。','The required payment witness is missing. Check that the wallet can sign for this membership output.']
};

const API='/api/v2/evergreen',AUTO='/api/v2/autopay';
const merchantDirectory='/api/protocol/v1/merchants';
let registryRows,registryRequest=0;
async function refreshRegistry(){
  const request=++registryRequest;
  let entries;
  try{({entries}=await readRegistry(location.origin));}catch{entries=null;}
  if(request!==registryRequest)return;
  registryRows=entries;
  renderRegistry(false);
  renderRegistry(true);
}
const registryText=(zh,en)=>language?en:zh;
const registryKey=address=>'registry:preprod:'+address;
let registryPolling=false;
function registryHistory(address){
  try{
    const rows=JSON.parse(localStorage.getItem(registryKey(address))||'[]');
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.txHash==='string').slice(0,20):[];
  }catch{return [];}
}
function registryStatus(text){
  for(const id of ['registry-management-status','registry-list-status','reward-status'])$(id).textContent=text;
}
function registryInput(parent,title,value=''){
  const label=make('label',title),input=make('input');
  input.value=value;label.append(input);parent.append(label);return input;
}
function localRegistryButton(parent,text,task){
  const b=make('button',text);b.type='button';b.onclick=task;parent.append(b);
}
function registryButton(parent,text,task){
  const b=make('button',text);b.type='button';
  b.onclick=async()=>{
    if(busy||receiptState==='awaiting'||quote)return;
    if(!session.current||nativeIdentity()){walletUi.transactionChooser();return;}
    if(registryHistory(session.current.address).some(r=>r.status==='awaiting'))return watchRegistry();
    b.disabled=true;
    try{await task();}catch(e){registryStatus(e.message);}finally{b.disabled=false;}
  };
  parent.append(b);return b;
}
function registryEditor(box,entry){
  const tr=registryText,form=make('details'),rows=make('div');
  form.className='registry-form';
  form.append(make('summary',entry?tr('修改並啟用','Edit and activate'):tr('新增鏈上商家','Register on-chain')));
  const name=registryInput(form,tr('公開商家名稱','Public merchant name'),entry?.metadata.name);
  form.append(rows);
  function add(o){
    if(rows.children.length>=24)return;
    const line=make('fieldset'),label=entry?.metadata.offers?.find(x=>x.offerId===o?.offerId);
    line.dataset.offer=o?.offerId||newStakeOfferId();
    line.append(make('legend',line.dataset.offer));
    registryInput(line,tr('方案名稱','Plan'),label?.name);
    registryInput(line,tr('簡介（選填）','Description (optional)'),label?.description);
    registryInput(line,tr('最低 tADA','Minimum tADA'),o?amountInput(o.minimumLovelace):'');
    const on=registryInput(line,tr('啟用','Enabled'));
    on.type='checkbox';on.checked=o?.enabled??true;
    if(!o)localRegistryButton(line,tr('移除','Remove'),()=>line.remove());
    rows.append(line);
  }
  if(entry)entry.state.offers.forEach(add);else add();
  localRegistryButton(form,tr('新增方案','Add plan'),()=>add());
  form.append(make('p',tr('短名稱資料可能永久公開上鏈。較長內容請保存下方 JSON，鏈上只記錄雜湊。停用後鎖定額仍保留。','Short metadata may be permanently public. Save longer JSON locally. Only its hash is recorded. The deposit stays locked after deactivation.')));
  const copy=make('textarea');copy.readOnly=true;copy.hidden=true;form.append(copy);
  registryButton(form,tr('預覽交易','Preview transaction'),async()=>{
    const plans=Array.from(rows.children,line=>{
      const [title,description,min,on]=line.querySelectorAll('input');
      const minimumLovelace=amountToLovelace(min.value);
      if(!minimumLovelace||!title.value.trim())throw Error(tr('請填寫方案名稱與最低金額','Enter a plan name and minimum'));
      return {offerId:line.dataset.offer,name:title.value.trim(),description:description.value.trim(),minimumLovelace,enabled:on.checked};
    });
    const menu=await registryMenu(name.value.trim(),plans);
    copy.hidden=false;copy.value=menu.manifest;
    await previewRegistry({action:entry?'update':'register',...(entry?registryRef(entry):{}),...menu});
  });
  box.append(form);
}
async function previewRegistry(intent){
  await run(async active=>{
    try{
      const wallet=await session.snapshot({identityOnly:['exit','reward-exit'].includes(intent.action)});
      const q=await quoteRegistry(wallet,intent,location.origin);
      if(!await recheck(active))return;
      quote={action:'registry',registryQuote:q,txHash:q.txHash,feeLovelace:q.feeLovelace,principalLovelace:q.principalLovelace,
        hybridAddress:[q.registryId||q.registry.registryId,q.poolId,q.reward?.account,q.reward?.joinHash,intent.manifestHash||q.registry?.metadataHash||intent.metadataHash,
          intent.manifest,intent.offers?.map(o=>o.offerId+' ≥ '+tAda(o.minimumLovelace)+(o.enabled?'':' (off)')).join(' · ')].filter(Boolean).join(' · ')};
      registryStatus('');
    }catch(e){registryStatus(e.message==='accumulate-rewards'?registryText('收益不足最低輸出，請等待累積','Below minimum output. Wait for rewards to accumulate.'):e.message);}
  });
}
function registryReview(q){
  const tr=registryText;
  $('review-heading').textContent='Registry · '+q.action;
  $('review-context-row').hidden=true;
  $('review-principal-label').textContent=q.depositLovelace?tr('鎖定總額','Locked total'):t('principal');
  if(q.reward){
    const risk=tr(' · 抵押風險 ',' · Collateral at risk ')+tAda(q.collateralAtRiskLovelace);
    $('review-description').textContent=q.action==='reward-close'?
      tr('不可逆，整個方案的未結與未來收益歸會員。無法退押金。','Irreversible for this offer. All unsettled and future rewards go to members. No deposit refund.')+risk:
      q.action==='reward-withdraw'?(q.reward.terminal?tr('會員 ','Member '):tr('商家 ','Merchant '))+tAda(q.payoutLovelace)+tr(' · 測試金庫 ',' · Test vault ')+tAda(q.protocolLovelace)+risk:
      q.position.txHash+'#0 · '+tr('返還本金（扣費後），不退押金 ','Net principal, no deposit refund ')+tAda(String(BigInt(q.principalLovelace)-BigInt(q.feeLovelace)));
    return;
  }
  $('review-description').textContent=q.depositLovelace?
    'Min ADA '+tAda(q.minLovelace)+' · '+tr('抵押品 ','Collateral ')+tAda(q.collateralInputLovelace)+' · '+tr('失敗風險 ','At risk ')+tAda(q.collateralAtRiskLovelace)+
    (q.action==='register'?tr(' · 需付款與質押雙簽',' · Payment and stake signatures required'):'')+
    tr(' · 停用不退還鎖定額',' · Deposit stays locked after deactivation'):
    q.action==='join'?q.offerId+' · ≥ '+tAda(q.minimumLovelace)+' · r'+q.registry.revision:
    q.position.txHash+'#'+q.position.outputIndex+' · '+tr('返還 ','Refund ')+tAda(String(BigInt(q.principalLovelace)-BigInt(q.feeLovelace)));
}
async function signRegistry(q){
  return run(async active=>{
    try{
      if(nativeIdentity()||q.request.wallet.changeAddress!==active.address)throw Error('wallet-changed');
      const witness=await session.sign(q.unsignedCbor,{identityOnly:true});
      if(!await recheck(active))return;
      const result=await assembleRegistry(q,witness);
      if(!await recheck(active))return;
      const history=registryHistory(active.address);
      if(history.some(r=>r.txHash===q.txHash||r.status==='awaiting'))throw Error('already-pending');
      history.unshift({txHash:q.txHash,action:q.action,registryId:q.registryId||q.registry.registryId,
        position:q.position,expectedRevision:q.state?.revision,expiresAtSlot:q.expiresAtSlot,status:'awaiting'});
      localStorage.setItem(registryKey(active.address),JSON.stringify(history.slice(0,20)));
      quote=null;render();
      try{void Promise.resolve(active.api.submitTx(result.signedCbor)).catch(()=>{});}catch{}
      void watchRegistry();
    }catch(e){
      quote=null;
      registryStatus(e.message==='witness-incomplete'?registryText('錢包缺少必要簽章，註冊需要付款及質押簽章','Missing wallet witnesses. Registration requires payment and stake signatures.'):e.message||'sign-cancelled');
    }
  });
}
async function watchRegistry(){
  const active=session.current;
  if(!active||registryPolling||nativeIdentity())return;
  const history=registryHistory(active.address),r=history.find(x=>x.status==='awaiting');
  if(!r)return;
  registryPolling=true;
  registryStatus(r.txHash+' · '+t('receiptWaiting'));
  try{
    const result=await (r.action?.startsWith('reward-')?rewardReceipt:subscriptionReceipt)(r,location.origin);
    if(session.current!==active||result.status==='awaiting-index')return;
    if(result.status==='included'&&!r.position){
      const {entry}=await readRegistry(location.origin,r.registryId);
      if(entry.txHash!==r.txHash&&!(Number.isSafeInteger(r.expectedRevision)&&entry.state.revision>r.expectedRevision))throw Error('registry-confirmation-pending');
    }
    r.status=result.status;
    localStorage.setItem(registryKey(active.address),JSON.stringify(history.slice(0,20)));
    if(r.action?.startsWith('reward-')){
      $('member-rewards').registryKey=null;
      $('registry-management').registryKey=null;
      renderPosition();
    }
    registryStatus(r.txHash+' · '+r.status);
    await refreshRegistry();
  }catch{registryStatus(r.txHash+' · '+registryText('等待鏈上核對，請勿重送','Verification pending. Do not resubmit.'));}
  finally{registryPolling=false;}
}
function registryRecovery(box){
  const tr=registryText,details=make('details');
  details.append(make('summary',tr('鏈上部位與退出','Registry positions and exit')));
  const unit=registryInput(details,'Registry ID'),point=registryInput(details,'Tx hash # index');
  registryButton(details,tr('預覽退出','Preview exit'),()=>{
    const match=/^([a-f0-9]{64})#([0-9]{1,5})$/.exec(point.value.trim());
    if(!match)throw Error('invalid-outpoint');
    return previewRegistry({action:'exit',registryId:unit.value.trim(),txHash:match[1],outputIndex:Number(match[2])});
  });
  for(const r of registryHistory(session.current?.address)){
    const ref=r.position&&r.position.txHash+'#'+r.position.outputIndex;
    details.append(make('p',r.action+' · '+r.status+' · '+r.txHash));
    if(r.action==='join'&&r.status==='included')localRegistryButton(details,ref,()=>{unit.value=r.registryId;point.value=ref;});
  }
  box.append(details);
}

function rewardPanel(box,manage){
  const tr=registryText,section=make('details'),result=make('div');
  section.className='reward-rights';
  section.append(make('summary',tr('收益權 · 查詢與結算','Reward rights · inspect and settle')));
  const registry=registryInput(section,'Registry ID'),join=registryInput(section,tr('加入交易雜湊','Enrollment transaction hash'));
  const clear=()=>result.replaceChildren();
  registry.oninput=join.oninput=clear;
  localRegistryButton(section,tr('查詢收益','Check rewards'),async()=>{
    const unit=registry.value.trim(),hash=join.value.trim();
    result.replaceChildren(make('p',tr('查詢中…','Checking…')));
    try{
      const e=await readRewards(unit,hash,location.origin);
      if(registry.value.trim()!==unit||join.value.trim()!==hash)return;
      const available=e.availableLovelace;
      result.replaceChildren(make('p',(e.terminal?tr('永久終止','Terminal'):tr('未終止','Open'))+' · '+e.stakeStatus+
        ' · Epoch '+(e.snapshotEpoch??'—')+' · '+tr('可提領 ','Available ')+(available===null?tr('未知','Unknown'):tAda(available))),
        make('p',e.account),make('p',e.poolId),make('p',tr('收據 ','Receipt ')+e.receipt.txHash+'#'+e.receipt.outputIndex));
      const id=walletIdentity(session.current?.address);
      const owner=id?.payment===e.member&&id.stake===e.baseStake;
      const preview=(label,action)=>registryButton(result,label,()=>previewRegistry(rewardIntent(action,e)));
      if(manage?!e.terminal&&id?.payment===e.admin:e.terminal&&owner){
        if(available!==null&&BigInt(available)>0n)preview(tr('預覽收益結算','Preview withdrawal'),'reward-withdraw');
        if(manage)preview(tr('預覽永久終止方案','Preview permanent closure'),'reward-close');
      }
      if(!manage&&owner&&!e.position.spent)preview(tr('預覽退出 ','Preview exit ')+tAda(e.position.principalLovelace),'reward-exit');
    }catch{result.replaceChildren(make('p',tr('無法驗證，請核對識別碼或稍後重試','Unknown · check identifiers or retry later')));}
  });
  section.append(result);box.append(section);
}

function renderRegistry(manage){
  const box=$(manage?'registry-management':'registry-list');
  box.hidden=(manage?merchantMode:marketMode)!=='stake';
  if(box.hidden)return;
  const id=walletIdentity(session.current?.address);
  const key=JSON.stringify([registryRows,language,id,manage?null:registryHistory(session.current?.address)]);
  if(box.registryKey===key)return;
  box.registryKey=key;
  const tr=(zh,en)=>language?en:zh;
  box.replaceChildren(make('strong',manage?tr('鏈上登記 · 下方編輯只適用於站內目錄','Registry · edits below affect the off-chain catalog only'):tr('鏈上登記 · 與站內目錄分開','On-chain registry · separate from catalog')));
  if(!manage)registryRecovery(box);
  else rewardPanel(box,true);
  if(!registryRows||manage&&!id){
    box.append(make('p',registryRows===null?tr('鏈上目錄暫時無法查詢','Registry unavailable'):
      registryRows===undefined?tr('查詢中…','Loading…'):tr('連接錢包查看相符紀錄','Connect to view matching records')));
    return;
  }
  if(manage)registryEditor(box);
  const rows=registryRows.filter(({state:s})=>manage?s.admin===id.payment&&s.stake===id.stake:s.active);
  if(!rows.length)box.append(make('p',manage?tr('無相符紀錄','No matching records'):tr('目前無啟用紀錄','No active entries')));
  for(const entry of rows){
    const {registryId,metadata,state,txHash,outputIndex}=entry;
    const row=make('details');
    const labels=metadata.status==='verified'?metadata:null;
    row.append(make('summary',(labels?.name||registryId.slice(-12))+' · r'+state.revision+' · '+(state.active?tr('啟用','Active'):tr('停用','Inactive'))),
      make('p','Metadata: '+metadata.status),make('p',registryId),make('p',txHash+'#'+outputIndex));
    for(const offer of state.offers){
      if(!manage&&!offer.enabled)continue;
      const label=labels?.offers?.find(o=>o.offerId===offer.offerId);
      const plan=make('details');
      plan.append(make('summary',(label?.name||offer.offerId)+' · ≥ '+tAda(offer.minimumLovelace)+(offer.enabled?'':tr(' · 停用',' · Disabled'))),
        make('p',offer.offerId));
      if(label?.description)plan.append(make('p',label.description));
      if(!manage){
        const amount=registryInput(plan,tr('自訂 tADA','Amount tADA'),amountInput(offer.minimumLovelace));
        registryButton(plan,tr('預覽訂閱','Preview subscription'),()=>{
          const principalLovelace=amountToLovelace(amount.value,BigInt(offer.minimumLovelace));
          if(!principalLovelace)throw Error(tr('請確認最低金額與小數位數','Check minimum and decimal precision'));
          return previewRegistry({action:'join',...registryRef(entry),offerId:offer.offerId,minimumLovelace:offer.minimumLovelace,principalLovelace});
        });
      }
      row.append(plan);
    }
    if(manage){
      registryEditor(row,entry);
      if(state.active)registryButton(row,tr('預覽停用','Preview deactivation'),()=>previewRegistry({action:'deactivate',...registryRef(entry)}));
    }
    box.append(row);
  }
}
const nativeStpEstimatePath=API+'/native-handoff-stp-preview';
const publicPreprod=location.origin==='https://stake-to-perk-preprod.vercel.app';
const isAutoAction=action=>action==='autopay-open'||action==='autopay-cancel';
const amountOK=value=>/^\d+$/.test(String(value??''));
const $=id=>document.getElementById(id);
const session = new WalletSession();
const views=['catalog','subscriptions','technology','wallet','merchant','settings'];
function viewFromUrl(url){return /^\/v2(?:\/merchant(?:\/create)?|[-]merchant\.html)\/?$/.test(url.pathname)?'merchant':views.includes(url.searchParams.get('view'))?url.searchParams.get('view'):'catalog';}
let view=viewFromUrl(new URL(location.href)),merchantPage=view==='merchant';
let language = navigator.language.startsWith('zh') ? 0 : 1;
try { const stored=localStorage.getItem('dyad-language'); if(stored) language=stored==='en'?1:0; } catch {}
const t = key => copy[key]?.[language] ?? copy.error[language];
const link = new URL(location.href);
let shop = merchantId.test(link.searchParams.get('merchant')) ? link.searchParams.get('merchant') : null;
let walletState='noWallet', memberState='noWallet', creatorState='noWallet', directoryState='checking';
let listings=[],membershipGroups=[], observed, merchantChain, profile, quote, receipt, receiptState, busy=false, generation=0;
let feedback='',receiptChecking=false,positionRequest=0,directoryRequest=false,creatorRequest=false,subscriptionReads=0,positionReading=null,payPositionReading=null;
let marketMode='stake',merchantMode='stake';
let portfolioPass=null,portfolioExpiry=0,portfolioAuthorizing=false;
let nativeProductDraft=null,typedFallback=null;
let nativeProofPhase='',nativeProofTimer=null,nativeProofDeadline=0;
let autopayConfig=null,autopayChecked=false,autopayTermsRequest=null,autopayPositions=[],payMethodSelection=null,payFundingIssue=null,payFundingCopyFeedback='';
const payFundingCodes=new Set(['autopay-collateral','autopay-funding-shortfall','no-funds','unverified-wallet']);
const autoEligible=p=>p.eligible===true&&Number(p.paidUntil)>Date.now()&&amountOK(p.lovelace);
const autoLive=p=>autoEligible(p)||!['cancelled','opening-expired'].includes(p.state);
const autopayLabel=p=>p.state==='cancelled'?'payAutoCancelled':p.state==='opening-expired'||p.state==='expired'?'payAutoExpired':p.state==='completed'?'payAutoExhausted':p.state==='pending-confirmation'||p.state==='awaiting-index'||!p.paidCycles?'payAutoPending':p.state==='due'?'payAutoDue':autoEligible(p)?'payActive':'payAutoInactive';
const displayDate=n=>Number.isSafeInteger(n)&&n>0?new Date(n).toLocaleString(language?'en-US':'zh-TW',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const validPortfolio=()=>Boolean(portfolioPass&&Date.now()<portfolioExpiry-5000);
const nativeReadOnly=()=>session.current?.api?.nativeHandoffReadOnly===true;
const nativeIdentity=()=>session.current?.id===nativePublicWalletId||session.current?.id===nativeWalletId;
const payEligible=position=>position.state==='eligible'&&Number(position.expiresAt)>Date.now();
let payListings=[],payMemberships=[],payDirectoryState='checking',payMemberState='noWallet',payPositionRequest=0,lastPayDirectoryCheck=0,lastPayPositionCheck=0;
const marketModeTabs=['pay','stake','yield'];
let directoryRenderKey='',pendingChoice=null,selectedTier=opaqueOffer(link.searchParams.get('tier'))?link.searchParams.get('tier'):getTier(link.searchParams.get('tier'))?.id??null;
let freshJoin=null,freshReceipt=null,successNotice=null,waitDismissed=false,foregroundJobs=new Set();
let islandPhase='',islandKind='',islandKey='',islandTimer=null,islandNoticeOwner=null,manualWaitOpen=false;
let profileLoading=false;
let revenueData=null,revenueLoading=false,revenueError=null,lastRevenueCheck=0,revenueTab=false;
let lastReceiptCheck=0,lastPositionCheck=0,lastCreatorCheck=0,lastDirectoryCheck=0;
const selectedName=()=>observed?.merchantName||listings.find(x=>x.id===shop)?.name||t('shopUnknown');
function startWait(){const token={};if(!foregroundJobs.size&&receiptState!=='awaiting'){waitDismissed=false;manualWaitOpen=false;if(islandPhase==='done'){successNotice=null;resetIsland();}}foregroundJobs.add(token);return token;}
function finishWait(token){foregroundJobs.delete(token);}
function halves(pose='waiting'){
  const node=(name,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  const svg=node('svg',{viewBox:'0 0 86 62','aria-hidden':'true'});
  const offset=pose==='split'?6:0;
  for(const [side,x,color,sweep] of [['left',-offset,'#d4edb7',0],['right',offset,'#b5d9c6',1]]){
    const g=node('g',{transform:'translate('+x+' 0)'});
    g.append(node('path',{class:side,fill:color,d:'M43 0A31 31 0 0 '+sweep+' 43 62Z'}));svg.append(g);
  }
  if(pose==='error')svg.append(node('path',{class:'tick',d:'m36 25 14 14m0-14L36 39',fill:'none',stroke:'#153d2f','stroke-width':3,'stroke-linecap':'round'}));
  else if(pose!=='waiting')svg.append(node('path',{class:'tick',d:'m34 31 6 6 12-13',fill:'none',stroke:'#153d2f','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'}));
  return svg;
}
const notices={'autopay-open':'payAutoOpenSuccess','autopay-cancel':'payAutoCancelSuccess',pay:'paySuccess',access:'accessSuccess',join:'subscriptionSuccess',publish:'publishSuccess',register:'registerSuccess',unlist:'unlistSuccess',exit:'exitSuccess',stake:'stakeSuccess'};
const noticePose=notice=>['publish','register','unlist','stake'].includes(notice)?'merge':'split';
function resetIsland(){
  clearTimeout(islandTimer);islandTimer=null;islandPhase='';islandKind='';islandKey='';islandNoticeOwner=null;
  const node=$('v2-status-island');node.hidden=true;delete node.dataset.phase;delete node.dataset.pose;
}
function dismissIsland(){
  if(islandPhase==='done'){
    if(successNotice===islandNoticeOwner)successNotice=null;
    resetIsland();renderWait();
  }else if(islandPhase==='waiting'){
    waitDismissed=false;manualWaitOpen=true;resetIsland();renderWait();
  }
}
function paintIsland(phase,pose,title,description){
  const node=$('v2-status-island'),key=phase+':'+pose;
  node.hidden=false;node.dataset.titleKey=title;node.dataset.descriptionKey=description;
  if(islandKey!==key){islandKey=key;node.dataset.phase=phase;node.dataset.pose=pose;$('island-mark').replaceChildren(halves(pose));}
  const titleCopy=t(title),descriptionCopy=t(description);
  if($('island-title').textContent!==titleCopy)$('island-title').textContent=titleCopy;
  if($('island-description').textContent!==descriptionCopy)$('island-description').textContent=descriptionCopy;
  const button=$('island-action');
  button.setAttribute('aria-label',t(phase==='waiting'?'islandExpand':'dismiss'));
  button.title=t(phase==='waiting'?'islandExpand':'dismiss');
  button.textContent=phase==='waiting'?'⌄':'×';
}
function showIslandDone(pose,title,description){
  if(islandPhase==='done')return;
  islandPhase='done';islandNoticeOwner=successNotice;
  paintIsland('done',pose,title,description);
  // Keep the completion surface visible independently of background polling.
  islandTimer=setTimeout(()=>{if(islandPhase==='done')dismissIsland();},4600);
}
function renderBackgroundIsland(workPending){
  // Quote and wallet authorization dialogs remain the foreground focus surfaces.
  if(quote){if(islandPhase)resetIsland();return false;}
  if(islandPhase==='done'){
    // Translate in place without restarting the completion animation.
    const node=$('v2-status-island');
    paintIsland('done',node.dataset.pose,node.dataset.titleKey,node.dataset.descriptionKey);
    return true;
  }
  // Completion stays on the same compact surface, even when work finished quickly.
  if(successNotice){
    const name=notices[successNotice];showIslandDone(noticePose(successNotice),name,name+'Help');return true;
  }
  if(islandPhase==='waiting'){
    if(!workPending){
      if(islandKind==='receipt'&&receiptState==='included'){
        const name=notices[receipt?.action]??'islandFinished';showIslandDone(noticePose(receipt?.action),name,name+'Help');
      }else if(islandKind==='receipt'&&receiptState==='expired'){
        showIslandDone('error','islandExpired','islandExpiredHelp');
      }else{
        const failed=feedback&&(!['listed','unlisted','merchantRegistered','eligible','inactive','noProfile'].includes(feedback))||
          (view==='catalog'&&directoryState==='directoryError')||(view==='subscriptions'&&memberState==='unknown')||(view==='merchant'&&creatorState==='unknown');
        showIslandDone(failed?'error':'merge',failed?'islandError':'islandFinished',failed?'islandErrorHelp':'islandFinishedHelp');
      }
      return true;
    }
  }
  // Default to background progress; the large view is available only by explicit tap.
  if(workPending&&!manualWaitOpen){
    islandPhase='waiting';islandKind=receiptState==='awaiting'?'receipt':'background';
    paintIsland('waiting','waiting',islandKind==='receipt'?'receiptWaiting':'islandWaiting','islandChecking');
    return true;
  }
  return false;
}
function renderWait(){
  const modal=$('v2-status-dialog'),workPending=foregroundJobs.size>0||receiptState==='awaiting';
  if(renderBackgroundIsland(workPending)){if(modal.open)modal.close();return;}
  const waiting=manualWaitOpen&&!waitDismissed&&workPending;
  const pose=waiting&&!quote?'waiting':'';
  if(!pose||$('wallet-chooser').open){if(modal.open)modal.close();return;}
  if(modal.dataset.pose!==pose){modal.dataset.pose=pose;$('v2-status-mark').replaceChildren(halves(pose));}
  const notice=notices[successNotice];
  $('v2-status-title').textContent=t(notice??(receiptState==='awaiting'?'receiptWaiting':'checking'));
  $('v2-status-description').textContent=t(notice?notice+'Help':'longWait');
  $('v2-status-close').textContent=t(successNotice?'dismiss':'backgroundWait');
  if(!modal.open)modal.showModal();
}
function dismissWait(){manualWaitOpen=false;if(successNotice)successNotice=null;else waitDismissed=true;renderWait();}
const receiptKeyFor=address=>{const id=walletIdentity(address);return id?'dyad-evergreen:receipt:'+id.payment:null;};
const receiptArchiveKeyFor=address=>{const id=walletIdentity(address);return id?'dyad-evergreen:receipt-archive:'+id.payment+':'+id.stake:null;};
const receiptKey=()=>receiptKeyFor(session.current?.address);
const receiptArchiveKey=()=>receiptArchiveKeyFor(session.current?.address);
// Old native STP receipts predate the explicit full owner field. Their
// payment-key local record AND exact payment+stake scoped archive must agree.
// This authorizes a public transaction lookup only, never ownership, a new
// transaction, a signer journal transition, or member access.
function knownLocalNativeStp(active,tx){
 if(!active||![nativeWalletId,nativePublicWalletId].includes(active.id)||!/^00[a-f0-9]{112}$/.test(active.address??'')||tx?.kind!=='stake-to-perk'||!['join','exit'].includes(tx.action)||!hash32.test(tx.txHash??'')||!Number.isSafeInteger(tx.expiresAtSlot)||tx.expiresAtSlot<=0||!Number.isSafeInteger(tx.recordedAt)||tx.recordedAt<=0||tx.owner!=null&&tx.owner!==active.address)return false;
 try{
  const saved=JSON.parse(localStorage.getItem(receiptKeyFor(active.address)));
  if(!saved||saved.kind!==tx.kind||saved.action!==tx.action||saved.txHash!==tx.txHash||saved.expiresAtSlot!==tx.expiresAtSlot||saved.recordedAt!==tx.recordedAt||['included','expired'].includes(saved.status)||saved.owner!=null&&saved.owner!==active.address)return false;
  if(saved.owner===active.address&&tx.owner===active.address)return true;
  if(saved.owner!=null||tx.owner!=null)return false;
  const archive=JSON.parse(localStorage.getItem(receiptArchiveKeyFor(active.address)));
  return Array.isArray(archive)&&archive.some(r=>r?.txHash===tx.txHash&&r.action===tx.action&&r.expiresAtSlot===tx.expiresAtSlot&&r.recordedAt===tx.recordedAt&&!['included','expired'].includes(r.status));
 }catch{return false;}
}
// Ordinary exit confirmation can outlive a wallet extension callback.
// Only a receipt already saved for this exact connected full address qualifies.
function knownLocalOrdinaryExit(active,tx){
 if(!active||nativeIdentity()||!walletIdentity(active.address)||tx?.kind!=null||tx?.action!=='exit'||tx.owner!==active.address||!hash32.test(tx.txHash??'')||!Number.isSafeInteger(tx.expiresAtSlot)||tx.expiresAtSlot<=0||!Number.isSafeInteger(tx.recordedAt)||tx.recordedAt<=0)return false;
 try{
  const saved=JSON.parse(localStorage.getItem(receiptKeyFor(active.address)));
  return saved?.kind==null&&saved?.action==='exit'&&saved.owner===active.address&&saved.txHash===tx.txHash&&saved.expiresAtSlot===tx.expiresAtSlot&&saved.recordedAt===tx.recordedAt&&!['included','expired'].includes(saved.status);
 }catch{return false;}
}
function ordinaryExitDeadline(task){
 let timer;
 return Promise.race([Promise.resolve().then(task),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('wallet response timed out'),{name:'TimeoutError'})),12000);})]).finally(()=>clearTimeout(timer));
}
async function readKnownNativeStpReceipt(active,tx){
 if(!knownLocalNativeStp(active,tx))return null;
 try{
  const result=await request('/api/demo-receipt/'+tx.txHash+'?expires='+tx.expiresAtSlot);
  // Exact indexed hash, or a fresh tip beyond expiry + grace with no index.
  // UI receipt evidence only; never signer journal settlement or spend authority.
  if(result?.network==='preprod'&&result.txHash===tx.txHash){
   if(result.status==='included'&&Number.isSafeInteger(result.block)&&result.block>0)return result;
   if(result.status==='expired'&&!Object.hasOwn(result,'block'))return result;
  }
 }catch{}
 return null;
}
function nativeReceiptDone(tx){
 if(islandPhase==='done')resetIsland();
 islandPhase='waiting';islandKind='receipt';waitDismissed=true;successNotice=tx.action;
 if(feedback.startsWith('nativeTx')||['nativeSameTabReadOnly','wallet-request-denied','sign-failed'].includes(feedback))feedback='';
}

let receiptArchive=[];
function safeReceipt(tx){
  if(!hash32.test(tx?.txHash??'')||!['join','exit','stake','pay','autopay-open','autopay-cancel'].includes(tx.action))return null;
  const record={txHash:tx.txHash,action:tx.action};
  if(tx.kind==='stake-to-perk'&&['join','exit'].includes(tx.action)){
   record.kind=tx.kind;
   if(/^00[a-f0-9]{112}$/.test(tx.owner??''))record.owner=tx.owner;
  }else if(tx.action==='exit'&&tx.kind==null&&walletIdentity(tx.owner))record.owner=tx.owner;
  if(isAutoAction(tx.action)&&hash32.test(tx.vaultId??''))record.vaultId=tx.vaultId;
  const recovery=validRecovery(tx.recoveryReceipt);if(recovery)record.recoveryReceipt=recovery;
  if(merchantId.test(tx.shop??''))record.shop=tx.shop;
  if(getTier(tx.tier)||opaqueOffer(tx.tier))record.tier=tx.tier;
  if(tx.action==='pay'&&/^\d+$/.test(tx.lovelace??''))record.lovelace=tx.lovelace;
  if(Number.isSafeInteger(tx.outputIndex)&&tx.outputIndex>=0)record.outputIndex=tx.outputIndex;
  if(Number.isSafeInteger(tx.expiresAtSlot)&&tx.expiresAtSlot>=0)record.expiresAtSlot=tx.expiresAtSlot;
  if(Number.isSafeInteger(tx.recordedAt)&&tx.recordedAt>=0)record.recordedAt=tx.recordedAt;
  if(Number.isSafeInteger(tx.checkedAt)&&tx.checkedAt>=0)record.checkedAt=tx.checkedAt;
  if(tx.status!=='expired'&&Number.isSafeInteger(tx.block)&&tx.block>0)record.block=tx.block;
  if(['included','expired','awaiting'].includes(tx.status))record.status=tx.status;
  return record;
}
function validRecovery(r){
 if(r?.version!==1||r.network!=='preprod'||![300000,2592000000].includes(r.periodMs)||!hash32.test(r.vaultId??'')||!hash32.test(r.openTxHash??'')||!/^([a-f0-9]{56})$/.test(r.policy??'')||!['dyad-autopay-v1',memberFeeScheme].includes(r.scheme)||!/^addr_test1[a-z0-9]+$/.test(r.scriptAddress??''))return null;
 if(r.scheme===memberFeeScheme)try{assertPinnedAutopayTerms({...r,feePayer:'member-vault',feeBudgetPerCycleLovelace:'1000000',reserveLovelace:'5000000',minCycles:1,maxCycles:6});}catch{return null;}
 const {version,network,scheme,periodMs,policy,scriptAddress,vaultId,openTxHash}=r;return {version,network,scheme,periodMs,policy,scriptAddress,vaultId,openTxHash};
}
function exportRecovery(r){
 const data=validRecovery(r);if(!data)return;
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);
 const a=make('a');a.href=url;a.download='dyad-preprod-recovery-'+data.vaultId.slice(0,12)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function loadReceiptArchive(){
  receiptArchive=[];
  try{
    const key=receiptArchiveKey(),saved=key&&JSON.parse(localStorage.getItem(key));
    if(Array.isArray(saved))receiptArchive=saved.map(safeReceipt).filter(Boolean);
  }catch{}
}
function rememberReceipt(tx,status,block){
  const clean=safeReceipt(tx);if(!clean||!receiptArchiveKey())return;
  const prior=receiptArchive.find(row=>row.txHash===clean.txHash);
  const next=safeReceipt({...prior,...clean,status,checkedAt:Date.now(),...(Number.isSafeInteger(block)?{block}:{})});
  receiptArchive=[...receiptArchive.filter(row=>row.txHash!==next.txHash),next].slice(-1000);
  try{localStorage.setItem(receiptArchiveKey(),JSON.stringify(receiptArchive));}catch{}
}
function renderReceiptArchive(){
  $('export-receipts').disabled=!session.current||!receiptArchive.length;
  $('receipt-archive-status').textContent=!session.current?t('noWallet'):receiptArchive.length?receiptArchive.length+' '+t('receiptArchiveCount'):t('receiptArchiveEmpty');
  $('check-receipt').hidden=!receipt||receiptState!=='awaiting';
  refreshState('check-receipt',receiptChecking,busy&&!receiptChecking);
  $('recover-position').querySelector('button').disabled=!session.current||busy||receiptState==='awaiting';
}
function exportReceipts(){
  if(!session.current||!receiptArchive.length)return;
  try{
    const blob=new Blob([JSON.stringify({network:'preprod',version,exportedAt:new Date().toISOString(),scope:'This browser; connected wallet; Dyad V2 only',records:receiptArchive},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);const link=make('a');link.href=url;link.download='dyad-preprod-transactions.json';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{$('receipt-archive-status').textContent=t('exportFailed');}
}

function make(tag,text) {
  const element=document.createElement(tag);
  if(text!=null) element.textContent=text;
  return element;
}
function button(text,action) {
  const element=make('button',text);
  element.type='button';
  element.disabled=busy || Boolean(receipt && receiptState==='awaiting');
  element.onclick=action;
  return element;
}
function tAda(lovelace) {
  const n=BigInt(lovelace);
  return `${n/1000000n}${n%1000000n?'.'+(n%1000000n).toString().padStart(6,'0').replace(/0+$/,''):''} tADA`;
}
// Parse exact decimal ADA without binary floating point.
function amountToLovelace(value,floor=2000000n){
  if(!/^\d{1,12}(?:\.\d{1,6})?$/.test(value.trim()))return null;
  const [whole,fraction='']=value.trim().split('.');
  const amount=BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));
  return amount>=floor&&amount<=1000000000000n?amount.toString():null;
}
function amountInput(lovelace){
  if(!/^\d+$/.test(String(lovelace??'')))return '';
  return tAda(lovelace).replace(' tADA','');
}
function offerAmount(offer,mode){
  const amount=offer.lovelace;
  if(/^\d+$/.test(String(amount??''))&&BigInt(amount)>0n)return String(amount);
  return mode==='stake'&&!('stakeLovelace' in offer)&&!('lovelace' in offer)?getTier(offer.id)?.lovelace:null;
}
async function request(path,body) {
  const response=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout([API+'/prove',API+'/merchant-revenue',nativeStpEstimatePath].includes(path)?55000:24000),
    ...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  const result=await response.json();
  if (!response.ok) throw Object.assign(Error('request'),{code:result.code,...(result.code==='wallet-collateral'?{failureTicket:result.failureTicket,requiredOrdinary:result.requiredOrdinary}:{})});
  if(path.startsWith(merchantDirectory)&&(result.network!=='preprod'||result.apiVersion!=='1'))throw Error('version');
  if (path.startsWith(API) && (result.network!=='preprod'||result.version!==version)) throw Error('version');
  return result;
}
const nativeHandoff=createNativeHandoffClient({request});
let nativeSameTabReady=false;
const statusKey=error=>Object.hasOwn(copy,error?.code??'')?error.code:['TimeoutError','AbortError'].includes(error?.name)?'request-timeout':'error';

function refreshState(id,loading,disabled=false) {
  const el=$(id);
  if (!el) return;
  el.setAttribute('aria-busy',String(loading));
  el.setAttribute('aria-disabled',String(loading||disabled));
  el.disabled=disabled||loading;
}
function requireTransactionWallet(){
  if(!nativeIdentity())return true;
  feedback='nativeSameTabReadOnly';render();walletUi.transactionChooser();return false;
}
function renderNativeRead(){
  const read=nativeReadOnly(),loading=walletState==='nativeSameTabReturning',failed=['nativeSameTabFailed','nativeSameTabExpired'].includes(walletState);
  const banner=$('native-read-banner');banner.hidden=!(loading||failed);
  $('native-read-title').textContent=t(read?'nativeReadTitle':loading?'nativeSameTabReturning':'nativeSameTabFailedTitle');
  $('native-read-copy').textContent=read?t('nativeReadNote'):failed?t(walletState):'';
  const action=$('native-read-action');action.hidden=loading||!(read||failed)||read&&(nativeHandoff.productReady('stake')||nativeHandoff.productReady('pay'));
  action.textContent=t(read?'nativeUseCip30':'nativeReconnect');
  action.onclick=()=>read?walletUi.transactionChooser():$('wallet-toggle').click();
}
function decorateActions() {
  for (const el of document.querySelectorAll('#wallet-toggle,#publish-tiers,#register-stake')) {
    el.classList.add('dyad-cta');
    if (el.querySelector('.dyad-cta-mark')) continue;
    if(el.id==='wallet-toggle'){
      const full=el.textContent;
      const label=make('span');
      label.className='wallet-trigger-label';el.setAttribute('aria-label',full);
      const wide=make('span',full);wide.className='wallet-trigger-wide';label.append(wide);
      if(!session.current||nativeIdentity()){
        const compact=make('span',nativeIdentity()?'Google':t(walletState==='nativeSameTabReturning'?'nativeSameTabReturningCompact':walletState==='changed'?'reconnectCompact':'connectCompact'));
        compact.className='wallet-trigger-compact';label.append(compact);
      }
      el.replaceChildren(label);
    }
    const mark=make('span');
    mark.className='dyad-cta-mark';mark.setAttribute('aria-hidden','true');
    mark.append(make('i'),make('i'));el.append(mark);
  }
}
function renderNativePortfolio(){
 const native=session.current?.id===nativeWalletId;
 const visible=(native&&!validPortfolio())||nativeProofPhase==='timeout';
 const el=$('native-portfolio-banner'),btn=$('native-portfolio-action');
 el.hidden=!visible;if(!visible)return;
 const phase=nativeProofPhase||'ready';
 const titles={ready:'nativeProofReady',challenge:'nativeProofChallenge',review:'nativeProofReview',finishing:'nativeProofFinishing',timeout:'nativeProofTimeout'};
 $('native-portfolio-title').textContent=t(titles[phase]??'nativeProofReady');
 $('native-portfolio-note').textContent=t(phase==='review'?'nativeProofReviewNote':phase==='timeout'?'nativeProofTimeoutNote':'nativeProofReadyNote');
 btn.textContent=t(phase==='timeout'?'nativeProofReconnect':portfolioAuthorizing?'nativeProofFocus':'payVerify');
 btn.disabled=(!portfolioAuthorizing&&busy)||phase==='challenge'||phase==='finishing';
}
function nativePortfolioAction(){
 if(expireNativeProof())return;
 if(portfolioAuthorizing&&session.current?.id===nativeWalletId){if(nativeProofPhase==='review')focusNativeConnection();return;}
 if(!session.current&&nativeProofPhase==='timeout'){$('wallet-toggle').click();return;}
 void authorizePayPortfolio();
}
function stopNativeProofTimer(){clearTimeout(nativeProofTimer);nativeProofTimer=null;nativeProofDeadline=0;}
function expireNativeProof(){
 if(!nativeProofDeadline||Date.now()<nativeProofDeadline||!portfolioAuthorizing||validPortfolio())return false;
 clearWallet('nativeProofTimeout');nativeProofPhase='timeout';render();return true;
}
function render() {
  document.documentElement.lang = language ? 'en' : 'zh-Hant';
  document.title='Dyad';
  document.querySelectorAll('[data-text]').forEach(el=>{el.textContent=t(el.dataset.text);});
  document.querySelector('.dyad-brand-scene')?.setAttribute('aria-label',t('brandLogoAlt'));
  document.querySelectorAll('[data-back]').forEach(el=>{el.setAttribute('aria-label',t(el.dataset.back));el.title=t(el.dataset.back);});
  walletUi.render({walletState,memberState:payMemberships.some(payEligible)||autopayPositions.some(autoEligible)?'eligible':memberState,creatorState,merchantPage:false});
  $('evergreen-feedback').textContent=feedback?t(feedback):receiptState==='awaiting'?'':receiptState==='expired'?t('receiptExpired'):'';

  $('tier-mainnet').textContent='';$('tier-mainnet').hidden=true;
  const inFlight=receipt && receiptState==='awaiting';
  const locked=busy || Boolean(inFlight);
  const review=$('evergreen-review');
  if(quote){
    review.hidden=false;
    if(!review.open){$('review-technical').open=false;review.showModal();}
    const nativePreview=quote.nativeStpPreview===true,estimate=nativePreview&&nativeEstimateReady(quote)?quote.estimate:null,automatic=isAutoAction(quote.action),opening=quote.action==='autopay-open';
    $('review-heading').textContent=t(nativePreview?(quote.action==='join'?'nativeStpJoinPreview':'nativeStpExitPreview'):automatic?(opening?'payAutoReview':'payAutoCancelReview'):quote.action==='pay'?'payJoinHeading':quote.action==='join'?'joinHeading':quote.action==='exit'?'exitHeading':'stakeHeading');
    const shopName=(quote.action==='pay'||automatic?payListings:listings).find(x=>x.id===quote.shop)?.name||membershipGroups.find(x=>x.shop===quote.shop)?.merchantName||profile?.name;
    const plan=quote.action==='join'||quote.action==='exit'
      ? listings.find(x=>x.id===quote.shop)?.offers.find(o=>o.id===quote.tier)?.name
        ??membershipGroups.find(x=>x.shop===quote.shop)?.positions.find(p=>p.tier===quote.tier)?.offerName
        ??(opaqueOffer(quote.tier)?null:quote.tier)
      :quote.tier;
    const context=[shopName,plan].filter(Boolean).join(' · ');
    $('review-context-row').hidden=!context;
    $('review-context').textContent=context;
    const reviewAmount=nativePreview?(estimate?.principalLovelace??quote.principalLovelace):automatic?(opening?quote.depositLovelace:quote.refundLovelace):quote.action==='pay'?quote.lovelace:quote.principalLovelace;
    $('review-principal-row').hidden=reviewAmount==null;
    $('review-principal-label').textContent=t(automatic?(opening?'payAutoDeposit':'payAutoRefund'):quote.action==='pay'?'payPrice':quote.action==='exit'?'exitPrincipal':'principal');
    $('review-principal').textContent=reviewAmount==null?'':tAda(reviewAmount);
    $('review-fee').textContent=nativePreview?(estimate?tAda(estimate.feeLovelace):'—'):tAda(quote.feeLovelace);
    $('review-fee-label').textContent=t(nativePreview?'nativeStpFeeEstimate':automatic?'payAutoWalletFee':'fee');
    $('review-native-total-row').hidden=!nativePreview;
    $('review-native-total-label').textContent=t(quote.action==='exit'?'nativeStpRefundEstimate':'nativeStpTotalEstimate');
    $('review-native-total').textContent=estimate?tAda(quote.action==='exit'?estimate.refundLovelace:estimate.totalLovelace):'—';
    $('review-auto-details').hidden=!automatic;
    if(automatic){
      const fees=memberFeeRecord(quote);
      $('review-auto-principal-row').hidden=!fees;$('review-auto-fee-row').hidden=!fees;
      if(fees){
        $('review-auto-principal-label').textContent=t(opening?'payBudgetTotal':'payAutoRemaining');
        $('review-auto-principal').textContent=tAda(opening?quote.paymentPrincipalLovelace:quote.remainingLovelace);
        $('review-auto-fee-label').textContent=t(opening?'payBudgetNetwork':'payAutoFeeRemaining')+(opening?' · '+t('payBudgetNetworkCap'):'');
        $('review-auto-fee-budget').textContent=tAda(opening?quote.feeBudgetLovelace:quote.feeRemainingLovelace);
      }
      $('review-auto-rate').textContent=tAda(quote.lovelace)+' · '+payPeriodLabel(quote.periodMs);
      $('review-auto-periods').textContent=String(quote.cycles);
      $('review-auto-reserve').textContent=tAda(quote.reserveLovelace);
      $('review-auto-collateral').textContent=tAda(quote.collateralInputLovelace);
      $('review-auto-collateral-risk').textContent=tAda(quote.collateralAtRiskLovelace);
      $('review-auto-collateral-return').textContent=tAda(quote.collateralReturnLovelace);
    }
    $('review-activation-row').hidden=quote.action!=='join';
    $('review-activation').textContent=nativePreview?(estimate?(estimate.activationMode==='charged'?tAda(estimate.activationLovelace):tAda('0')+' · '+t(estimate.activationMode==='waived'?'activationWaived':'activationOff')):quote.selection.activationFee?'—':tAda('0')):quote.activationMode==='charged'?tAda(quote.activationLovelace):t(quote.activationMode==='waived'?'activationWaived':'activationOff');
    const estimateState=nativePreview&&!estimate?(quote.estimateState==='loading'?'nativeStpEstimateLoading':quote.estimateState==='error'?'nativeStpEstimateFailed':'nativeStpEstimateExpired'):'';
    $('review-native-estimate-state').hidden=!estimateState;
    $('review-native-estimate-state').textContent=estimateState?t(estimateState):'';
    $('review-native-estimate-retry').hidden=!nativePreview||!!estimate||quote.estimateState==='loading';
    $('review-description').textContent=t(automatic?(opening?'payAutoOpenHelp':memberFeeRecord(quote)?'payAutoCancelHelp':'payAutoCancelHelpLegacy'):quote.action==='pay'?'payReview':quote.action==='join'?'joinReview':quote.action==='exit'?'exitReview':'setupReview')+(nativePreview?' '+t('nativeStpPreviewHelp')+(estimate?.activationMode==='charged'?' '+t('activationPaidHint'):''):quote.action==='join'&&quote.activationMode==='charged'?' '+t('activationPaidHint'):'');
    $('review-technical').hidden=nativePreview||!(quote.hybridAddress||quote.pool);
    $('review-detail').textContent=quote.hybridAddress||quote.pool||'';
    if(quote.registryQuote)registryReview(quote.registryQuote);
  }else{if(review.open)review.close();review.hidden=true;}
  $('cancel-transaction').disabled=busy;
  $('review-feedback').hidden=!quote||!feedback;
  $('review-feedback').textContent=feedback?t(feedback):'';
  const nativeEstimateBlocked=quote?.nativeStpPreview===true&&!nativeEstimateReady(quote);
  $('slide-sign-track').querySelector('.slide-sign-label').textContent=t(busy?'walletSignPending':nativeEstimateBlocked?'nativeStpEstimateRequired':'slideSign');
  const amountChanged=renderStakeAmount(quote,locked);
  slideSign.update(quote?.nativeStpPreview===true?quote:quote?.txHash??null,Boolean(quote&&!locked&&!nativeEstimateBlocked&&!amountChanged));
  renderReceiptArchive();
  {
    renderRevenue();
    $('merchant-stake').textContent=t(creatorState);
    refreshState('refresh-merchant',creatorState==='checking',!session.current||locked);
    $('merchant-name').hidden=Boolean(profile);
    $('merchant-name').disabled=!session.current||locked||Boolean(profile)||nativeIdentity();
    $('merchant-name-value').hidden=!profile;
    $('merchant-name-value').textContent=profile?.name??'';
    $('merchant-name-label').htmlFor=profile?'':'merchant-name';
    $('merchant-name-hint').textContent=t(profile?'merchantNameLocked':'merchantNameInput');
    $('merchant-registration-state').textContent=t(profile?'merchantRegistered':profileLoading?'checking':'merchantUnregistered');
    $('merchant-stake-help').hidden=Boolean(profile&&merchantChain?.delegated);
    $('register-stake').textContent=t(!profile&&merchantChain?.delegated?'registerMerchant':merchantChain?.registered?'delegate':'stakeSetup');
    $('register-stake').hidden=Boolean(profile&&merchantChain?.delegated);
    $('register-stake').disabled=!session.current || locked||profileLoading||(!merchantChain&&creatorState==='checking')||nativeIdentity();
    $('load-profile').disabled=!session.current || locked||profileLoading||nativeIdentity();
    const needsProfile=profile&&!profile.revision&&merchantMode==='stake';
    if(needsProfile)$('merchant-name-hint').textContent=t('reloadMerchant');
    $('activation-fee').disabled=!profile||needsProfile||locked||profileLoading||nativeIdentity();
    renderMerchantMode(locked||needsProfile||nativeIdentity());
    $('publish-tiers').disabled=!profile||needsProfile||(merchantMode==='stake'&&!merchantChain?.delegated) || locked||profileLoading||nativeIdentity();
    $('unlist-tiers').textContent=t('unlistMode');
    $('unlist-tiers').disabled=needsProfile||!(merchantMode==='pay'?profile?.payOffers:profile?.offers)?.some(o=>o.enabled!==false) || locked||profileLoading||nativeIdentity();
    for (const el of document.querySelectorAll('[data-tier-copy]')) el.textContent=t('perks');
  }
  {
    $('directory-status').textContent=directoryState==='ready'?'':t(directoryState);
    $('shared-help').textContent=directoryState==='ready'&&!listings.length?t('emptyDirectory'):'';
    refreshState('retry',directoryState==='checking');
    renderMarketMode();
    renderCatalogue();
    renderPosition();
    refreshState('check-position',memberState==='checking',!session.current||busy);
  }
  renderShell();
  renderPayMethod();
  decorateActions();
  renderNativeRead();
  renderNativePortfolio();
  renderWait();
}

const viewTitles={catalog:'navCatalog',subscriptions:'positionHeading',technology:'navTechnology',wallet:'navWallet',merchant:'creatorEntry',settings:'navSettings'};
// Relocate the existing view title without moving refresh buttons.
const mobileChromeMedia=matchMedia('(max-width: 760px)');
const desktopSidebarMedia=matchMedia('(min-width: 1000px) and (min-height: 650px)');
function syncSidebarOrder(){
  const links=document.querySelector('#shell-nav .shell-links');
  const technology=links.querySelector('[data-view=technology]');
  const target=links.querySelector(desktopSidebarMedia.matches?'[data-view=settings]':'[data-view=wallet]');
  if(technology.nextElementSibling!==target){
    const focused=document.activeElement===technology;
    links.insertBefore(technology,target);
    if(focused)technology.focus({preventScroll:true});
  }
}
let syncPullRefresh=()=>{};
function syncMobileChrome(){
  const mobile=mobileChromeMedia.matches;
  syncSidebarOrder();
  const titleRow=$('page-title-row'),titleHost=$('mobile-title-host'),titleHome=$('page-title-home');
  const titleTarget=mobile?titleHost:titleHome;
  if(titleRow.parentElement!==titleTarget)titleTarget.append(titleRow);
  titleHost.hidden=!mobile;titleHome.hidden=mobile;
  $('desktop-home-brand').hidden=mobile;
  const titleKey=mobile&&view==='technology'?'mobileTechnology':viewTitles[view];
  $('shell-title').dataset.text=titleKey;$('shell-title').textContent=t(titleKey);
  const technologyLink=document.querySelector('[data-view="technology"]');
  if(mobile)technologyLink.setAttribute('aria-label',t('mobileTechnology'));
  else technologyLink.removeAttribute('aria-label');
  const revenue=mobile&&view==='merchant'&&revenueTab;
  const reload=$('refresh-revenue'),timestamp=$('revenue-updated').textContent.trim();
  if(revenue){
    reload.setAttribute('aria-describedby','revenue-updated');
    reload.title=[t('recheck'),timestamp].filter(Boolean).join(' · ');
  }else{
    reload.removeAttribute('aria-describedby');reload.removeAttribute('title');
  }
  // Mobile merchant is a child of Settings; desktop keeps the merchant lane.
  for(const a of document.querySelectorAll('#shell-nav [data-view]')){
   if(a.dataset.view===(mobile&&view==='merchant'?'settings':view))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  $('shell-back').href=mobile&&view==='merchant'?'/v2?view=settings':'/v2';
  $('shell-back').dataset.back=mobile&&view==='merchant'?'backSettings':view==='catalog'?'backHome':'backDirectory';
  $('shell-back').setAttribute('aria-label',t($('shell-back').dataset.back));$('shell-back').title=t($('shell-back').dataset.back);
  syncPullRefresh();
}
let mobileViewportBaseline=window.visualViewport?.height??window.innerHeight;
function syncMobileKeyboard(){
  const vv=window.visualViewport,body=document.body;
  if(!mobileChromeMedia.matches||!vv){
    body.classList.remove('mobile-keyboard-open');
    body.style.removeProperty('--mobile-keyboard-offset');return;
  }
  const el=document.activeElement;
  const editing=Boolean(el&&(el.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=true]')));
  if(!editing)mobileViewportBaseline=vv.height;
  const offset=Math.max(0,window.innerHeight-vv.height-vv.offsetTop);
  const open=editing&&Math.max(mobileViewportBaseline-vv.height,offset)>120;
  body.classList.toggle('mobile-keyboard-open',open);
  body.style.setProperty('--mobile-keyboard-offset',open?Math.round(offset)+'px':'0px');
}
mobileChromeMedia.addEventListener('change',()=>{syncMobileChrome();syncMobileKeyboard();});
desktopSidebarMedia.addEventListener('change',syncSidebarOrder);
window.visualViewport?.addEventListener('resize',syncMobileKeyboard);
window.visualViewport?.addEventListener('scroll',syncMobileKeyboard);
window.addEventListener('orientationchange',()=>{mobileViewportBaseline=window.visualViewport?.height??window.innerHeight;syncMobileKeyboard();});
document.addEventListener('focusin',()=>requestAnimationFrame(syncMobileKeyboard));
document.addEventListener('focusout',()=>requestAnimationFrame(syncMobileKeyboard));

function renderShell(){
  $('shell-title').dataset.text=viewTitles[view];$('shell-title').textContent=t(viewTitles[view]);
  $('browse-view').hidden=!['catalog','subscriptions'].includes(view);
  document.querySelector('.marketplace-directory').hidden=view!=='catalog';
  $('evergreen-subscribe').hidden=view!=='subscriptions';
  $('merchant-workspace').hidden=view!=='merchant';
  $('technology-view').hidden=view!=='technology';
  $('wallet-view').hidden=view!=='wallet';
  $('settings-view').hidden=view!=='settings';
  for(const a of document.querySelectorAll('[data-view]')){
    if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  $('shell-back').hidden=view==='catalog';
  $('shell-back').href='/v2';
  $('shell-back').dataset.back=view==='catalog'?'backHome':'backDirectory';
  $('shell-back').setAttribute('aria-label',t($('shell-back').dataset.back));
  $('shell-back').title=t($('shell-back').dataset.back);
  $('setting-zh').parentElement.dataset.active=language?'1':'0';
  $('setting-zh').setAttribute('aria-pressed',String(!language));
  $('setting-en').setAttribute('aria-pressed',String(Boolean(language)));
  renderWalletWorkspace();
  $('setting-dyad-wallet').hidden=!publicPreprod||!nativeIdentity();
  $('setting-dyad-wallet-open').disabled=!publicPreprod||!nativeIdentity()||!validPortfolio()||busy||!!typedFallback||walletState==='nativeTxConnecting';
  syncMobileChrome();
}

/* Native disclosures use CSS intrinsic-size transitions where supported.
   Older browsers animate the actual details box, preserving native semantics. */
const disclosureAnimations=new WeakMap();
const prefersStill=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
const nativeDisclosureMotion=globalThis.CSS?.supports?.('selector(details::details-content)')&&
  globalThis.CSS?.supports?.('interpolate-size: allow-keywords')&&globalThis.CSS?.supports?.('transition-behavior: allow-discrete');
document.addEventListener('click',event=>{
  if(nativeDisclosureMotion||prefersStill()||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  const summary=event.target.closest?.('summary'),details=summary?.parentElement;
  if(!details||details.tagName!=='DETAILS'||typeof details.animate!=='function'||event.target.closest('button,a,input,select,textarea'))return;
  event.preventDefault();
  const old=disclosureAnimations.get(details),opening=old?!old.opening:!details.open;
  const from=details.getBoundingClientRect().height;
  old?.animation.cancel();
  if(opening)details.open=true;
  const computed=getComputedStyle(details);
  const to=opening?details.getBoundingClientRect().height:
    summary.getBoundingClientRect().height+['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,k)=>sum+(parseFloat(computed[k])||0),0);
  details.classList.add('disclosure-moving');
  const animation=details.animate([{height:from+'px'},{height:to+'px'}],{duration:260,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'});
  const record={opening,animation};disclosureAnimations.set(details,record);
  animation.onfinish=()=>{
    if(disclosureAnimations.get(details)!==record)return;
    disclosureAnimations.delete(details);details.open=opening;details.classList.remove('disclosure-moving');animation.cancel();
  };
});
let menuMotion=null;
function setMobileMenu(open){
  const panel=$('shell-nav'),button=$('shell-menu');
  if((button.getAttribute('aria-expanded')==='true')===open)return;
  const before=panel.getBoundingClientRect().height;
  const prior=menuMotion;menuMotion=null;prior?.cancel();
  button.setAttribute('aria-expanded',String(open));
  if(!matchMedia('(max-width:640px)').matches||prefersStill()||typeof panel.animate!=='function'){
    panel.classList.toggle('is-open',open);panel.classList.remove('disclosure-moving');return;
  }
  panel.classList.add('is-open','disclosure-moving');
  const style=getComputedStyle(panel),to=open?panel.getBoundingClientRect().height:0;
  const animation=panel.animate([
    {height:before+'px',opacity:open&&before===0?0:1,paddingTop:before===0?'0px':style.paddingTop,paddingBottom:before===0?'0px':style.paddingBottom},
    {height:to+'px',opacity:open?1:0,paddingTop:open?style.paddingTop:'0px',paddingBottom:open?style.paddingBottom:'0px'}
  ],{duration:260,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'});
  menuMotion=animation;animation.onfinish=()=>{
    if(menuMotion!==animation)return;menuMotion=null;panel.classList.toggle('is-open',open);panel.classList.remove('disclosure-moving');animation.cancel();
  };
}

function setView(next,{push=true}={}){
  if(!views.includes(next))return;
  if(next!==view){
    if(view==='wallet')walletDirectory.leave();
    view=next;merchantPage=view==='merchant';feedback='';
    if(push){
      const path=next==='merchant'?'/v2/merchant':next==='catalog'?'/v2':'/v2?view='+next;
      history.pushState(null,'',path);
    }
    setMobileMenu(false);
    render();
    if(view==='wallet'&&session.current)void refreshWalletWorkspace(false);
    if(view==='catalog'&&Date.now()-lastDirectoryCheck>=90000)void readDirectory();
    if(view==='subscriptions'&&session.current){if(Date.now()-lastPositionCheck>=45000)void readPosition(true);if(validPortfolio()&&Date.now()-lastPayPositionCheck>=45000)void readPayPositions();}
    if(view==='merchant'&&session.current){
      if(Date.now()-lastCreatorCheck>=90000)void readCreator();
      if(revenueTab&&Date.now()-lastRevenueCheck>=60000)void readRevenue();
    }
  }
}
function stakeListing(m){
  if(!merchantId.test(m?.merchantId)||!Array.isArray(m.offers))throw Error('merchant');
  return {id:m.merchantId,name:m.name,activationFee:m.activationFeeEnabled,
    offers:m.offers.map(o=>({id:o.offerId,name:o.name,lovelace:o.minimumLovelace,perks:o.perks,enabled:true}))};
}
async function syncPublicProfile(active){
  if(typedFallback)return;
  const token=generation;
  if(!active||profileLoading)return;
  profileLoading=true;render();
  try{
    const wallet=await session.snapshot({identityOnly:true});
    // Only V2 can discover the connected wallet's published ID and Pay settings without a prompt.
    const result=await request(API+'/public-profile',{wallet});
    const visible=result.profile;
    const detail=visible?.offers.length
      ? await request(merchantDirectory+'/'+visible.id).then(r=>stakeListing(r.merchant)).catch(()=>null)
      : null;
    if(await recheck(active,token)){
      if(result.profile){
        const mergeDrafts=(items,old)=>[...items,...(old??[]).filter(o=>o.enabled===false&&!items.some(x=>x.id===o.id))];
        const saved=profile?.id===result.profile.id?profile:null;
        if(detail&&detail.id!==visible.id)return;
        // If the Stake detail failed, keep the Pay editor available but require a signed refresh for Stake.
        const missing=visible.offers.length&&!detail;
        applyProfile({id:visible.id,name:detail?.name??visible.name,public:true,revision:missing?null:saved?.revision,
          activationFee:detail?.activationFee??visible.activationFee,offers:mergeDrafts(detail?.offers??[],saved?.offers),
          payOffers:mergeDrafts(visible.payOffers??[],saved?.payOffers)},true);
      }
      else if(profile?.public)applyProfile({...profile,public:false},true);
    }
  }catch{} // unlisted/private profiles still require the existing explicit proof
  finally{if(token===generation){profileLoading=false;render();}}
}
const openShops=new Set();
function renderMerchantMode(locked){
  renderRegistry(true);
  const pay=merchantMode==='pay',control=$('merchant-mode-switch');
  control.dataset.active=pay?'0':'1';
  control.setAttribute('aria-label',language?'Subscription mode':'訂閱方式');
  for(const b of control.querySelectorAll('[data-merchant-mode]'))b.setAttribute('aria-pressed',String(b.dataset.merchantMode===merchantMode));
  $('plan-mode-help').textContent=t(pay?'customPayHelp':'customStakeHelp');
  $('add-plan').hidden=pay;
  $('add-plan').disabled=!profile||locked||profileLoading||$('tier-fields').childElementCount>=maxStakeOffers;
  $('tier-fields').hidden=pay;$('pay-tier-fields').hidden=!pay;
  $('activation-fee').closest('label').hidden=pay;
  if(pay)$('activation-help').hidden=true;
  for(const section of [$('tier-fields'),$('pay-tier-fields')]){
    for(const el of section.querySelectorAll('input,textarea'))el.disabled=!profile||locked||profileLoading;
  }
  for(const el of document.querySelectorAll('[data-amount-copy]'))el.textContent=t(el.dataset.amountCopy);
}
function renderMarketMode(){
  const supported=marketMode!=='yield',pay=marketMode==='pay';
  const control=$('market-mode-switch');
  control.dataset.active=String(marketModeTabs.indexOf(marketMode));
  control.setAttribute('aria-label',language?'Subscription mode':'訂閱方式');
  for(const button of control.querySelectorAll('[data-market-mode]'))button.setAttribute('aria-pressed',String(button.dataset.marketMode===marketMode));
  const mode=pay?'Pay':supported?'Stake':'Yield';
  $('mode-heading').textContent=t('mode'+mode+'Title');
  $('mode-description').textContent=t('mode'+mode+'Body');
  $('stake-directory').hidden=!supported;
  $('tier-mainnet').hidden=true;
  $('directory-status').hidden=!supported;
  $('retry').hidden=!supported;
  const status=pay?payDirectoryState:directoryState,items=pay?payListings:listings;
  $('directory-status').textContent=status==='ready'?'':t(status);
  $('shared-help').textContent=status==='ready'&&!items.length?t(pay?'payEmpty':'emptyDirectory'):'';
  refreshState('retry',status==='checking');
}
function renderCatalogue() {
  renderRegistry(false);
  const pay=marketMode==='pay',items=pay?payListings:listings;
  const key=JSON.stringify([marketMode,items,language,autopayConfig?.periodMs,shop,selectedTier,busy,receiptState,membershipGroups.map(g=>[g.shop,g.positions.map(p=>p.tier)]),payMemberships,autopayPositions]);
  if(key===directoryRenderKey)return;
  directoryRenderKey=key;
  $('shared-list').replaceChildren(...items.map(entry=>{
    const row=make('details');
    row.className='merchant-listing';
    row.dataset.shop=entry.id;
    row.open=entry.id===shop || openShops.has(marketMode+':'+entry.id);
    const summary=make('summary');
    const name=make('strong',entry.name);
    const count=make('span',entry.offers.length+(language?' tiers':' 個檔位'));
    count.className='merchant-listing-count';summary.append(name,count);row.append(summary);
    row.ontoggle=()=>{if(row.open)openShops.add(marketMode+':'+entry.id);else openShops.delete(marketMode+':'+entry.id)};
    const grid=make('div');grid.className='directory-plan-grid';
    for (const perk of entry.offers) {
      const tier=!pay&&opaqueOffer(perk.id)?perk:getTier(perk.id),amountValue=offerAmount(perk,marketMode);
      if (!tier||!amountValue) continue;
      const title=pay?tier.id:perk.name||tier.id;
      const card=button(null,()=>choose(entry.id,tier.id,pay?'pay':'stake'));
      card.className='directory-plan-tile';
      const auto=pay?autopayPositions.find(g=>g.shop===entry.id&&autoLive(g)):null;
      const membership=pay?(auto??payMemberships.find(g=>g.shop===entry.id&&payEligible(g))):membershipGroups.find(g=>g.shop===entry.id);
      const current=pay?membership?.tier===tier.id:membership?.positions.some(p=>p.tier===tier.id);
      card.dataset.selected=String(Boolean(current)||entry.id===shop&&tier.id===selectedTier);
      card.dataset.subscribed=String(Boolean(current));
      card.dataset.unavailable=String(Boolean(!pay&&membership&&!current));
      card.setAttribute('aria-label',entry.name+' · '+title+' · '+tAda(amountValue)+' · '+t(pay&&current?'payRenew':!pay&&membership?'already-subscribed':'join'));
      const amount=make('span',tAda(amountValue));amount.className='directory-plan-amount';
      if(pay){const period=make('small',autopayConfig?' · '+payPeriodLabel(autopayConfig.periodMs):language?' / 30 days':' / 30 天');period.className='plan-period';amount.append(period);}
      const perks=make('span',perk.perks);perks.className='directory-plan-meta';
      const heading=make('span',title);heading.className='tier-card-title';
      const arrow=make('span','↗');arrow.className='tier-card-arrow';arrow.setAttribute('aria-hidden','true');
      card.append(heading,amount,perks,arrow);
      if(current){const status=make('span',t(pay?(auto?autopayLabel(auto):autopayConfig?'payActive':'payRenew'):'subscribed'));status.className='tier-card-subscribed';card.append(status);}
      grid.append(card);
    }
    row.append(grid);return row;
  }));
}
let rewardCounters=[];
function updateRewardCounters(){
  if(document.hidden)return;
  const now=Date.now();
  for(const {value,note,position:p} of rewardCounters){
    const estimated=estimateEpochReward(p.lovelace,p.rewardWindow,now,p.rewardRate?.annualRate);
    const next=estimated===null?(p.rewardActive?'—':'0.000000000'):estimated.toFixed(9);
    if(value.textContent!==next){
      // A quiet pulse on the digits, without reflow or distracting full-card motion.
      if(value.textContent&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        value.animate?.([{opacity:.78,transform:'translateY(1px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'ease-out'});
      value.textContent=next;
    }
    const stale=estimated!==null&&now>=Math.min(p.rewardWindow.endMs,p.rewardWindow.observedMs+120000);
    const status=t(estimated===null?(p.rewardActive?'rewardUnavailable':'rewardWaiting'):stale?'rewardStale':'rewardActive');
    const rate=p.rewardRate;
    const rateText=Number.isFinite(rate?.annualRate)?t('rewardRate')+' '+(rate.annualRate*100).toFixed(2)+'% · Epoch '+rate.fromEpoch+'–'+rate.toEpoch:t('rewardRateUnavailable');
    const dailyText=Number.isFinite(rate?.annualRate)?'\n'+t('rewardDaily')+' '+(Number(p.lovelace)/1e6*rate.annualRate/365).toFixed(6)+' tADA':'';
    const help=status+'\n'+rateText+dailyText+'\n'+t('rewardBasis');
    if(note.textContent!==help)note.textContent=help;
  }
}
function renderSubscriptionOverview(){
  const positions=membershipGroups.flatMap(g=>g.positions.map(p=>({group:g,p})));
  const connected=Boolean(session.current);
  const stakeKnown=connected&&['eligible','pending','inactive'].includes(memberState);
  const payKnown=connected&&validPortfolio()&&payMemberState==='ready';
  const stakeTotal=positions.reduce((sum,{p})=>sum+(/^\d+$/.test(p.lovelace)?BigInt(p.lovelace):0n),0n);
  const currentPay=payMemberships.filter(payEligible).concat(autopayPositions.filter(autoEligible)),payKnownAmounts=currentPay.every(p=>/^\d+$/.test(String(p.lovelace??'')));
  const payTotal=currentPay.reduce((sum,p)=>sum+(/^\d+$/.test(String(p.lovelace??''))?BigInt(p.lovelace):0n),0n);
  const livePay=payMemberships.filter(p=>payEligible(p)||hash32.test(p.pendingTxHash??''));
  const liveAuto=autopayPositions.filter(autoLive);
  const totalCount=membershipGroups.filter(g=>g.positions.length).length+new Set([...livePay,...liveAuto].map(p=>p.shop)).size;
  $('subscription-total').textContent=stakeKnown&&payKnown&&payKnownAmounts?tAda(stakeTotal+payTotal):'—';
  $('subscription-count').textContent=stakeKnown&&payKnown?String(totalCount):'—';
  $('stake-subtotal').textContent=stakeKnown?tAda(stakeTotal):'—';
  $('pay-subtotal').textContent=payKnown&&payKnownAmounts?tAda(payTotal):'—';
  $('stake-empty').hidden=positions.length>0;
  $('stake-empty').textContent=connected?t(memberState==='checking'?'checking':memberState==='unknown'?'updateFailed':'noMemberships'):t('noWallet');
  $('subscription-events').hidden=!connected||!(positions.length||livePay.length||liveAuto.length);
  if($('subscription-events').hidden){$('subscription-event-list').replaceChildren();return;}
  const rows=[];
  for(const {group,p} of positions){
    const row=make('div');row.className='subscription-event';
    const mark=make('span',p.reason==='eligible'?'✓':'·');mark.className='event-mark';mark.setAttribute('aria-hidden','true');
    const details=make('div');details.className='event-copy';
    details.append(make('h4',group.merchantName+' · '+(p.offerName??(opaqueOffer(p.tier)?tAda(p.lovelace):p.tier))),
      make('p',t(p.reason==='eligible'?'eventVerified':p.reason==='notAvailable'?'eventInactive':p.reason==='pendingConfirmation'?'eventUnconfirmed':'eventWaiting')));
    row.append(mark,details,make('span',tAda(p.lovelace)));rows.push(row);
    if(p.rewardActive&&Number.isSafeInteger(p.rewardWindow?.endMs)&&p.rewardWindow.endMs>0){
      const future=make('div');future.className='subscription-event event-estimated';
      const date=new Date(p.rewardWindow.endMs);
      const month=make('span',date.toLocaleDateString(language?'en-US':'zh-TW',{month:'short'}));
      const day=make('strong',String(date.getDate()));
      const calendar=make('span');calendar.className='event-calendar';calendar.append(month,day);
      const description=make('div');description.className='event-copy';description.append(make('h4',t('eventWindow')),make('p',group.merchantName+' · '+(p.offerName??(opaqueOffer(p.tier)?tAda(p.lovelace):p.tier))));
      future.append(calendar,description,make('span',t('eventEstimate')));rows.push(future);
    }
  }
  for(const p of livePay){
    const row=make('div');row.className='subscription-event';
    const mark=make('span',payEligible(p)?'✓':'·');mark.className='event-mark';mark.setAttribute('aria-hidden','true');
    const details=make('div');details.className='event-copy';
    const shopName=p.merchantName??payListings.find(x=>x.id===p.shop)?.name??t('shopUnknown');
    details.append(make('h4',shopName+(p.tier?' · '+p.tier:'')+' · Pay'),make('p',t(p.pendingTxHash?'payEventPending':'payEventActive')));
    const amount=p.pendingTxHash?p.pendingLovelace:p.lovelace;
    row.append(mark,details,make('span',/^\d+$/.test(String(amount??''))?tAda(amount):'—'));rows.push(row);
    if(payEligible(p)&&Number.isSafeInteger(p.expiresAt)){
      const future=make('div');future.className='subscription-event';
      const d=new Date(p.expiresAt),cal=make('span');cal.className='event-calendar';
      cal.append(make('span',d.toLocaleDateString(language?'en-US':'zh-TW',{month:'short'})),make('strong',String(d.getDate())));
      const detail=make('div');detail.className='event-copy';detail.append(make('h4',t('payEventExpiry')),make('p',shopName+' · Pay'));
      future.append(cal,detail,make('span',d.toLocaleDateString(language?'en-US':'zh-TW')));rows.push(future);
    }
  }
  for(const item of liveAuto){
    const row=make('div');row.className='subscription-event';
    const mark=make('span',autoEligible(item)?'✓':'·');mark.className='event-mark';mark.setAttribute('aria-hidden','true');
    const d=make('div');d.className='event-copy';d.append(make('h4',(item.merchantName??t('shopUnknown'))+' · Pay'),make('p',t(autopayLabel(item))));
    row.append(mark,d,make('span',autoEligible(item)?tAda(item.lovelace):'—'));rows.push(row);
    if(Number.isSafeInteger(item.nextDue)&&item.nextDue>0){const e=make('div');e.className='subscription-event event-estimated';const v=make('div');v.className='event-copy';v.append(make('h4',t('payAutoNext')),make('p',item.merchantName??t('shopUnknown')));e.append(make('span','↻'),v,make('span',displayDate(item.nextDue)));rows.push(e);}
  }
  $('subscription-event-list').replaceChildren(...rows);
}
function renderPosition() {
  const panel=$('member-rewards'),key=language+':'+session.current?.address;
  if(panel.registryKey!==key){panel.registryKey=key;panel.replaceChildren();rewardPanel(panel,false);}
  const state=!session.current?'noWallet':portfolioAuthorizing?'portfolioConnecting':memberState==='checking'||payMemberState==='checking'?'checking':memberState==='unknown'||payMemberState==='unknown'?'updateFailed':'';
  $('position-result').hidden=!state;
  $('position-result').textContent=state?t(state):'';
  rewardCounters=[];
  renderSubscriptionOverview();
  $('positions').replaceChildren(...membershipGroups.flatMap(group=>group.positions.map(p=>{
    const row=make('div');row.className='evergreen-offer';
    const label=make('p',group.merchantName+' · '+(p.offerName??(opaqueOffer(p.tier)?tAda(p.lovelace):p.tier)));
    const amount=make('p',tAda(p.lovelace));amount.className='position-amount';
    const status=make('p',t('statusLabel')+': '+t(p.reason==='eligible'&&!p.rewardActive?'activeWaitingReward':p.reason??(p.confirmed?'pending':'pendingConfirmation')));status.className='position-status';
    const actions=make('div');actions.className='position-actions';
    actions.append(button(t('exit'),()=>prepare({action:'exit',shop:group.shop,tier:p.tier,txHash:p.txHash,outputIndex:p.outputIndex})));
    const summary=make('div');summary.className='position-summary';summary.append(label,amount,status);
    const yieldPanel=make('div');yieldPanel.className='position-yield';
    const yieldHeader=make('div');yieldHeader.className='position-yield-header';
    const yieldLabel=make('p',t('rewardHeading'));yieldLabel.className='position-yield-label';
    const help=make('button','?');help.type='button';help.className='position-yield-info';
    help.setAttribute('aria-label',t('rewardInfo'));help.setAttribute('aria-expanded','false');
    const tooltipId='reward-info-'+p.txHash+'-'+p.outputIndex;
    help.setAttribute('aria-describedby',tooltipId);
    help.onclick=()=>help.setAttribute('aria-expanded',help.getAttribute('aria-expanded')==='true'?'false':'true');
    help.onkeydown=e=>{if(e.key==='Escape'){help.setAttribute('aria-expanded','false');help.blur();}};
    yieldHeader.append(yieldLabel,help);
    const numberLine=make('div');numberLine.className='position-yield-number';
    const value=make('span');value.className='position-yield-value';
    numberLine.append(value,make('span','tADA'));
    const note=make('p');note.className='position-yield-tooltip';note.id=tooltipId;note.setAttribute('role','tooltip');
    yieldPanel.append(yieldHeader,numberLine,note);
    rewardCounters.push({value,note,position:p});
    const footer=make('div');footer.className='position-footer';footer.append(actions);
    row.append(summary,yieldPanel,footer);
    return row;
  })));
  updateRewardCounters();
  renderPayPositions();
}
function renderPayPositions(){
  v3Wallet.render();
  const section=$('pay-memberships');
  section.hidden=false;
  $('pay-verify').hidden=!session.current||validPortfolio()||portfolioAuthorizing;
  $('pay-verify').disabled=busy||receiptState==='awaiting';
  if(!session.current){$('pay-positions').replaceChildren(make('p',t('noWallet')));return;}
  const rows=payMemberships.map(item=>{
    const row=make('article');row.className='pay-position-card';
    const top=make('div');top.className='pay-position-top';
    const texts=make('div');
    texts.append(make('h4',(item.merchantName??payListings.find(x=>x.id===item.shop)?.name??t('shopUnknown'))+(item.tier?' · '+item.tier:'')));
    const expires=Number(item.expiresAt??item.lastExpiredAt);
    const state=payEligible(item)?'payActive':item.pendingTxHash?'payPending':'payExpired';
    texts.append(make('p',t(state)+(Number.isFinite(expires)&&expires>0?' · '+t('payExpires')+' '+new Date(expires).toLocaleDateString(language?'en-US':'zh-TW') : '')));
    if(item.pendingTxHash){texts.append(make('p',t('payApprovalPending')));}
    top.append(texts);
    const value=item.lovelace??item.pendingLovelace;
    if(/^\d+$/.test(String(value??''))){const price=make('strong',tAda(value));price.className='pay-position-price';top.append(price);}
    row.append(top);
    if(!item.pendingTxHash&&memberFeeTerms(autopayConfig)&&autopayConfig.enrollmentOpen===true&&!payEligible(item)&&item.tier&&payListings.some(x=>x.id===item.shop&&x.offers.some(o=>o.id===item.tier))){
      const actions=make('div');actions.className='position-actions';
      actions.append(button(t(autopayConfig?'payMethodAuto':'payRenew'),()=>choose(item.shop,item.tier,'pay')));row.append(actions);
    }
    return row;
  });
  for(const item of autopayPositions){
    const row=make('article');row.className='pay-position-card autopay-position-card';
    const top=make('div');top.className='pay-position-top';
    const texts=make('div');texts.append(make('h4',(item.merchantName??payListings.find(x=>x.id===item.shop)?.name??t('shopUnknown'))+(item.tier?' · '+item.tier:'')),make('p',t('payMethodAuto')+' · '+t(autopayLabel(item))));top.append(texts);
    if(amountOK(item.lovelace)){const amount=make('strong',tAda(item.lovelace));amount.className='pay-position-price';top.append(amount);}row.append(top);
    const facts=make('dl');facts.className='autopay-facts';
    const fact=(label,value)=>{if(value==null)return;facts.append(make('dt',t(label)),make('dd',value));};
    const feeDetails=memberFeePosition(item);
    fact('payAutoRemaining',feeDetails?tAda(feeDetails.unusedPrincipal):amountOK(item.remainingLovelace)?tAda(item.remainingLovelace):null);
    if(feeDetails){
      fact('payAutoFeeRemaining',tAda(feeDetails.unusedFee));
      fact('payAutoFeePaid',tAda(feeDetails.networkFeePaid));
    }else if(memberFeeRecord(item)){texts.append(make('p',t('payAutoUnknownFees')));}
    else if(item.recoveryReceipt?.scheme==='dyad-autopay-v1')texts.append(make('p',t('payAutoLegacy')));
    fact('payAutoLedger',amountOK(item.refundableLovelace)&&BigInt(item.refundableLovelace)>0n&&amountOK(item.reserveLovelace)?tAda(item.reserveLovelace):null);
    if(feeDetails)fact('payAutoRefundable',tAda(feeDetails.refundable));
    fact('payAutoPeriodsLeft',Number.isSafeInteger(item.remainingCycles)?String(item.remainingCycles):null);
    fact('payAutoNext',item.nextDue?displayDate(item.nextDue):null);
    fact('payAutoPaidUntil',item.paidUntil?displayDate(item.paidUntil):null);
    if(facts.children.length)row.append(facts);
    const actions=make('div');actions.className='position-actions autopay-actions';
    if(validPortfolio()&&payMemberState==='ready'&&item.recoveryReceipt?.scheme===autopayConfig?.scheme&&item.recoveryReceipt?.policy===autopayConfig?.policy&&item.confirmed===true&&amountOK(item.refundableLovelace)&&BigInt(item.refundableLovelace)>0n)actions.append(button(t('payAutoCancel'),()=>prepare({action:'autopay-cancel',shop:item.shop,tier:item.tier,vaultId:item.vaultId,refundLovelace:item.refundableLovelace})));
    if(validRecovery(item.recoveryReceipt))actions.append(button(t('payAutoDownload'),()=>exportRecovery(item.recoveryReceipt)));
    if(actions.children.length)row.append(actions);rows.push(row);
  }
  if(!rows.length)rows.push(make('p',t(portfolioAuthorizing?'portfolioConnecting':!validPortfolio()?'portfolioRetryHint':payMemberState==='checking'?'checking':payMemberState==='unknown'?'payUnavailable':'payNoMemberships')));
  else if(!validPortfolio())rows.unshift(make('p',t('payStale')));
  $('pay-positions').replaceChildren(...rows);
}
function updateRevenueCounter(){
  if(!merchantPage||!revenueTab||!revenueData)return;
  const d=revenueData,now=Date.now(),amount=d.activeLovelace;
  const est=d.unknownLovelace!=='0'?null:amount==='0'?0:estimateEpochReward(amount,d.rewardWindow,now,d.activePoolRate?.annualRate);
  $('revenue-stream').textContent=est===null?'—':est.toFixed(9)+' tADA';
  const stale=d.rewardWindow&&now>=Math.min(d.rewardWindow.endMs,d.rewardWindow.observedMs+120000);
  $('revenue-stream-note').textContent=t(d.unknownLovelace!=='0'?'rewardUnavailable':amount==='0'?'rewardWaiting':stale?'rewardStale':'revenueEstimateNote');
}
function renderRevenue(){
  $('merchant-settings-tab').parentElement.dataset.active=revenueTab?'1':'0';
  $('merchant-settings-tab').setAttribute('aria-pressed',String(!revenueTab));
  $('merchant-revenue-tab').setAttribute('aria-pressed',String(revenueTab));
  $('merchant-settings-view').hidden=revenueTab;
  $('merchant-revenue-view').hidden=!revenueTab;
  refreshState('refresh-revenue',revenueLoading,!session.current);
  const d=revenueData;
  $('revenue-data').hidden=!d;
  $('revenue-status').textContent=!session.current?t('revenueConnect'):revenueLoading?t('checking'):revenueError?t(revenueError):'';
  $('revenue-updated').textContent=d?t('revenueUpdated')+' · '+new Date(d.observedAt).toLocaleString(language?'en-US':'zh-TW',{hour:'2-digit',minute:'2-digit'})+' · Epoch '+d.epoch:'';
  syncMobileChrome();
  $('pay-revenue-connect').hidden=!session.current||validPortfolio()||portfolioAuthorizing;$('pay-revenue-verify').disabled=busy||receiptState==='awaiting';
  const payRevenue=d?.payRevenue;
  const payTotal=payRevenue?.confirmedLovelace??d?.payConfirmedTotal??d?.payConfirmedLovelace;
  const payMembers=payRevenue?.activeMembers??d?.payActiveMembers;
  $('pay-revenue').hidden=!(validPortfolio()&&/^\d+$/.test(String(payTotal??''))&&Number.isSafeInteger(payMembers));
  if(!$('pay-revenue').hidden){$('pay-revenue-total').textContent=tAda(payTotal);$('pay-revenue-members').textContent=String(payMembers);$('pay-revenue-note').textContent=t(d?.payRevenueCoverage==='retained-plus-new'?'payRevenuePartial':'payRevenueNote');}
  if(!d)return;
  for(const [id,key] of Object.entries({available:'accountAvailableLovelace',activation:'activationLovelace',principal:'principalLovelace',active:'activeLovelace',pending:'pendingLovelace',unknown:'unknownLovelace',earned:'accountRewardsLovelace',withdrawn:'accountWithdrawnLovelace'}))
    $('revenue-'+id).textContent=tAda(d[key]);
  $('revenue-members').textContent=d.memberCount+' '+t('revenueMemberUnit');
  $('revenue-joins').textContent=d.joinCount;
  $('revenue-apr').textContent=Number.isFinite(d.currentPoolRate?.annualRate)?(d.currentPoolRate.annualRate*100).toFixed(2)+'%':'—';
  const total=Number(d.principalLovelace);
  let x=0;for(const key of ['active','pending','unknown']){const share=total?100*Number(d[key+'Lovelace'])/total:0;const segment=$('revenue-bar-'+key);segment.setAttribute('x',String(x));segment.setAttribute('width',String(share));x+=share;}
  const counts=new Map((profile?.offers??[]).map(o=>[o.id,0]));
  for(const item of d.tiers)if(item.members)counts.set(item.id,item.members);
  $('revenue-tiers').replaceChildren(...Array.from(counts,([id,members])=>{
    const row=make('div');row.append(make('span',profile?.offers.find(o=>o.id===id)?.name??id),make('strong',String(members)));return row;
  }));
  updateRevenueCounter();
}
async function readRevenue(){
  if(typedFallback)return;
  const active=session.current,token=generation;
  if(!active||revenueLoading||!revenueTab)return;
  revenueLoading=true;lastRevenueCheck=Date.now();revenueError=null;renderRevenue();
  try{
    const wallet=await session.snapshot({identityOnly:true});
    const result=await request(API+'/merchant-revenue',{wallet,...(validPortfolio()?{accessPass:portfolioPass}:{})});
    if(!await recheck(active,token))return;
    const d=result.revenue;
    if(!d||!Number.isSafeInteger(d.memberCount)||!Array.isArray(d.tiers)||
      !['principalLovelace','activeLovelace','pendingLovelace','unknownLovelace','activationLovelace','accountRewardsLovelace','accountWithdrawnLovelace','accountAvailableLovelace'].every(k=>/^[0-9]+$/.test(d[k])))throw Error('revenue');
    revenueData=d;
  }catch(e){
    if(token===generation){revenueError=e?.code==='merchant-unregistered'?'revenueEmpty':'updateFailed';if(revenueError==='revenueEmpty')revenueData=null;}
  }finally{if(token===generation){revenueLoading=false;renderRevenue();}}
}
function addPlanField(offer,pay=false){
  const tier=offer??{id:newStakeOfferId()},prefix=pay?'pay-':'';

  const field=make('div');field.className='evergreen-tier';
  const label=make('label'),check=make('input');
  check.type='checkbox';check.id=prefix+'enable-'+tier.id;
  field.dataset.offerId=tier.id;
  check.checked=!pay&&offer?.enabled!==false;
  const tierName=make('span',pay?tier.id:t('planEnabled'));
  if(!pay)tierName.dataset.text='planEnabled';tierName.className='tier-name';
  label.append(check,tierName);
  const amountLabel=make('label');amountLabel.htmlFor=prefix+'amount-'+tier.id;
  amountLabel.dataset.amountCopy=pay?'payAmountLabel':'stakeAmountLabel';
  const amountWrap=make('div');amountWrap.className='tier-input-wrap';
  const amount=make('input');amount.type='text';amount.inputMode='decimal';amount.autocomplete='off';amount.id=amountLabel.htmlFor;
  amount.maxLength=19;amount.placeholder=pay?'0.00':'2';amount.value=pay||!offer?'':amountInput(offerAmount(offer,'stake'));
  amountWrap.append(amount,make('span','tADA'));
  const desc=make('label');desc.htmlFor=prefix+'perks-'+tier.id;if(pay)desc.dataset.tierCopy='';
  else {desc.dataset.text='planDescription';desc.textContent=t('planDescription');amountLabel.textContent=t('stakeAmountLabel');}
  const textarea=make('textarea');textarea.id=desc.htmlFor;textarea.maxLength=120;textarea.rows=2;
  field.append(label);
  if(!pay){
    const name=make('input'),caption=make('label',t('planName'));
    name.id='name-'+tier.id;name.maxLength=64;name.value=offer?.name??'';
    name.autocomplete='off';caption.htmlFor=name.id;caption.dataset.text='planName';
    field.append(caption,name);
    textarea.maxLength=200;textarea.value=offer?.perks??'';
  }
  field.append(amountLabel,amountWrap,desc,textarea);
  $(pay?'pay-tier-fields':'tier-fields').append(field);
  return field;

}
function profileStorageKey(){const id=walletIdentity(session.current?.address);return id?'dyad-evergreen:merchant:'+id.payment+':'+id.stake:null;}
function applyProfile(value,persist=false) {
  profile=value;
  applyPayProfile(value);
  $('merchant-name').value=profile?.name??'';
  if(persist){try{const key=profileStorageKey();if(key){if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);}}catch{}}

  if($('activation-fee'))$('activation-fee').checked=profile?.activationFee===true;
  $('tier-fields').replaceChildren();
  for(const offer of profile?.offers.length?profile.offers:[null])addPlanField(offer);
}
function applyPayProfile(value){
  for(const tier of tiers){
    const offer=value?.payOffers?.find(x=>x.id===tier.id);
    $('pay-enable-'+tier.id).checked=Boolean(offer&&offer.enabled!==false);
    $('pay-perks-'+tier.id).value=offer?.perks??'';
    $('pay-amount-'+tier.id).value=offer?amountInput(offerAmount(offer,'pay')):'';
  }
}
function clearWallet(state,{retainPortfolio=false}={}) {
  typedFallback=null;nativeProductDraft=null;
  walletDirectory.leave();
  stopNativeProofTimer();nativeProofPhase='';
  if(!retainPortfolio&&session.current&&portfolioPass){const address=session.current.address,pass=portfolioPass;
    void request(API+'/pay-portfolio-revoke',{wallet:{networkId:0,changeAddress:address},accessPass:pass}).catch(()=>{});
  }
  generation++;positionRequest++;foregroundJobs.clear();successNotice=null;freshJoin=null;freshReceipt=null;receiptChecking=false;creatorRequest=false;waitDismissed=false;manualWaitOpen=false;resetIsland();
  session.disconnect();
  v3Wallet.clear();
  closePayMethod();
  clearHostedConnection();
  clearNativeConnection();
  nativeHandoff.clear();
  walletState=state;
  memberState=creatorState='noWallet';
  merchantChain=observed=quote=receipt=receiptState=null;membershipGroups=[];receiptArchive=[];payMemberships=[];autopayPositions=[];portfolioPass=null;portfolioExpiry=0;portfolioAuthorizing=false;payMemberState='noWallet';payPositionRequest++;applyPayProfile(null);
  profileLoading=false;revenueData=null;revenueLoading=false;revenueError=null;lastRevenueCheck=0;
  busy=false;
  feedback='';
  applyProfile(null);
  render();
}
async function recheck(active,generationAtStart=generation) {
  if (session.current!==active || generationAtStart!==generation) return false;
  try { await session.snapshot({identityOnly:true}); }
  catch { if(generationAtStart===generation){if(active.id===nativeWalletId&&typedFallback)await typedFallback();else if(session.current===active||!session.current)clearWallet(nativeIdentity()?'nativeSameTabExpired':'changed');} return false; }
  return generationAtStart===generation && session.current===active;
}
const nativeTxIssues={'wallet-current-precheck':'nativeTxCurrentIdentity','wallet-current-postcheck':'nativeTxCurrentIdentity','wallet-current-session':'nativeTxCurrentIdentity','wallet-current-owner':'nativeTxCurrentIdentity','wallet-current-binding':'nativeTxCurrentBinding','wallet-current-capability':'nativeTxCurrentCapability','wallet-current-hidden':'nativeTxCurrentHidden','wallet-current-aborted':'nativeTxCurrentAborted','wallet-service-denied':'nativeTxDenied','wallet-request-denied':'nativeTxDenied','wallet-service-unavailable':'nativeTxService','wallet-service-timeout':'nativeTxTimeout','wallet-request-timeout':'nativeTxTimeout','wallet-clock-unavailable':'nativeTxClock','wallet-chain-unavailable':'nativeTxChain'};
async function connect(providerId,options={}) {
 const completed=options.completed??null,product=options.product??null,stake=options.stake??null;
 const nativeRead=providerId===nativePublicWalletId,typed=providerId===nativeWalletId,native=nativeRead||typed;
 const kept=typed&&session.current?.api?.nativeHandoffReadOnly===true&&validPortfolio()&&session.current.address===(product?.owner??stake?.owner)?{active:session.current,address:session.current.address,accessPass:portfolioPass,accessPassExpiresAt:portfolioExpiry,view}:null;
 if(typed&&(!kept||!nativeWalletAvailable()||!product&&!stake||(stake&&!nativeHandoff.productReady('stake'))||(product&&!nativeHandoff.productReady('pay')))){feedback='nativeSameTabReadOnly';render();return;}
 clearWallet(typed?'nativeTxConnecting':nativeRead&&completed?'nativeSameTabReturning':'connecting',{retainPortfolio:!!kept});
 const token=generation;
 if(nativeRead&&!completed){
  if(!publicPreprod||!nativeSameTabReady){clearWallet('nativeSameTabFailed');return;}
  try{await nativeHandoff.begin(view,{switchWallet:options.switchWallet===true});}catch{if(token===generation)clearWallet('nativeSameTabFailed');}return;
 }
 const hosted=providerId===walletProviderID;
 if(hosted&&publicPreprod&&options.legacyWallet!==true){clearWallet('googleFailed');return;}
 let providers;
 let restorePromise=null;
 const restore=(reason,meta)=>{
  if(restorePromise)return restorePromise;
  if(!kept||token!==generation)return Promise.resolve();
  // Invalidate typed RPC continuations, never revoke the retained read-only pass.
  const restoredGeneration=++generation;
  typedFallback=null;nativeProductDraft=null;
  positionRequest++;payPositionRequest++;creatorRequest=false;profileLoading=false;receiptChecking=false;
  busy=false;session.disconnect();clearNativeConnection();
  restorePromise=(async()=>{
   if(Date.now()+5000>=kept.accessPassExpiresAt||!await session.restoreReadOnly(kept.active)){
    const tx=receipt;
    let terminal=tx?.kind==='stake-to-perk'&&['included','expired'].includes(receiptState)?receiptState:null;
    if(!terminal&&tx?.kind==='stake-to-perk'&&receiptState==='awaiting'&&restoredGeneration===generation){
     const evidence=await readKnownNativeStpReceipt(kept.active,tx);
     if(restoredGeneration!==generation||receipt!==tx)return;
     if(evidence&&knownLocalNativeStp(kept.active,tx)){
      // The old read-only authorization expired, so only the locally scoped
      // receipt/archive can be updated. Do not touch any signer/chain journal.
      try{
       const key=receiptKeyFor(kept.address),archiveKey=receiptArchiveKeyFor(kept.address);
       const rows=JSON.parse(localStorage.getItem(archiveKey))??[],prior=Array.isArray(rows)?rows.find(r=>r.txHash===tx.txHash):null;
       const stored={...tx,status:evidence.status};
       if(evidence.status==='included')stored.block=evidence.block;else delete stored.block;
       const record=safeReceipt({...prior,...stored,checkedAt:Date.now()});
       localStorage.setItem(key,JSON.stringify(stored));
       if(record&&Array.isArray(rows))localStorage.setItem(archiveKey,JSON.stringify([...rows.filter(r=>r.txHash!==tx.txHash),record].slice(-1000)));
      }catch{}
      terminal=evidence.status;
      }
    }
    if(restoredGeneration===generation){
     clearWallet('nativeSameTabExpired');
     if(terminal==='included'){nativeReceiptDone(tx);render();}
     else if(terminal==='expired'){feedback='receiptExpired';render();}
    }
    return;
   }
   if(restoredGeneration!==generation)return;
   portfolioPass=kept.accessPass;portfolioExpiry=kept.accessPassExpiresAt;walletState='connected';payMemberState='checking';
   const deliberate=reason==='wallet-action-complete',declined=reason==='wallet-action-declined';
   feedback=deliberate?'':declined?'sign-cancelled':reason==='wallet-action-finalizing'?'nativeTxFinalizing':reason==='wallet-action-pending'?'receiptWaiting':reason==='wallet-action-expired'?'receiptExpired':nativeTxIssues[reason]??(meta?.actionDispatched===false?'nativeTxNotStarted':'nativeTxDisconnected');
   render();walletUi.connected();
   if(view==='wallet')void refreshWalletWorkspace(false);
   void readPayPositions();void readPosition();
   if(receipt?.kind==='stake-to-perk'&&receiptState==='awaiting'&&reason!=='wallet-action-finalizing'&&reason!=='wallet-service-unavailable')void checkReceipt({publicOnly:true});
  })();
  return restorePromise;
 };
 if(typed)typedFallback=restore;
 try{providers=typed?{[nativeWalletId]:getNativeWalletProvider({onDisconnect:restore,rail:stake?'stake':'pay'})}:nativeRead?{[nativePublicWalletId]:nativeHandoff.provider(completed)}:hosted?{[walletProviderID]:getHostedWalletProvider()}:window.cardano;}
 catch{if(nativeRead)void nativeHandoff.revoke(completed);if(typed)return restore();if(token===generation)clearWallet(native?'nativeSameTabFailed':'googleFailed');return;}
 const result=await session.connect(providers,providerId,{identityOnly:native});
 if(token!==generation){if(nativeRead)void nativeHandoff.revoke(completed);return;}
 if(!session.current||!walletIdentity(session.current.address)||nativeRead&&session.current.address!==completed.address){
  if(nativeRead)void nativeHandoff.revoke(completed);if(typed)return restore();
  clearWallet(native?'nativeSameTabFailed':({denied:'denied','wrong-network':'wrong',missing:'missing'}[result.state]??(hosted?'googleFailed':'error')));return;
 }
 if(typed){
  if(session.current.address!==kept.address||stake&&(!stpCapability(session.current.api.nativeStpProduct)||session.current.api.nativeStpProductStatusEnabled!==true)||product&&!sameNativePayOwner(session.current,kept.address,{statusOnly:product.draft.action==='status'}))return restore();
  portfolioPass=kept.accessPass;portfolioExpiry=kept.accessPassExpiresAt;payMemberState='checking';
  if(product)nativeProductDraft={...product,active:session.current};
 }
  walletState='connected';
  if(completed){
    if(session.current.address!==completed.address){clearWallet('nativeSameTabFailed');return;}
    portfolioPass=completed.accessPass;portfolioExpiry=completed.accessPassExpiresAt;payMemberState='checking';nativeProofPhase='';
  }
  try{
    const stored=JSON.parse(localStorage.getItem(profileStorageKey()));
    if(merchantId.test(stored?.id??'')&&typeof stored.name==='string'&&Array.isArray(stored.offers)&&typeof stored.public==='boolean')applyProfile(stored);
  }catch{}
  loadReceiptArchive();
  const choice=product||stake?null:pendingChoice;pendingChoice=null;
  try {
    const previous=JSON.parse(localStorage.getItem(receiptKey()));
    if (hash32.test(previous?.txHash) && (previous.owner==null||previous.owner===session.current.address) && (!nativeRead||previous.kind==='stake-to-perk') && ['join','exit','stake','pay','autopay-open','autopay-cancel'].includes(previous.action) &&
        (!previous.expiresAtSlot || Number.isSafeInteger(previous.expiresAtSlot))) {
      receipt=previous;
      receiptState=['included','expired'].includes(previous.status)?previous.status:'awaiting';
      // Migrate the old single last receipt without fabricating the original date.
      if(!receiptArchive.some(row=>row.txHash===previous.txHash)&&(previous.kind!=='stake-to-perk'||previous.owner===session.current.address))rememberReceipt(previous,receiptState,receiptState==='included'?previous.block:undefined);
      if (!shop && merchantId.test(previous.shop)) shop=previous.shop;
      if (previous.action==='join' && Number.isSafeInteger(previous.outputIndex))
        $('outpoint').value=previous.txHash+'#'+previous.outputIndex;
    }
  } catch {}
  render();
  walletUi.connected();
  // The typed channel is single-flight; no optional reads precede consent.
  if(typed){
   nativeProofPhase='';feedback='nativeTxPreparing';render();
   if(stake){if(stake.statusOnly){if(receipt?.kind==='stake-to-perk')await checkReceipt();}else await runNativeStp(stake.selection);return;}
   if(product){await resumeNativePayHandoff();return;}
  }
  if(view==='wallet')void refreshWalletWorkspace(false);
  void readCreator(merchantPage);
  void readPosition(view==='subscriptions');
  void syncPublicProfile(session.current);
  // Wallet consent precedes one address-bound, read-only identity signature.
  // Never issue another signature automatically on navigation or polling.
  if(native){nativeProofPhase='';render();void readPayPositions();if(revenueTab)void readRevenue();}else await authorizePayPortfolio();
  if(token!==generation||!session.current)return;
  if(merchantPage&&revenueTab&&!validPortfolio())void readRevenue();
  if (receipt) void checkReceipt();
  if(!native&&choice&&!merchantPage&&receiptState!=='awaiting')choose(choice.merchant,choice.tier,choice.mode);
}
const useNative=publicPreprod;
const walletUi=walletControls({session,connect,t,hosted:publicPreprod?{id:nativePublicWalletId,native:true,prepare:async()=>{nativeSameTabReady=await nativeHandoff.available();return nativeSameTabReady;},canSwitch:()=>Boolean(nativeHandoff.previousOwner())}:{id:walletProviderID,prepare:prepareHostedWallet},
  legacyHosted:publicPreprod?{id:walletProviderID,prepare:prepareHostedWallet}:null,
  disconnect:()=>clearWallet('noWallet'),recheck,
  dedicatedWallet:{open:()=>setView('wallet'),focus:()=>{const action=$('wallet-page-connect');return view==='wallet'&&action?.getClientRects().length&&!action.disabled?action:$('shell-title');}}});
const walletDirectory=bindWalletDirectory({request,current:()=>session.current,recheck,isWalletView:()=>view==='wallet',
  canBrowse:()=>publicPreprod&&view==='wallet'&&!typedFallback&&!busy,
  canReadStatus:()=>publicPreprod&&view==='wallet'&&!!session.current&&!typedFallback&&!busy,t});
function renderWalletWorkspace(){
 const active=session.current,working=!!typedFallback||walletState==='nativeTxConnecting';
 $('wallet-page-empty').hidden=!!active;
 $('wallet-page-active').hidden=!active;
 $('wallet-page-connect').disabled=working||walletState==='nativeSameTabReturning'||walletState==='connecting';
 $('wallet-smart-section').hidden=!active;
 $('wallet-copy').disabled=working||busy;
 $('wallet-switch').disabled=working||busy;
 $('wallet-disconnect').disabled=working||busy;
 refreshState('wallet-page-refresh',walletDirectory.busy()||walletUi.balanceBusy(),!active||working||busy);
 walletDirectory.render();
}
async function refreshWalletWorkspace(force=true){
 if(view!=='wallet'||!session.current||typedFallback||busy||walletDirectory.busy()||walletUi.balanceBusy())return;
 const running=Promise.all([walletUi.refreshBalance(force),walletDirectory.refreshStatus(),validPortfolio()?v3Wallet.read():null]);renderWalletWorkspace();syncPullRefresh();
 try{await running;}finally{if(view==='wallet'){renderWalletWorkspace();syncPullRefresh();}}
}
const v3Context=()=>session.current?{active:session.current,accessPass:validPortfolio()?portfolioPass:null,snapshot:options=>session.snapshot(options??{identityOnly:true}),sign:(cbor,options)=>session.sign(cbor,options),submit:cbor=>{const active=session.current;if(!active)throw Error('wallet-changed');return active.api.submitTx(cbor);}}:null;
// This lazy-loaded guard exists only when the audited V3 build is present.
const parentChainRead=createParentChainReadFetcher();
const v3Guard=makeIndependentV3Guard({fetcher:parentChainRead,assertAssembled:assertAssembledPreview,payerAddress:displayWalletAddress});
const v3Actions=bindV3OwnerActions({request,context:v3Context,guard:v3Guard});
let prepGuardModule=null;
const prepareGuard={ready:()=>!!prepGuardModule,assertQuote:(...a)=>prepGuardModule.assertQuote(...a),assertAssembled:(...a)=>prepGuardModule.assertAssembled(...a),confirm:(...a)=>prepGuardModule.confirm(...a)};
const prepareActions=bindWalletPreparation({request,context:v3Context,guard:prepareGuard});
const initPreparation=async()=>{if(!prepGuardModule){const m=await import('/wallet-preparation-browser.mjs');prepGuardModule=m.createPreparationBrowserGuard({fetcher:parentChainRead,payerAddress:displayWalletAddress});}return prepareActions;};
const v3Wallet=bindPayWalletV3({request,context:v3Context,actions:v3Actions,preparation:prepareActions,initPreparation,slideBinder:bindSlideSign,language:()=>language,connect:()=>$('wallet-toggle').click(),refresh:next=>setView(next,{push:true}),handoff:beginNativePayHandoff,knownPayShops:()=>new Set(payMemberships.map(x=>x.shop))});
function beginNativePayHandoff(draft){
  const active=session.current;
  if(busy||!active?.api?.nativeHandoffReadOnly||!validPortfolio()||!nativeHandoff.productReady('pay')||!v3Wallet.canHandoff(draft.action))return;
  // This is a deliberate opener action. Never send a quote, witness,
  // bearer or redirect payload with the connection.
  void connect(nativeWalletId,{product:{owner:active.address,draft:{...draft,selection:draft.selection?{...draft.selection}:null}}});
}
async function resumeNativePayHandoff(){
  const next=nativeProductDraft;
  if(!next||session.current!==next.active||!validPortfolio())return;
  nativeProductDraft=null;
  // Reconcile an existing STP journal on this same unlocked owner before a
  // Pay write. No new routes; status-only Pay recovery is independent.
  if(next.draft.action!=='status'&&(stpJournalApi(next.active)||nativeHandoff.productReady('stake')||receipt?.kind==='stake-to-perk')){
   let outcome={ready:false,unavailable:true};
   await run(async wallet=>{outcome=await settleNativeStpJournal(wallet);},{initialFeedback:'nativeTxPreparing'});
   if(session.current!==next.active||!validPortfolio())return;
   if(!outcome.ready){
    const block=outcome.reason??(outcome.unavailable?'wallet-service-unavailable':outcome.finalizing?'wallet-action-finalizing':'wallet-action-pending');
    feedback=nativeTxIssues[block]??(outcome.finalizing?'nativeTxFinalizing':'receiptWaiting');render();
    if(typedFallback)await typedFallback(block,{actionDispatched:!!outcome.pending&&['attempt-requested','attempted','dispatch-started','submitted'].includes(outcome.pending.phase)});
    return;
   }
  }
  if(next.draft.action==='mandate'){
    // A saved selection is a hint. Exact terms and receiver must still match
    // the current published offer before redisplaying the ordinary V2 draft.
    const directory=await request(API);
    const merchant=directory.listings?.find(x=>x.id===next.draft.selection?.shop);
    const offer=merchant?.payOffers?.find(x=>x.id===next.draft.selection?.tier&&x.enabled!==false);
    if(!offer||offer.lovelace!==next.draft.selection.lovelace||
       offer.recipientAddress!==next.draft.selection.recipientAddress){feedback='price-changed';return;}
    next.draft.selection={...next.draft.selection,merchantName:merchant.name};
  }
  if(session.current!==next.active||!validPortfolio())return;
  await v3Wallet.read();
  if(session.current===next.active&&validPortfolio()&&!v3Wallet.resumeHandoff(next.draft))feedback='nativeSameTabReadOnly';
}
if(approvedPayWalletOrigin(globalThis.location?.href))void v3Guard.init().then(()=>v3Wallet.render());

async function readCreator(foreground=false,showWait=foreground) {
  if(typedFallback)return;
  const active=session.current,token=generation;
  if (!active||creatorRequest) return;
  creatorRequest=true;lastCreatorCheck=Date.now();
  const wait=showWait?startWait():null;
  if(foreground||creatorState==='noWallet')creatorState='checking';
  render();
  try {
    const wallet=await session.snapshot({identityOnly:true});
    const result=await request('/api/demo-creator',{action:'progress',wallet});
    if (await recheck(active)) {
      if (typeof result.registered!=='boolean'||typeof result.delegated!=='boolean'||result.network!=='preprod') throw Error();
      merchantChain=result;
      creatorState=result.delegated?'delegated':result.registered?'registered':'unregistered';
    }
  } catch { if(session.current===active) creatorState='unknown'; }
  finally {if(token===generation)creatorRequest=false;if(wait)finishWait(wait);render();}
}
async function readDirectory(foreground=false,showWait=foreground) {
  if(directoryRequest)return;
  directoryRequest=true;lastDirectoryCheck=Date.now();
  void refreshRegistry();
  const wait=showWait?startWait():null;
  if(foreground||!listings.length)directoryState='checking';
  render();
  try {
    // Keep either catalog usable if the other provider is unavailable.
    await Promise.all([
      request(merchantDirectory).then(({merchants})=>{
        listings=merchants.map(stakeListing);
        directoryState='ready';
      }).catch(()=>{directoryState='directoryError';}).finally(render),
      request(API).then(result=>{
        payListings=result.listings.filter(x=>x.payOffers?.length).map(x=>({...x,offers:x.payOffers}));
        payDirectoryState='ready';lastPayDirectoryCheck=lastDirectoryCheck;
      }).catch(()=>{payDirectoryState='directoryError';}).finally(render),
      readAutopayTerms().catch(()=>{}),v3Wallet.readTerms().catch(()=>{})
    ]);
    if(view==='catalog'&&marketMode==='pay')void v3Wallet.read();
  }
  finally{directoryRequest=false;if(wait)finishWait(wait);render();}
}
async function readPosition(foreground=false,showWait=foreground) {
  if(typedFallback)return;
  const active=session.current;
  if(!active||positionReading===active)return;
  positionReading=active;subscriptionReads++;
  const token=++positionRequest;
  lastPositionCheck=Date.now();
  const wait=showWait?startWait():null;
  if(foreground||!membershipGroups.length)memberState='checking';
  render();
  try{
    const wallet=await session.snapshot({identityOnly:true});
    const res=await request(API+'/positions',{wallet});
    if(!Array.isArray(res.groups))throw Error('membership groups');
    if(token===positionRequest&&await recheck(active)){
      if(token!==positionRequest)return;
      if(!successNotice&&res.groups.some(g=>g.state==='eligible'&&membershipGroups.some(old=>old.shop===g.shop&&old.state==='pending')))successNotice='access';
      membershipGroups=res.groups;
      observed=membershipGroups.find(g=>g.shop===shop)??null;
      memberState=membershipGroups.some(g=>g.state==='eligible')?'eligible':membershipGroups.length?'pending':'inactive';
    }
  }catch(e){
    if(session.current===active&&token===positionRequest){membershipGroups=[];observed=null;memberState='unknown';}
  }finally{if(positionReading===active)positionReading=null;subscriptionReads--;if(wait)finishWait(wait);render();}
}
async function readAutopayTerms(){
 if(autopayTermsRequest)return autopayTermsRequest;
 autopayTermsRequest=(async()=>{
   try{
     const terms=await request(AUTO+'/terms');
     if((terms.scheme!=='dyad-autopay-v1'&&!memberFeeTerms(terms))||![300000,2592000000].includes(terms.periodMs)||terms.minCycles!==1||terms.maxCycles!==6||terms.reserveLovelace!=='5000000'||!/^([a-f0-9]{56})$/.test(terms.policy??''))throw Error('terms');
     assertPinnedAutopayTerms(terms);if(publicPreprod&&terms.periodMs!==2592000000)throw Error('public-period');autopayConfig={...terms,enrollmentOpen:memberFeeTerms(terms)&&terms.enrollmentOpen===true};autopayChecked=true;
   }catch(error){
     if(!autopayConfig&&['autopay-disabled','autopay-not-found','not-found'].includes(error?.code)){autopayChecked=true;return;}
     if(!autopayConfig){autopayChecked=false;throw error;}
     // Existing terms keep previously authorized cancellation/read available; stale health cannot open a new vault.
     autopayConfig={...autopayConfig,enrollmentOpen:false};
   }
 })();
 try{return await autopayTermsRequest;}finally{autopayTermsRequest=null;}
}
async function readPayDirectory(foreground=false){return readDirectory(foreground);}
async function authorizePayPortfolio(){
  if(!session.current||portfolioAuthorizing||busy)return;
  if(validPortfolio()){void readPayPositions();return;}
  if(nativeIdentity()){clearWallet('nativeSameTabExpired');return;}
  const token=generation;
  portfolioAuthorizing=true;payMemberState='checking';render();
  await run(async active=>{
    const {changeAddress:address}=await session.snapshot({identityOnly:true});
    const challenge=await request(API+'/challenge',{operation:'pay-portfolio',address});
    if(!await recheck(active))return;
    let signature;
    try{signature=await active.api.signData(address,challenge.message);}
    catch(error){throw Object.assign(Error('wallet message signature'),{code:error?.code===3?'sign-cancelled':'sign-failed'});}
    if(!await recheck(active))return;
    const result=await request(API+'/prove',{challenge:challenge.challenge,signature});
    if(!await recheck(active))return;
    if(typeof result.accessPass!=='string'||!Number.isSafeInteger(result.accessPassExpiresAt)||result.accessPassExpiresAt<=Date.now())throw Error('portfolio');
    portfolioPass=result.accessPass;portfolioExpiry=result.accessPassExpiresAt;payMemberState='checking';
    await readPayPositions();
    if(revenueTab)await readRevenue();
  });
  if(token===generation){portfolioAuthorizing=false;if(!validPortfolio())payMemberState='auth';render();}
}
async function readPayPositions(){
  if(typedFallback)return;
  const active=session.current;if(!active||payPositionReading===active)return;
  if(!validPortfolio()){payMemberState='auth';render();return;}
  payPositionReading=active;
  const token=++payPositionRequest;lastPayPositionCheck=Date.now();
  subscriptionReads++;
  if(!payMemberships.length)payMemberState='checking';
  try{
    const wallet=await session.snapshot({identityOnly:true});
    const result=await request(API+'/pay-positions',{wallet,accessPass:portfolioPass});
    if(!autopayChecked)await readAutopayTerms();
    const auto=autopayConfig?await request(AUTO+'/positions',{wallet,accessPass:portfolioPass}):{positions:[]};
    if(!Array.isArray(result.memberships)||!Array.isArray(auto.positions))throw Error();
    if(token===payPositionRequest&&await recheck(active)){
      payMemberships=result.memberships;autopayPositions=auto.positions;payMemberState='ready';
      void v3Wallet.read();
      const pending=payMemberships.find(p=>hash32.test(p.pendingTxHash??''));
      if(!nativeIdentity()&&pending&&receiptState!=='awaiting'&&!quote){
        receipt={action:'pay',shop:pending.shop,txHash:pending.pendingTxHash,tier:pending.pendingTier??pending.tier,recordedAt:Date.now()};
        receiptState='awaiting';try{localStorage.setItem(receiptKey(),JSON.stringify(receipt));}catch{}
        void checkReceipt();
      }
    }
  }catch(error){if(token===payPositionRequest&&session.current===active){payMemberState='unknown';if(error?.code==='proof'||error?.code==='forbidden'){if(nativeIdentity()){clearWallet('nativeSameTabExpired');return;}portfolioPass=null;portfolioExpiry=0;payMemberState='auth';}payMemberships=[];autopayPositions=[];}}
  finally{if(payPositionReading===active)payPositionReading=null;subscriptionReads--;render();}
}
function choose(merchant,tier,mode='stake') {
  if(busy||receiptState==='awaiting')return;
  feedback='';shop=merchant;selectedTier=tier;
  observed=membershipGroups.find(g=>g.shop===merchant)??null;
  const next=new URL(location.href);
  next.searchParams.set('merchant',shop);
  next.searchParams.set('tier',tier);
  window.history.replaceState(null,'',next);
  render();
  if (!session.current) { pendingChoice={merchant,tier,mode};$('wallet-toggle').click(); return; }
  if(nativeIdentity()&&mode==='pay'&&!(v3Wallet.enabled()&&(session.current.id===nativeWalletId||nativeHandoff.productReady('pay')))){feedback='nativeSameTabReadOnly';render();return;}
  if(nativeIdentity()&&mode==='stake'&&!nativeHandoff.productReady('stake')){feedback='nativeSameTabReadOnly';render();return;}
  if(mode==='stake'&&observed?.positions.length){feedback='already-subscribed';render();return;}
  if(mode==='pay'&&payMemberships.some(p=>p.shop===merchant&&p.pendingTxHash)){feedback='pay-pending';render();void readPayPositions();return;}
  const selected=(mode==='pay'?payListings:listings).find(x=>x.id===shop)?.offers.find(x=>x.id===tier);
  const lovelace=selected?offerAmount(selected,mode):null;
  if(!lovelace)return;
  if(mode==='pay'&&autopayPositions.some(p=>p.shop===merchant&&autoLive(p))){feedback='payAutoOpenPending';setView('subscriptions',{push:true});feedback='payAutoOpenPending';render();return;}
  if(mode==='pay'&&v3Wallet.enabled()){if(payMemberships.some(p=>p.shop===merchant&&payEligible(p))){setView('subscriptions',{push:true});return;}v3Wallet.choose({shop,tier,lovelace,merchantName:payListings.find(x=>x.id===shop)?.name??t('shopUnknown'),recipientAddress:selected.recipientAddress});return;}
  if(mode==='pay'&&(!autopayChecked||autopayConfig&&payMemberState!=='ready')){feedback='autopay-unavailable';render();void readPayPositions();return;}
  if(mode==='pay'&&!memberFeeTerms(autopayConfig)){feedback='autopay-enrollment-paused';render();return;}
  if(mode==='pay'&&autopayConfig){
    if(payMemberships.some(p=>p.shop===merchant&&payEligible(p))){setView('subscriptions',{push:true});feedback='payAutoActiveManual';render();return;}
    const selection={shop,tier,lovelace},active=session.current;
    void readAutopayTerms().then(()=>{
      if(session.current!==active||shop!==merchant||selectedTier!==tier||(view==='catalog'&&marketMode!=='pay'))return;
      if(!memberFeeTerms(autopayConfig)||autopayConfig.enrollmentOpen!==true){feedback='autopay-enrollment-paused';render();return;}
      openPayMethod(selection);
    }).catch(()=>{feedback='autopay-enrollment-paused';render();});return;
  }
  if(mode!=='pay')void prepare({action:'join',shop,tier,lovelace});
}
function payPeriodLabel(ms){
  if(!Number.isSafeInteger(ms)||ms<=0)return language?'Period confirmed at checkout':'實際週期以交易預覽為準';
  if(ms%86400000===0)return language?'Every '+(ms/86400000)+' days':'每 '+(ms/86400000)+' 天';
  if(ms%60000===0)return language?'Testnet · '+(ms/60000)+' min':'測試網 · '+(ms/60000)+' 分鐘';
  return language?'Testnet · '+(ms/1000)+' sec':'測試網 · '+(ms/1000)+' 秒';
}
function openPayMethod(selection,issue=null,previousCycles=null){
  if(!requireTransactionWallet())return;
  if(!session.current||!memberFeeTerms(autopayConfig)||autopayConfig.enrollmentOpen!==true||busy)return;
  payMethodSelection=selection;payFundingIssue=issue;payFundingCopyFeedback='';
  const count=$('pay-budget-count');
  const max=Math.min(12,Math.max(1,Number(autopayConfig.maxCycles)||6));
  count.replaceChildren(...Array.from({length:max},(_,i)=>{const option=make('option',String(i+1));option.value=String(i+1);return option;}));
  count.value=String(Number.isSafeInteger(previousCycles)&&previousCycles>=1&&previousCycles<=max?previousCycles:Math.min(3,max));
  renderPayMethod();
  $('pay-authorize-dialog').showModal();
}
function renderPayMethod(){
  if(!payMethodSelection)return;
  const {shop,tier,lovelace}=payMethodSelection;
  const count=Number($('pay-budget-count').value);
  const name=payListings.find(x=>x.id===shop)?.name??t('shopUnknown');
  $('pay-method-merchant').textContent=name+' · '+tier;
  $('pay-method-price').textContent=tAda(lovelace);
  $('pay-method-period').textContent=payPeriodLabel(autopayConfig?.periodMs);
  const budget=memberFeeBudget(autopayConfig,lovelace,count);
  $('pay-budget-total').textContent=budget?tAda(budget.paymentPrincipalLovelace):'—';
  $('pay-budget-fees').textContent=budget?tAda(budget.feeBudgetLovelace):'—';
  $('pay-budget-reserve').textContent=budget?tAda(budget.reserveLovelace):'—';
  $('pay-budget-deposit').textContent=budget?tAda(budget.depositLovelace):'—';
  $('pay-funding-minimum').textContent=budget?tAda((BigInt(budget.depositLovelace)+5000000n).toString()):'—';
  $('pay-funding-guide').hidden=!payFundingIssue;
  if(payFundingIssue){
    $('pay-funding-title').textContent=t(payFundingIssue==='autopay-collateral'?'payFundingLayoutTitle':payFundingIssue);
    $('pay-funding-explain').textContent=t(payFundingIssue==='unverified-wallet'?'payFundingPendingHelp':payFundingIssue==='autopay-funding-shortfall'||payFundingIssue==='no-funds'?'payFundingLowHelp':'payFundingSteps');
    $('pay-funding-google').hidden=payFundingIssue==='unverified-wallet'||session.current?.id!==walletProviderID;
    const address=displayWalletAddress(session.current?.address??'');const usable=typeof address==='string'&&/^addr_test1[0-9a-z]+$/.test(address);
    $('pay-funding-address-row').hidden=!usable;$('pay-funding-address').value=usable?address:'';
    $('pay-funding-copy-status').textContent=payFundingCopyFeedback?t(payFundingCopyFeedback):'';
  }
  $('pay-method-continue').textContent=t(payFundingIssue?'payFundingRetry':'payMethodContinue');
  $('pay-method-continue').disabled=!budget||autopayConfig?.enrollmentOpen!==true;
}
function closePayMethod(){
  const dialog=$('pay-authorize-dialog');if(dialog.open)dialog.close();payMethodSelection=null;payFundingIssue=null;payFundingCopyFeedback='';$('pay-funding-address').value='';
}
async function run(task,{showWait=true,initialFeedback=''}={}) {
  const active=session.current;
  if (busy || !active) return;
  busy=true;
  feedback=initialFeedback;
  const wait=showWait?startWait():null;
  render();
  try {
    await task(active);
  } catch(error) {
    if (session.current===active) feedback=statusKey(error);
  } finally {
    if(wait)finishWait(wait);
    if(session.current===active) { busy=false; render(); }
  }
}
async function proveMerchant(active,operation,params){
  const identity=await session.snapshot({identityOnly:true});
  const wallet={
    getNetworkId:async()=>identity.networkId,getChangeAddress:async()=>identity.changeAddress,
    async signData(address,message){
      if(!await recheck(active))throw Error('wallet changed');
      let signature;
      try{signature=await active.api.signData(address,message);}
      catch(error){throw Object.assign(Error('wallet message signature'),{code:error?.code===3?'sign-cancelled':'sign-failed'});}
      if(!await recheck(active))throw Error('wallet changed');
      return signature;
    }
  };
  let input;
  if(operation==='register')input={operation,name:params.name.normalize('NFC').trim().replace(/ +/g,' ')};
  else if(operation==='profile')input={operation,includePay:true};
  else{
    if(!profile?.revision){feedback='reloadMerchant';return;}
    const ref={merchantId:profile.id,revision:profile.revision};
    const offers=params.offers.map(o=>({...o,perks:o.perks.normalize('NFC')}));
    input=offers.some(o=>o.enabled!==false)
      ? {operation:profile.public?'configure':'publish',...ref,offers,activationFee:params.activationFee}
      : {operation:'unlist',...ref,scope:'stake'};
  }
  let result;
  try{result=await merchantOperation(wallet,input,location.origin);}
  catch(error){
    if(error.code==='perks-too-long'){feedback='planSize';return;}
    if(error.code==='changed'&&await recheck(active)){
      applyProfile({...profile,revision:null},true);feedback='reloadMerchant';return;
    }
    throw error;
  }
  if(!await recheck(active))return;
  const savedPay=profile?.id===result?.merchantId?profile?.payOffers:[];
  applyProfile(result?{...result,id:result.merchantId,payOffers:result.payOffers??savedPay??[]}:null,true);
  const listed=result?.public&&(result.offers.some(o=>o.enabled)||operation==='profile'&&result.payOffers?.some(o=>o.enabled));
  feedback=!result?'noProfile':operation==='register'?'merchantRegistered':listed?'listed':'unlisted';
  if(operation!=='profile'){
    successNotice=input.operation==='unlist'?'unlist':operation;
    if(operation!=='register')void readDirectory();
  }
}
async function prove(operation,params={},mode='stake') {
  if(!requireTransactionWallet())return;
  if(mode==='stake'&&['register','profile','publish'].includes(operation))
    return run(active=>proveMerchant(active,operation,params));
  // Pay edits and membership proofs retain their own V2 contracts.
  const endpoint=API;
  return run(async active=>{
    const {changeAddress:address}=await session.snapshot({identityOnly:true});
    const challenge=await request(endpoint+'/challenge',{operation,address,...params});
    if (!await recheck(active)) return;
    let signature;
    try{signature=await active.api.signData(address,challenge.message);}
    catch(error){throw Object.assign(Error('wallet message signature'),{code:error?.code===3?'sign-cancelled':'sign-failed'});}
    if(!await recheck(active))return;
    let result;
    try{
      const body={challenge:challenge.challenge,signature};
      try{result=await request(endpoint+'/prove',body);}
      catch(error){
        if(operation!=='publish'||error?.code!=='busy'||!await recheck(active))throw error;
        await new Promise(resolve=>setTimeout(resolve,800));
        if(!await recheck(active))return;
        // Retry the identical still-valid signed request; no new wallet signature.
        result=await request(endpoint+'/prove',body);
      }
    }catch(error){
      // A successful write might have outlived the browser response. Verify its exact
      // canonical publication before asking the merchant to sign another request.
      if(operation==='publish'&&profile?.id&&await recheck(active)){
        try{
          const state=await request(API);
          const listed=state.listings.find(item=>item.id===profile.id);
          const pay=mode==='pay',field=pay?'payOffers':'offers';
          const active=items=>JSON.stringify((items??[]).filter(x=>x.enabled!==false).map(item=>({id:item.id,perks:item.perks.normalize('NFC').trim(),amount:offerAmount(item,mode)})).sort((a,b)=>a.id.localeCompare(b.id)));
          if(listed?.name===params.name&&(pay||Boolean(listed.activationFee)===Boolean(params.activationFee))&&active(listed[field])===active(params[field]))
            result={profile:{...profile,...listed,[field]:params[field],public:true,revision:null}};
        }catch{}
      }
      if(!result)throw error;
    }
    if (!await recheck(active)) return;
    if (operation==='access') {
      const group=membershipGroups.find(g=>g.shop===params.shop);
      if(group){group.tier=result.tier??null;group.state=result.state;}
      feedback=result.state;
      void readPosition();
      return;
    }
    applyProfile(result.profile,true);
    feedback=!result.profile?'noProfile':operation==='register'?'merchantRegistered':result.profile.public?'listed':'unlisted';
    if(operation==='publish'||operation==='register'||operation==='unlist'){successNotice=operation==='publish'&&!(params.offers??params.payOffers??[]).some(o=>o.enabled!==false)?'unlist':operation;if(operation!=='register')void readDirectory();}
  });
}
// Existing green merchant cards / exit actions preview only a typed selection;
// the private signer independently obtains and displays the actual transaction.
function nativeStpSelection(input){
 if(input.action==='join'){
  const entry=listings.find(x=>x.id===input.shop),offer=entry?.offers?.find(x=>x.id===input.tier&&x.enabled!==false);
  if(!offer||offerAmount(offer,'stake')!==input.lovelace)return null;
  return {kind:'stake-to-perk',action:'join',shop:input.shop,tier:input.tier,principalLovelace:input.lovelace,activationFee:entry.activationFee===true};
 }
 const position=membershipGroups.flatMap(g=>g.positions).find(p=>p.txHash===input.txHash&&p.outputIndex===input.outputIndex);
 return {kind:'stake-to-perk',action:'exit',position:{txHash:input.txHash,outputIndex:input.outputIndex},principalLovelace:position?.lovelace??null};
}
function canPreviewNativeStp(active,action){
 return Boolean(active&&nativeIdentity()&&validPortfolio()&&(active.api.nativeHandoffReadOnly===true?nativeHandoff.productReady('stake')&&nativeWalletAvailable():stpModeAllows(active.api.nativeStpProduct,action)&&active.api.nativeStpProductStatusEnabled===true));
}
let nativeStpEstimateFlight=null;
function nativeEstimateReady(prepared){
 return prepared?.estimateState==='ready'&&!!prepared.estimate&&performance.now()<prepared.estimateDeadline;
}
function validatedNativeEstimate(r,prepared){
 const selection=prepared.selection,coin=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(x);
 if(r?.preview!=='native-stp-estimate-v1'||r.owner!==prepared.owner||!stpSelection(r.selection)||JSON.stringify(r.selection)!==JSON.stringify(selection)||
    ![r.principalLovelace,r.activationLovelace,r.feeLovelace].every(coin)||!Number.isSafeInteger(r.observedAt)||r.observedAt<=0||!Number.isSafeInteger(r.remainingMs)||r.remainingMs<1000||r.remainingMs>45000)return false;
 const p=BigInt(r.principalLovelace),a=BigInt(r.activationLovelace),f=BigInt(r.feeLovelace);
 if(p<2000000n||p>1000000000000n||a>p||f<=0n||f>1000000n||selection.principalLovelace!==null&&r.principalLovelace!==selection.principalLovelace)return false;
 return selection.action==='join'&&r.refundLovelace===null&&r.totalLovelace===String(p+a+f)&&(selection.activationFee?(r.activationMode==='charged'&&a>0n||r.activationMode==='waived'&&a===0n):r.activationMode==='disabled'&&a===0n)||
        selection.action==='exit'&&r.totalLovelace===null&&r.activationMode==='none'&&a===0n&&r.refundLovelace===String(p-f);
}
async function loadNativeStpEstimate(prepared){
 const active=session.current,pass=portfolioPass;
 if(quote!==prepared||prepared.estimateState==='loading'||active!==prepared.active||active?.address!==prepared.owner||generation!==prepared.generation||!canPreviewNativeStp(active,prepared.action))return;
 prepared.estimateState='loading';prepared.estimate=null;feedback='';clearTimeout(prepared.estimateTimer);render();
 const live=()=>quote===prepared&&session.current===active&&generation===prepared.generation&&portfolioPass===pass&&validPortfolio();
 try{
  const key=JSON.stringify(prepared.selection);
  let flight=nativeStpEstimateFlight;
  if(flight&&(flight.active!==active||flight.pass!==pass||flight.key!==key))throw Error('preview-in-flight');
  if(!flight){
   flight={active,pass,key,promise:request(nativeStpEstimatePath,{wallet:{networkId:0,changeAddress:prepared.owner},accessPass:pass,selection:prepared.selection})};
   nativeStpEstimateFlight=flight;
   void flight.promise.finally(()=>{if(nativeStpEstimateFlight===flight)nativeStpEstimateFlight=null;}).catch(()=>{});
  }
  const r=await flight.promise;
  if(!live())return;
  if(!validatedNativeEstimate(r,prepared))throw Error('invalid-preview');
  prepared.estimate=r;prepared.estimateState='ready';
  const ttl=Math.max(0,r.remainingMs-1000);prepared.estimateDeadline=performance.now()+ttl;
  prepared.estimateTimer=setTimeout(()=>{if(quote===prepared){prepared.estimateState='expired';prepared.estimate=null;render();}},ttl);
 }catch(e){if(live()){prepared.estimateState='error';prepared.estimate=null;feedback=Object.hasOwn(copy,e?.code??'')?e.code:'';}}
 finally{
  if(quote===prepared&&session.current===active&&generation===prepared.generation){
   if(prepared.estimateState==='loading'){prepared.estimateState='error';prepared.estimate=null;}
   render();
  }
 }
}
function prepareNativeStpPreview(input){
 const active=session.current;
 if(busy||quote||receiptState==='awaiting')return;
 const selection=nativeStpSelection(input);
 if(!selection||!stpSelection(selection)){feedback='price-changed';render();return;}
 if(!canPreviewNativeStp(active,selection.action)){feedback='nativeSameTabReadOnly';render();return;}
 // This is not a quote or a signable body. Bind the user-visible selection
 // to the current wallet and session. Only the completed slide opens signer.
 quote={nativeStpPreview:true,active,owner:active.address,generation,input:{...input},selection,action:selection.action,shop:input.shop,tier:input.tier,principalLovelace:selection.principalLovelace,estimateState:'idle',estimate:null};
 feedback='';void loadNativeStpEstimate(quote);
}
function openNativeStpPreview(prepared){
 const active=session.current;
 if(busy||receiptState==='awaiting'||quote!==prepared)return;
 if(!nativeEstimateReady(prepared)){if(prepared.estimateState==='ready'){prepared.estimateState='expired';prepared.estimate=null;}render();return;}
 const current=nativeStpSelection(prepared.input);
 if(active!==prepared.active||active?.address!==prepared.owner||generation!==prepared.generation||!canPreviewNativeStp(active,prepared.action)){
  quote=null;slideSign.reset();feedback='nativeSameTabReadOnly';render();return;
 }
 if(!current||!stpSelection(current)||JSON.stringify(current)!==JSON.stringify(prepared.selection)){
  quote=null;slideSign.reset();feedback='price-changed';render();return;
 }
 if(current.action==='join'&&membershipGroups.some(g=>g.shop===current.shop&&g.positions.length)){
  quote=null;slideSign.reset();feedback='already-subscribed';render();return;
 }
 // Consume the preview before opening, with no await before window.open.
 // A duplicate activation or a cancelled preview cannot dispatch.
 clearTimeout(prepared.estimateTimer);quote=null;slideSign.reset();render();
 return runNativeStp(current);
}
function stpJournalApi(wallet){
 return wallet?.id===nativeWalletId&&wallet.api.nativeStpProductStatusEnabled===true&&typeof wallet.api.stpProductPending==='function'&&typeof wallet.api.stpProductStatus==='function';
}
function installNativeStpJournalReceipt(wallet,p,status='awaiting'){
 if(session.current!==wallet||!stpPending(p)||!p||!/^00[a-f0-9]{112}$/.test(wallet.address??''))return false;
 const match=r=>r?.kind===p.kind&&r.action===p.action&&r.txHash===p.txHash&&r.expiresAtSlot===p.expiresAtSlot&&(r.owner==null||r.owner===wallet.address);
 const prior=match(receipt)?receipt:receiptArchive.find(match);
 const current={...prior,kind:p.kind,action:p.action,txHash:p.txHash,expiresAtSlot:p.expiresAtSlot,recordedAt:prior?.recordedAt>0&&Number.isSafeInteger(prior.recordedAt)?prior.recordedAt:Date.now(),owner:wallet.address,status};
 if(status!=='included')delete current.block;
 receipt=current;receiptState=status;
 try{localStorage.setItem(receiptKey(),JSON.stringify(current));}catch{}
 rememberReceipt(current,status,status==='included'?current.block:undefined);
 return true;
}
// Only the verified unlocked signer can settle its existing journal. A
// terminal status response has already atomically settled the journal
// server-side; a public 1-block receipt never unlocks a transaction rail.
async function settleNativeStpJournal(wallet){
 const token=generation,live=()=>generation===token&&session.current===wallet;
 let previous=null,terminal=false,alreadyIncluded=false;
 if(!stpJournalApi(wallet)||!live())return {ready:false,unavailable:true};
 try{
  previous=await wallet.api.stpProductPending();
  if(!live())return {ready:false};
  if(!stpPending(previous))throw Error('wallet-request-denied');
  if(previous===null)return {ready:true};
  alreadyIncluded=receipt?.txHash===previous.txHash&&receiptState==='included';
  const query={kind:previous.kind,action:previous.action,txHash:previous.txHash,expiresAtSlot:previous.expiresAtSlot};
  const proof=await wallet.api.stpProductStatus(query);
  if(!live())return {ready:false};
  if(!stpReceipt(proof)||proof.kind!==query.kind||proof.action!==query.action||proof.txHash!==query.txHash||['submitted','declined'].includes(proof.status))throw Error('wallet-request-denied');
  terminal=['confirmed','expired-unconfirmed','absent-never-reserved'].includes(proof.status);
  if(!terminal){
   if(!alreadyIncluded)installNativeStpJournalReceipt(wallet,previous);
   return {ready:false,pending:previous,unavailable:proof.status==='unknown',finalizing:alreadyIncluded&&proof.status==='pending'};
  }
  if(!installNativeStpJournalReceipt(wallet,previous,proof.status==='confirmed'?'included':'expired'))return {ready:false,unavailable:true};
  // Do not show the old receipt as completion of the newly requested action.
  freshReceipt=null;freshJoin=null;successNotice=null;if(islandPhase)resetIsland();
  return {ready:true};
 }catch(e){
  if(live()&&!terminal&&!alreadyIncluded&&stpPending(previous)&&previous)installNativeStpJournalReceipt(wallet,previous);
  const reason=typeof e?.message==='string'&&Object.hasOwn(nativeTxIssues,e.message)?e.message:'wallet-service-unavailable';
  return {ready:false,pending:!terminal&&stpPending(previous)?previous:null,unavailable:reason==='wallet-service-unavailable',reason};
 }
}
async function runNativeStp(selection){
 const active=session.current;if(!active||!nativeIdentity()||busy||!stpSelection(selection))return;
 if(active.api.nativeHandoffReadOnly){if(!nativeHandoff.productReady('stake')){feedback='nativeSameTabReadOnly';render();return;}void connect(nativeWalletId,{stake:{owner:active.address,selection}});return;}
 if(!stpCapability(active.api.nativeStpProduct)||!active.api.nativeStpProductStatusEnabled){feedback='nativeSameTabReadOnly';render();return;}
 let declined=false,installedAfterDispatch=false,journalBlock=null;
 await run(async wallet=>{
  const journal=await settleNativeStpJournal(wallet);
  if(session.current!==wallet)return;
  if(!journal.ready){
   journalBlock=journal.reason??(journal.unavailable?'wallet-service-unavailable':journal.finalizing?'wallet-action-finalizing':'wallet-action-pending');
   installedAfterDispatch=!!journal.pending&&['attempt-requested','attempted','dispatch-started','submitted'].includes(journal.pending.phase);
   feedback=nativeTxIssues[journalBlock]??(journal.finalizing?'nativeTxFinalizing':'receiptWaiting');render();return;
  }
  if(!stpModeAllows(wallet.api.nativeStpProduct,selection.action)){feedback='nativeSameTabReadOnly';return;}
  const submittedGeneration=generation,owner=wallet.address;
  const result=await wallet.api.executeStpProduct(selection,owner);
  const live=()=>generation===submittedGeneration&&session.current===wallet&&wallet.address===owner;
  if(!live()||!stpReceipt(result)||result.action!==selection.action)return;
  if(result.status==='declined'){declined=true;feedback='sign-cancelled';return;}
  if(!['submitted','pending'].includes(result.status))throw Error('wallet-request-denied');
  // The exact-origin typed signer only returns this receipt after its own
  // owner checks. Retrieve the durable owner-bound journal immediately; two
  // generic identity RPCs here delay closing but cannot authorize anything.
  const pending=await wallet.api.stpProductPending();
  if(!live())return;
  if(!pending||pending.txHash!==result.txHash||pending.kind!==result.kind||pending.action!==result.action||!installNativeStpJournalReceipt(wallet,pending))throw Error('wallet-request-denied');
  installedAfterDispatch=true;
  receipt.shop=selection.shop;receipt.tier=selection.tier;freshReceipt=receipt.txHash;if(receipt.action==='join')freshJoin=receipt.txHash;
  try{localStorage.setItem(receiptKey(),JSON.stringify(receipt));}catch{}
  render();
 },{initialFeedback:'nativeTxPreparing'});
 // Parent has finished the post-execute pending RPC and persisted its exact
 // receipt. Return to the previously verified read-only wallet only now.
 if(typedFallback&&session.current===active){
  if(journalBlock){await typedFallback(journalBlock,{actionDispatched:installedAfterDispatch});return;}
  if(declined){await typedFallback('wallet-action-declined',{actionDispatched:false});return;}
  if(installedAfterDispatch&&receiptState==='awaiting'&&knownLocalNativeStp(active,receipt)){await typedFallback('wallet-action-complete',{actionDispatched:true});return;}
 }
 if(receipt?.kind==='stake-to-perk'&&receiptState==='awaiting')void checkReceipt();
}
async function prepare(input) {
  if(nativeIdentity()&&['join','exit'].includes(input.action)){
    if(input.action==='join'&&!fixedStakeMenu(listings.find(s=>s.id===input.shop)?.offers??[])){feedback='planWallet';render();return;}
    return prepareNativeStpPreview(input);
  }
  if(!requireTransactionWallet())return;
  if (receiptState==='awaiting'||busy) return;
  if(input.action==='pay'||input.action==='autopay-open'&&(!memberFeeTerms(autopayConfig)||autopayConfig.enrollmentOpen!==true)){
    feedback='autopay-enrollment-paused';render();return;
  }
  const startingWallet=session.current;
  await run(async active=>{
    const wallet=await session.snapshot(input.action==='exit'?{identityOnly:true}:['join','autopay-open'].includes(input.action)?{allowEmpty:true}:{});
    if(input.action==='pay'){
      const state=await request(API+'/pay-status',{shop:input.shop,wallet:{networkId:wallet.networkId,changeAddress:wallet.changeAddress}});
      if(!await recheck(active))return;
      if(hash32.test(state.pendingTxHash??'')){
        receipt={action:'pay',shop:input.shop,txHash:state.pendingTxHash,tier:state.tier,recordedAt:Date.now()};
        receiptState='awaiting';try{localStorage.setItem(receiptKey(),JSON.stringify(receipt));}catch{}
        void checkReceipt();return;
      }
    }
    const auto=isAutoAction(input.action);
    const result=auto?await request(AUTO+(input.action==='autopay-open'?'/open-quote':'/cancel-quote'),input.action==='autopay-open'?{shop:input.shop,tier:input.tier,lovelace:input.lovelace,cycles:input.cycles,wallet}:{vaultId:input.vaultId,wallet}):input.action==='stake'
      ? (active.id===nativeWalletId?await request(API+'/native-stake-quote',{creatorAction:merchantChain?.registered?'delegate':'register',wallet}):await request('/api/demo-creator',{action:merchantChain?.registered?'delegate':'register',wallet}))
      : input.action==='pay'?await request(API+'/pay-quote',{...input,wallet})
      : await quoteSubscription(wallet,{...input,merchantId:input.shop,offerId:input.tier},location.origin);
    if (!await recheck(active)) return;
    if (!hash32.test(result.txHash)||typeof result.unsignedCbor!=='string') throw Error();
    if(input.action==='pay'&&result.lovelace!==input.lovelace||input.action==='join'&&result.principalLovelace!==(input.principalLovelace??input.lovelace))throw Object.assign(Error('quote amount'),{code:'price-changed'});
    if(auto){
      if(result.network!=='preprod'||!hash32.test(result.vaultId??'')||!amountOK(result.lovelace)||!amountOK(result.feeLovelace)||!amountOK(result.collateralInputLovelace)||result.reserveLovelace!==autopayConfig?.reserveLovelace||result.periodMs!==autopayConfig?.periodMs)throw Error('autopay quote');
      if(input.action==='autopay-open'&&!validMemberFeeOpenQuote(autopayConfig,result,input))throw Object.assign(Error('quote amount'),{code:'price-changed'});
      try{assertAutopayQuoteRisk(result,displayWalletAddress(wallet.changeAddress),wallet.utxos);}catch{throw Object.assign(Error('autopay risk'),{code:'autopay-fee-budget'});}
      try{assertAutopayWalletIntent(result,autopayConfig,input,wallet,displayWalletAddress(wallet.changeAddress));}catch{throw Object.assign(Error('autopay transaction intent'),{code:'witness-mismatch'});}
      if(input.action==='autopay-cancel'&&(result.vaultId!==input.vaultId||result.refundLovelace!==input.refundLovelace||memberFeeTerms(autopayConfig)&&!validMemberFeeCancelQuote(result)))throw Object.assign(Error('quote amount'),{code:'autopay-state-changed'});
    }
    quote={...result,action:input.action,shop:input.shop??result.merchantId,tier:input.tier??result.offerId,...(input.action==='exit'?{positionInput:{txHash:input.txHash,outputIndex:input.outputIndex,principalLovelace:result.principalLovelace}}:{})};
    render();
    // The modal remains focus-trapped; the grip becomes enabled when preparation completes.
  });
  if(input.action==='autopay-open'&&session.current===startingWallet&&startingWallet&&!quote&&!busy&&receiptState!=='awaiting'&&payFundingCodes.has(feedback)&&view==='catalog'&&marketMode==='pay'&&shop===input.shop&&selectedTier===input.tier){
    openPayMethod({shop:input.shop,tier:input.tier,lovelace:input.lovelace},feedback,input.cycles);
  }
}
function stakeDraft(q){
  if(q?.action!=='join'||q.nativeStpPreview)return null;
  const principal=amountToLovelace($('stake-amount').value,0n);
  const error=principal===null?'invalid-principal':BigInt(principal)<BigInt(q.minimumLovelace)?'below-minimum':null;
  return {principal,error,changed:principal!==q.principalLovelace};
}
function renderStakeAmount(q,locked){
  const input=$('stake-amount'),button=$('stake-requote');
  const editable=q?.action==='join'&&!q.nativeStpPreview;
  $('stake-editor').hidden=!editable;
  if(!editable){delete input.dataset.hash;return false;}
  if(input.dataset.hash!==q.txHash){
    input.value=amountInput(q.principalLovelace);
    input.dataset.hash=q.txHash;
  }
  const draft=stakeDraft(q);
  input.disabled=locked;
  input.setAttribute('aria-invalid',String(Boolean(draft.error)));
  $('stake-minimum').textContent=t('stakeMinimum')+tAda(q.minimumLovelace);
  $('stake-amount-help').textContent=t(draft.error??'stakeAmountHelp');
  button.hidden=!draft.changed;
  button.disabled=locked||Boolean(draft.error);
  if(draft.changed){
    for(const id of ['review-principal','review-fee','review-activation'])$(id).textContent='—';
  }
  return draft.changed;
}
async function sign() {
  const prepared=quote;
  if(stakeDraft(prepared)?.changed)return;
  if(prepared?.nativeStpPreview===true)return openNativeStpPreview(prepared);
  if(!requireTransactionWallet())return;
  if (!prepared || receiptState==='awaiting') return;
  if(prepared.registryQuote)return signRegistry(prepared.registryQuote);
  if(prepared.action==='autopay-open'&&(!memberFeeTerms(autopayConfig)||autopayConfig.enrollmentOpen!==true||!memberFeeRecord(prepared))){feedback='autopay-enrollment-paused';render();return;}
  return run(async active=>{
    let witness;
    try{witness=await session.sign(prepared.unsignedCbor,{identityOnly:true});}
    catch(error){
      if(['join','exit'].includes(prepared.action)&&error?.code===2)
        throw Object.assign(Error('declined'),{code:'subscription-declined'});
      throw error;
    }
    const ordinaryExit=prepared.action==='exit';
    const sameWallet=()=>ordinaryExit?ordinaryExitDeadline(()=>recheck(active)):recheck(active);
    if (!await sameWallet()) return;
    const automatic=isAutoAction(prepared.action);
    const result=automatic?await request(AUTO+'/assemble',{ticket:prepared.ticket,witness}):prepared.action==='stake'
      ? {txHash:prepared.txHash,signedCbor:mergeWitness(prepared.unsignedCbor,witness,prepared.txHash)}
      : prepared.action==='pay'?await request(API+'/pay-assemble',{ticket:prepared.ticket,witness})
      : await assembleSubscription(prepared,witness,location.origin);
    if (result.txHash!==prepared.txHash || (automatic&&result.vaultId!==prepared.vaultId) || !await sameWallet()) return;
    if(automatic)try {assertAssembledPreview(prepared.unsignedCbor,result.signedCbor,prepared.txHash);}
    catch {throw Object.assign(Error('assembled transaction differs from wallet preview'),{code:'witness-mismatch'});}
    const tx={txHash:result.txHash,action:prepared.action,recordedAt:Date.now(),expiresAtSlot:prepared.expiresAtSlot,...(prepared.action==='pay'?{lovelace:prepared.lovelace}:{}),
      outputIndex:prepared.outputIndex,shop:prepared.shop,tier:prepared.tier,...(ordinaryExit?{owner:active.address}:{}),merchantName:prepared.shop?(prepared.action==='pay'||automatic?payListings:listings).find(x=>x.id===prepared.shop)?.name:undefined,
      ...(automatic?{vaultId:prepared.vaultId,recoveryReceipt:validRecovery(result.recoveryReceipt)}:{})};
    freshReceipt=tx.txHash;
    if(tx.action==='join')freshJoin=tx.txHash;
    localStorage.setItem(receiptKey(),JSON.stringify(tx));
    receipt=tx;
    receiptState='awaiting';
    rememberReceipt(tx,'awaiting');
    if (tx.action==='join') $('outpoint').value=tx.txHash+'#'+tx.outputIndex;
    quote=null;
    render();
    if(ordinaryExit||tx.action==='join'){
      // Receipt is already durable. Invoke the wallet exactly once, but
      // never hold the UI/receipt polling hostage to its submit response.
      // Success or expiry comes only from the exact public chain receipt.
      try{void Promise.resolve(active.api.submitTx(result.signedCbor)).catch(()=>{});}catch{}
      if(session.current===active&&receipt===tx)void checkReceipt();
      return;
    }
    try { await active.api.submitTx(result.signedCbor); }
    catch { /* The request may have reached Preprod. Only a receipt or expiry clears the guard. */ }
    if(await recheck(active)) await checkReceipt();
  });
}
async function checkReceipt({publicOnly=false}={}) {
  const active=session.current,tx=receipt,token=generation;
  if (!active||!tx||receiptChecking||receiptState!=='awaiting') return;
  const typedStake=tx.kind==='stake-to-perk',owner=active.address,ordinaryExit=tx.kind==null&&tx.action==='exit'&&!nativeIdentity();
  if(typedStake&&!nativeIdentity()||!typedStake&&nativeIdentity())return;
  const typedStatus=typedStake&&active.id===nativeWalletId&&active.api.nativeStpProductStatusEnabled===true&&typeof active.api.stpProductStatus==='function';
  if(typedStake&&!typedStatus&&!knownLocalNativeStp(active,tx))return;
  receiptChecking=true;lastReceiptCheck=Date.now();render();
  try {
    const query=tx.expiresAtSlot?'?expires='+tx.expiresAtSlot:'';
    const automatic=isAutoAction(tx.action);
    let result,publicEvidence=false;
    if(typedStake){
     if(!publicOnly&&typedStatus)try{
      const proof=await active.api.stpProductStatus({kind:'stake-to-perk',action:tx.action,txHash:tx.txHash,expiresAtSlot:tx.expiresAtSlot});
      if(stpReceipt(proof)&&proof.kind===tx.kind&&proof.action===tx.action&&proof.txHash===tx.txHash&&proof.status!=='unknown')result=proof;
     }catch{/* Retained read-only identity can safely query this known hash. */}
     if(token!==generation||session.current!==active||receipt!==tx||active.address!==owner)return;
     if(!result){result=await readKnownNativeStpReceipt(active,tx);publicEvidence=!!result;}
     if(!result)return;
    }else result=automatic?await request(AUTO+'/status',{vaultId:tx.vaultId}):tx.action==='pay'?await request(API+'/pay-confirm',{txHash:tx.txHash,shop:tx.shop,wallet:await session.snapshot({identityOnly:true})}):
      ['join','exit'].includes(tx.action)&&tx.expiresAtSlot?await subscriptionReceipt(tx,location.origin):await request('/api/demo-receipt/'+tx.txHash+query);
    if(ordinaryExit){
     // Strict exact response, then use only the durable owner-bound local
     // receipt or the original (now bounded) identity check for older records.
     if(result?.network!=='preprod'||result.txHash!==tx.txHash||!(result.status==='included'&&Number.isSafeInteger(result.block)&&result.block>0||['awaiting-index','expired'].includes(result.status)&&!Object.hasOwn(result,'block')))return;
     if(knownLocalOrdinaryExit(active,tx)){
      if(token!==generation||session.current!==active||receipt!==tx||active.address!==owner)return;
      publicEvidence=true;
     }else if(!await ordinaryExitDeadline(()=>recheck(active,token))||receipt!==tx)return;
    }else if(publicEvidence){if(token!==generation||session.current!==active||receipt!==tx||active.address!==owner||!knownLocalNativeStp(active,tx))return;}
    else if(!await recheck(active,token)||receipt!==tx)return;
    receiptState=typedStake?(publicEvidence?result.status:result.status==='confirmed'?'included':['expired-unconfirmed','absent-never-reserved'].includes(result.status)?'expired':'awaiting'):automatic?((result.confirmed===true&&(tx.action==='autopay-open'?result.openTxHash===tx.txHash:result.state==='cancelled'&&result.txHash===tx.txHash))?'included':tx.action==='autopay-open'&&result.state==='opening-expired'?'expired':'awaiting'):tx.action==='pay'&&result.status==='confirmed'?'included':['included','expired'].includes(result.status)?result.status:'awaiting';
    if(automatic&&receiptState==='awaiting'&&tx.expiresAtSlot){
      try{const q=await request('/api/demo-receipt/'+tx.txHash+query);if(q.status==='expired'&&result.txHash!==tx.txHash&&(tx.action==='autopay-cancel'||result.state==='opening-expired'))receiptState='expired';}catch{}
    }
    rememberReceipt(tx,receiptState,receiptState==='included'?result.block:undefined);
    if(receiptState!=='awaiting'){try{
     const stored={...tx,status:receiptState};
     if(receiptState==='included'&&publicEvidence)stored.block=result.block;
     if(receiptState==='expired')delete stored.block;
     localStorage.setItem(receiptKey(),JSON.stringify(stored));
    }catch{}}
    if(receiptState==='included') {
      if(typedStake)nativeReceiptDone(tx);
      const freshTransaction=freshReceipt===tx.txHash;
      freshReceipt=null;
      if(freshTransaction&&tx.action!=='join')successNotice=tx.action;
      const freshCompleted=freshJoin===tx.txHash&&tx.action==='join';
      if(freshCompleted){successNotice='join';freshJoin=null;}
      if(automatic){if(validPortfolio())void readPayPositions();if(freshTransaction&&view==='catalog')setView('subscriptions',{push:true});}
      else if(tx.action==='stake') void readCreator();
      else if(tx.action==='pay'){
        if(result.state==='eligible'){
          const merchantName=payListings.find(x=>x.id===tx.shop)?.name??tx.merchantName;
          payMemberships=[...payMemberships.filter(p=>p.shop!==tx.shop),{shop:tx.shop,merchantName,state:result.state,tier:result.tier,expiresAt:result.expiresAt,pendingTxHash:result.pendingTxHash,...(tx.lovelace&&tx.tier===result.tier?{lovelace:tx.lovelace}:{})}];
        }
        if(validPortfolio())void readPayPositions();if(freshTransaction&&view==='catalog')setView('subscriptions',{push:true});
      }
      else {
       if(typedStake&&typedFallback&&session.current===active){await typedFallback('wallet-action-complete',{actionDispatched:true});}
       else void readPosition();
       if(freshCompleted&&view==='catalog')setView('subscriptions',{push:true});
      }
    } else if(receiptState==='expired'){
     freshJoin=null;freshReceipt=null;
     if(typedStake){
      successNotice=null;feedback='receiptExpired';
      if(typedFallback&&session.current===active)await typedFallback('wallet-action-expired',{actionDispatched:true});
     }
    }
  } catch {}
  finally {if(token===generation)receiptChecking=false;render();}
}
function setLanguage(next){
  if(language===next)return;
  language=next;
  try { localStorage.setItem('dyad-language',language?'en':'zh'); } catch {}
  render();
}
const slideSign=bindSlideSign($('slide-sign-track'),$('confirm-transaction'),sign);
function cancelReview(){if(!busy){if(quote?.nativeStpPreview===true)clearTimeout(quote.estimateTimer);quote=null;slideSign.reset();render();}}
$('cancel-transaction').onclick=cancelReview;
$('stake-amount').oninput=()=>{feedback='';render();};
$('stake-requote').onclick=()=>{
  const draft=stakeDraft(quote);
  if(!draft?.changed||draft.error||busy)return;
  void prepare({action:'join',shop:quote.shop,tier:quote.tier,lovelace:quote.minimumLovelace,principalLovelace:draft.principal});
};
$('review-native-estimate-retry').onclick=()=>{if(quote?.nativeStpPreview===true){feedback='';void loadNativeStpEstimate(quote);}};
$('evergreen-review').addEventListener('cancel',event=>{event.preventDefault();cancelReview();});
function recoverReceiptClick(){return checkReceipt({publicOnly:receipt?.kind==='stake-to-perk'});}
$('check-receipt').onclick=recoverReceiptClick;
$('export-receipts').onclick=exportReceipts;
$('v2-status-close').onclick=dismissWait;
$('island-action').onclick=dismissIsland;
$('v2-status-dialog').addEventListener('cancel',event=>{event.preventDefault();dismissWait();});
function autoUpdate(){
  if(typedFallback){
   // Public confirmation does not use the single-flight signer channel, even
   // if it is gone or the retained portfolio pass is about to expire.
   const a=session.current,now=Date.now();
   if(!document.hidden&&!busy&&!receiptChecking&&receiptState==='awaiting'&&now-lastReceiptCheck>=12000&&knownLocalNativeStp(a,receipt))void checkReceipt({publicOnly:true});
   if(a?.id===nativeWalletId&&portfolioPass&&!validPortfolio()&&!receiptChecking)void typedFallback();
   return;
  }
  if(!document.hidden&&expireNativeProof())return;
  if(document.hidden||busy||quote||$('wallet-chooser').open||$('pay-authorize-dialog').open||$('pay-smart-wallet-dialog').open||$('wallet-delegation-dialog').open)return;
  const now=Date.now();
  if(receiptState==='awaiting'&&!receiptChecking&&now-lastReceiptCheck>=12000)void checkReceipt();
  // Refresh only data the visible page actually presents. Explicit refresh,
  // navigation, current quote and pending-receipt recovery are unchanged.
  if(view==='catalog'&&now-lastDirectoryCheck>=300000)void readDirectory();
  if(!session.current||receiptState==='awaiting')return;
  if(portfolioPass&&!validPortfolio()){if(nativeIdentity()){clearWallet('nativeSameTabExpired');return;}portfolioPass=null;portfolioExpiry=0;render();}
  if(view==='subscriptions'){
   if(now-lastPositionCheck>=120000)void readPosition();
   if(validPortfolio()&&now-lastPayPositionCheck>=120000)void readPayPositions();
  }
  if(view==='merchant'){
   if(now-lastCreatorCheck>=180000)void readCreator();
   if(revenueTab&&now-lastRevenueCheck>=180000)void readRevenue();
  }
}
setInterval(watchRegistry,12000);
setInterval(autoUpdate,4000);
setInterval(updateRewardCounters,1000);
window.addEventListener('focus',()=>{if(typedFallback)return;if(session.current) void recheck(session.current);autoUpdate();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoUpdate();});
{
  $('merchant-settings-tab').onclick=()=>{revenueTab=false;renderRevenue();};
  $('merchant-revenue-tab').onclick=()=>{revenueTab=true;renderRevenue();if(Date.now()-lastRevenueCheck>=60000||validPortfolio()&&revenueData?.payConfirmedTotal==null)void readRevenue();};
  $('refresh-revenue').onclick=()=>readRevenue();
  $('pay-revenue-verify').onclick=nativePortfolioAction;
  $('pay-verify').onclick=nativePortfolioAction;
  $('native-portfolio-action').onclick=nativePortfolioAction;
  $('pay-method-back').onclick=closePayMethod;
  $('pay-authorize-dialog').addEventListener('cancel',event=>{event.preventDefault();closePayMethod();});
  $('pay-budget-count').onchange=renderPayMethod;
  $('pay-funding-copy').onclick=async()=>{const active=session.current,address=$('pay-funding-address').value;if(!active||!payFundingIssue||!/^addr_test1[0-9a-z]+$/.test(address)||!await recheck(active)||displayWalletAddress(active.address)!==address)return;try{await navigator.clipboard.writeText(address);if(session.current===active)payFundingCopyFeedback='payFundingCopied';}catch{if(session.current===active){$('pay-funding-address').focus();$('pay-funding-address').select();payFundingCopyFeedback='payFundingCopyManual';}}if(session.current===active)renderPayMethod();};
  $('pay-method-continue').onclick=()=>{
    if(!payMethodSelection||!memberFeeTerms(autopayConfig)||autopayConfig.enrollmentOpen!==true||!memberFeeBudget(autopayConfig,payMethodSelection.lovelace,Number($('pay-budget-count').value)))return;
    const input={...payMethodSelection,action:'autopay-open',cycles:Number($('pay-budget-count').value)};
    closePayMethod();void prepare(input);
  };
  setInterval(updateRevenueCounter,1000);
  for(const tier of tiers)addPlanField(tier,true);
  addPlanField(null);
  $('add-plan').onclick=()=>{
    if($('tier-fields').childElementCount>=maxStakeOffers)return;
    addPlanField(null).querySelector('input:not([type=checkbox])').focus();
    $('add-plan').disabled=$('tier-fields').childElementCount>=maxStakeOffers;
  };
  for(const b of $('merchant-mode-switch').querySelectorAll('[data-merchant-mode]'))b.onclick=()=>{
    merchantMode=b.dataset.merchantMode;render();
  };
  $('evergreen-merchant').onsubmit=event=>{
    event.preventDefault();
    const pay=merchantMode==='pay',prefix=pay?'pay-':'';
    const offers=[];
    const rows=pay?tiers:Array.from($('tier-fields').children,el=>({id:el.dataset.offerId}));
    for(const tier of rows){
      const enabled=$(prefix+'enable-'+tier.id).checked;
      const input=$(prefix+'amount-'+tier.id),value=amountToLovelace(input.value);
      const perks=$(prefix+'perks-'+tier.id).value.trim();
      const name=pay?'':$('name-'+tier.id).value.normalize('NFC').trim();
      if(!enabled&&(pay?!perks:!profile?.offers.some(o=>o.id===tier.id)))continue;
      if(!pay&&!name&&opaqueOffer(tier.id)){feedback='planRequired';render();$('name-'+tier.id).focus();return;}
      if(!value){feedback='amountInvalid';render();input.focus();return;}
      if(pay&&enabled&&!perks){feedback='perksRequired';render();$(prefix+'perks-'+tier.id).focus();return;}
      offers.push({id:tier.id,...(name?{name}:{}),perks,lovelace:value,enabled});
    }

    if(!profile){feedback='merchant-unregistered';render();return;}
    void prove('publish',{name:profile.name,[pay?'payOffers':'offers']:offers,...(pay?{}:{activationFee:$('activation-fee').checked})},merchantMode);
  };
  $('load-profile').onclick=()=>prove('profile');
  $('refresh-merchant').onclick=()=>readCreator(true);
  $('unlist-tiers').onclick=()=>{const field=merchantMode==='pay'?'payOffers':'offers';if(profile)void prove('publish',{name:profile.name,[field]:(profile[field]??[]).map(o=>({id:o.id,perks:o.perks,lovelace:offerAmount(o,merchantMode),enabled:false})),...(merchantMode==='stake'?{activationFee:$('activation-fee').checked}:{})},merchantMode);};
  $('register-stake').onclick=()=>{
    if(!profile){
      const name=$('merchant-name').value.trim();
      if(!name){feedback='nameRequired';render();$('merchant-name').focus();return;}
      if(merchantChain?.delegated){void prove('register',{name});return;}
    }
    void prepare({action:'stake'});
  };
}
{
  for(const button of $('market-mode-switch').querySelectorAll('[data-market-mode]')){
    button.onclick=()=>{
      if(!marketModeTabs.includes(button.dataset.marketMode))return;
      marketMode=button.dataset.marketMode;
      renderMarketMode();renderCatalogue();if(marketMode==='pay'&&Date.now()-lastDirectoryCheck>=90000)void readDirectory();
    };
  }
  $('retry').onclick=()=>refreshDirectory();
  $('check-position').onclick=()=>refreshSubscriptions();
  $('recover-position').onsubmit=event=>{
    event.preventDefault();
    const [txHash,outputIndex]=$('outpoint').value.trim().split('#');
    void prepare({action:'exit',txHash,outputIndex:Number(outputIndex)});
  };
  void readDirectory();
}
function refreshDirectory(showWait=true){
  if(marketMode==='pay'?!directoryRequest:directoryState!=='checking')return readDirectory(true,showWait);
}
function refreshSubscriptions(showWait=true){
  return Promise.all([readPosition(true,showWait),readPayPositions()]);
}
function pullAction(){
  const receiptControl=$('check-receipt');
  const readOnlyReceipt=receipt&&receiptState==='awaiting'&&receipt.action!=='pay'&&!receiptControl.hidden;
  receiptControl.classList.toggle('v2-pull-control',readOnlyReceipt);
  const rule=view==='catalog'?['retry',()=>refreshDirectory(false),marketMode,directoryRequest]:
    view==='subscriptions'?['check-position',()=>refreshSubscriptions(false),'',subscriptionReads>0]:
    view==='merchant'?(revenueTab?['refresh-revenue',readRevenue,'',revenueLoading]:['refresh-merchant',()=>readCreator(true,false),'',creatorRequest]):
    view==='wallet'?['wallet-page-refresh',()=>refreshWalletWorkspace(true),'',walletDirectory.busy()||walletUi.balanceBusy()]:
    view==='settings'&&readOnlyReceipt?['check-receipt',recoverReceiptClick,'',receiptChecking]:null;
  if(!rule)return null;
  const [id,run,detail,reading]=rule,control=$(id);
  if(control.closest('[hidden],[inert]'))return null;
  return {key:`${view}:${id}:${detail}:${generation}`,
    canRun:!reading&&!control.disabled&&!busy&&(view==='settings'||receiptState!=='awaiting')&&!quote&&!portfolioAuthorizing&&foregroundJobs.size===0,
    run};
}
// Brand showcase state: presentation only. No wallet, API or navigation actions.
const brandScene=document.querySelector('.dyad-brand-scene');
if(brandScene){
 for(const button of document.querySelectorAll('[data-brand-colour]'))button.addEventListener('click',()=>{
  const palette=button.dataset.brandColour;
  if(!['signature','wallet','inverse'].includes(palette))return;
  brandScene.dataset.brandPalette=palette;
  for(const other of document.querySelectorAll('[data-brand-colour]'))other.setAttribute('aria-pressed',String(other===button));
 });
 for(const button of document.querySelectorAll('[data-brand-mode]'))button.addEventListener('click',()=>{
  const mode=button.dataset.brandMode;
  if(!['still','split','rejoin','spin'].includes(mode))return;
  brandScene.dataset.brandMotion='still';void brandScene.offsetWidth;brandScene.dataset.brandMotion=mode;
  for(const other of document.querySelectorAll('[data-brand-mode]'))other.setAttribute('aria-pressed',String(other===button));
 });
}
for(const a of document.querySelectorAll('[data-view]'))a.addEventListener('click',event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(a.dataset.view==='technology'&&mobileChromeMedia.matches&&!prefersStill()){
    a.classList.remove('mobile-dyad-splitting');void a.offsetWidth;a.classList.add('mobile-dyad-splitting');
  }
  setView(a.dataset.view);
});
$('shell-back').addEventListener('click',event=>{if(view!=='catalog'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();setView(mobileChromeMedia.matches&&view==='merchant'?'settings':'catalog');}});
$('shell-menu').onclick=()=>setMobileMenu($('shell-menu').getAttribute('aria-expanded')!=='true');
window.addEventListener('popstate',()=>setView(viewFromUrl(new URL(location.href)),{push:false}));
$('setting-zh').onclick=()=>setLanguage(0);
$('setting-en').onclick=()=>setLanguage(1);
$('wallet-page-connect').onclick=()=>walletUi.openChooser();
$('wallet-page-refresh').onclick=()=>void refreshWalletWorkspace(true);
$('setting-dyad-wallet-open').onclick=()=>{
 if($('setting-dyad-wallet-open').disabled||!publicPreprod||!nativeIdentity()||!validPortfolio()||busy||typedFallback)return;
 // Existing standalone signer, no opener, ticket, address or wallet secret.
 window.open('https://dyad-native-wallet-preprod.vercel.app/wallet','_blank','noopener,noreferrer');
};
render();
if(publicPreprod&&nativeHandoff.pending()){
 const returningGeneration=generation;
 walletState='nativeSameTabReturning';render();
 const termsReady=nativeHandoff.available();
 void (async()=>{try{
   const completed=await nativeHandoff.resume();
   if(returningGeneration!==generation){if(completed)void request(API+'/pay-portfolio-revoke',{wallet:{networkId:0,changeAddress:completed.address},accessPass:completed.accessPass}).catch(()=>{});return;}
   if(!completed)throw Error('no handoff');
   if(views.includes(completed.view)&&completed.view!==view){const path=completed.view==='merchant'?'/v2/merchant':completed.view==='catalog'?'/v2':'/v2?view='+completed.view;history.replaceState(null,'',path);setView(completed.view,{push:false});}
   await connect(nativePublicWalletId,{completed});
   void termsReady.then(ready=>{if(session.current?.id===nativePublicWalletId&&session.current.address===completed.address){nativeSameTabReady=ready;render();}});
 }catch{if(returningGeneration===generation){clearWallet('nativeSameTabFailed');feedback='nativeSameTabFailed';render();}}})();
}
syncPullRefresh=bindPullRefresh({media:mobileChromeMedia,indicator:$('v2-pull-indicator'),
  header:document.querySelector('body>header'),surface:document.querySelector('main.shell-main'),status:$('v2-pull-status'),text:t,getAction:pullAction});

{const helpButton=document.querySelector('.activation-info');helpButton.setAttribute('aria-controls','activation-help');helpButton.setAttribute('aria-expanded','false');helpButton.onclick=()=>{const help=$('activation-help');help.hidden=!help.hidden;helpButton.setAttribute('aria-expanded',String(!help.hidden));};}
