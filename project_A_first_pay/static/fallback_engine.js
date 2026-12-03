/**
 * Offline fallback engine for First Pay Main Line (if static HTML is opened without Python server).
 */
window.FirstPayFallback = (function () {
  function fmtNtd(val) {
    return "NT$" + Math.round(val).toLocaleString("en-US");
  }

  function computeStudent(allowance, spent, days) {
    const a = Math.max(1, Number(allowance) || 12000);
    const s = Math.max(0, Number(spent) || 0);
    const d = Math.max(1, Number(days) || 16);
    const remaining = Math.max(0, a - s);
    const daily = Math.round(remaining / d);
    const ratio = Math.round((s / a) * 1000) / 10;

    let alertLevel = "SAFE";
    let alertLabel = "節奏穩健（可安心花用與儲蓄）";
    if (remaining <= 0 || daily < 150) {
      alertLevel = "DANGER";
      alertLabel = "月底破產警戒（建議啟動每日限額）";
    } else if (daily < 300 || ratio >= 75) {
      alertLevel = "CAUTION";
      alertLabel = "接近警戒（放慢非必要支出）";
    }

    return {
      monthly_allowance: a,
      spent_so_far: s,
      remaining_budget: remaining,
      days_until_next_income: d,
      daily_safe_spend: daily,
      spent_ratio_pct: ratio,
      alert_level: alertLevel,
      alert_label: alertLabel,
      categories: [
        { id: "eat", name: "吃（飲食日常）", budget: Math.round(a * 0.5), spent: Math.round(s * 0.55) },
        { id: "wear", name: "穿（生活採買）", budget: Math.round(a * 0.25), spent: Math.round(s * 0.27) },
        { id: "future", name: "未來（儲蓄目標）", budget: Math.round(a * 0.25), spent: Math.round(s * 0.18) },
      ].map((c) => ({
        ...c,
        remaining: Math.max(0, c.budget - c.spent),
        used_pct: Math.round(Math.min(100, (c.spent / Math.max(1, c.budget)) * 1000) / 10),
      })),
      audit_steps: [
        `1. 剩餘可用預算 = 本月生活費 ${fmtNtd(a)} − 已花 ${fmtNtd(s)} = ${fmtNtd(remaining)}`,
        `2. 每日安心可花 = 剩餘預算 ${fmtNtd(remaining)} ÷ 距離下次入帳 ${d} 天 = ${fmtNtd(daily)} / 天`,
        `3. 生活費消耗進度 = ${fmtNtd(s)} ÷ ${fmtNtd(a)} = ${ratio}%（狀態：${alertLabel}）`,
      ],
    };
  }

  return { computeStudent };
})();
