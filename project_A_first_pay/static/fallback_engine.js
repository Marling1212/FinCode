/**
 * Unified deterministic analysis engine for HuaNan First Pay.
 * Supports 3 Life-Stage Modes: student, fresh_grad, senior.
 * Works 100% client-side with zero external dependencies.
 */
window.FirstPayFallback = (function () {
  "use strict";

  function fmtNtd(val) {
    return "NT$" + Math.round(Number(val) || 0).toLocaleString("en-US");
  }

  const MODE_PRESETS = {
    student: {
      mode: "student",
      badge: "模式 A｜大學生生活費",
      cardTitle: "大學生生活費 $12,000｜每日預算控管",
      cardSubtitle: "距離下次入帳還有 16 天，優先看懂每天能安心花多少",
      welcome:
        "嗨！我是華南 First Pay。目前是「大學生生活費模式」：生活費 $12,000、距離下次領錢 16 天，你可以試著輸入本月已花金額，看看進度條何時會亮起橘紅預警！",
      placeholder: "例如：生活費 12000，已花 9500，距離下次入帳 16 天",
      starters: [
        {
          label: "💬 生活費 $12,000，距離領錢 16 天夠花嗎？",
          prompt: "生活費 12000，已花 5600，距離下次入帳 16 天",
        },
        {
          label: "⚠️ 這個月已經花了 9,800，會不會月底破產？",
          prompt: "生活費 12000，已花 9800，距離下次入帳 16 天",
        },
        {
          label: "🎯 打工多存了 6,000，想留著寒假旅遊",
          prompt: "生活費 15000，已花 5000，存款 18000，想存 6000 旅遊基金",
        },
      ],
      input: {
        income: 12000,
        fixed: 0,
        spentSoFar: 5600,
        savings: 18000,
        days: 16,
        goalText: "存下未來小目標，避免月底破產",
      },
    },
    fresh_grad: {
      mode: "fresh_grad",
      badge: "模式 B｜職場新鮮人",
      cardTitle: "剛領第一份薪水 $42,000｜吃・穿・未來三鍋排程",
      cardSubtitle: "固定房租 $14,000 已先扣除，自動拆解吃／穿／未來三鍋安全水位",
      welcome:
        "嗨！我是華南 First Pay。我已經先幫你用「剛領第一份薪水 $42,000、房租 $14,000」排好一份示範；你也可以直接打字告訴我你的真實收支！",
      placeholder: "例如：月薪 42000 房租 14000 存款 68000，想存旅遊基金",
      starters: [
        {
          label: "💼 剛領第一份薪水 42,000，房租 14,000 怎麼配？",
          prompt: "我剛領第一份薪水 42000，房租 14000，存款 68000",
        },
        {
          label: "📦 半年後想搬家，需要存 2 萬押金",
          prompt: "月薪 38000 房租 12000 存款 5 萬，半年後想存 2 萬搬家押金",
        },
        {
          label: "📈 每月想自動存 5,000 買大盤，安全嗎？",
          prompt: "月薪 42000 房租 14000 存款 72000，想每月定期定額 5000",
        },
      ],
      input: {
        income: 42000,
        fixed: 14000,
        spentSoFar: 12000,
        savings: 68000,
        days: 16,
        goalText: "剛領第一份薪水，想拆解吃穿未來並開始累積第一桶金",
      },
    },
    senior: {
      mode: "senior",
      badge: "模式 C｜長輩／白話大字模式",
      cardTitle: "50 萬定存到期｜不複雜、最安心的放錢排法",
      cardSubtitle: "字體已自動放大並提高對比，用白話講清楚錢放哪裡、急用時能不能領",
      welcome:
        "您好！我是華南 First Pay。這裡沒有難懂的英文名詞。針對您「50 萬定存到期」，我已經先幫您分成「看病急用隨時領」跟「多出來的錢安穩領息」兩筆，您也可以直接打字問我！",
      placeholder: "例如：定存到期 50 萬，每月開銷 20000，想知道怎麼放最安心",
      starters: [
        {
          label: "🌿 50 萬定存到期，不想被複雜商品搞混，怎麼放？",
          prompt: "50 萬定存到期，每月開銷 20000，想放最安心且隨時看病能領",
        },
        {
          label: "🏥 怕臨時要看病或修房子，至少要留多少現金在身邊？",
          prompt: "存款 50 萬，每月生活費 25000，希望留半年看病急用金",
        },
        {
          label: "💰 每月退休金 32,000，固定開銷 18,000",
          prompt: "月入 32000 固定開銷 18000 存款 50 萬，想穩穩存錢",
        },
      ],
      input: {
        income: 32000,
        fixed: 18000,
        spentSoFar: 8000,
        savings: 500000,
        days: 16,
        goalText: "50 萬定存到期，想要看病隨時能領、本金最安心的配置",
      },
    },
  };

  function getModePreset(mode) {
    return MODE_PRESETS[mode] || MODE_PRESETS.fresh_grad;
  }

  function analyzeFinances(input, mode) {
    const activeMode = mode || input.mode || "fresh_grad";
    const income = Math.max(0, Number(input.income) || 0);
    const fixed = Math.max(0, Number(input.fixed) || 0);
    const savings = Math.max(0, Number(input.savings) || 0);
    const days = Math.max(1, Math.min(31, Number(input.days) || 16));
    const goalText = String(input.goalText || "").trim();

    if (activeMode === "student") {
      const allowance = Math.max(1000, income || 12000);
      const spent = Math.max(0, Number(input.spentSoFar) || 0);
      const remaining = Math.max(0, allowance - spent);
      const dailySafe = Math.round(remaining / days);
      const usedPct = Math.round(Math.min(100, (spent / allowance) * 1000) / 10);

      let alertLevel = "SAFE";
      let alertLabel = "節奏穩健";
      if (remaining <= 0 || dailySafe < 180 || usedPct >= 85) {
        alertLevel = "DANGER";
        alertLabel = "橘紅預警：快超支了";
      } else if (dailySafe < 300 || usedPct >= 70) {
        alertLevel = "CAUTION";
        alertLabel = "注意：接近預算上限";
      }

      const eatBudget = Math.round(allowance * 0.5);
      const wearBudget = Math.round(allowance * 0.25);
      const futureBudget = Math.max(1000, allowance - eatBudget - wearBudget);

      const eatSpent = Math.round(spent * 0.58);
      const wearSpent = Math.round(spent * 0.27);
      const futureSaved = Math.max(0, allowance - spent);

      const spareCash = Math.max(0, remaining >= 3000 ? Math.round((remaining - 2000) * 0.6 / 500) * 500 : 1000);
      const recommendedMonthly = Math.max(1000, Math.min(3000, Math.round(futureBudget / 500) * 500));

      return {
        mode: "student",
        inputs: { income: allowance, fixed, spentSoFar: spent, savings, days, goalText },
        alertLevel,
        alertLabel,
        kpis: {
          kpi1Label: "每日安心可花",
          kpi1Val: fmtNtd(dailySafe),
          kpi2Label: "本月生活費剩餘",
          kpi2Val: fmtNtd(remaining),
          kpi3Label: "可先存下（第三鍋）",
          kpi3Val: fmtNtd(spareCash),
          dailySafe,
          recommendedDca: recommendedMonthly,
          spareCash,
        },
        bars: [
          {
            label: "吃｜飲食日常進度（超支預警）",
            val: `已花 ${fmtNtd(eatSpent)} / 預算 ${fmtNtd(eatBudget)}`,
            pct: Math.min(100, Math.round((eatSpent / eatBudget) * 100)),
            tone: usedPct >= 75 ? "danger" : usedPct >= 60 ? "warn" : "normal",
          },
          {
            label: "穿｜生活採買進度",
            val: `已花 ${fmtNtd(wearSpent)} / 預算 ${fmtNtd(wearBudget)}`,
            pct: Math.min(100, Math.round((wearSpent / wearBudget) * 100)),
            tone: usedPct >= 80 ? "warn" : "normal",
          },
          {
            label: "未來｜先留住的儲蓄空間",
            val: `預留目標 ${fmtNtd(futureBudget)}（目前剩餘 ${fmtNtd(futureSaved)}）`,
            pct: Math.min(100, Math.round((futureSaved / futureBudget) * 100)),
            tone: usedPct >= 85 ? "danger" : "normal",
          },
        ],
        insights: [
          `距離下次入帳還有 ${days} 天，你今天起每天平均可以安心花 ${fmtNtd(dailySafe)}。`,
          usedPct >= 75
            ? `本月生活費已使用 ${usedPct}%（進度條已轉橘紅預警），建議這兩週先控制非必要網購。`
            : `目前花費節奏穩健（已用 ${usedPct}%），建議先把 ${fmtNtd(spareCash)} 撥進高利活存，免得月底不知不覺花光。`,
        ],
        auditSteps: [
          `1. 剩餘可用預算 = 生活費 ${fmtNtd(allowance)} − 已花 ${fmtNtd(spent)} = ${fmtNtd(remaining)}`,
          `2. 每日安心可花 = ${fmtNtd(remaining)} ÷ ${days} 天 = ${fmtNtd(dailySafe)} / 天`,
          `3. 預算消耗比例 = ${fmtNtd(spent)} ÷ ${fmtNtd(allowance)} = ${usedPct}%（狀態：${alertLabel}）`,
        ],
        buckets: {
          safety: { name: "吃與基本生活", target: allowance, allocated: remaining, gap: 0, pct: 100 - usedPct },
          near: { name: "未來小目標", target: futureBudget, allocated: Math.min(futureSaved, futureBudget), gap: 0, pct: Math.min(100, Math.round((futureSaved / futureBudget) * 100)) },
          spare: { name: "第三鍋：可存下餘裕", allocated: spareCash, pct: 100 },
        },
      };
    }

    if (activeMode === "senior") {
      const totalFunds = Math.max(50000, savings || 500000);
      const monthlyNeed = Math.max(10000, fixed || 18000);
      const medicalReserve = Math.min(totalFunds, monthlyNeed * 6);
      const spareFunds = Math.max(0, totalFunds - medicalReserve);
      const safePct = Math.round((medicalReserve / (monthlyNeed * 6)) * 100);
      const monthlySetAside = Math.max(3000, Math.round((Math.max(0, income - monthlyNeed) * 0.5) / 1000) * 1000 || 5000);

      return {
        mode: "senior",
        inputs: { income, fixed: monthlyNeed, savings: totalFunds, days, goalText },
        alertLevel: "SAFE",
        alertLabel: "本金安穩・看病急用隨時領",
        kpis: {
          kpi1Label: "留身邊急用現金（半年）",
          kpi1Val: fmtNtd(medicalReserve),
          kpi2Label: "急用保障水位",
          kpi2Val: `${safePct}%`,
          kpi3Label: "可安穩規劃餘裕（第三鍋）",
          kpi3Val: fmtNtd(spareFunds),
          dailySafe: Math.round(Math.max(0, income - monthlyNeed) / days),
          recommendedDca: monthlySetAside,
          spareCash: spareFunds,
        },
        bars: [
          {
            label: "第一鍋｜看病與生活急用金（放活存，明天就能領）",
            val: `${fmtNtd(medicalReserve)} / 半年目標 ${fmtNtd(monthlyNeed * 6)}`,
            pct: safePct,
            tone: "normal",
          },
          {
            label: "第二鍋｜未來一年日常預備緩衝",
            val: `每月固定開銷 ${fmtNtd(monthlyNeed)}（退休現金流無虞）`,
            pct: 100,
            tone: "normal",
          },
          {
            label: "第三鍋｜多出來可以安穩領息／抗通膨的錢",
            val: fmtNtd(spareFunds),
            pct: spareFunds > 0 ? 100 : 20,
            tone: "normal",
          },
        ],
        insights: [
          `這筆 ${fmtNtd(totalFunds)} 我們不一次全部鎖死！先留 ${fmtNtd(medicalReserve)}（夠半年看病與生活開銷）放在活存，隨時領都不用違約金。`,
          `剩下的 ${fmtNtd(spareFunds)} 才是真正多出來的錢，您可以依自己的安心程度選擇放高利活存或分批穩健抗通膨。`,
        ],
        auditSteps: [
          `1. 半年看病與生活急用金 = 每月基本開銷 ${fmtNtd(monthlyNeed)} × 6 個月 = ${fmtNtd(monthlyNeed * 6)}`,
          `2. 可安穩規劃餘裕 = 到期總額 ${fmtNtd(totalFunds)} − 急用金 ${fmtNtd(medicalReserve)} = ${fmtNtd(spareFunds)}`,
          `3. 急用現金佔總資金比例 = ${Math.round((medicalReserve / totalFunds) * 100)}%，確保中途看病絕不缺錢。`,
        ],
        buckets: {
          safety: { name: "看病與生活急用金", target: monthlyNeed * 6, allocated: medicalReserve, gap: 0, pct: safePct },
          near: { name: "一年生活緩衝", target: monthlyNeed, allocated: monthlyNeed, gap: 0, pct: 100 },
          spare: { name: "第三鍋：可安穩領息餘裕", allocated: spareFunds, pct: 100 },
        },
      };
    }

    // Default Mode B: 職場新鮮人 ($42,000, 固定房租 $14,000)
    const effectiveIncome = Math.max(0, income || 42000);
    const effectiveFixed = Math.max(0, fixed);
    const disposable = Math.max(0, effectiveIncome - effectiveFixed);
    const eatBudget = Math.round(disposable * 0.42);
    const wearBudget = Math.round(disposable * 0.18);
    const futureMonthly = Math.max(0, disposable - eatBudget - wearBudget);
    const dailySafe = Math.round((eatBudget + wearBudget) / days);

    const safetyTarget = Math.max(effectiveFixed, Math.round(effectiveIncome * 0.33)) * 3;
    const safetyAllocated = Math.min(savings, safetyTarget);
    const safetyGap = Math.max(0, safetyTarget - safetyAllocated);
    const safetyPct = safetyTarget > 0 ? Math.round((safetyAllocated / safetyTarget) * 1000) / 10 : 100;

    const afterSafety = Math.max(0, savings - safetyAllocated);
    const nearGoal = /搬家|押金|旅遊|出國/.test(goalText) ? 10000 : 0;
    const nearAllocated = Math.min(afterSafety, nearGoal);
    const spareAllocated = Math.max(0, afterSafety - nearAllocated);

    const recommendedDca =
      safetyGap === 0 && futureMonthly >= 3000
        ? Math.min(futureMonthly, Math.max(3000, Math.round((futureMonthly * 0.45) / 500) * 500))
        : Math.max(2000, Math.round((futureMonthly * 0.25) / 500) * 500);

    return {
      mode: "fresh_grad",
      inputs: { income: effectiveIncome, fixed: effectiveFixed, savings, days, goalText },
      alertLevel: safetyGap > 0 ? "CAUTION" : "SAFE",
      alertLabel: safetyGap > 0 ? "先補齊保命錢再加碼" : "節奏穩健",
      kpis: {
        kpi1Label: "每日安心可花（吃＋穿）",
        kpi1Val: fmtNtd(dailySafe),
        kpi2Label: "3 個月保命安全水位",
        kpi2Val: `${safetyPct}%`,
        kpi3Label: "可運用餘裕（第三鍋）",
        kpi3Val: fmtNtd(spareAllocated),
        dailySafe,
        recommendedDca,
        spareCash: spareAllocated,
      },
      bars: [
        {
          label: `吃＋穿｜本月日常與採買預算（每日約 ${fmtNtd(dailySafe)}）`,
          val: `吃 ${fmtNtd(eatBudget)} ＋ 穿 ${fmtNtd(wearBudget)}（已扣房租 ${fmtNtd(effectiveFixed)}）`,
          pct: 60,
          tone: "normal",
        },
        {
          label: "未來鍋①｜3 個月保命錢（安全鎖定區）",
          val: `${fmtNtd(safetyAllocated)} / 目標 ${fmtNtd(safetyTarget)}`,
          pct: safetyPct,
          tone: safetyGap > 0 ? "warn" : "normal",
        },
        {
          label: "未來鍋②｜第三鍋可運用餘裕（＋每月可存空間）",
          val: `現有餘裕 ${fmtNtd(spareAllocated)}（每月可再存 ${fmtNtd(futureMonthly)}）`,
          pct: spareAllocated > 0 ? 100 : 25,
          tone: "normal",
        },
      ],
      insights: [
        `領到薪水 ${fmtNtd(effectiveIncome)}、扣掉固定房租 ${fmtNtd(effectiveFixed)} 後，每天吃穿可以安心花 ${fmtNtd(dailySafe)}，不用怕月底吃土。`,
        safetyGap === 0
          ? `你的 3 個月保命錢（${fmtNtd(safetyTarget)}）已經備齊！手邊還有 ${fmtNtd(spareAllocated)} 餘裕，每月也能穩穩撥 ${fmtNtd(recommendedDca)} 幫未來加薪。`
          : `保命錢還差 ${fmtNtd(safetyGap)}，建議先用每月結餘把安全墊補滿，同時維持低門檻小額儲蓄習慣。`,
      ],
      auditSteps: [
        `1. 可支配餘額 = 月薪 ${fmtNtd(effectiveIncome)} − 固定房租 ${fmtNtd(effectiveFixed)} = ${fmtNtd(disposable)}`,
        `2. 吃／穿／未來拆解 = 吃 ${fmtNtd(eatBudget)} ＋ 穿 ${fmtNtd(wearBudget)} ＋ 未來儲蓄 ${fmtNtd(futureMonthly)}`,
        `3. 3 個月保命錢 = ${fmtNtd(Math.round(safetyTarget / 3))} × 3 = ${fmtNtd(safetyTarget)}（已備妥 ${fmtNtd(safetyAllocated)}）`,
        `4. 第三鍋可運用餘裕 = 存款 ${fmtNtd(savings)} − 保命錢 ${fmtNtd(safetyAllocated)} = ${fmtNtd(spareAllocated)}`,
      ],
      buckets: {
        safety: { name: "第一鍋：3 個月保命錢", target: safetyTarget, allocated: safetyAllocated, gap: safetyGap, pct: safetyPct },
        near: { name: "第二鍋：日常吃穿緩衝", target: eatBudget + wearBudget, allocated: eatBudget + wearBudget, gap: 0, pct: 100 },
        spare: { name: "第三鍋：可運用餘裕", allocated: spareAllocated, pct: spareAllocated > 0 ? 100 : 25 },
      },
    };
  }

  function buildPlainTranslatorCards(mode, analysis) {
    const spare = analysis.kpis.spareCash > 0 ? analysis.kpis.spareCash : analysis.kpis.recommendedDca * 6;
    const estInterest = Math.round(spare * 0.0185);
    const monthlyDca = analysis.kpis.recommendedDca;

    if (mode === "senior") {
      const seniorInterest = Math.round(spare * 0.0165);
      return [
        {
          type: "safe",
          title: "卡片 1｜放華南數位高利活存（看病急用隨時拿）",
          highlight: `放 1 年預估多領約 ${fmtNtd(seniorInterest)} 利息・完全不扣本金`,
          bullets: [
            "放幾年不能動？：一天都不用綁！明天臨時要看病、修房子隨時都能領出來。",
            "中途領出來會扣錢嗎？：不會扣本金，也不收解約違約金，利息按實際天數照算。",
            "風險有多大？：零風險，數字只會慢慢增加，不會今天變多、明天變少。",
          ],
        },
        {
          type: "growth",
          title: "卡片 2｜大盤型定期定額（放 3 年以上抗通膨）",
          highlight: `建議用多出來的錢分批放，不一次 All-in`,
          bullets: [
            "放幾年不能動？：建議放滿 3 年以上。若 1 年內可能急用，千萬不要放這一邊。",
            "中途急用領出來會怎樣？：不會被罰違約金，但如果剛好遇到市場跌價時賣出，帳面可能會小虧。",
            "為什麼要放？：買一籃子台灣體質最好的大公司，放滿 3 年以上幫退休金對抗物價上漲。",
          ],
        },
      ];
    }

    return [
      {
        type: "safe",
        title: "卡片 1｜放華南數位高利活存（隨時拿得回來）",
        highlight: `放 1 年多領約 ${fmtNtd(estInterest)} 利息（以 ${fmtNtd(spare)} 試算）`,
        bullets: [
          "零風險：本金不會跌，每天看都只會多不會少。",
          "明天想買機票、付押金或遇到急用，手機點一下隨時能領出來。",
          "最適合用來放「近期半年內可能會用到」的預備金。",
        ],
      },
      {
        type: "growth",
        title: "卡片 2｜大盤型定期定額（放 3 年以上抗通膨）",
        highlight: `每月自動扣款 ${fmtNtd(monthlyDca)}・跟著台灣大公司一起長大`,
        bullets: [
          "每月自動扣款買「一籃子台灣大公司」，不用每天盯盤猜漲跌。",
          "老實說短期會上下波動，但歷史上放滿 3 年以上勝率高、最能對抗通膨。",
          "建議只拿「3 年內確定不會動用」的第三鍋餘裕來放。",
        ],
      },
    ];
  }

  function buildActionPlan(mode, analysis) {
    const monthlyAmt = analysis.kpis.recommendedDca;
    if (mode === "student") {
      return {
        transferAccount: "華南 SnY 數位高利活存（未來小豬撲滿子帳戶）",
        monthlyAmount: `${fmtNtd(monthlyAmt)} / 月（先存再花）`,
        deductDate: "每月 5 日（生活費入帳隔天自動轉存）",
        targetTimeline: "6 個月存滿交換／畢業緩衝金 NT$12,000",
        riskLabel: "我已看懂這筆錢的用途與風險（資金放高利活存零本金風險，急用可隨時轉回）",
        successDesc: `已為您排好每月 5 日自動轉存 ${fmtNtd(monthlyAmt)} 至華南高利活存，讓「未來」先留住，剩下的每天安心花！`,
        barLabel: "大學生「未來儲蓄目標」完成進度",
        barPct: 85,
      };
    }
    if (mode === "senior") {
      return {
        transferAccount: "華南看病急用活存專戶 ＋ 分批抗通膨穩健帳戶",
        monthlyAmount: `急用金 ${fmtNtd(analysis.buckets.safety.allocated)} 留活存；餘裕 ${fmtNtd(analysis.kpis.spareCash)} 分批排程`,
        deductDate: "每月 10 日（依您方便時段自動整理，急用隨時可領）",
        targetTimeline: "3 年以上安心抗通膨・看病隨時領不扣本金",
        riskLabel: "我已看懂這筆錢的用途與風險（看病急用金隨時可領不扣錢；長期配置需放 3 年以上）",
        successDesc: `已將 ${fmtNtd(analysis.buckets.safety.allocated)} 鎖定在隨時可領的急用帳戶，其餘資金依穩健節奏自動排程。`,
        barLabel: "長輩「安心急用＋抗通膨」計畫排程完成度",
        barPct: 100,
      };
    }
    return {
      transferAccount: "華南 SnY 數位高利活存 ＋ 大盤型定期定額約定戶",
      monthlyAmount: `${fmtNtd(monthlyAmt)} / 月（自動扣款）`,
      deductDate: "每月 6 日（發薪日隔天自動執行）",
      targetTimeline: "36 個月（3 年以上長期抗通膨累積第一桶金）",
      riskLabel: "我已看懂這筆錢的用途與風險（定期定額短期有波動、不保證獲利，且 AI 不代替正式投資建議）",
      successDesc: `已排程每月 6 日自動投入 ${fmtNtd(monthlyAmt)}，3 個月保命錢持續鎖定保護中！`,
      barLabel: "新鮮人「第一桶金自動排程」完成進度",
      barPct: 100,
    };
  }

  function parseChatMessage(text, prevInput, mode) {
    const next = { ...prevInput };
    const clean = String(text || "").trim();

    const incMatch = clean.match(/(?:月薪|薪水|生活費|月入|零用錢)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (incMatch) {
      next.income = Math.round(Number(incMatch[1]) * (incMatch[2] ? 10000 : 1));
    }
    const spentMatch = clean.match(/(?:已花|花了|花掉)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (spentMatch) {
      next.spentSoFar = Math.round(Number(spentMatch[1]) * (spentMatch[2] ? 10000 : 1));
    }
    const fixMatch = clean.match(/(?:房租|固定|開銷|支出)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (fixMatch) {
      next.fixed = Math.round(Number(fixMatch[1]) * (fixMatch[2] ? 10000 : 1));
    }
    const savMatch = clean.match(/(?:存款|定存|手邊|存了|到期)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (savMatch) {
      next.savings = Math.round(Number(savMatch[1]) * (savMatch[2] ? 10000 : 1));
    } else {
      const wanGlobal = clean.match(/(\d+(?:\.\d+)?)\s*萬\s*(?:定存|存款)/);
      if (wanGlobal) next.savings = Math.round(Number(wanGlobal[1]) * 10000);
    }
    const dayMatch = clean.match(/(\d+)\s*天/);
    if (dayMatch) {
      next.days = Math.max(1, Math.min(31, Number(dayMatch[1])));
    }
    next.goalText = clean;

    const analysis = analyzeFinances(next, mode);
    const reply =
      mode === "senior"
        ? `幫您排好了！急用現金先留 ${fmtNtd(analysis.buckets.safety.allocated)}（看病隨時可領不扣錢），多出來的 ${fmtNtd(analysis.kpis.spareCash)} 可以在右邊和下方看最白話的放法比較。`
        : `幫你重算好了！目前每日可安心花 ${fmtNtd(analysis.kpis.dailySafe)}，第三鍋可運用餘裕為 ${fmtNtd(analysis.kpis.spareCash)}，右邊和下方都已經幫你更新成白話建議囉。`;

    return { input: next, analysis, reply };
  }

  function getDefaultMemories(analysis) {
    return [
      {
        id: "mem-1",
        tag: "本人確認・收支背景",
        label:
          analysis.mode === "senior"
            ? `到期資金 ${fmtNtd(analysis.inputs.savings)}，每月基本開銷 ${fmtNtd(analysis.inputs.fixed)}`
            : `每月入帳 ${fmtNtd(analysis.inputs.income)}，固定支出 ${fmtNtd(analysis.inputs.fixed)}`,
        status: "confirmed",
        is_private_only: false,
      },
      {
        id: "mem-2",
        tag: "待確認推論・安全水位",
        label:
          analysis.mode === "senior"
            ? `已保留半年看病急用金 ${fmtNtd(analysis.buckets.safety.allocated)}，其餘才做穩健規劃`
            : `優先守住保命安全水位，第三鍋餘裕為 ${fmtNtd(analysis.kpis.spareCash)}`,
        status: "inferred",
        is_private_only: false,
      },
      {
        id: "mem-3",
        tag: "個人端私人備忘（永不傳給銀行）",
        label: "目前還在比較方案，不希望接到強迫推銷的電話",
        status: "confirmed",
        is_private_only: true,
      },
    ];
  }

  function getAuthorizationFields(analysis) {
    return [
      {
        id: "income_band",
        label: analysis.mode === "senior" ? "資金規模與每月開銷" : "每月入帳與固定支出",
        value:
          analysis.mode === "senior"
            ? `總資金 ${fmtNtd(analysis.inputs.savings)}／每月開銷 ${fmtNtd(analysis.inputs.fixed)}`
            : `入帳 ${fmtNtd(analysis.inputs.income)}／固定支出 ${fmtNtd(analysis.inputs.fixed)}`,
        purpose: "讓理專了解基本收支，免現場重複填表",
        default_checked: true,
      },
      {
        id: "safety_status",
        label: "急用保命金準備狀態",
        value: `已保留 ${fmtNtd(analysis.buckets.safety.allocated)}（第三鍋餘裕 ${fmtNtd(analysis.kpis.spareCash)}）`,
        purpose: "確保正式建議不會動用到您的急用錢",
        default_checked: true,
      },
      {
        id: "dca_budget",
        label: "預計每月自動排程金額",
        value: `${fmtNtd(analysis.kpis.recommendedDca)} / 月`,
        purpose: "協助評估適合的華南活存或定期定額方案",
        default_checked: true,
      },
      {
        id: "risk_understood",
        label: "白話風險與用途確認",
        value: "已閱讀白話對比說明，了解 AI 不代替正式核身與投資建議",
        purpose: "縮短正式 KYC 與商品適合度解說時間",
        default_checked: true,
      },
      {
        id: "contact_pref",
        label: "希望理專聯絡方式（選填）",
        value: "App 線上文字或平日白天來電說明",
        purpose: "提供最符合您習慣的真人理專服務",
        default_checked: false,
      },
    ];
  }

  return {
    fmtNtd,
    getModePreset,
    analyzeFinances,
    buildPlainTranslatorCards,
    buildActionPlan,
    parseChatMessage,
    getDefaultMemories,
    getAuthorizationFields,
  };
})();
