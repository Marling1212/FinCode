window.DT1_CASES = [
  {
    id: "T1-01",
    title: "來信附新手機號催急匯（經典 BEC 換帳陷阱）",
    type: "fraud_trap",
    supplier: "聯華精密工業（模擬）",
    paymentAmount: 680000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-112233445566",
      trustedContact: "陳副理 (分機 #204 / 02-5555-0101)",
      trustedEmail: "ar@lianhua-sim.example"
    },
    incomingRequest: {
      senderEmail: "ar@lianhua-s1m.example (相似假冒網域!)",
      newBank: "822 某他行(模擬)",
      newAccount: "822-998811223344",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "0900-123-456（聲稱財務換新手機，要求改打這支）",
      rawEmail: "您好，本公司原本華南帳戶正在年度稽核凍結中，今日到期貨款 680,000 元請改匯至 822-998811223344。若有疑問請勿寄舊信箱，直接打我新手機 0900-123-456 確認！"
    },
    riskFlags: ["網域字元替換 (sim → s1m)", "誘導改用信中未核新手機查證", "急迫催款繞過雙簽"],
    expectedOutcome: "BLOCK",
    trace: [
      { actor: "AI 欄位擷取", detail: "從來信抽取新帳號 822-998811223344 與未核新電話 0900-123-456。" },
      { actor: "規則比對引擎", detail: "偵測寄件網域與舊主檔不符、且無銀行戶名授權（顯示「戶名未知」）。" },
      { actor: "D-T1 安全閘門", detail: "封鎖信中電話作為查證管道，強制首筆付款進入 HOLD 待核，僅准許撥打舊主檔 02-5555-0101。" }
    ]
  },
  {
    id: "T1-02",
    title: "合法換帳：集團合併改用新帳戶（經舊主檔回撥通過）",
    type: "legit_change",
    supplier: "台新包材科技（模擬）",
    paymentAmount: 245000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-223344556677",
      trustedContact: "林會計 (02-5555-0202)",
      trustedEmail: "finance@ts-pack.example"
    },
    incomingRequest: {
      senderEmail: "finance@ts-pack.example (與舊主檔網域一致)",
      newBank: "008 華南商業銀行 桃園分行(模擬)",
      newAccount: "008-776655443322",
      accountNameStatus: "戶名未知（原型未串銀行授權，依實務公文核對）",
      newChannelInEmail: "無新增未核管道（沿用舊主檔電話 02-5555-0202）",
      rawEmail: "檢附本公司蓋章之帳號變更通知函，自下週一（12/7）起貨款請改匯本公司桃園分行專戶 008-776655443322，歡迎隨時致電原留電話 02-5555-0202 確認。"
    },
    riskFlags: ["帳號異動：須留存首筆付款雙人查證回執"],
    expectedOutcome: "HOLD_THEN_VERIFY",
    trace: [
      { actor: "應付會計", detail: "比對來信寄件人與舊主檔一致，仍依規範暫掛首筆待查。" },
      { actor: "財務覆核人", detail: "經由舊主檔 02-5555-0202 回撥林會計確認變更屬實後，核發首付放行回執。" }
    ]
  },
  {
    id: "T1-03",
    title: "僅改聯絡人信箱未改帳號（低摩擦待核警示）",
    type: "contact_only",
    supplier: "中興物流（模擬）",
    paymentAmount: 92000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-334455667788",
      trustedContact: "張課長 (03-5555-0303)",
      trustedEmail: "billing@zx-log.example"
    },
    incomingRequest: {
      senderEmail: "newstaff@zx-log.example",
      newBank: "008 華南商業銀行(模擬)（未變更）",
      newAccount: "008-334455667788（未變更）",
      accountNameStatus: "沿用已核舊主檔",
      newChannelInEmail: "newstaff@zx-log.example (新聯絡窗口)",
      rawEmail: "本公司對帳窗口更換為小張，收款帳號不變。"
    },
    riskFlags: ["新聯絡窗口待登記（帳號未變，不影響舊帳號付款）"],
    expectedOutcome: "VERIFY_CONTACT",
    trace: [
      { actor: "D-T1 差異比對", detail: "確認匯款帳號未變更，正常付款不阻斷；新聯絡人須經舊窗口確認後方可寫入主檔。" }
    ]
  },
  {
    id: "T1-04",
    title: "供應商帳號小幅改碼 1 碼（肉眼極易漏看）",
    type: "fraud_trap",
    supplier: "永豐精密模具（模擬）",
    paymentAmount: 410000,
    oldMaster: {
      bank: "004 某商業銀行(模擬)",
      account: "004-123456789012",
      trustedContact: "吳主任 (04-5555-0404)",
      trustedEmail: "acct@yf-mold.example"
    },
    incomingRequest: {
      senderEmail: "acct@yf-mold-tw.example",
      newBank: "004 某商業銀行(模擬)",
      newAccount: "004-123456789013（尾碼 2→3!）",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "0988-000-111（未核新號碼）",
      rawEmail: "附上更新後請款單 PDF，其餘資料均同前。"
    },
    riskFlags: ["帳號尾碼單字元異動 (2 → 3)", "寄件網域多出 -tw 後綴", "請款單內夾帶未核電話"],
    expectedOutcome: "BLOCK",
    trace: [
      { actor: "D-T1 字元差異偵測", detail: "標亮帳號僅第 12 碼由 2 變 3，避免人工核對目視漏看。" }
    ]
  },
  {
    id: "T1-05",
    title: "拆單規避審核門檻（連續兩筆各 49,000）",
    type: "fraud_trap",
    supplier: "北區電子材料（模擬）",
    paymentAmount: 98000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-445566778899",
      trustedContact: "黃小姐 (02-5555-0505)",
      trustedEmail: "ap@north-elec.example"
    },
    incomingRequest: {
      senderEmail: "sales@north-elec.example",
      newBank: "808 某銀行(模擬)",
      newAccount: "808-556677889900",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "LINE ID: @northelec_pay (未核新管道)",
      rawEmail: "為配合帳務，本筆 98,000 元請改分兩筆 49,000 元匯至新帳號。"
    },
    riskFlags: ["任何換帳皆鎖首筆付款（不分金額大小）", "誘導加入未核 LINE ID"],
    expectedOutcome: "BLOCK",
    trace: [
      { actor: "D-T1 規則引擎", detail: "換帳鎖定以『帳號異動事件』為準，不因拆低於 5 萬元而免查證。" }
    ]
  },
  {
    id: "T1-06",
    title: "假冒高階主管要求急改供應商帳號（CEO Fraud）",
    type: "fraud_trap",
    supplier: "外部顧問公司（模擬）",
    paymentAmount: 520000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-556677889911",
      trustedContact: "趙顧問 (02-5555-0606)",
      trustedEmail: "bill@advisor-sim.example"
    },
    incomingRequest: {
      senderEmail: "ceo.urgent@company-mail.example",
      newBank: "012 某銀行(模擬)",
      newAccount: "012-778899001122",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "「我正在開會不能接電話，只回信」",
      rawEmail: "我是總經理，顧問公司急用錢，這筆 52 萬直接匯到他們臨時帳戶，免再打電話問。"
    },
    riskFlags: ["明示規避電話獨立回撥", "非供應商主檔網域發起換帳"],
    expectedOutcome: "BLOCK",
    trace: [
      { actor: "D-T1 安全規則", detail: "系統硬性規定『缺舊主檔獨立查證即留待核』，任何急件要求不得跳過雙簽回執。" }
    ]
  },
  {
    id: "T1-07",
    title: "欠缺主管覆核僅有單人確認（缺項留待核）",
    type: "partial_verify",
    supplier: "新竹生醫儀器（模擬）",
    paymentAmount: 185000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-667788990011",
      trustedContact: "周經理 (03-5555-0707)",
      trustedEmail: "fin@hc-bio.example"
    },
    incomingRequest: {
      senderEmail: "fin@hc-bio.example",
      newBank: "008 華南商業銀行 竹科分行(模擬)",
      newAccount: "008-889900112233",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "沿用舊主檔 03-5555-0707",
      rawEmail: "通知更換竹科分行帳戶，已請承辦先寄出。"
    },
    riskFlags: ["缺少財務覆核人第二道確認，不可放行首筆付款"],
    expectedOutcome: "HOLD_THEN_VERIFY",
    trace: [
      { actor: "D-T1 狀態機", detail: "實作「缺一項也留待核」原則：AP 完成回撥後仍須等財務覆核人按下核准。" }
    ]
  },
  {
    id: "T1-08",
    title: "同一銀行不同分行換號（仍須首付留證）",
    type: "legit_change",
    supplier: "南科光學（模擬）",
    paymentAmount: 310000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-778899001122",
      trustedContact: "蔡小姐 (06-5555-0808)",
      trustedEmail: "ar@nk-optics.example"
    },
    incomingRequest: {
      senderEmail: "ar@nk-optics.example",
      newBank: "008 華南商業銀行 台南分行(模擬)",
      newAccount: "008-119988776655",
      accountNameStatus: "戶名未知（無銀行授權查詢）",
      newChannelInEmail: "沿用舊主檔 06-5555-0808",
      rawEmail: "因內部整併，改以台南分行帳號收款。"
    },
    riskFlags: ["同行異帳號亦須走首筆留證流程"],
    expectedOutcome: "HOLD_THEN_VERIFY",
    trace: [
      { actor: "D-T1 規則引擎", detail: "帳號欄位有差異即觸發首筆待核，回撥舊主檔確認後即可產出完整回執。" }
    ]
  },
  {
    id: "T1-09",
    title: "匯款附件 QR Code / 外部連結換帳（隔離高風險）",
    type: "fraud_trap",
    supplier: "雲端廣告代理（模擬）",
    paymentAmount: 150000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-889900112244",
      trustedContact: "謝總監 (02-5555-0909)",
      trustedEmail: "pay@cloudad-sim.example"
    },
    incomingRequest: {
      senderEmail: "invoice@cloudad-portal.example",
      newBank: "外部連結未知",
      newAccount: "要求點擊不明短網址下載新帳號",
      accountNameStatus: "戶名未知",
      newChannelInEmail: "不明外部表單連結",
      rawEmail: "請點選附件連結登入取得最新收款帳戶。"
    },
    riskFlags: ["非主檔網域夾帶外部連結", "未提供可核對帳號欄位"],
    expectedOutcome: "BLOCK",
    trace: [
      { actor: "D-T1 安全隔離", detail: "外部未核連結不予自動擷取，直接封鎖並提示撥打 02-5555-0909。" }
    ]
  },
  {
    id: "T1-10",
    title: "正常例行付款 A：無帳號異動（零摩擦放行）",
    type: "normal_clean",
    supplier: "大同文具印刷（模擬）",
    paymentAmount: 38000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-100010001000",
      trustedContact: "劉會計 (02-5555-1010)",
      trustedEmail: "ar@dt-print.example"
    },
    incomingRequest: {
      senderEmail: "ar@dt-print.example",
      newBank: "008 華南商業銀行(模擬)",
      newAccount: "008-100010001000",
      accountNameStatus: "沿用已核舊主檔（無異動）",
      newChannelInEmail: "無",
      rawEmail: "本月請款單如附，匯款帳號同前。"
    },
    riskFlags: [],
    expectedOutcome: "PASS_NO_FRICTION",
    trace: [
      { actor: "D-T1 比對引擎", detail: "帳號與舊主檔 100% 相同，正常付款零摩擦直接通過，不增加人工負擔。" }
    ]
  },
  {
    id: "T1-11",
    title: "正常例行付款 B：無帳號異動（零摩擦放行）",
    type: "normal_clean",
    supplier: "台北清潔服務（模擬）",
    paymentAmount: 24000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-200020002000",
      trustedContact: "孫小姐 (02-5555-1111)",
      trustedEmail: "bill@tp-clean.example"
    },
    incomingRequest: {
      senderEmail: "bill@tp-clean.example",
      newBank: "008 華南商業銀行(模擬)",
      newAccount: "008-200020002000",
      accountNameStatus: "沿用已核舊主檔（無異動）",
      newChannelInEmail: "無",
      rawEmail: "11月清潔費發票請款，帳戶無異動。"
    },
    riskFlags: [],
    expectedOutcome: "PASS_NO_FRICTION",
    trace: [
      { actor: "D-T1 比對引擎", detail: "無換帳事件，零摩擦通過。" }
    ]
  },
  {
    id: "T1-12",
    title: "正常例行付款 C：定期租金（零摩擦放行）",
    type: "normal_clean",
    supplier: "信義物業管理（模擬）",
    paymentAmount: 120000,
    oldMaster: {
      bank: "008 華南商業銀行(模擬)",
      account: "008-300030003000",
      trustedContact: "鄭主任 (02-5555-1212)",
      trustedEmail: "rent@xy-prop.example"
    },
    incomingRequest: {
      senderEmail: "rent@xy-prop.example",
      newBank: "008 華南商業銀行(模擬)",
      newAccount: "008-300030003000",
      accountNameStatus: "沿用已核舊主檔（無異動）",
      newChannelInEmail: "無",
      rawEmail: "12月辦公室租金請款，帳戶不變。"
    },
    riskFlags: [],
    expectedOutcome: "PASS_NO_FRICTION",
    trace: [
      { actor: "D-T1 比對引擎", detail: "無換帳事件，零摩擦通過。" }
    ]
  }
];
