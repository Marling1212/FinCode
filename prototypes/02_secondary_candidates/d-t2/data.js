window.DT2_CASES = [
  { id: "T2-01", customer: "王先生(模擬·正常裝潢尾款)", owner: "陳主管 (信義分行)", dialogueSummary: "櫃員已確認施工合約與廠商統編，屬正常裝潢付款；客服不再重問相同問題。", pendingFields: ["主管覆核恢復網銀限額"], status: "PENDING_REVIEW", isNormal: true },
  { id: "T2-02", customer: "林女士(模擬·正常海外學費)", owner: "張主管 (大安分行)", dialogueSummary: "已查驗入學通知與匯款用途說明，待補護照效期欄位核對。", pendingFields: ["補驗入學證明影本"], status: "PENDING_REVIEW", isNormal: true },
  { id: "T2-03", customer: "陳伯伯(模擬·疑似投資群組)", owner: "李主管 (板橋分行)", dialogueSummary: "拒絕說明受款人真實關係且出現高報酬群組術語；系統僅彙整已核事實，不自動鎖帳，交由有權主管人工處置。", pendingFields: ["分行主管高風險人工覆核", "聯絡緊急家屬(依同意規範)"], status: "HIGH_IMPACT_HOLD", isNormal: false },
  { id: "T2-04", customer: "黃小姐(模擬·正常購車頭期款)", owner: "周主管 (中正分行)", dialogueSummary: "車商訂單核對無誤，狀態已同步至客服，客戶進線查詢時直接告知『預計今日 16:00 恢復』。", pendingFields: ["無待補"], status: "RECOVERED", isNormal: true },
  { id: "T2-05", customer: "吳先生(模擬·正常家族贈與)", owner: "吳主管 (松山分行)", dialogueSummary: "親屬關係已於臨櫃確認，等候內稽抽樣紀錄歸檔。", pendingFields: ["主管覆核結案"], status: "PENDING_REVIEW", isNormal: true },
  { id: "T2-06", customer: "劉小姐(模擬·正常醫療預付款)", owner: "林主管 (中山分行)", dialogueSummary: "醫院收費單據清晰，客服無需請客戶重複講兩遍。", pendingFields: ["無待補"], status: "RECOVERED", isNormal: true },
  { id: "T2-07", customer: "張先生(模擬·疑似假檢警話術)", owner: "趙主管 (三重分行)", dialogueSummary: "對話出現『偵查不公開、監管帳戶』關鍵語境；AI 只列待核欄位，正式通報與暫停權限留給銀行有權人。", pendingFields: ["有權主管人工評估與警政關懷"], status: "HIGH_IMPACT_HOLD", isNormal: false },
  { id: "T2-08", customer: "蔡小姐(模擬·正常貨款結匯)", owner: "許主管 (內湖分行)", dialogueSummary: "進出口商常態匯款，先前誤觸頻率警示，交接資料已完整。", pendingFields: ["主管確認放行恢復"], status: "PENDING_REVIEW", isNormal: true },
  { id: "T2-09", customer: "鄭先生(模擬·正常房屋修繕)", owner: "謝主管 (新店分行)", dialogueSummary: "合約與估價單已集中，等待主管按下復原。", pendingFields: ["主管覆核復原"], status: "PENDING_REVIEW", isNormal: true },
  { id: "T2-10", customer: "曾女士(模擬·正常定存解約轉匯)", owner: "郭主管 (文山分行)", dialogueSummary: "轉入本人他行高利帳戶，已核身分，待核可結案。", pendingFields: ["無待補"], status: "RECOVERED", isNormal: true }
];
