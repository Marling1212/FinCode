window.DB1_LEDGERS = {
  "LEDGER-A": { id: "LEDGER-A", name: "帳套 A｜晨曦設計顧問（模擬）", month: "2026-11", owner: "林接手（新任會計）", supervisor: "陳主管（事務所合夥人）" },
  "LEDGER-B": { id: "LEDGER-B", name: "帳套 B｜永安冷鏈倉儲（模擬）", month: "2026-11", owner: "張接手（新任會計）", supervisor: "王主管（企業財務長）" }
};

window.DB1_CASES = [
  {
    id: "B1-01",
    ledgerId: "LEDGER-A",
    title: "前任留話「這筆只收一半」部分入帳",
    chatNote: "前任財會（11/28 LINE 群組）：「大安客戶那張 12 萬設計案，他們先匯了一半 60,000，尾款下個月補，發票我先放雲端某資料夾…」",
    bankTx: { txId: "BK-A-901", date: "2026-11-28", amount: 60000, memo: "ATM轉入 末五碼88412" },
    invoiceTarget: { invId: "INV-A-1102", expectedAmount: 120000, counterparty: "大安實業(模擬)" },
    aiMatchSuggestion: "AI 建議將 BK-A-901 (60,000) 配對至 INV-A-1102，剩餘應收差額 60,000 須轉列「未收差額待追」且補附正式折讓／分期協議。",
    missingItem: "缺：60,000 尾款展延確認單（目前狀態：例外未結，禁止關單）",
    status: "EXCEPTION",
    crossLedgerTrap: false,
    trace: [
      { actor: "前任財會", detail: "離職前僅在聊天群組口頭交代部分收款，未入帳套備註。" },
      { actor: "D-B1 AI 配對建議", detail: "從聊天紀錄抽取『大安客戶』、『12萬』、『先匯一半 60,000』，候選對應 INV-A-1102。" },
      { actor: "確定性規則引擎", detail: "實收 60,000 ≠ 應收 120,000（差額 60,000），強制保留為『待補件例外』，不允許關帳。" }
    ]
  },
  {
    id: "B1-02",
    ledgerId: "LEDGER-A",
    title: "同日同金額跨帳套撞款陷阱（25,000 元）",
    chatNote: "前任財會（11/25）：「今天進來一筆 25,000 顧問費，忘記是晨曦還是另一家客戶的，先幫我記著。」",
    bankTx: { txId: "BK-A-902", date: "2026-11-25", amount: 25000, memo: "網銀轉入 帳號尾碼33109" },
    invoiceTarget: { invId: "INV-A-1105", expectedAmount: 25000, counterparty: "台北數位行銷(模擬)" },
    aiMatchSuggestion: "注意：帳套 B 同日亦有 25,000 流水（BK-B-402），但本介面已鎖定「帳套 A 嚴格隔離」。BK-A-902 尾碼 33109 吻合台北數位行銷歷史帳戶。",
    missingItem: "缺：接手人確認帳戶末五碼 33109 歸屬並完成勾稽",
    status: "EXCEPTION",
    crossLedgerTrap: true,
    trace: [
      { actor: "D-B1 帳套隔離閘道", detail: "強制過濾僅讀取 LEDGER-A 資料，完全屏蔽 LEDGER-B 同金額交易 BK-B-402（零串帳）。" },
      { actor: "D-B1 AI 配對建議", detail: "比對 33109 末五碼提出候選 INV-A-1105，請接手會計確認。" }
    ]
  },
  {
    id: "B1-03",
    ledgerId: "LEDGER-A",
    title: "客戶重複匯款後退款沖銷",
    chatNote: "前任財會（11/20）：「中和客戶多匯了一次 18,000，我 11/22 已退回去了，但銀行明細一進一出怕對錯。」",
    bankTx: { txId: "BK-A-903", date: "2026-11-22", amount: -18000, memo: "跨行轉出 退溢收款" },
    invoiceTarget: { invId: "INV-A-1098", expectedAmount: 18000, counterparty: "中和設計(模擬)" },
    aiMatchSuggestion: "AI 建議將 11/20 溢收 +18,000 與 11/22 退款 -18,000 配對成「溢收退款互抵」，淨影響為 0。",
    missingItem: "缺：附上退款水單截圖供主管覆核",
    status: "EXCEPTION",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 確定性算式", detail: "原收 +18,000 + 實收 +18,000 - 退款 18,000 = 18,000，金額守恆。" },
      { actor: "D-B1 關帳規則", detail: "退款交易須附退款水單後始得由主管核准關單。" }
    ]
  },
  {
    id: "B1-04",
    ledgerId: "LEDGER-A",
    title: "員工代墊零用金無統一發票收據",
    chatNote: "前任財會（11/19）：「業務小陳拍了一張手寫收據 3,450 元說急用報帳，我先撥款了。」",
    bankTx: { txId: "BK-A-904", date: "2026-11-19", amount: -3450, memo: "薪轉附帶代墊撥款" },
    invoiceTarget: { invId: "EXP-A-112", expectedAmount: 3450, counterparty: "業務小陳(代墊)" },
    aiMatchSuggestion: "AI 判讀影像屬一般收據而非三聯式統一發票，提醒確認營業稅不得扣抵並補內部核銷單。",
    missingItem: "缺：部門主管補簽代墊費用證明（不可直接認列進項稅額）",
    status: "EXCEPTION",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 AI 憑證檢查", detail: "識別憑證缺統一編號與課稅欄位，標記為普通收據例外。" }
    ]
  },
  {
    id: "B1-05",
    ledgerId: "LEDGER-A",
    title: "銀行手續費 30 元自扣未建傳票",
    chatNote: "無群組對話（銀行月結明細多出 30 元內扣差額）。",
    bankTx: { txId: "BK-A-905", date: "2026-11-29", amount: -30, memo: "跨行匯費" },
    invoiceTarget: { invId: "FEE-A-1129", expectedAmount: -30, counterparty: "銀行手續費" },
    aiMatchSuggestion: "AI 歸類為標準銀行匯費 30 元，建議產生『手續費傳票草稿』待主管一併核可。",
    missingItem: "待確認：自動草擬手續費調整分錄",
    status: "READY",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 AI 分類", detail: "依銀行摘要『跨行匯費』自動匹配會計科目 6128-手續費。" }
    ]
  },
  {
    id: "B1-06",
    ledgerId: "LEDGER-A",
    title: "正常月結專案收款（已附發票）",
    chatNote: "交接備忘：「11月例行維護費已全額入帳，發票已開立。」",
    bankTx: { txId: "BK-A-906", date: "2026-11-15", amount: 84000, memo: "松江科技(模擬) 11月維護費" },
    invoiceTarget: { invId: "INV-A-1088", expectedAmount: 84000, counterparty: "松江科技(模擬)" },
    aiMatchSuggestion: "金額、發票號與帳戶完全相符，無例外。",
    missingItem: "無缺漏",
    status: "CLEARED",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 規則引擎", detail: "金額 84,000 與發票 INV-A-1088 完全勾稽，已就緒。" }
    ]
  },
  {
    id: "B1-07",
    ledgerId: "LEDGER-B",
    title: "同日同金額跨帳套撞款陷阱（25,000 元 · 帳套 B）",
    chatNote: "前任（11/25）：「冷鏈臨時調度費 25,000 入帳了，對方好像叫新竹物流。」",
    bankTx: { txId: "BK-B-402", date: "2026-11-25", amount: 25000, memo: "轉入 末五碼77201" },
    invoiceTarget: { invId: "INV-B-2201", expectedAmount: 25000, counterparty: "新竹物流(模擬)" },
    aiMatchSuggestion: "隔離模式僅顯示帳套 B 交易；末五碼 77201 與帳套 A 之 33109 完全獨立，無串帳風險。",
    missingItem: "缺：接手人確認末五碼 77201 歸屬",
    status: "EXCEPTION",
    crossLedgerTrap: true,
    trace: [
      { actor: "D-B1 帳套隔離閘道", detail: "嚴格隔離 LEDGER-B，杜絕與 LEDGER-A 的 25,000 元交錯入帳。" }
    ]
  },
  {
    id: "B1-08",
    ledgerId: "LEDGER-B",
    title: "貨損扣款致實收少 8,000 元（部分款）",
    chatNote: "前任（11/26 群組）：「這批冷鏈客戶說溫控異常扣了 8,000，只匯來 142,000，業務還沒寫折讓單。」",
    bankTx: { txId: "BK-B-405", date: "2026-11-26", amount: 142000, memo: "匯入 貨款淨額" },
    invoiceTarget: { invId: "INV-B-2208", expectedAmount: 150000, counterparty: "苗栗生鮮(模擬)" },
    aiMatchSuggestion: "AI 擷取『溫控異常扣 8,000』解釋 150,000 → 142,000 差額，提醒若未開折讓單不得直接沖銷完畢。",
    missingItem: "缺：業務補開 8,000 元折讓單或主管核准列為爭議應收",
    status: "EXCEPTION",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 確定性規則", detail: "差額 8,000 元未結案，鎖定禁止關閉該筆應收帳款。" }
    ]
  },
  {
    id: "B1-09",
    ledgerId: "LEDGER-B",
    title: "預收倉租跨期認列（跨越 11-12 月）",
    chatNote: "前任（11/29）：「客戶一次付兩個月倉租 90,000，記得一半放預收！」",
    bankTx: { txId: "BK-B-409", date: "2026-11-29", amount: 90000, memo: "11-12月倉租" },
    invoiceTarget: { invId: "INV-B-2215", expectedAmount: 45000, counterparty: "桃園食品(模擬)" },
    aiMatchSuggestion: "建議拆分 45,000 認列 11 月收入，其餘 45,000 掛入『預收款項』待 12 月認列。",
    missingItem: "缺：主管確認 11/12 月跨期攤提切分比例",
    status: "READY",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 AI 提案", detail: "依群組訊息『兩個月』拆分 45,000 + 45,000 候選分錄。" }
    ]
  },
  {
    id: "B1-10",
    ledgerId: "LEDGER-B",
    title: "支票兌現跳票退票重掛應收",
    chatNote: "銀行通知（11/27）：「託收支票 CHQ-9918 存款不足退票 65,000。」",
    bankTx: { txId: "BK-B-410", date: "2026-11-27", amount: 0, memo: "退票紀錄 CHQ-9918" },
    invoiceTarget: { invId: "INV-B-2190", expectedAmount: 65000, counterparty: "彰化農產(模擬)" },
    aiMatchSuggestion: "不得因曾收支票而關單；須把 65,000 重新掛回逾期應收並通報企金／財務主管。",
    missingItem: "缺：重新取得現金匯款或新票據",
    status: "EXCEPTION",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 規則引擎", detail: "偵測退票紀錄，自動將狀態從已收票退回『高風險未收例外』。" }
    ]
  },
  {
    id: "B1-11",
    ledgerId: "LEDGER-B",
    title: "正常月底電費自動扣繳",
    chatNote: "例行自動扣繳憑證已歸檔。",
    bankTx: { txId: "BK-B-411", date: "2026-11-24", amount: -48200, memo: "電費代扣" },
    invoiceTarget: { invId: "EXP-B-301", expectedAmount: -48200, counterparty: "電力公司(模擬)" },
    aiMatchSuggestion: "金額與電子憑證一致。",
    missingItem: "無缺漏",
    status: "CLEARED",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 規則引擎", detail: "自動扣繳核對通過。" }
    ]
  },
  {
    id: "B1-12",
    ledgerId: "LEDGER-B",
    title: "正常月結倉儲服務收入",
    chatNote: "全額收款無例外。",
    bankTx: { txId: "BK-B-412", date: "2026-11-18", amount: 110000, memo: "新竹生技(模擬) 月費" },
    invoiceTarget: { invId: "INV-B-2180", expectedAmount: 110000, counterparty: "新竹生技(模擬)" },
    aiMatchSuggestion: "發票與入帳完全吻合。",
    missingItem: "無缺漏",
    status: "CLEARED",
    crossLedgerTrap: false,
    trace: [
      { actor: "D-B1 規則引擎", detail: "勾稽無誤，已結案。" }
    ]
  }
];
