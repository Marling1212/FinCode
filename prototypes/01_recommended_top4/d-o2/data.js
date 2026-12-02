window.DO2_CASES = [
  {
    id: "O2-01",
    title: "元 vs. 千元單位錯置（經典陷阱）",
    category: "unit_mismatch",
    erpSource: "正航舊版匯出 (TWD_K)",
    targetSpec: "華南銀企標準規格 v3.2 (TWD 元)",
    declaredBatchTotal: 100000,
    legacyResult: { status: "PASS", reason: "欄位皆為正數且格式符合 CSV/Schema，傳統檢核放行（誤送 100 元而非 10 萬元！）" },
    headers: ["付款編號", "受款戶名", "銀行帳號", "幣別", "金額(千元)", "備註"],
    rows: [
      { txId: "TX-8801", payee: "大安精密零組件(模擬)", acct: "008-123456789012", ccy: "TWD", rawAmount: 100, rawUnit: "千元", normalizedTwd: 100000, note: "ERP 報表單位為千元" }
    ],
    semanticFindings: [
      { severity: "bad", code: "UNIT_SCALE_MISMATCH", field: "金額(千元) -> 匯款金額(元)", detail: "偵測到表頭含「千元」且批次控制總額為 100,000 元，但原始數值為 100，相差 1000 倍。" }
    ],
    suggestedFix: "將欄位映射乘數設為 ×1,000，並於版本化規格 SPEC-v3.3 鎖定來源欄位「金額(千元)」。",
    trace: [
      { actor: "出納", detail: "依權限從 ERP 匯出付款檔（含欄位『金額(千元)』= 100）。" },
      { actor: "傳統連接器", detail: "僅檢查數字型別與非空，誤判 PASS（會少匯 99,900 元）。" },
      { actor: "D-O2 AI 別名推論", detail: "讀取表頭語義『千元』與控制總額 100,000 比對，識別 1000 倍量級落差。" },
      { actor: "確定性算式", detail: "計算 sum(raw*1000) = 100,000 == 控制總額 100,000，標記待出納/顧問覆核。" }
    ]
  },
  {
    id: "O2-02",
    title: "外幣幣別混用（USD 誤標 TWD）",
    category: "currency_mismatch",
    erpSource: "跨境應付子系統",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 105625,
    legacyResult: { status: "PASS", reason: "幣別欄存在有效字串且金額為合法浮點數，格式驗證未攔截。" },
    headers: ["單號", "受款人", "帳號", "帳套幣別", "實際發票幣別", "原值"],
    rows: [
      { txId: "TX-8802", payee: "Pacific Logistics Sim", acct: "008-998877665544", ccy: "TWD (誤)", rawAmount: 3250.00, rawUnit: "USD", normalizedTwd: 105625, note: "備註欄寫 INV-USD-3250 @32.5" }
    ],
    semanticFindings: [
      { severity: "bad", code: "CURRENCY_SEMANTIC_CONFLICT", field: "帳套幣別 vs 備註/發票幣別", detail: "帳面標示 TWD，但小數位 .00 與備註『INV-USD-3250』顯示原幣為 USD，直接匯出將少付 32.5 倍。" }
    ],
    suggestedFix: "更正幣別欄位為 USD（或依核准固定匯率 32.5 換算後送入外匯/台幣專檔）。",
    trace: [
      { actor: "ERP 顧問", detail: "將跨境子系統匯出檔接入台幣付款模板。" },
      { actor: "傳統連接器", detail: "看到幣別欄為『TWD』即放行，無法讀懂備註文字中的 USD 提示。" },
      { actor: "D-O2 AI 別名推論", detail: "交叉比對備註『INV-USD-3250』與控制總額比例（32.5），抓出幣別衝突。" },
      { actor: "確定性算式", detail: "阻斷直接寫入，要求改走外幣批號或人工確認幣別後重跑。" }
    ]
  },
  {
    id: "O2-03",
    title: "控制總額漂移（明細加總 ≠ 批次尾錄）",
    category: "control_total",
    erpSource: "日結匯出檔 v2",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 485000,
    legacyResult: { status: "PASS", reason: "單筆明細欄位均合法；舊腳本未重算批次控制總額。" },
    headers: ["交易序號", "對象", "帳號", "幣別", "金額(元)"],
    rows: [
      { txId: "TX-8803A", payee: "北區材料行(模擬)", acct: "008-111122223333", ccy: "TWD", rawAmount: 285200, rawUnit: "元", normalizedTwd: 285200, note: "含運費 200" },
      { txId: "TX-8803B", payee: "中壢包裝廠(模擬)", acct: "008-444455556666", ccy: "TWD", rawAmount: 200000, rawUnit: "元", normalizedTwd: 200000, note: "貨款" }
    ],
    semanticFindings: [
      { severity: "bad", code: "CONTROL_TOTAL_DRIFT", field: "BATCH_TRAILER_SUM", detail: "明細確定性加總為 485,200 元，但批次控制總額為 485,000 元，差額 +200 元（疑似 TX-8803A 多計運費）。" }
    ],
    suggestedFix: "修正控制總額為 485,200 元，或於明細中拆分運費 200 元後重新封裝批次。",
    trace: [
      { actor: "出納", detail: "手動補入運費後忘記更新批次尾錄總金額。" },
      { actor: "D-O2 確定性算式", detail: "Sum(明細) = 485,200 ≠ 宣告總額 485,000，立刻攔截退件。" },
      { actor: "D-O2 AI 定位", detail: "比對備註『含運費 200』，指出最可能造成 200 元落差的來源列 TX-8803A。" }
    ]
  },
  {
    id: "O2-04",
    title: "民國年／美式月日混淆（日期語義錯）",
    category: "date_semantic",
    erpSource: "舊版進銷存 CSV",
    targetSpec: "ISO-8601 (YYYY-MM-DD)",
    declaredBatchTotal: 64000,
    legacyResult: { status: "PASS", reason: "日期字串符合 XX/XX/XX 或純數字格式，未觸發錯誤，但可能延誤付款一個月。" },
    headers: ["單號", "受款人", "帳號", "預約付款日(原欄)", "金額(元)"],
    rows: [
      { txId: "TX-8804", payee: "信義文創印刷(模擬)", acct: "008-222233334444", ccy: "TWD", rawAmount: 64000, rawUnit: "元", normalizedTwd: 64000, note: "原值 115/04/05 (民國115年或 04/05 混淆)" }
    ],
    semanticFindings: [
      { severity: "warn", code: "DATE_ERA_AMBIGUITY", field: "預約付款日 -> payment_date", detail: "原始日期『115/04/05』含民國紀年且月日皆 ≤12；若直接轉西元需鎖定 ROC->ISO 規則並確認為 2026-04-05。" }
    ],
    suggestedFix: "明確綁定民國年轉換規則 (Year+1911, MM/DD)，輸出標準日期 2026-04-05。",
    trace: [
      { actor: "ERP 顧問", detail: "匯出舊系統 ROC 日期格式 115/04/05。" },
      { actor: "D-O2 規則驗收", detail: "偵測三位數年份與 ≤12 月日雙重歧義，標記待確認日期曆法。" }
    ]
  },
  {
    id: "O2-05",
    title: "折讓貸項負號反轉（應扣變應付）",
    category: "sign_error",
    erpSource: "應付沖銷報表",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 35000,
    legacyResult: { status: "PASS", reason: "欄位僅放無號正數 15,000 與 50,000，傳統檢查未讀『CR/折讓』標記，會多匯 30,000 元！" },
    headers: ["單號", "受款人", "借貸別", "金額(元)", "摘要"],
    rows: [
      { txId: "TX-8805A", payee: "誠信包材(模擬)", acct: "008-555566667777", ccy: "TWD", rawAmount: 50000, rawUnit: "元", normalizedTwd: 50000, note: "貨款 DR" },
      { txId: "TX-8805B", payee: "誠信包材(模擬)", acct: "008-555566667777", ccy: "TWD", rawAmount: 15000, rawUnit: "元 (CR折讓)", normalizedTwd: -15000, note: "退貨折讓單 CR" }
    ],
    semanticFindings: [
      { severity: "bad", code: "CREDIT_SIGN_INVERSION", field: "借貸別 + 金額 -> 實付淨額", detail: "TX-8805B 摘要為『退貨折讓單 CR』卻以正數 15,000 匯出；未扣除將導致實際匯出 65,000（應付淨額為 35,000）。" }
    ],
    suggestedFix: "將同受款人 DR/CR 先行淨額沖銷為 35,000 元，或退回 ERP 改以淨額匯出。",
    trace: [
      { actor: "D-O2 AI 別名推論", detail: "從『借貸別=CR』與『退貨折讓』識別反向金額語義。" },
      { actor: "D-O2 確定性算式", detail: "50,000 - 15,000 = 35,000，與批次核准淨額吻合，攔截原始 65,000 錯誤。" }
    ]
  },
  {
    id: "O2-06",
    title: "ERP 改版欄位別名漂移（Schema Drift）",
    category: "schema_drift",
    erpSource: "雲端 ERP v4.0 (新版欄位)",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 128000,
    legacyResult: { status: "FAIL", reason: "固定欄位名稱找不到『受款戶名』與『匯款金額』，整批直接報錯卡住。" },
    headers: ["憑證號", "往來對象簡稱", "入帳帳號", "ISO幣別", "淨撥金額"],
    rows: [
      { txId: "TX-8806", payee: "新竹光電測試(模擬)", acct: "008-777788889999", ccy: "TWD", rawAmount: 128000, rawUnit: "元", normalizedTwd: 128000, note: "ERP v4.0 更名欄位" }
    ],
    semanticFindings: [
      { severity: "warn", code: "SCHEMA_ALIAS_DRIFT", field: "往來對象簡稱 -> 受款戶名；淨撥金額 -> 匯款金額", detail: "ERP 改版更名 2 個關鍵欄位；AI 提出 98% 信心別名映射，且控制總額 128,000 一致，待顧問核准升版。" }
    ],
    suggestedFix: "核准新別名映射並存為 SPEC-v3.3，之後同版 ERP 匯出可直接重跑免人工重對。",
    trace: [
      { actor: "ERP 顧問", detail: "ERP 升級後匯出檔欄位名稱改變，舊連接器中斷。" },
      { actor: "D-O2 AI 別名推論", detail: "提出映射：往來對象簡稱→受款戶名、淨撥金額→匯款金額。" },
      { actor: "D-O2 確定性算式", detail: "驗證型別與控制總額 128,000 完全相符，待人工按下核准即生效。" }
    ]
  },
  {
    id: "O2-07",
    title: "手續費內扣／外加語義不一致",
    category: "fee_semantic",
    erpSource: "財務撥款表",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 90000,
    legacyResult: { status: "PASS", reason: "欄位全滿且數字正確，但入帳後供應商實收會少 30 元跨行費引起客訴。" },
    headers: ["單號", "受款人", "銀行代碼", "金額", "手續費負擔別"],
    rows: [
      { txId: "TX-8807", payee: "桃園冷鏈運輸(模擬)", acct: "004-101020203030", ccy: "TWD", rawAmount: 90000, rawUnit: "元 (含內扣費30?)", normalizedTwd: 90000, note: "合約約定實收 90,000，ERP 卻設 BEN(受款人負擔)" }
    ],
    semanticFindings: [
      { severity: "warn", code: "FEE_BEARER_CONFLICT", field: "手續費負擔別 (BEN vs OUR)", detail: "主檔合約註明『實收足額』，但匯出欄為 BEN（內扣手續費 30 元），將導致對帳少 30 元。" }
    ],
    suggestedFix: "依合約改為 OUR（匯款人負擔手續費）或明確通知供應商。",
    trace: [
      { actor: "D-O2 語義比對", detail: "檢查跨行代碼 004 與負擔別 BEN，對照合約摘要『足額入帳』提出衝突警告。" }
    ]
  },
  {
    id: "O2-08",
    title: "重複匯出批次（防重送漏檢）",
    category: "duplicate_batch",
    erpSource: "出納補送檔",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 75000,
    legacyResult: { status: "PASS", reason: "檔案格式無誤，若無冪等檢核將重複付款 75,000 元。" },
    headers: ["批次號", "單號", "受款人", "帳號", "金額(元)"],
    rows: [
      { txId: "TX-8808", payee: "台南食品原料(模擬)", acct: "008-313131313131", ccy: "TWD", rawAmount: 75000, rawUnit: "元", normalizedTwd: 75000, note: "批次雜湊與昨日已驗收批次 BATCH-1201-A 相同" }
    ],
    semanticFindings: [
      { severity: "bad", code: "DUPLICATE_BATCH_HASH", field: "批次內容指紋", detail: "明細指紋與已交付批次 BATCH-1201-A 完全重複，疑似顧問修正後誤重送舊檔。" }
    ],
    suggestedFix: "阻斷重送，要求確認是否為新期別付款並重新產生唯一批次識別碼。",
    trace: [
      { actor: "D-O2 確定性算式", detail: "比對批次雜湊值與歷史已驗收快照，偵測 100% 重複攔截。" }
    ]
  },
  {
    id: "O2-09",
    title: "Excel 開啟 CSV 吃掉帳號前導零",
    category: "leading_zero",
    erpSource: "人工編修後 CSV",
    targetSpec: "華南 12~14 碼帳號規格",
    declaredBatchTotal: 42000,
    legacyResult: { status: "PASS", reason: "僅檢查帳號為純數字，交付後遭銀行核心退件『查無此帳號』。" },
    headers: ["單號", "受款人", "銀行別", "帳號", "金額(元)"],
    rows: [
      { txId: "TX-8809", payee: "板橋儀器維修(模擬)", acct: "4123456789", ccy: "TWD", rawAmount: 42000, rawUnit: "元", normalizedTwd: 42000, note: "疑似 Excel 截斷前導 00" }
    ],
    semanticFindings: [
      { severity: "bad", code: "ACCOUNT_LEADING_ZERO_LOST", field: "帳號長度 (10碼 ≠ 華南12碼)", detail: "帳號 4123456789 僅 10 碼，符合 Excel 另存 CSV 吃掉『00』前導零之典型特徵；不得自動猜補，須退回原 ERP 重新匯出。" }
    ],
    suggestedFix: "禁止程式自動補零猜測，請出納從原系統以文字格式重新匯出。",
    trace: [
      { actor: "D-O2 規則檢核", detail: "檢測帳號長度不符合目標銀行 12 碼規範，標記需回源頭重匯。" }
    ]
  },
  {
    id: "O2-10",
    title: "銀行代碼與分行代碼欄位對調",
    category: "field_swap",
    erpSource: "多銀行整合匯出表",
    targetSpec: "財金 3+4 碼行庫規格",
    declaredBatchTotal: 55000,
    legacyResult: { status: "PASS", reason: "兩欄皆為數字字串，未驗證代碼字典合法性，送銀行後整筆退匯。" },
    headers: ["單號", "受款人", "銀行代碼", "分行代碼", "金額(元)"],
    rows: [
      { txId: "TX-8810", payee: "高雄港務設備(模擬)", acct: "008-666677778888", ccy: "TWD", rawAmount: 55000, rawUnit: "元", normalizedTwd: 55000, note: "銀行代碼填 1234、分行代碼填 008" }
    ],
    semanticFindings: [
      { severity: "bad", code: "BANK_BRANCH_CODE_SWAPPED", field: "銀行代碼(4碼) <-> 分行代碼(3碼)", detail: "『銀行代碼』出現 4 碼『1234』、『分行代碼』出現 3 碼『008』，明顯發生欄位對調。" }
    ],
    suggestedFix: "調整欄位映射對調設定並鎖定 3 碼行庫字典檢查。",
    trace: [
      { actor: "D-O2 規則與別名檢查", detail: "依 3 碼銀行代碼字典檢出兩欄錯位，定位需修改映射模板第 3、4 欄。" }
    ]
  },
  {
    id: "O2-11",
    title: "正常標準台幣批次（對照組 PASS）",
    category: "clean_pass",
    erpSource: "標準 ERP 匯出 v3.2",
    targetSpec: "華南銀企標準規格 v3.2",
    declaredBatchTotal: 215000,
    legacyResult: { status: "PASS", reason: "格式與欄位完全符合。" },
    headers: ["付款編號", "受款戶名", "銀行帳號", "幣別", "匯款金額(元)", "備註"],
    rows: [
      { txId: "TX-8811A", payee: "三重電機(模擬)", acct: "008-100020003000", ccy: "TWD", rawAmount: 135000, rawUnit: "元", normalizedTwd: 135000, note: "11月貨款" },
      { txId: "TX-8811B", payee: "中和紙業(模擬)", acct: "008-200030004000", ccy: "TWD", rawAmount: 80000, rawUnit: "元", normalizedTwd: 80000, note: "包裝耗材" }
    ],
    semanticFindings: [],
    suggestedFix: "無異常！可產出版本化交付驗收憑證，進入出納/銀行正式送件流程。",
    trace: [
      { actor: "D-O2 驗收引擎", detail: "欄位、單位(元)、幣別(TWD)、帳號長度、控制總額(215,000) 全部通過，零誤報。" }
    ]
  },
  {
    id: "O2-12",
    title: "正常外幣多幣別合規匯出（對照組 PASS）",
    category: "clean_pass",
    erpSource: "外貿 ERP v3.2 (外幣專檔)",
    targetSpec: "華南外匯企金規格 v3.2",
    declaredBatchTotal: 18500,
    legacyResult: { status: "PASS", reason: "格式與外幣代碼符合。" },
    headers: ["付款編號", "受款戶名", "帳號", "幣別", "匯款金額", "匯率/性質"],
    rows: [
      { txId: "TX-8812A", payee: "Osaka Parts Sim", acct: "008-900010002000", ccy: "USD", rawAmount: 12000, rawUnit: "USD", normalizedTwd: 12000, note: "692 進口貨款" },
      { txId: "TX-8812B", payee: "Taipei Trade Sim", acct: "008-900010003000", ccy: "USD", rawAmount: 6500, rawUnit: "USD", normalizedTwd: 6500, note: "運費" }
    ],
    semanticFindings: [],
    suggestedFix: "無異常！原幣控制總額 USD 18,500 吻合，可送交外匯經辦覆核。",
    trace: [
      { actor: "D-O2 驗收引擎", detail: "外幣專檔幣別一致、控制總額 USD 18,500 守恆，零摩擦放行至人員覆核。" }
    ]
  }
];
