window.DO1_CASES = [
  { id: "O1-01", title: "經典情境：核1萬→提6千→只到3千並取消餘單", budgetTotal: 10000, proposed: 6000, delivered: 3000, canceled: 3000, duplicateRetryBlocked: true, note: "實到應付 3,000、可用餘額精確還原為 7,000（3,000 + 7,000 = 10,000 金額守恆）。" },
  { id: "O1-02", title: "重複送出取消事件（冪等防多釋放測試）", budgetTotal: 10000, proposed: 6000, delivered: 3000, canceled: 3000, duplicateRetryBlocked: true, note: "重複接收第 2 次『取消 3,000』事件，因事件 ID 已處理，系統拒絕重複釋放（不會變 10,000 可用）。" },
  { id: "O1-03", title: "超過可用預算提案（阻斷負餘額）", budgetTotal: 5000, proposed: 7500, delivered: 0, canceled: 0, duplicateRetryBlocked: true, note: "Agent 提案 7,500 > 可用預算 5,000，立刻攔截拒絕保留，可用餘額不會變負數。" },
  { id: "O1-04", title: "缺採購主管核准之未簽核提案", budgetTotal: 20000, proposed: 8000, delivered: 0, canceled: 0, duplicateRetryBlocked: true, note: "缺核准人簽章時維持待處理（PENDING_APPROVAL），不可送出承諾。" },
  { id: "O1-05", title: "分兩批交貨並全數核銷", budgetTotal: 15000, proposed: 12000, delivered: 12000, canceled: 0, duplicateRetryBlocked: true, note: "第一批 7,000 + 第二批 5,000 = 實付 12,000，可用餘額 3,000。" },
  { id: "O1-06", title: "混用不同用途預算池阻斷", budgetTotal: 10000, proposed: 4000, delivered: 0, canceled: 0, duplicateRetryBlocked: true, note: "限制僅供『辦公室耗材』之虛擬預算池，禁止 Agent 用於『差旅機票』。" },
  { id: "O1-07", title: "全額取消保留並完整釋放", budgetTotal: 8000, proposed: 5000, delivered: 0, canceled: 5000, duplicateRetryBlocked: true, note: "供應商缺貨全額取消，保留 0、實付 0、可用餘額 8,000。" },
  { id: "O1-08", title: "正常單筆全額履約", budgetTotal: 12000, proposed: 4500, delivered: 4500, canceled: 0, duplicateRetryBlocked: true, note: "承諾與實到一致，可用餘額 7,500。" }
];
