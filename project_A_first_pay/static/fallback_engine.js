/**
 * Complete deterministic client-side engine for First Pay.
 * Ensures 100% functionality on static hosting (GitHub Pages) without a Python backend.
 */
window.FirstPayFallback = (function () {
  "use strict";

  function fmtNtd(val) {
    return "NT$" + Math.round(Number(val) || 0).toLocaleString("en-US");
  }

  function computeStudent(allowance, spent, days, categorySpentOverrides) {
    const a = Math.max(1000, Number(allowance) || 12000);
    const s = Math.max(0, Number(spent) || 0);
    const d = Math.max(1, Math.min(31, Number(days) || 16));
    const remaining = Math.max(0, a - s);
    const daily = Math.round(remaining / d);
    const ratio = Math.round((s / a) * 1000) / 10;

    let alertLevel = "SAFE";
    let alertLabel = "節奏穩健（可安心花用與儲蓄）";
    if (remaining <= 0 || daily < 150) {
      alertLevel = "DANGER";
      alertLabel = "月底警戒（建議暫緩非必要支出）";
    } else if (daily < 300 || ratio >= 75) {
      alertLevel = "CAUTION";
      alertLabel = "接近警戒（放慢非必要支出）";
    }

    const eatSpent =
      categorySpentOverrides && typeof categorySpentOverrides.eat === "number"
        ? categorySpentOverrides.eat
        : Math.round(s * 0.55);
    const wearSpent =
      categorySpentOverrides && typeof categorySpentOverrides.wear === "number"
        ? categorySpentOverrides.wear
        : Math.round(s * 0.27);
    const futureSpent =
      categorySpentOverrides && typeof categorySpentOverrides.future === "number"
        ? categorySpentOverrides.future
        : Math.max(0, s - eatSpent - wearSpent);

    const categories = [
      { id: "eat", name: "吃（飲食日常）", budget: Math.round(a * 0.5), spent: eatSpent },
      { id: "wear", name: "穿（生活採買）", budget: Math.round(a * 0.25), spent: wearSpent },
      { id: "future", name: "未來（儲蓄目標）", budget: Math.round(a * 0.25), spent: futureSpent },
    ].map((c) => ({
      ...c,
      remaining: Math.max(0, c.budget - c.spent),
      used_pct: Math.round(Math.min(100, (c.spent / Math.max(1, c.budget)) * 1000) / 10),
    }));

    return {
      monthly_allowance: a,
      spent_so_far: s,
      remaining_budget: remaining,
      days_until_next_income: d,
      daily_safe_spend: daily,
      spent_ratio_pct: ratio,
      alert_level: alertLevel,
      alert_label: alertLabel,
      categories,
      audit_steps: [
        `1. 剩餘可用預算 = 本月生活費 ${fmtNtd(a)} − 已花 ${fmtNtd(s)} = ${fmtNtd(remaining)}`,
        `2. 每日安心可花 = 剩餘預算 ${fmtNtd(remaining)} ÷ 距離下次入帳 ${d} 天 = ${fmtNtd(daily)} / 天`,
        `3. 生活費消耗進度 = ${fmtNtd(s)} ÷ ${fmtNtd(a)} = ${ratio}%（狀態：${alertLabel}）`,
      ],
    };
  }

  function computeFirstPay(params) {
    const income = Math.max(0, Number(params.monthly_income) || 42000);
    const fixed = Math.max(0, Number(params.monthly_fixed_expense) || 16000);
    const flex = Math.max(0, Number(params.monthly_flex_living) || 14000);
    const savings = Math.max(0, Number(params.current_savings) || 68000);
    const nearGoal = Math.max(0, Number(params.near_term_goal) || 20000);

    const disposable = income - fixed;
    const monthlySaved = Math.max(0, disposable - flex);
    const savingsRate = income > 0 ? Math.round((monthlySaved / income) * 1000) / 10 : 0;

    const safetyTarget = fixed * 3;
    const safetyAllocated = Math.min(savings, safetyTarget);
    const safetyGap = Math.max(0, safetyTarget - safetyAllocated);
    const safetyPct = safetyTarget > 0 ? Math.round((safetyAllocated / safetyTarget) * 1000) / 10 : 100;

    const afterSafety = Math.max(0, savings - safetyAllocated);
    const nearAllocated = Math.min(afterSafety, nearGoal);
    const nearGap = Math.max(0, nearGoal - nearAllocated);
    const spareAllocated = Math.max(0, afterSafety - nearAllocated);

    // Recommend DCA only up to a safe portion of monthlySaved when safety bucket is full (or small starter)
    const recommendedDca =
      safetyGap === 0
        ? Math.min(monthlySaved, Math.max(3000, Math.round((monthlySaved * 0.42) / 500) * 500))
        : Math.min(3000, Math.round((monthlySaved * 0.25) / 500) * 500);

    const safetyMonthsCovered = fixed > 0 ? Math.round((savings / fixed) * 10) / 10 : 0;

    return {
      profile: {
        monthly_income: income,
        recommended_dca_monthly: recommendedDca,
      },
      buckets: {
        inputs: {
          monthly_income: income,
          monthly_fixed_expense: fixed,
          monthly_flex_living: flex,
          current_savings: savings,
          near_term_goal: nearGoal,
        },
        cashflow: {
          monthly_disposable: disposable,
          monthly_flex_living: flex,
          monthly_saved: monthlySaved,
          savings_rate_pct: savingsRate,
        },
        buckets: {
          safety: {
            name: "第一鍋：3 個月保命錢",
            target: safetyTarget,
            allocated: safetyAllocated,
            gap: safetyGap,
            completion_pct: safetyPct,
          },
          near_term: {
            name: "第二鍋：近期生活目標（押金／搬家）",
            target: nearGoal,
            allocated: nearAllocated,
            gap: nearGap,
          },
          spare: {
            name: "第三鍋：可長期規劃餘裕",
            allocated: spareAllocated,
          },
        },
        audit_steps: [
          `1. 每月可支配餘額 = 實領薪資 ${fmtNtd(income)} − 固定支出 ${fmtNtd(fixed)} = ${fmtNtd(disposable)}`,
          `2. 每月淨儲蓄 = 可支配 ${fmtNtd(disposable)} − 日常生活費 ${fmtNtd(flex)} = ${fmtNtd(monthlySaved)}（儲蓄率 ${savingsRate}%）`,
          `3. 3 個月保命錢目標 = 固定支出 ${fmtNtd(fixed)} × 3 = ${fmtNtd(safetyTarget)}；目前優先分配 ${fmtNtd(safetyAllocated)}（達成率 ${safetyPct}%）`,
          `4. 扣除保命錢後剩餘 ${fmtNtd(afterSafety)}，分配近期目標 ${fmtNtd(nearAllocated)}，長期規劃餘裕 ${fmtNtd(spareAllocated)}`,
        ],
      },
      comparison: [
        { metric: "每月入帳來源", before: "生活費 NT$12,000", after: `實領薪資 ${fmtNtd(income)}` },
        { metric: "每月固定支出", before: "宿舍／少額固定", after: fmtNtd(fixed) },
        { metric: "每月淨儲蓄率", before: "約 10%（零星存）", after: `${savingsRate}%（${fmtNtd(monthlySaved)}）` },
        { metric: "保命備用金水位", before: "約 0.8 個月", after: `${safetyMonthsCovered} 個月（${fmtNtd(safetyAllocated)}）` },
        { metric: "可定期定額空間", before: "尚未啟動", after: `每月 ${fmtNtd(recommendedDca)}` },
      ],
    };
  }

  function computeDcaStressCheck(fpSnapshot, dcaAmount) {
    const cf = fpSnapshot.buckets.cashflow;
    const safety = fpSnapshot.buckets.buckets.safety;
    const dca = Math.max(0, Number(dcaAmount) || 0);
    const monthlyBufferAfterDca = cf.monthly_saved - dca;

    let status = "SAFE";
    let message = `每月投入 ${fmtNtd(dca)} 後，仍保有 ${fmtNtd(monthlyBufferAfterDca)} 現金緩衝，不影響日常與保命水位。`;

    if (safety.gap > 0 && dca > 3000) {
      status = "CAUTION";
      message = `你的 3 個月保命錢尚差 ${fmtNtd(safety.gap)}，建議先將每月定期定額控制在 NT$3,000 以內，優先補滿保命金。`;
    } else if (monthlyBufferAfterDca < 0) {
      status = "DANGER";
      message = `每月投入 ${fmtNtd(dca)} 會超出每月淨儲蓄 ${fmtNtd(cf.monthly_saved)}，可能吃掉生活費或存款，建議調降金額。`;
    } else if (monthlyBufferAfterDca < 2000) {
      status = "CAUTION";
      message = `每月投入 ${fmtNtd(dca)} 後僅剩 ${fmtNtd(monthlyBufferAfterDca)} 緩衝，遇到突發支出會較緊繃。`;
    }

    return {
      dca_amount: dca,
      monthly_saved: cf.monthly_saved,
      monthly_buffer_after_dca: monthlyBufferAfterDca,
      status,
      message,
    };
  }

  function computeLifeEventImpact(fpSnapshot, dcaAmount, event) {
    const base = fpSnapshot.buckets.inputs;
    const extraMonthlyFixed = Number(event.extra_monthly_fixed) || 0;
    const oneTimeCost = Number(event.one_time_cost) || 0;
    const incomeDelta = Number(event.income_delta) || 0;

    const updated = computeFirstPay({
      monthly_income: Math.max(0, base.monthly_income + incomeDelta),
      monthly_fixed_expense: Math.max(0, base.monthly_fixed_expense + extraMonthlyFixed),
      monthly_flex_living: base.monthly_flex_living,
      current_savings: Math.max(0, base.current_savings - oneTimeCost),
      near_term_goal: base.near_term_goal,
    });

    const newSaved = updated.buckets.cashflow.monthly_saved;
    const newSafety = updated.buckets.buckets.safety;
    const bufferAfterDca = newSaved - dcaAmount;

    let actionLevel = "KEEP";
    let actionTitle = "可維持目前定期定額節奏";
    let actionAdvice = `變動後每月仍可存 ${fmtNtd(newSaved)}，扣除定期定額 ${fmtNtd(dcaAmount)} 後還有 ${fmtNtd(bufferAfterDca)} 緩衝。`;

    if (bufferAfterDca < 0 || newSafety.gap > 15000) {
      actionLevel = "PAUSE";
      actionTitle = "建議暫時調降或暫停扣款，先守住現金流";
      actionAdvice = `變動後每月淨儲蓄降為 ${fmtNtd(newSaved)}，且保命錢缺口為 ${fmtNtd(newSafety.gap)}。建議先把重心放回現金安全水位，必要時可預約華南理專檢視配置（系統不會自行異動你的扣款）。`;
    } else if (bufferAfterDca < 2500 || newSafety.gap > 0) {
      actionLevel = "ADJUST";
      actionTitle = "建議微調每月定期定額金額";
      actionAdvice = `生活變動後緩衝縮小至 ${fmtNtd(bufferAfterDca)}，建議將每月扣款暫時調降至 ${fmtNtd(Math.max(1000, Math.floor(newSaved * 0.4 / 500) * 500))}，保有彈性。`;
    }

    return {
      updated,
      new_monthly_saved: newSaved,
      new_safety_pct: newSafety.completion_pct,
      new_safety_gap: newSafety.gap,
      buffer_after_dca: bufferAfterDca,
      action_level: actionLevel,
      action_title: actionTitle,
      action_advice: actionAdvice,
    };
  }

  function parseNaturalIntent(text) {
    const raw = String(text || "").trim();
    const nums = (raw.match(/\d[\d,]*/g) || []).map((x) => Number(x.replace(/,/g, ""))).filter((n) => n > 0);
    if (/薪水|月薪|畢業|上班|工作|新鮮人|42000|三鍋/.test(raw)) {
      const income = nums.find((n) => n >= 20000) || 42000;
      const fixed = nums.find((n) => n >= 5000 && n < income) || 16000;
      return { intent: "first_pay", income, fixed };
    }
    if (/定期定額|投資|理專|基金|ETF|風險/.test(raw)) {
      return { intent: "authorize" };
    }
    if (/搬家|房租|變動|失業|獎金|買完/.test(raw)) {
      return { intent: "companion" };
    }
    const allowance = nums.find((n) => n >= 3000) || 12000;
    return { intent: "student", allowance };
  }

  function getDefaultState() {
    const student = computeStudent(12000, 5600, 16);
    const firstPay = computeFirstPay({
      monthly_income: 42000,
      monthly_fixed_expense: 16000,
      monthly_flex_living: 14000,
      current_savings: 68000,
      near_term_goal: 20000,
    });

    const memories = [
      {
        id: "mem-1",
        tag: "本人確認・對話",
        label: "畢業後剛入職，想開始每月小額定期定額",
        status: "confirmed",
        is_private_only: false,
      },
      {
        id: "mem-2",
        tag: "本人確認・目標",
        label: "半年內想存到 NT$20,000 租屋搬家押金",
        status: "confirmed",
        is_private_only: false,
      },
      {
        id: "mem-3",
        tag: "待確認推論",
        label: "可能偏好保留 3 個月以上緊急備用金再投資",
        status: "inferred",
        is_private_only: false,
      },
      {
        id: "mem-4",
        tag: "個人端私人記憶（永不傳給銀行）",
        label: "昨晚跟朋友聊到覺得科技股漲很多有點焦慮",
        status: "confirmed",
        is_private_only: true,
      },
    ];

    const authorizationFields = [
      {
        id: "income_band",
        label: "每月實領薪資區間",
        value: "NT$42,000（首次薪轉）",
        purpose: "協助理專了解每月現金流與可負擔扣款空間",
        default_checked: true,
      },
      {
        id: "safety_status",
        label: "緊急備用金達成狀態",
        value: "已備妥 3 個月保命錢（NT$48,000）",
        purpose: "確認具備基本風險緩衝，避免動用生活緊急資金",
        default_checked: true,
      },
      {
        id: "dca_budget",
        label: "預計每月定期定額空間",
        value: "NT$5,000 / 月",
        purpose: "作為正式適合度評估與扣款金額討論起點",
        default_checked: true,
      },
      {
        id: "near_goal",
        label: "近期用錢計畫",
        value: "半年內保留 NT$20,000 租屋押金",
        purpose: "避免將短期必用資金誤投入長期波動商品",
        default_checked: true,
      },
      {
        id: "risk_understood",
        label: "已完成白話風險與費用閱讀",
        value: "已閱讀波動、費用與最壞情況說明",
        purpose: "縮短理專重複基礎說明時間，專注於正式 KYC 與商品適合度",
        default_checked: true,
      },
      {
        id: "spending_habit",
        label: "日常消費分類比例（吃／穿／未來）",
        value: "飲食 50%、生活採買 25%、儲蓄 25%",
        purpose: "僅供參考生活習慣（消費習慣不等同投資風險屬性）",
        default_checked: false,
      },
    ];

    const dcaRisk = {
      title: "開始定期定額前，先聽懂這 3 件事（不推薦特定標的）",
      items: [
        {
          heading: "1. 這是做什麼的？",
          body: "每月固定一天投入小額資金（例如 NT$5,000），長期分散進場時點，不用每天盯盤猜高低點。",
        },
        {
          heading: "2. 費用與成本怎麼算？",
          body: "主要會有申購手續費與基金／ETF 內扣管理費。手續費可在下單前先看清楚，內扣費用會直接反映在淨值裡。",
        },
        {
          heading: "3. 最壞情況會發生什麼？",
          body: "市場大跌時帳面可能暫時虧損 20%～30%，甚至持續數季；所以只能用「3 個月保命錢以外」的閒錢來做。",
        },
      ],
      compliance_note:
        "合規邊界：本頁僅做白話觀念與現金流試算，不推薦特定基金或個股，亦不代客下單；正式投資建議與 KYC 適合度由華南銀行理專依法執行。",
    };

    return {
      student,
      firstPay,
      memories,
      authorizationFields,
      dcaRisk,
    };
  }

  return {
    computeStudent,
    computeFirstPay,
    computeDcaStressCheck,
    computeLifeEventImpact,
    parseNaturalIntent,
    getDefaultState,
  };
})();
