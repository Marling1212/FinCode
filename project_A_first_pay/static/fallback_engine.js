/**
 * Unified deterministic analysis engine for First Pay.
 * Works 100% client-side on static hosting (GitHub Pages) and locally.
 */
window.FirstPayFallback = (function () {
  "use strict";

  function fmtNtd(val) {
    return "NT$" + Math.round(Number(val) || 0).toLocaleString("en-US");
  }

  /**
   * Parse pasted CSV or free-form expense lines like:
   * "房租 14000\n午餐 150\n捷運 1200" or CSV "項目,金額"
   */
  function parseExpenseText(rawText) {
    const lines = String(rawText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) return null;

    let fixed = 0;
    let living = 0;
    const items = [];

    for (const line of lines) {
      const match = line.match(/(\d[\d,]*)/);
      if (!match) continue;
      const amount = Number(match[1].replace(/,/g, ""));
      if (!amount || amount <= 0) continue;

      const label = line.replace(match[0], "").replace(/[,，\t]+/g, " ").trim() || "未命名項目";
      const isFixed = /房租|租金|學貸|電信|電話|網路|水電|管理費|保險|固定|月票/.test(label);
      if (isFixed) fixed += amount;
      else living += amount;

      items.push({ label, amount, category: isFixed ? "固定支出" : "日常花費" });
    }

    if (items.length === 0) return null;
    return { items, fixed, living, total: fixed + living };
  }

  /**
   * Unified financial analysis for any user (income/allowance + fixed + savings + days + goal).
   */
  function analyzeFinances(input) {
    const income = Math.max(0, Number(input.income) || 0);
    const fixed = Math.max(0, Number(input.fixed) || 0);
    const savings = Math.max(0, Number(input.savings) || 0);
    const days = Math.max(1, Math.min(31, Number(input.days) || 16));
    const goalText = String(input.goalText || "").trim();
    const parsedExpenses = parseExpenseText(input.expenseText);

    // If user pasted expense lines and didn't override fixed, reflect parsed living/fixed
    const effectiveFixed = fixed > 0 ? fixed : parsedExpenses ? parsedExpenses.fixed : 0;
    const livingSpent = parsedExpenses ? parsedExpenses.living : Math.round(Math.max(0, income - effectiveFixed) * 0.45);

    const disposable = Math.max(0, income - effectiveFixed);
    const remainingThisMonth = Math.max(0, disposable - livingSpent);
    const dailySafe = Math.round(remainingThisMonth / days);
    const monthlySaved = Math.max(0, disposable - livingSpent);
    const savingsRate = income > 0 ? Math.round((monthlySaved / income) * 1000) / 10 : 0;

    // Detect near-term goal amount from goalText if mentioned (e.g. "20000" or "2萬")
    let nearGoal = 0;
    const wanMatch = goalText.match(/(\d+(?:\.\d+)?)\s*萬/);
    const numMatch = goalText.match(/(\d[\d,]{3,})/);
    if (wanMatch) nearGoal = Math.round(Number(wanMatch[1]) * 10000);
    else if (numMatch) nearGoal = Number(numMatch[1].replace(/,/g, ""));
    else if (/搬家|押金|旅行|交換|筆電/.test(goalText)) nearGoal = 20000;

    // 3-Bucket deterministic waterfall
    const safetyBase = effectiveFixed > 0 ? effectiveFixed : Math.round(income * 0.5);
    const safetyTarget = safetyBase * 3;
    const safetyAllocated = Math.min(savings, safetyTarget);
    const safetyGap = Math.max(0, safetyTarget - safetyAllocated);
    const safetyPct = safetyTarget > 0 ? Math.round((safetyAllocated / safetyTarget) * 1000) / 10 : 100;

    const afterSafety = Math.max(0, savings - safetyAllocated);
    const nearAllocated = Math.min(afterSafety, nearGoal);
    const nearGap = Math.max(0, nearGoal - nearAllocated);
    const spareAllocated = Math.max(0, afterSafety - nearAllocated);

    // Safe monthly DCA capacity
    let recommendedDca = 0;
    if (safetyGap === 0 && monthlySaved >= 3000) {
      recommendedDca = Math.min(monthlySaved, Math.max(3000, Math.round((monthlySaved * 0.45) / 500) * 500));
    } else if (monthlySaved >= 2000) {
      recommendedDca = Math.min(2000, Math.round((monthlySaved * 0.25) / 500) * 500);
    }

    // Plain-language AI summary (deterministic & compliant)
    const insights = [];
    if (income <= 0) {
      insights.push("請輸入你的每月入帳金額，系統即可為你計算可用預算與安全水位。");
    } else {
      insights.push(
        `扣除固定支出 ${fmtNtd(effectiveFixed)} 後，本月可支配餘額為 ${fmtNtd(disposable)}；距離下次入帳還有 ${days} 天，每日安心可花約 ${fmtNtd(dailySafe)}。`
      );
    }

    if (safetyGap > 0) {
      insights.push(
        `你的「3 個月保命錢」目標為 ${fmtNtd(safetyTarget)}，目前還差 ${fmtNtd(safetyGap)}。建議先把每月結餘優先補滿安全水位，再拉高投資金額。`
      );
    } else {
      insights.push(
        `你的 3 個月保命錢（${fmtNtd(safetyTarget)}）已經備齊！每月扣除生活費後仍有 ${fmtNtd(monthlySaved)} 結餘，可考慮用其中 ${fmtNtd(recommendedDca)} 開始小額定期定額。`
      );
    }

    if (nearGoal > 0) {
      insights.push(
        nearGap === 0
          ? `你提到的近期目標（${fmtNtd(nearGoal)}）已從存款中獨立保留，不會被拿去冒險。`
          : `你提到的近期目標（${fmtNtd(nearGoal)}）目前已預留 ${fmtNtd(nearAllocated)}，尚差 ${fmtNtd(nearGap)}。`
      );
    }

    const auditSteps = [
      `1. 每月可支配餘額 = 每月入帳 ${fmtNtd(income)} − 固定支出 ${fmtNtd(effectiveFixed)} = ${fmtNtd(disposable)}`,
      `2. 距離下次入帳（${days} 天）每日安心可花 = 剩餘可用 ${fmtNtd(remainingThisMonth)} ÷ ${days} 天 = ${fmtNtd(dailySafe)} / 天`,
      `3. 3 個月保命錢目標 = ${fmtNtd(safetyBase)} × 3 = ${fmtNtd(safetyTarget)}（目前已備妥 ${fmtNtd(safetyAllocated)}，達成率 ${safetyPct}%）`,
      `4. 每月淨儲蓄約 ${fmtNtd(monthlySaved)}（儲蓄率 ${savingsRate}%），建議定期定額上限 ${fmtNtd(recommendedDca)} / 月`,
    ];

    return {
      inputs: { income, fixed: effectiveFixed, savings, days, goalText },
      parsedExpenses,
      kpis: {
        disposable,
        remainingThisMonth,
        dailySafe,
        monthlySaved,
        savingsRate,
        recommendedDca,
      },
      buckets: {
        safety: {
          name: "第一鍋：3 個月保命錢",
          target: safetyTarget,
          allocated: safetyAllocated,
          gap: safetyGap,
          pct: safetyPct,
        },
        near: {
          name: nearGoal > 0 ? "第二鍋：近期保留目標" : "第二鍋：近期預備金（未設定特定目標）",
          target: nearGoal,
          allocated: nearAllocated,
          gap: nearGap,
          pct: nearGoal > 0 ? Math.min(100, Math.round((nearAllocated / nearGoal) * 100)) : 100,
        },
        spare: {
          name: "第三鍋：可長期規劃餘裕",
          allocated: spareAllocated,
          pct: spareAllocated > 0 ? 100 : 12,
        },
      },
      insights,
      auditSteps,
    };
  }

  function getSampleInput() {
    return {
      income: 42000,
      fixed: 16000,
      savings: 68000,
      days: 16,
      goalText: "半年內想存 20,000 搬家押金，也想開始每月定期定額",
      expenseText: "房租 14000\n電信與通勤 2000\n日常飲食 8500\n生活採買 4500",
    };
  }

  function getDefaultMemories(analysis) {
    const list = [
      {
        id: "mem-1",
        tag: "背景分析・現金流",
        label: `每月入帳 ${fmtNtd(analysis.inputs.income)}，固定支出 ${fmtNtd(analysis.inputs.fixed)}`,
        status: "confirmed",
        is_private_only: false,
      },
      {
        id: "mem-2",
        tag: "背景推論・安全水位",
        label:
          analysis.buckets.safety.gap === 0
            ? `已備齊 3 個月保命錢（${fmtNtd(analysis.buckets.safety.allocated)}），具備小額定期定額緩衝`
            : `3 個月保命錢尚差 ${fmtNtd(analysis.buckets.safety.gap)}，優先補強現金安全墊`,
        status: "inferred",
        is_private_only: false,
      },
      {
        id: "mem-3",
        tag: "個人端私人備忘（永不傳給銀行）",
        label: "還在觀望市場波動，不想被強迫推銷高風險商品",
        status: "confirmed",
        is_private_only: true,
      },
    ];
    if (analysis.inputs.goalText) {
      list.splice(1, 0, {
        id: "mem-goal",
        tag: "本人輸入・目標",
        label: analysis.inputs.goalText,
        status: "confirmed",
        is_private_only: false,
      });
    }
    return list;
  }

  function getAuthorizationFields(analysis) {
    return [
      {
        id: "income_band",
        label: "每月入帳與固定支出概況",
        value: `入帳 ${fmtNtd(analysis.inputs.income)}／固定支出 ${fmtNtd(analysis.inputs.fixed)}`,
        purpose: "協助理專了解每月現金流與可負擔空間",
        default_checked: true,
      },
      {
        id: "safety_status",
        label: "3 個月保命錢達成狀態",
        value:
          analysis.buckets.safety.gap === 0
            ? `已備妥 ${fmtNtd(analysis.buckets.safety.allocated)}（100%）`
            : `已備妥 ${fmtNtd(analysis.buckets.safety.allocated)}（達成率 ${analysis.buckets.safety.pct}%）`,
        purpose: "確認具備基本風險緩衝，避免動用生活緊急資金",
        default_checked: true,
      },
      {
        id: "dca_budget",
        label: "建議每月可規劃金額",
        value: `${fmtNtd(analysis.kpis.recommendedDca)} / 月`,
        purpose: "作為正式 KYC 與商品適合度討論起點",
        default_checked: true,
      },
      {
        id: "user_goal",
        label: "近期用錢計畫",
        value: analysis.inputs.goalText || "尚未填寫特定短期目標",
        purpose: "避免將短期必用資金誤投入長期波動商品",
        default_checked: Boolean(analysis.inputs.goalText),
      },
      {
        id: "risk_understood",
        label: "已完成白話風險與費用閱讀",
        value: "已閱讀波動、費用與最壞情況說明",
        purpose: "縮短理專重複基礎說明時間，專注正式評估",
        default_checked: true,
      },
    ];
  }

  function getDcaRisk() {
    return {
      title: "開始定期定額前，先看懂這 3 件事（不推薦特定標的）",
      items: [
        {
          heading: "1. 這是做什麼的？",
          body: "每月固定投入小額資金，長期分散進場時點，不用每天盯盤猜高低點。",
        },
        {
          heading: "2. 費用怎麼算？",
          body: "主要有申購手續費與基金／ETF 內扣管理費；手續費在下單前看清楚，內扣費用會直接反映在淨值裡。",
        },
        {
          heading: "3. 最壞情況會怎樣？",
          body: "市場大跌時帳面可能暫時虧損 20%～30%，所以只能用「3 個月保命錢以外」的餘裕來做。",
        },
      ],
      compliance_note:
        "合規邊界：本系統僅做收支分析與白話說明，不推薦特定基金或個股，亦不代客下單；正式建議由華南銀行理專依法執行。",
    };
  }

  function parseChatMessage(text, prevInput) {
    const raw = String(text || "").trim();
    const base = Object.assign(
      { income: 0, fixed: 0, savings: 25000, days: 16, goalText: "" },
      prevInput || {}
    );

    // Extract numbers with context keywords
    const incomeMatch = raw.match(/(?:月薪|薪水|入帳|生活費|賺)[^\d]*(\d+(?:\.\d+)?)\s*(萬)?/);
    const fixedMatch = raw.match(/(?:房租|租金|固定支出|學貸|支出)[^\d]*(\d+(?:\.\d+)?)\s*(萬)?/);
    const savingsMatch = raw.match(/(?:存款|有存|手邊|戶頭)[^\d]*(\d+(?:\.\d+)?)\s*(萬)?/);
    const daysMatch = raw.match(/(\d+)\s*天/);

    const toNum = (m) => {
      if (!m) return null;
      const v = Number(m[1]);
      return m[2] ? Math.round(v * 10000) : Math.round(v);
    };

    const inc = toNum(incomeMatch);
    const fix = toNum(fixedMatch);
    const sav = toNum(savingsMatch);

    if (inc !== null) base.income = inc;
    if (fix !== null) base.fixed = fix;
    if (sav !== null) base.savings = sav;
    if (daysMatch) base.days = Math.max(1, Math.min(31, Number(daysMatch[1])));

    // Fallback: if user just wrote numbers without keywords
    if (inc === null && fix === null) {
      const nums = (raw.match(/\d[\d,]*/g) || []).map((x) => Number(x.replace(/,/g, ""))).filter((n) => n >= 500);
      if (nums.length >= 1 && base.income === 0) base.income = nums[0];
      if (nums.length >= 2 && base.fixed === 0) base.fixed = nums[1];
      if (nums.length >= 3) base.savings = nums[2];
    }

    if (base.income === 0) {
      if (/薪水|畢業|新鮮人/.test(raw)) base.income = 42000;
      else base.income = 12000;
    }
    if (base.fixed === 0 && /薪水|畢業|新鮮人/.test(raw)) {
      base.fixed = 16000;
    }

    base.goalText = raw;

    let reply = "";
    if (base.income >= 30000) {
      reply = `收到！我幫你以每月入帳 ${fmtNtd(base.income)}、固定支出 ${fmtNtd(base.fixed)}、存款 ${fmtNtd(base.savings)} 先算好安全水位與可定期定額空間，右邊卡片已經更新。`;
    } else {
      reply = `沒問題！以生活費 ${fmtNtd(base.income)}、固定支出 ${fmtNtd(base.fixed)}、距離下次入帳 ${base.days} 天來看，我已經幫你算出每日安心可花金額在右邊卡片。`;
    }
    if (fix === null && !/房租|固定/.test(raw)) {
      reply += "（如果你有房租或固定扣款，也可以直接跟我說，我馬上重算！）";
    }

    return { input: base, reply };
  }

  return {
    fmtNtd,
    analyzeFinances,
    parseChatMessage,
    getSampleInput,
    getDefaultMemories,
    getAuthorizationFields,
    getDcaRisk,
  };
})();
