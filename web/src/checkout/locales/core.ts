export type CheckoutStrings = {
  checkout: string;
  loading: string;
  fiatLabel: string;
  selectNet: string;
  noWallets: string;
  modeTransfer: string;
  modeWallet: string;
  qrAddressOnly: string;
  qrAutoFill: string;
  qrSwitchToUri: string;
  qrSwitchToAddr: string;
  qrAutoFillHint: string;
  amountQuickTip: string;
  checkoutError: string;
  receivedLabel: string;
  expectedLabel: string;
  mobileDeepLinkTitle: string;
  copyAmount: string;
  depositAddr: string;
  copyAddr: string;
  tokenContract: string;
  copyContract: string;
  verifyExplorer: string;
  usdt0Hint: string;
  wrongAssetWarnPrefix: string;
  wrongAssetWarnMid: string;
  wrongAssetWarnTail: string;
  copied: string;
  listening: string;
  scanHint: string;
  exchangeWarn: string;
  walletDesc: string;
  connectAndPayEVM: string;
  connectAndPayTron: string;
  connectAndPaySolana: string;
  solanaPayDesc: string;
  walletPaying: string;
  walletBroadcasted: string;
  noEVMWallet: string;
  noTronWallet: string;
  walletMissingAddr: string;
  walletNoAccount: string;
  walletAddNetworkFirst: string;
  walletTxFailed: string;
  step1: string;
  step2: string;
  step3: string;
  confirming: string;
  viewExplorer: string;
  paidTitle: string;
  paidSub: string;
  returnMerchant: string;
  redirectingIn: string;
  stayOnPage: string;
  txHashLabel: string;
  copyTx: string;
  expiredTitle: string;
  expiredHint: string;
  cancelledTitle: string;
  cancelledHint: string;
  overpaidNote: string;
  underpaidTitle: string;
  underpaidHint: string;
  exactTailHint: string;
  exchangeToggle: string;
  contractSummaryPrefix: string;
  walletDetected: string;
  lastUsed: string;
  connPolling: string;
  connOffline: string;
  retryBtn: string;
  switchingNet: string;
  trustFooter: string;
  switchLanguage: string;
  orderNotFound: string;
  selectNetworkFailed: string;
  networkError: string;
};

export const CORE_LOCALES: Record<'en' | 'zh' | 'zh-TW', CheckoutStrings> = {
  en: {
    checkout: 'Checkout',
    loading: 'Loading secure checkout...',
    fiatLabel: 'Order Total',
    selectNet: 'Select Network',
    noWallets: 'No active payment wallets configured for this merchant.',
    modeTransfer: 'Scan QR / Transfer',
    modeWallet: 'Connect Wallet',
    qrAddressOnly: 'Address Only (Exchanges)',
    qrAutoFill: 'Smart URI (Auto-fill Amount)',
    qrSwitchToUri: 'Switch to Smart URI QR (auto-fill amount)',
    qrSwitchToAddr: 'Switch to Address-only QR (exchanges)',
    qrAutoFillHint: 'Scan with MetaMask, Trust Wallet, OKX, or Phantom to pre-fill the exact decimal amount',
    amountQuickTip: 'Verify network & trailing decimals; add withdrawal fee when sending from an exchange.',
    checkoutError: 'Checkout Error',
    receivedLabel: 'Received',
    expectedLabel: 'Expected',
    mobileDeepLinkTitle: 'On mobile browser? Launch your wallet app directly:',
    copyAmount: 'Copy',
    depositAddr: 'Deposit Address',
    copyAddr: 'Copy',
    tokenContract: 'Token Contract (Verify to Avoid Loss)',
    copyContract: 'Copy',
    verifyExplorer: 'Verify',
    usdt0Hint: 'Note: Official Tether contract on this network is USDT0 (some exchanges still label it USDT). Always match the contract address.',
    wrongAssetWarnPrefix: 'Verify before sending: only send',
    wrongAssetWarnMid: 'on',
    wrongAssetWarnTail: 'contract ending in',
    copied: 'Copied',
    listening: 'Listening for on-chain transfer...',
    scanHint: 'Scan with a wallet app or withdraw from Binance / Bybit / OKX',
    exchangeWarn:
      'Send the exact decimal amount shown above. When withdrawing from an exchange, add the withdrawal fee on top so the net received amount matches.',
    walletDesc: 'Connect your browser wallet to pre-fill token contract and exact amount automatically.',
    connectAndPayEVM: 'Pay with MetaMask / EVM Wallet',
    connectAndPayTron: 'Pay with TronLink / Tron Wallet',
    connectAndPaySolana: 'Open in Phantom / Solflare (Solana Pay)',
    solanaPayDesc: 'Scan this Solana Pay QR code with Phantom, Solflare, Backpack, or OKX Wallet, or tap below to pre-fill token mint and exact amount.',
    walletPaying: 'Confirm in your wallet...',
    walletBroadcasted: 'Transaction broadcasted, awaiting confirmations',
    noEVMWallet: 'No EVM browser extension detected. Open a mobile wallet app below or switch to "Scan QR / Transfer".',
    noTronWallet: 'No TronLink extension detected. Open a mobile wallet app below or switch to "Scan QR / Transfer".',
    walletMissingAddr: 'Missing token contract or deposit address.',
    walletNoAccount: 'No wallet account authorized.',
    walletAddNetworkFirst: 'Please add {chain} (Chain ID: {chainId}) to your wallet first, then try again.',
    walletTxFailed: 'Transaction cancelled or failed.',
    step1: '1. Send Funds',
    step2: '2. Confirming',
    step3: '3. Completed',
    confirming: 'Transfer detected, confirming blocks',
    viewExplorer: 'View on Block Explorer',
    paidTitle: 'Payment Confirmed',
    paidSub: 'Funds arrived directly in the merchant wallet.',
    returnMerchant: 'Return to Merchant',
    redirectingIn: 's until redirect to merchant...',
    stayOnPage: 'Stay on this page',
    txHashLabel: 'Transaction Hash',
    copyTx: 'Copy',
    expiredTitle: 'Order Expired',
    expiredHint: 'If you already sent funds, our grace-period guard still records it. Contact the merchant.',
    cancelledTitle: 'Order Cancelled',
    cancelledHint: 'This order has been closed. Please do not transfer funds to the previous address.',
    overpaidNote: 'Paid amount exceeded expected amount; order finalized',
    underpaidTitle: 'Partial Payment Received',
    underpaidHint: 'Your transfer was recorded, but the amount is below the expected total. Please contact the merchant to reconcile.',
    exactTailHint: 'Send the exact decimal amount — the trailing digits identify your order',
    exchangeToggle: 'Withdrawing from an exchange? Fee & asset tips',
    contractSummaryPrefix: 'Verify contract ending in',
    walletDetected: 'Detected',
    lastUsed: 'Last used',
    connPolling: 'Live stream unstable — syncing every 4s...',
    connOffline: 'Connection lost. Unable to fetch latest status.',
    retryBtn: 'Retry',
    switchingNet: 'Assigning deposit address...',
    trustFooter: '100% Non-Custodial · Direct to Merchant Wallet · USDHook',
    switchLanguage: 'Switch language',
    orderNotFound: 'Order not found',
    selectNetworkFailed: 'Failed to select network',
    networkError: 'Network error while switching channel',
  },
  zh: {
    checkout: '收银台',
    loading: '正在安全加载订单...',
    fiatLabel: '订单金额',
    selectNet: '选择付款网络',
    noWallets: '商户暂未配置可用收款钱包，请联系商户处理。',
    modeTransfer: '扫码 / 手动转账',
    modeWallet: '连接钱包支付',
    qrAddressOnly: '仅地址（交易所提币通用）',
    qrAutoFill: '智能收款码（自动填金额）',
    qrSwitchToUri: '切换为智能收款码（自动填金额）',
    qrSwitchToAddr: '切换为纯地址码（交易所通用）',
    qrAutoFillHint: '支持 MetaMask / Trust / OKX / Phantom 等自托管钱包扫码自动填入精确小数金额',
    amountQuickTip: '请核对网络与精确尾数；交易所提币请额外加上提币手续费。',
    checkoutError: '收银台加载异常',
    receivedLabel: '已收到',
    expectedLabel: '应付',
    mobileDeepLinkTitle: '手机浏览器用户？一键唤起钱包 App 支付：',
    copyAmount: '复制金额',
    depositAddr: '收款地址',
    copyAddr: '复制地址',
    tokenContract: '代币合约地址（防转错核验）',
    copyContract: '复制合约',
    verifyExplorer: '浏览器核验',
    usdt0Hint: '提示：该链官方 Tether 稳定币合约标识为 USDT0（部分交易所仍显示为 USDT），请以合约地址为准。',
    wrongAssetWarnPrefix: '防转错提醒：请仅通过',
    wrongAssetWarnMid: '网络转入',
    wrongAssetWarnTail: '合约尾号',
    copied: '已复制',
    listening: '正在实时监听链上入账...',
    scanHint: '打开欧易 / 币安交易所提币，或使用 imToken / TokenPocket / OKX 钱包扫码',
    exchangeWarn:
      '请务必转入上方精确小数金额（含小数尾数）。若从交易所提币，请将提币手续费额外加上，确保实际到账金额分毫不差。',
    walletDesc: '一键唤起浏览器钱包，自动填入合约地址与精确金额，免去手敲小数点烦恼。',
    connectAndPayEVM: '使用 MetaMask / OKX 钱包支付',
    connectAndPayTron: '使用 TronLink / OKX Tron 钱包支付',
    connectAndPaySolana: '使用 Phantom / Solflare (Solana Pay) 支付',
    solanaPayDesc: '使用 Phantom / Solflare / Backpack / OKX 钱包扫描下方 Solana Pay 二维码，或点击按钮唤起钱包，自动填入币种与精确金额。',
    walletPaying: '请在钱包弹窗中确认签名...',
    walletBroadcasted: '交易已提交至区块链，正在等待确认',
    noEVMWallet: '未检测到浏览器 EVM 钱包插件，可使用下方 App 唤起链接或切换到「扫码 / 手动转账」。',
    noTronWallet: '未检测到 TronLink 插件，可使用下方 App 唤起链接或切换到「扫码 / 手动转账」。',
    walletMissingAddr: '缺少代币合约地址或收款地址。',
    walletNoAccount: '未授权钱包账户。',
    walletAddNetworkFirst: '请先在钱包中添加 {chain} 网络 (Chain ID: {chainId}) 后重试。',
    walletTxFailed: '交易已取消或发送失败。',
    step1: '1. 发起转账',
    step2: '2. 链上确认',
    step3: '3. 支付完成',
    confirming: '已检测到入账，区块确认中',
    viewExplorer: '查看链上交易详情',
    paidTitle: '支付已完成',
    paidSub: '资金已安全到达商户钱包，您可以返回商户页面继续。',
    returnMerchant: '返回商户网站',
    redirectingIn: '秒后自动返回商户网站...',
    stayOnPage: '留在当前页面',
    txHashLabel: '交易哈希',
    copyTx: '复制',
    expiredTitle: '订单已超时关闭',
    expiredHint: '若您在超时前已发出转账，系统宽限期仍会自动记录该笔入账，请联系商户核销。',
    cancelledTitle: '订单已取消',
    cancelledHint: '该订单已被商户或系统关闭，请勿向旧地址转账。如需购买请返回商户重新下单。',
    overpaidNote: '实付高于应付金额，订单已自动完成',
    underpaidTitle: '收到部分入账（金额不足）',
    underpaidHint: '系统已记录该笔入账，因低于应付金额未能自动放行，请联系商户在后台核销处理。',
    exactTailHint: '请转入上方精确小数金额，系统凭小数尾数自动识别订单',
    exchangeToggle: '从交易所提币？查看手续费与防转错须知',
    contractSummaryPrefix: '防转错核验 · 合约尾号',
    walletDetected: '已检测',
    lastUsed: '上次使用',
    connPolling: '连接波动，已切换每 4 秒自动同步...',
    connOffline: '网络连接中断，无法获取最新状态',
    retryBtn: '立即重试',
    switchingNet: '正在分配收款地址...',
    trustFooter: '100% 非托管 · 资金直达商户钱包 · Powered by USDHook',
    switchLanguage: '切换语言',
    orderNotFound: '订单不存在或已失效',
    selectNetworkFailed: '切换付款网络失败',
    networkError: '网络异常，请稍后重试',
  },
  'zh-TW': {
    checkout: '收銀台',
    loading: '正在安全載入訂單...',
    fiatLabel: '訂單金額',
    selectNet: '選擇付款網路',
    noWallets: '商戶尚未設定可用的收款錢包，請聯繫商戶處理。',
    modeTransfer: '掃碼 / 手動轉帳',
    modeWallet: '連接錢包付款',
    qrAddressOnly: '僅地址（交易所提幣通用）',
    qrAutoFill: '智慧收款碼（自動帶入金額）',
    qrSwitchToUri: '切換為智慧收款碼（自動帶入金額）',
    qrSwitchToAddr: '切換為純地址碼（交易所通用）',
    qrAutoFillHint: '支援 MetaMask / Trust / OKX / Phantom 等自託管錢包掃碼自動帶入精確小數金額',
    amountQuickTip: '請核對網路與精確小數尾數；由交易所提幣請額外加上手續費。',
    checkoutError: '收銀台載入異常',
    receivedLabel: '已收到',
    expectedLabel: '應付',
    mobileDeepLinkTitle: '手機瀏覽器用戶？一鍵喚起錢包 App 付款：',
    copyAmount: '複製金額',
    depositAddr: '收款地址',
    copyAddr: '複製地址',
    tokenContract: '代幣合約地址（防轉錯核驗）',
    copyContract: '複製合約',
    verifyExplorer: '區塊鏈核驗',
    usdt0Hint: '提示：該鏈官方 Tether 穩定幣合約標識為 USDT0（部分交易所仍顯示為 USDT），請以合約地址為準。',
    wrongAssetWarnPrefix: '防轉錯提醒：請僅透過',
    wrongAssetWarnMid: '網路轉入',
    wrongAssetWarnTail: '合約末碼',
    copied: '已複製',
    listening: '正在即時監聽鏈上入帳...',
    scanHint: '開啟幣安 / OKX / Bybit 交易所提幣，或使用 MetaMask / Trust / OKX 錢包掃碼',
    exchangeWarn:
      '請務必轉入上方精確小數金額（含小數尾數）。若從交易所提幣，請額外加上提幣手續費，確保實際到帳金額完全一致。',
    walletDesc: '一鍵連接瀏覽器錢包，自動帶入合約地址與精確金額，免去手動輸入小數點。',
    connectAndPayEVM: '使用 MetaMask / EVM 錢包付款',
    connectAndPayTron: '使用 TronLink / Tron 錢包付款',
    connectAndPaySolana: '使用 Phantom / Solflare (Solana Pay) 付款',
    solanaPayDesc: '使用 Phantom / Solflare / Backpack / OKX 錢包掃描下方 Solana Pay QR Code，或點擊按鈕喚起錢包自動帶入精確金額。',
    walletPaying: '請在錢包彈窗中確認簽署...',
    walletBroadcasted: '交易已送出至區塊鏈，等待確認中',
    noEVMWallet: '未偵測到瀏覽器 EVM 錢包擴充套件，可使用下方 App 連結或切換至「掃碼 / 手動轉帳」。',
    noTronWallet: '未偵測到 TronLink 擴充套件，可使用下方 App 連結或切換至「掃碼 / 手動轉帳」。',
    walletMissingAddr: '缺少代幣合約地址或收款地址。',
    walletNoAccount: '未授權錢包帳戶。',
    walletAddNetworkFirst: '請先於錢包中新增 {chain} 網路 (Chain ID: {chainId}) 後再試。',
    walletTxFailed: '交易已取消或傳送失敗。',
    step1: '1. 發起轉帳',
    step2: '2. 鏈上確認',
    step3: '3. 付款完成',
    confirming: '已偵測到入帳，區塊確認中',
    viewExplorer: '查看鏈上交易詳情',
    paidTitle: '付款已完成',
    paidSub: '資金已安全直達商戶錢包，您可以返回商戶網站繼續。',
    returnMerchant: '返回商戶網站',
    redirectingIn: '秒後自動返回商戶網站...',
    stayOnPage: '留在此頁面',
    txHashLabel: '交易雜湊',
    copyTx: '複製',
    expiredTitle: '訂單已逾時關閉',
    expiredHint: '若您在逾時前已轉出款項，系統寬限期仍會自動記錄該筆入帳，請聯繫商戶核銷。',
    cancelledTitle: '訂單已取消',
    cancelledHint: '此訂單已由商戶或系統關閉，請勿向舊地址轉帳。如需購買請返回商戶重新下單。',
    overpaidNote: '實付高於應付金額，訂單已自動完成',
    underpaidTitle: '收到部分入帳（金額不足）',
    underpaidHint: '系統已記錄該筆入帳，因低於應付金額未能自動放行，請聯繫商戶人工核銷處理。',
    exactTailHint: '請轉入上方精確小數金額，系統憑小數尾數自動辨識訂單',
    exchangeToggle: '從交易所提幣？查看手續費與防轉錯須知',
    contractSummaryPrefix: '防轉錯核驗 · 合約末碼',
    walletDetected: '已偵測',
    lastUsed: '上次使用',
    connPolling: '連線波動，已切換為每 4 秒自動同步...',
    connOffline: '網路連線中斷，無法取得最新狀態',
    retryBtn: '立即重試',
    switchingNet: '正在分配收款地址...',
    trustFooter: '100% 非託管 · 資金直達商戶錢包 · Powered by USDHook',
    switchLanguage: '切換語言',
    orderNotFound: '找不到訂單或已失效',
    selectNetworkFailed: '切換付款網路失敗',
    networkError: '網路異常，請稍後再試',
  },
};
