window.DB2_SCENARIOS = {
  "BASE_DELAY": { id: "BASE_DELAY", name: "情境一：依買方最新改期（USD/TWD = 32.0）", fxRate: 32.0, extraDelayWeeks: 0 },
  "STRESS_DELAY": { id: "STRESS_DELAY", name: "情境二：再延兩週＋台幣升值壓力（USD/TWD = 31.2）", fxRate: 31.2, extraDelayWeeks: 2 },
  "PARTIAL_EARLY": { id: "PARTIAL_EARLY", name: "情境三：部分早收＋美元走強（USD/TWD = 32.6）", fxRate: 32.6, extraDelayWeeks: -1 }
};

window.DB2_WEEKLY_OUTFLOW_TWD = {
  1: 1800000,
  2: 2400000,
  3: 2100000,
  4: 2600000,
  5: 1900000,
  6: 2200000
};

window.DB2_CASES = [
  {
    id: "B2-01",
    orderNo: "EXP-2026-101",
    buyer: "Apex Industrial (US 模擬)",
    currency: "USD",
    totalOrderAmt: 120000,
    alreadyPaidAmt: 40000,
    origWeek: 2,
    newWeek: 4,
    emailSnippet: "買方來信（12/01）：『貨櫃塞港延後清關，12 萬美元訂單已先付訂 4 萬，剩餘 8 萬延後兩週至 W4 匯出，原 L/C 裝船日同步展延。』",
    aiExtracted: "AI 擷取：原訂單 USD 120,000、已收 USD 40,000（防重複入帳）、餘額 USD 80,000 自 W2 移至 W4。",
    staleDocs: ["舊版商業發票日期已逾展延效期", "須補附買方延後收款 Email / 修正 PI 予外匯 RM"],
    trace: [
      { actor: "出口業務", detail: "轉寄新版條款混在長串往來信件中。" },
      { actor: "D-B2 AI 擷取", detail: "抽取出『已付訂 4 萬』、『剩餘 8 萬延至 W4』，標記舊版條款失效。" },
      { actor: "確定性算式", detail: "餘額 = 120,000 - 40,000 = 80,000 USD（嚴防重複計入已付 4 萬），重算 W2 瞬間出現資金缺口。" }
    ]
  },
  {
    id: "B2-02",
    orderNo: "EXP-2026-102",
    buyer: "Nordic Gear GmbH (EU 模擬)",
    currency: "USD",
    totalOrderAmt: 95000,
    alreadyPaidAmt: 0,
    origWeek: 1,
    newWeek: 3,
    emailSnippet: "貨代通知：『報關文件補件中，預計尾款 95,000 美元由 W1 改至 W3 入帳。』",
    aiExtracted: "AI 擷取：全額 USD 95,000 由 W1 延後至 W3。",
    staleDocs: ["出口報單第 3 聯需更正預計結匯週期"],
    trace: [
      { actor: "D-B2 AI 擷取", detail: "識別全額延後兩週（W1 → W3）。" }
    ]
  },
  {
    id: "B2-03",
    orderNo: "EXP-2026-103",
    buyer: "Pacific Retail (SG 模擬)",
    currency: "USD",
    totalOrderAmt: 80000,
    alreadyPaidAmt: 30000,
    origWeek: 3,
    newWeek: 3,
    emailSnippet: "買方對帳信：『已先匯出 30,000（銀行水單如附），剩餘 50,000 如期於 W3 付款。』",
    aiExtracted: "AI 擷取：已入帳 USD 30,000 須扣除；剩餘 USD 50,000 維持 W3。",
    staleDocs: ["水單已核對，無新增缺漏文件"],
    trace: [
      { actor: "D-B2 防重入帳", detail: "扣除已收 USD 30,000，僅將 50,000 納入 W3 預期流入。" }
    ]
  },
  {
    id: "B2-04",
    orderNo: "EXP-2026-104",
    buyer: "Kansai Precision (JP 模擬)",
    currency: "USD",
    totalOrderAmt: 60000,
    alreadyPaidAmt: 15000,
    origWeek: 2,
    newWeek: 5,
    emailSnippet: "業務備註：『日本客戶分批驗收，1.5 萬已收，剩下 4.5 萬延至第 5 週。』",
    aiExtracted: "AI 擷取：餘額 USD 45,000 自 W2 延後 3 週至 W5。",
    staleDocs: ["須向銀行外匯 RM 更新預期入帳日以利額度與申報備查"],
    trace: [
      { actor: "D-B2 規則重算", detail: "W2 減少 USD 45,000 流入，與 B2-01 疊加形成 W2 高缺口預警。" }
    ]
  },
  {
    id: "B2-05",
    orderNo: "EXP-2026-105",
    buyer: "BayArea Components (US 模擬)",
    currency: "USD",
    totalOrderAmt: 110000,
    alreadyPaidAmt: 55000,
    origWeek: 4,
    newWeek: 6,
    emailSnippet: "客戶 AP 回覆：『前半 55,000 已匯，後半 55,000 配合美國年終盤點改至 W6。』",
    aiExtracted: "AI 擷取：餘額 USD 55,000 自 W4 延至 W6。",
    staleDocs: ["須更新分期收款說明書供銀行核對外匯收支性質"],
    trace: [
      { actor: "D-B2 確定性算式", detail: "精算餘額 55,000 移出 W4 至 W6。" }
    ]
  },
  {
    id: "B2-06",
    orderNo: "EXP-2026-106",
    buyer: "Harbor Electronics (HK 模擬)",
    currency: "USD",
    totalOrderAmt: 50000,
    alreadyPaidAmt: 0,
    origWeek: 1,
    newWeek: 1,
    emailSnippet: "準時付款無改期（USD 50,000 W1 入帳）。",
    aiExtracted: "無改期變動。",
    staleDocs: ["文件齊備"],
    trace: [{ actor: "D-B2 檢核", detail: "準時訂單，維持原週期。" }]
  },
  {
    id: "B2-07",
    orderNo: "EXP-2026-107",
    buyer: "Metro Auto Parts (DE 模擬)",
    currency: "USD",
    totalOrderAmt: 72000,
    alreadyPaidAmt: 22000,
    origWeek: 5,
    newWeek: 5,
    emailSnippet: "已收訂金 22,000，尾款 50,000 維持 W5。",
    aiExtracted: "扣除已收 22,000，餘額 USD 50,000 維持 W5。",
    staleDocs: ["文件齊備"],
    trace: [{ actor: "D-B2 防重入帳", detail: "僅列餘額 50,000 至 W5。" }]
  },
  {
    id: "B2-08",
    orderNo: "EXP-2026-108",
    buyer: "Maple Biotech (CA 模擬)",
    currency: "USD",
    totalOrderAmt: 65000,
    alreadyPaidAmt: 0,
    origWeek: 4,
    newWeek: 4,
    emailSnippet: "貨已抵港，USD 65,000 如期於 W4 結匯入帳。",
    aiExtracted: "無改期變動。",
    staleDocs: ["文件齊備"],
    trace: [{ actor: "D-B2 檢核", detail: "維持 W4 預期流入。" }]
  }
];
