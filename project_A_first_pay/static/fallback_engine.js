/**
 * Complete Client-Side Deterministic Engine & Synthetic Data Mirror
 * Enables 100% interactive functionality on GitHub Pages / Vercel Static / file://
 * with identical formulas and mock datasets to Python engine.py + mock_data.py.
 */
window.FirstPayFallback = (function () {
  const PERSONAS = {
    fresh_grad: {
      id: "fresh_grad",
      mode_label: "新鮮人模式",
      name: "林宇翔（合成模擬角色）",
      age: 25,
      stage: "出社會第 2 年 · 數位設計／前端專員",
      account_alias: "模擬數位活存 *8801",
      monthly_income: 46000,
      monthly_fixed_expense: 24000,
      monthly_flex_living: 10000,
      current_savings: 132000,
      safety_months_target: 3,
      near_term_items: [
        { id: "nt-1", label: "年度綜所稅與保險預備", amount: 14000, due: "3 個月內" },
        { id: "nt-2", label: "專業證照考照與筆電保養", amount: 10000, due: "6 個月內" },
      ],
      interests: ["科技趨勢", "全球分散"],
      risk_profile: {
        spending_habit_note: "常買 3C 周邊與數位訂閱（僅反映消費習慣）",
        true_risk_tolerance: "穩健偏保守（不能接受本金大幅虧損超過 15%）",
        horizon: "1–3 年累積第一桶備用外資金",
      },
      prev_period: {
        label: "上月基準（導入 First Pay 前）",
        monthly_income: 46000,
        monthly_fixed_expense: 27000,
        monthly_flex_living: 11000,
        current_savings: 108000,
        near_term_total: 24000,
        safety_months_target: 3,
        fraud_shield_enabled: false,
      },
      initial_memories: [
        { id: "mem-fg-1", content: "目前處於職涯起步期，優先建立 3 個月保命金並兼顧小額投資起點", source: "開場快問", status: "confirmed", category: "人生階段" },
        { id: "mem-fg-2", content: "平常關注科技新創與半導體產業新聞（可作為衛星小額配置偏好）", source: "開場快問", status: "confirmed", category: "興趣取向" },
        { id: "mem-fg-3", content: "每月約有 3,000 元影音與雲端重複訂閱支出可重新檢視", source: "流水推論", status: "pending_confirm", category: "消費特徵" },
        { id: "mem-fg-4", content: "喜歡買 3C 產品並不代表能承受高波動虧損；波動底線仍設為單年回撤不超過 15%", source: "風險隔離確認", status: "confirmed", category: "投資風險屬性" },
      ],
      bank_transactions: [
        { id: "tx-1", date: "11/05", merchant: "星辰數位科技（模擬薪資）", amount: 46000, type: "income", category: "每月固定進帳", is_anomaly: false },
        { id: "tx-2", date: "11/06", merchant: "板橋王房東（白名單約定轉帳）", amount: -13500, type: "fixed", category: "房租固定支出", is_anomaly: false },
        { id: "tx-3", date: "11/08", merchant: "台電／中華電信／捷運月票", amount: -3800, type: "fixed", category: "水電通訊交通", is_anomaly: false },
        { id: "tx-4", date: "11/10", merchant: "超商與日常餐飲刷卡彙總", amount: -6700, type: "fixed", category: "基本伙食估算", is_anomaly: false },
        { id: "tx-5", date: "11/14", merchant: "ATM 現金提領（整包估算）", amount: -5000, type: "cash_lump", category: "現金整包估算（免逐筆對發票）", is_anomaly: false },
        { id: "tx-6", date: "11/18", merchant: "數位影音與雲端訂閱組合", amount: -1690, type: "living", category: "彈性生活訂閱", is_anomaly: false },
        { id: "tx-7", date: "11/22", merchant: "品雅牙醫診所（根管療程）", amount: -14500, type: "anomaly", category: "大筆異常支出待確認", is_anomaly: true, default_one_off: true, question: "這筆 14,500 元牙醫支出是一次性的嗎？" },
        { id: "tx-8", date: "11/26", merchant: "PChome 24h 電腦螢幕", amount: -11800, type: "anomaly", category: "大筆異常支出待確認", is_anomaly: true, default_one_off: true, question: "這筆 11,800 元 3C 消費是一次性的嗎？" },
      ],
      family_summary_contact: "緊急聯絡備忘：媽媽（模擬聯絡人 *0912）",
    },
    senior: {
      id: "senior",
      mode_label: "長輩／熟齡模式",
      name: "陳秀英（合成模擬角色）",
      age: 63,
      stage: "穩健退休期 · 重視本金安全與每月安心生活費",
      account_alias: "模擬綜合活定存 *3109",
      monthly_income: 38000,
      monthly_fixed_expense: 22000,
      monthly_flex_living: 7000,
      current_savings: 1180000,
      safety_months_target: 6,
      near_term_items: [
        { id: "nt-s1", label: "年度健康檢查與牙科預備", amount: 95000, due: "4 個月內" },
        { id: "nt-s2", label: "過年紅包與家人聚餐預備", amount: 45000, due: "2 個月內" },
        { id: "nt-s3", label: "居家浴室防滑與冷氣汰換", amount: 60000, due: "6 個月內" },
      ],
      interests: ["高股息現金流", "綠能永續"],
      risk_profile: {
        spending_habit_note: "刷卡多為全聯採買與醫院門診（僅反映消費習慣）",
        true_risk_tolerance: "極保守穩健（最看重本金安全與防詐保護，不接受高波動）",
        horizon: "3 年以上安心領息與抗通膨",
      },
      prev_period: {
        label: "上月基準（設定護錢鎖定前）",
        monthly_income: 38000,
        monthly_fixed_expense: 24500,
        monthly_flex_living: 8500,
        current_savings: 1150000,
        near_term_total: 200000,
        safety_months_target: 6,
        fraud_shield_enabled: false,
      },
      initial_memories: [
        { id: "mem-sr-1", content: "退休現金流優先確保每月 22,000 元必要生活與常備醫療無虞", source: "開場快問", status: "confirmed", category: "人生階段" },
        { id: "mem-sr-2", content: "偏好穩定現金流與看得懂的永續民生產業，不喜歡每天盯盤", source: "開場快問", status: "confirmed", category: "興趣取向" },
        { id: "mem-sr-3", content: "近期有一筆高價保健品刷卡紀錄，建議確認是否為推銷或定期扣款", source: "流水推論", status: "pending_confirm", category: "安全提醒" },
        { id: "mem-sr-4", content: "平時偶爾幫家人買禮物 ≠ 可以承受本金大起大落；保留大額轉帳雙重提醒", source: "風險隔離確認", status: "confirmed", category: "投資風險屬性" },
      ],
      bank_transactions: [
        { id: "stx-1", date: "11/01", merchant: "勞保老年年金與退撫給付（模擬）", amount: 38000, type: "income", category: "每月固定進帳", is_anomaly: false },
        { id: "stx-2", date: "11/03", merchant: "社區管理費／水電瓦斯", amount: -5200, type: "fixed", category: "居家固定帳單", is_anomaly: false },
        { id: "stx-3", date: "11/09", merchant: "全聯／傳統市場菜錢採買", amount: -11800, type: "fixed", category: "基本飲食與日用", is_anomaly: false },
        { id: "stx-4", date: "11/12", merchant: "仁愛醫院門診與慢性病處方", amount: -5000, type: "fixed", category: "常備醫療支出", is_anomaly: false },
        { id: "stx-5", date: "11/15", merchant: "郵局／ATM 現金提領（整包估算）", amount: -7000, type: "cash_lump", category: "現金整包估算（免逐筆對發票）", is_anomaly: false },
        { id: "stx-6", date: "11/21", merchant: "安心居家防滑扶手工程", amount: -42000, type: "anomaly", category: "大筆異常支出待確認", is_anomaly: true, default_one_off: true, question: "這筆 42,000 元居家修繕費用是一次性的嗎？" },
        { id: "stx-7", date: "11/25", merchant: "長青堂保健食品專櫃", amount: -16800, type: "anomaly", category: "大筆異常支出待確認", is_anomaly: true, default_one_off: true, question: "這筆 16,800 元保健品是一次性的嗎（還是被綁約每月扣款）？" },
      ],
      family_summary_contact: "指定關懷家人：女兒林佳穎（模擬聯絡人 *0988）／華南模擬理專陳先生",
    },
  };

  const LIFE_MACRO_SCENARIOS = {
    fresh_grad_shock: {
      id: "fresh_grad_shock",
      title: "第 2 期情境：下月租屋搬家押金 ＋ 科技股漲多利率微調",
      persona: "fresh_grad",
      month_label: "第 2 個月（生活＋時事衝擊）",
      life_event: "下個月租約到期搬家，需多準備「兩個月押金＋搬家費」共 36,000 元。",
      macro_news: "市場快訊：近期全球科技股連漲 3 個月波動放大，加上央行利率維持高檔，短期現金收益率仍佳。",
      delta_income: 0,
      delta_fixed_expense: 1500,
      extra_near_term: { id: "nt-shock-fg", label: "下月搬家押金與搬運費（新增）", amount: 36000, due: "下個月" },
      delta_savings: 10000,
      action_type: "pause_investment_keep_cash",
      recommended_summary: "建議本月暫停 6,000 元小額衛星投入，先把資金全數留在現金與高利活存，等搬家押金交割完再恢復。",
    },
    senior_maturity: {
      id: "senior_maturity",
      title: "第 2 期情境：定存 30 萬到期 ＋ 通膨升溫市場震盪",
      persona: "senior",
      month_label: "第 2 個月（定存到期＋通膨波動）",
      life_event: "一筆 300,000 元舊定存本月到期釋出（已納入總存款計價，另有新增年度長照保險預備 40,000 元）。",
      macro_news: "市場快訊：民生電價與物價微幅走升（通膨壓力），同時股市單週震盪加劇。",
      delta_income: 0,
      delta_fixed_expense: 1200,
      extra_near_term: { id: "nt-shock-sr", label: "新增年度醫療長照補充預備", amount: 40000, due: "3 個月內" },
      delta_savings: 9000,
      action_type: "ladder_and_protect",
      recommended_summary: "這筆到期的 30 萬元絕不建議單筆投入波動市場；建議拆成「20 萬續存階梯定存抗通膨 ＋ 10 萬留活存補醫療預備」。",
    },
    bonus_positive: {
      id: "bonus_positive",
      title: "第 2 期正向情境：收到季獎金／敬老禮金 ＋ 支出平穩",
      persona: "any",
      month_label: "第 2 個月（額外入帳體檢）",
      life_event: "本月入帳一筆 48,000 元額外獎金／禮金，無新增大額支出。",
      macro_news: "市場快訊：景氣溫和擴張，維持核心穩健＋小額興趣衛星紀律即可。",
      delta_income: 0,
      delta_fixed_expense: 0,
      extra_near_term: null,
      delta_savings: 48000,
      action_type: "keep_plan_and_topup",
      recommended_summary: "本月保命鍋與近期鍋皆已滿水位！建議維持原定節奏，並可將多出的 48,000 元按 80% 穩健核心、20% 興趣衛星分批停泊。",
    },
  };

  const FRAUD_PRESETS = {
    green_laptop: {
      id: "green_laptop",
      label: "綠燈測試：日常買筆電（合法商家）",
      source_bucket: "near_term",
      recipient_type: "verified_merchant",
      recipient_name: "良興電子／華碩直營門市（合法特約商家）",
      amount: 45000,
      broke_fd_recently: false,
      rapid_split_transfers: false,
      memo: "換工作用筆電刷卡／轉帳",
    },
    green_rent: {
      id: "green_rent",
      label: "綠燈測試：轉房租給白名單房東",
      source_bucket: "living",
      recipient_type: "whitelist_contact",
      recipient_name: "板橋王房東（歷史往來 14 次白名單）",
      amount: 13500,
      broke_fd_recently: false,
      rapid_split_transfers: false,
      memo: "12月房租",
    },
    yellow_scooter: {
      id: "yellow_scooter",
      label: "黃燈測試：首次轉 3.8 萬給陌生個人買二手機車",
      source_bucket: "spare",
      recipient_type: "new_personal",
      recipient_name: "陳先生（個人帳戶・首次往來）",
      amount: 38000,
      broke_fd_recently: false,
      rapid_split_transfers: false,
      memo: "面交二手機車款項",
    },
    red_scam: {
      id: "red_scam",
      label: "紅燈測試：剛解定存挖保命錢＋高風險陌生戶＋短時分批",
      source_bucket: "safety",
      recipient_type: "high_risk_stranger",
      recipient_name: "林專員指定匯款戶（首次往來・高風險特徵）",
      amount: 180000,
      broke_fd_recently: true,
      rapid_split_transfers: true,
      memo: "投資平台加碼／安全帳戶驗證",
    },
  };

  const SCAM_PITCH_EXAMPLES = [
    {
      id: "pitch_3pct",
      title: "假投資群組話術：保證月配 3% 穩賺不賠",
      text: "老師帶單內部大戶通道，保證每月穩定配息 3%（一年 36%），本金絕對安全不會虧！今天下午三點前把定存解約匯進這個專屬個人監管帳戶，名額只剩最後兩位，不要跟銀行行員或家人講免得名額被搶走。",
    },
    {
      id: "pitch_police",
      title: "假檢警話術：涉洗錢須轉入安全監管帳戶",
      text: "這裡是台北地檢署專案科，你的身分證遭人冒用涉及洗錢案件，帳戶即將凍結！請立刻將所有存款分成多筆轉到指定公證監管個人帳戶做資金清查，偵查不公開期間不得告知子女或行員。",
    },
    {
      id: "pitch_normal",
      title: "正常理財話術對照組：合法銀行定期定額說明",
      text: "建議先確認自己有 3 到 6 個月緊急預備金後，再拿閒錢透過銀行合法管道做全球分散或高股息長期配置，過去年化報酬約 4%~6% 不保證獲利，遇到市場下跌時帳面會有波動，建議用 3 年以上資金慢慢放。",
    },
  ];

  function fmtNtd(val) {
    return "NT$" + Math.round(Number(val || 0)).toLocaleString("en-US");
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function calculateBuckets(opts) {
    const income = Math.max(0, Math.round(Number(opts.monthly_income || 0)));
    const fixed = Math.max(1, Math.round(Number(opts.monthly_fixed_expense || 1)));
    const savings = Math.max(0, Math.round(Number(opts.current_savings || 0)));
    const targetMonths = clamp(Math.round(Number(opts.safety_months_target || 3)), 1, 12);
    const items = opts.near_term_items || [];
    const nearTarget =
      opts.near_term_total_override != null
        ? Math.max(0, Math.round(Number(opts.near_term_total_override)))
        : items.reduce((s, it) => s + Math.max(0, Math.round(Number(it.amount || 0))), 0);

    const disposable = Math.max(0, income - fixed);
    const flexLiving =
      opts.monthly_flex_living != null
        ? Math.min(disposable, Math.max(0, Math.round(Number(opts.monthly_flex_living))))
        : Math.min(disposable, Math.round(disposable * 0.45));
    const monthlySaved = Math.max(0, disposable - flexLiving);
    const savingsRate = income > 0 ? Math.round((monthlySaved / income) * 1000) / 10 : 0;

    const safetyTarget = fixed * targetMonths;
    const safetyBucket = Math.min(savings, safetyTarget);
    const safetyGap = Math.max(0, safetyTarget - safetyBucket);
    const safetyPct = safetyTarget > 0 ? Math.round((safetyBucket / safetyTarget) * 1000) / 10 : 100;

    const rem = Math.max(0, savings - safetyBucket);
    const nearBucket = Math.min(rem, nearTarget);
    const nearGap = Math.max(0, nearTarget - nearBucket);
    const spareBucket = Math.max(0, rem - nearBucket);

    const totalCov = Math.round((savings / fixed) * 10) / 10;
    const pureCov = Math.round((safetyBucket / fixed) * 10) / 10;
    const shield = opts.fraud_shield_enabled !== false;

    const sRatio = safetyTarget > 0 ? Math.min(1, safetyBucket / safetyTarget) : 1;
    const nRatio = nearTarget > 0 ? Math.min(1, nearBucket / nearTarget) : 1;
    const spRatio = Math.min(1, spareBucket / Math.max(1, fixed * 2));
    const shieldBonus = shield ? 1.2 : 0;
    const peaceScore = Math.round(clamp(2 + sRatio * 4.3 + nRatio * 1.0 + spRatio * 1.5 + shieldBonus, 1, 10) * 10) / 10;

    return {
      inputs: {
        monthly_income: income,
        monthly_fixed_expense: fixed,
        monthly_flex_living: flexLiving,
        current_savings: savings,
        safety_months_target: targetMonths,
        near_term_target: nearTarget,
        fraud_shield_enabled: shield,
      },
      cashflow: {
        monthly_disposable: disposable,
        monthly_flex_living: flexLiving,
        monthly_saved: monthlySaved,
        savings_rate_pct: savingsRate,
      },
      buckets: {
        safety: {
          name: "第一鍋：保命錢（安全鎖定區）",
          target: safetyTarget,
          allocated: safetyBucket,
          gap: safetyGap,
          completion_pct: safetyPct,
          months_covered: pureCov,
        },
        near_term: {
          name: "第二鍋：近期要花",
          target: nearTarget,
          allocated: nearBucket,
          gap: nearGap,
          items: items,
        },
        spare: {
          name: "第三鍋：真的多出來的錢（可運用閒錢）",
          allocated: spareBucket,
        },
      },
      metrics: {
        total_coverage_months: totalCov,
        pure_safety_months: pureCov,
        savings_rate_pct: savingsRate,
        safety_completion_pct: safetyPct,
        spare_cash: spareBucket,
        peace_of_mind_score: peaceScore,
      },
      audit_steps: [
        `1. 本月可支配餘額 = 每月進帳 ${fmtNtd(income)} − 固定必要開銷 ${fmtNtd(fixed)} = ${fmtNtd(disposable)}`,
        `2. 每月實際可存 = 可支配餘額 ${fmtNtd(disposable)} − 彈性生活預留 ${fmtNtd(flexLiving)} = ${fmtNtd(monthlySaved)}（儲蓄率 ${savingsRate}%）`,
        `3. 第一鍋【保命錢目標】 = 固定開銷 ${fmtNtd(fixed)} × ${targetMonths} 個月 = ${fmtNtd(safetyTarget)}；已鎖定 ${fmtNtd(safetyBucket)}（達成率 ${safetyPct}%）`,
        `4. 第二鍋【近期要花】 = 近期計畫總額 ${fmtNtd(nearTarget)}；扣除保命鍋後剩餘 ${fmtNtd(rem)}，已備妥 ${fmtNtd(nearBucket)}`,
        `5. 第三鍋【真的多出來的閒錢】 = 目前存款 ${fmtNtd(savings)} − 保命鍋 ${fmtNtd(safetyBucket)} − 近期鍋 ${fmtNtd(nearBucket)} = ${fmtNtd(spareBucket)}`,
        `6. 主觀安全感指數 = 基礎 2.0 + 保命比(${sRatio.toFixed(2)}×4.3) + 近期比(${nRatio.toFixed(2)}×1.0) + 閒錢緩衝(${spRatio.toFixed(2)}×1.5) + 護錢閘門(${shieldBonus.toFixed(1)}) = ${peaceScore} / 10`,
      ],
    };
  }

  function compareTwoPeriods(prevRes, currRes) {
    const pm = prevRes.metrics;
    const cm = currRes.metrics;
    return [
      { metric: "總存款覆蓋固定支出月數", before: `${pm.total_coverage_months} 個月`, after: `${cm.total_coverage_months} 個月`, delta: Math.round((cm.total_coverage_months - pm.total_coverage_months) * 10) / 10, unit: "個月" },
      { metric: "保命鍋達成率", before: `${pm.safety_completion_pct}%`, after: `${cm.safety_completion_pct}%`, delta: Math.round((cm.safety_completion_pct - pm.safety_completion_pct) * 10) / 10, unit: "%" },
      { metric: "每月儲蓄率", before: `${pm.savings_rate_pct}%`, after: `${cm.savings_rate_pct}%`, delta: Math.round((cm.savings_rate_pct - pm.savings_rate_pct) * 10) / 10, unit: "%" },
      { metric: "可安心運用閒錢（第三鍋）", before: fmtNtd(pm.spare_cash), after: fmtNtd(cm.spare_cash), delta: cm.spare_cash - pm.spare_cash, unit: "元" },
      { metric: "主觀安全感指數", before: `${pm.peace_of_mind_score} / 10`, after: `${cm.peace_of_mind_score} / 10`, delta: Math.round((cm.peace_of_mind_score - pm.peace_of_mind_score) * 10) / 10, unit: "分" },
    ];
  }

  function classifyTransactions(personaId, oneOffAnswers) {
    const p = PERSONAS[personaId] || PERSONAS.fresh_grad;
    const ans = oneOffAnswers || {};
    let incomeTotal = 0;
    let fixedTotal = 0;
    let livingTotal = 0;
    let cashLumpTotal = 0;
    let recurringAnomaly = 0;
    let excludedOneOff = 0;
    const anomalyQuestions = [];
    const classifiedList = [];

    for (const tx of p.bank_transactions) {
      const amt = tx.amount;
      const copy = { ...tx };
      if (tx.type === "income") incomeTotal += amt;
      else if (tx.type === "fixed") fixedTotal += Math.abs(amt);
      else if (tx.type === "living") livingTotal += Math.abs(amt);
      else if (tx.type === "cash_lump") cashLumpTotal += Math.abs(amt);
      else if (tx.type === "anomaly") {
        const isOneOff = ans[tx.id] !== undefined ? ans[tx.id] : tx.default_one_off !== false;
        copy.user_is_one_off = isOneOff;
        if (isOneOff) {
          excludedOneOff += Math.abs(amt);
          copy.resolved_note = "已標記為一次性支出（不灌水每月固定開銷）";
        } else {
          recurringAnomaly += Math.abs(amt);
          copy.resolved_note = "已納入每月固定必要支出";
        }
        anomalyQuestions.push({
          tx_id: tx.id,
          merchant: tx.merchant,
          amount: Math.abs(amt),
          question: tx.question || "這是一次性的嗎？",
          is_one_off: isOneOff,
        });
      }
      classifiedList.push(copy);
    }

    const estFixed = fixedTotal + recurringAnomaly;
    const estFlex = livingTotal + cashLumpTotal;
    const bucketResult = calculateBuckets({
      monthly_income: incomeTotal,
      monthly_fixed_expense: estFixed,
      current_savings: p.current_savings,
      safety_months_target: p.safety_months_target,
      near_term_items: p.near_term_items,
      monthly_flex_living: estFlex,
      fraud_shield_enabled: true,
    });
    const prev = calculateBuckets({
      ...p.prev_period,
      near_term_total_override: p.prev_period.near_term_total,
    });
    return {
      ok: true,
      persona_id: personaId,
      summary: {
        income_total: incomeTotal,
        fixed_total: estFixed,
        cash_lump_total: cashLumpTotal,
        living_plus_cash_total: estFlex,
        excluded_one_off_total: excludedOneOff,
      },
      transactions: classifiedList,
      anomaly_questions: anomalyQuestions,
      bucket_result: bucketResult,
      comparison: compareTwoPeriods(prev, bucketResult),
    };
  }

  function buildPlans(bucketResult, interests, personaId) {
    const safety = bucketResult.buckets.safety;
    const nearTerm = bucketResult.buckets.near_term;
    const spare = bucketResult.buckets.spare.allocated;
    const primary = interests && interests.length ? interests[0] : personaId === "senior" ? "高股息現金流" : "科技趨勢";
    const cards = [];
    let summary = "";

    if (safety.completion_pct < 100 || spare <= 0) {
      const gapStr = fmtNtd(safety.gap + nearTerm.gap);
      cards.push({
        id: "plan-safety-first",
        badge: "優先護本 · 100% 安全停泊",
        allocated_amount: safety.allocated + nearTerm.allocated,
        title: "先把「保命鍋與近期鍋」安全鎖在看得到、領得到的地方",
        what_it_is: `你現在還差 ${gapStr} 才滿安全水位，這筆錢的任務是「隨時要救命或繳費時 100% 拿得出來」，不適合拿去市場冒險。`,
        horizon_1_3y: "放在高利數位活存或可隨時解約的階梯短天期定存，每年大約穩穩多賺 1.5%~2% 的小利息，本金不會因為股市下跌而少一塊錢。",
        worst_case: "最壞情況只是利息賺得比通貨膨脹慢一點，但你永遠不會因為急用錢而被迫賠錢賣股票。",
      });
      cards.push({
        id: "plan-micro-habit",
        badge: "零壓力存錢節奏",
        allocated_amount: bucketResult.cashflow.monthly_saved,
        title: "每月先自動存下結餘，等滿水位再啟動興趣衛星",
        what_it_is: `只要照著目前每月存 ${fmtNtd(bucketResult.cashflow.monthly_saved)} 的節奏，把安全鎖定區補滿後，下一分多出來的錢就能安心啟動投資。`,
        horizon_1_3y: "先把基地蓋穩再加碼，通常在 6–12 個月內就會明顯感受到「遇事不慌」的餘裕。",
        worst_case: "若某個月突然有意外開銷，只要先把這個月停存即可，不會違約或卡死。",
      });
      summary = "保命水位尚未滿 100%（或尚無第三鍋閒錢）：強制 100% 鎖定高流動性現金保護，不推薦任何波動商品。";
    } else {
      const coreAmount = Math.round(spare * 0.8);
      const satAmount = spare - coreAmount;
      if (personaId === "senior") {
        const half = Math.round(spare * 0.5);
        const thirty = Math.round(spare * 0.3);
        cards.push({
          id: "plan-senior-ladder",
          badge: "核心穩健 50% · 本金零波動",
          allocated_amount: half,
          title: "「階梯定存」分批鎖利率（保留隨時應急彈性）",
          what_it_is: `把閒錢中的 ${fmtNtd(half)} 拆成三筆（例如 3 個月、6 個月、1 年期定存），每幾個月就有一筆到期可用，利息比活存高、本金零風險。`,
          horizon_1_3y: `放 1–3 年利息穩定入帳，${fmtNtd(half)} 每年約多領 ${fmtNtd(half * 0.017)} 利息，完全不用看股市漲跌。`,
          worst_case: "若中途突然臨時需要全部現金，提前解約僅是利息打八折，本金 100% 完整拿回、絕不虧本。",
        });
        cards.push({
          id: "plan-senior-core-bond",
          badge: "核心穩健 30% · 低波動抗通膨",
          allocated_amount: thirty,
          title: "極低波動「分散型短天期債券／高評等領息」概念",
          what_it_is: `拿 ${fmtNtd(thirty)} 分散借給許多信用極佳的大型機構或公債，目標是比定存多一點點領息，對抗物價慢慢變貴。`,
          horizon_1_3y: `放 1–3 年平常穩穩領息，整體價值大約會在 ${fmtNtd(thirty * 1.05)} ~ ${fmtNtd(thirty * 1.12)} 之間溫和前進。`,
          worst_case: `遇到央行大幅升息時，帳面價格可能短期小跌 4%~7%（約降至 ${fmtNtd(thirty * 0.94)}），只要放滿期限領息就能慢慢補回。`,
        });
      } else {
        const coreCash = Math.round(coreAmount * 0.5);
        const coreGlobal = coreAmount - coreCash;
        cards.push({
          id: "plan-fg-core-cash",
          badge: "核心穩健 40% · 高息零波動預備",
          allocated_amount: coreCash,
          title: "高利數位活存／短天期定期停泊",
          what_it_is: `把 ${fmtNtd(coreCash)} 放在高利數位活存中，當作隨時可轉換機會的機動現金，兼顧高彈性與穩定利息。`,
          horizon_1_3y: `放 1–3 年本金完全不會跌，每年約穩領 ${fmtNtd(coreCash * 0.018)} 利息，轉職或進修要動用時一秒就能轉出。`,
          worst_case: "最壞情況僅是數位帳戶優惠利率到期調降，本金 100% 不會減少。",
        });
        cards.push({
          id: "plan-fg-core-global",
          badge: "核心穩健 40% · 跟著全球經濟長大",
          allocated_amount: coreGlobal,
          title: "分散全世界大公司的「全球分散穩健核心」概念",
          what_it_is: `用 ${fmtNtd(coreGlobal)} 一次參與全球數千家龍頭企業的成長，不壓單一國家也不壓單一公司，適合懶得每天看盤的人。`,
          horizon_1_3y: `放 1–3 年多數情況會溫和起伏成長，${fmtNtd(coreGlobal)} 大約可能變成 ${fmtNtd(coreGlobal * 1.07)} ~ ${fmtNtd(coreGlobal * 1.2)}。`,
          worst_case: `遇到全球景氣寒冬時，帳面可能暫時下跌 15%~20%（約剩 ${fmtNtd(coreGlobal * 0.82)}），所以這筆錢一定要能放得住 1–3 年。`,
        });
      }

      const satLow = fmtNtd(satAmount * 0.85);
      const satMidLow = fmtNtd(satAmount * 1.08);
      const satMidHigh = fmtNtd(satAmount * 1.24);
      const satStr = fmtNtd(satAmount);
      const satMap = {
        "科技趨勢": {
          title: "小額科技趨勢衛星（多元科技指數型基金概念）",
          what_it_is: `把不影響生活的 ${satStr}（僅佔閒錢 20%）分散投入一籃子全球大型科技企業，不用自己猜哪一家公司會贏。`,
          horizon_1_3y: `放 1–3 年若遇產業成長順風，${satStr} 有機會成長到 ${satMidLow} ~ ${satMidHigh}；但中途價格會上下跳動，建議抱著看年度不看單日。`,
          worst_case: `若遇到科技股大回檔，帳面短期可能縮水約 15%~25%（${satStr} 可能暫時變成 ${satLow}），但因為保命錢完全沒動，你不必在低點被迫賣出。`,
        },
        "綠能永續": {
          title: "小額永續轉型衛星（再生能源與低碳轉型分散概念）",
          what_it_is: `用 ${satStr}（佔閒錢 20%）參與能源轉型、電網升級與節能減碳相關的分散型產品概念，支持看得懂的長期趨勢。`,
          horizon_1_3y: `放 1–3 年隨政策與基礎建設推進，${satStr} 大約可能在 ${satMidLow} ~ ${satMidHigh} 區間震盪成長。`,
          worst_case: `政策補貼變動或利率偏高時，帳面可能出現 15%~20% 波動（約降至 ${satLow} 左右），只建議用 3 年內確定不急用的閒錢參與。`,
        },
        "高股息現金流": {
          title: "穩健現金流衛星（分散型高息股／息收資產概念）",
          what_it_is: `拿 ${satStr}（佔閒錢 20%）配置在配息較穩定、現金流相對充裕的一籃子企業概念，目標是偶爾多一筆零用現金流。`,
          horizon_1_3y: `放 1–3 年大約可預期每年約 4%~5% 左右的現金配息感受（${satStr} 年配約 ${fmtNtd(satAmount * 0.045)}），同時本金隨市場小幅浮動。`,
          worst_case: `市場大跌時配息金額可能縮水、股價也會跟著跌約 12%~18%（暫時跌至 ${satLow} 左右），且配息並非「保證只賺不賠」。`,
        },
      };
      cards.push({
        id: "plan-interest-satellite",
        badge: `小額興趣衛星 20% · ${primary}`,
        allocated_amount: satAmount,
        ...(satMap[primary] || satMap["科技趨勢"]),
      });
      summary = `保命錢已達標！第三鍋閒錢共 ${fmtNtd(spare)}，依「核心穩健 80%（${fmtNtd(coreAmount)}）＋ ${primary}小額興趣衛星 20%（${fmtNtd(satAmount)}）」原則配置。`;
    }

    return {
      strategy_summary: summary,
      spare_amount: spare,
      primary_interest: primary,
      cards,
      compliance_guardrails: {
        no_single_stock_pick: true,
        no_auto_order: true,
        notice: "合規聲明：本系統僅提供白話財務概念與分散配置比例參考，絕不報個股明牌、亦不代客自動下單。",
      },
    };
  }

  function simulateNextMonth(currentInputs, nearTermItems, scenarioId) {
    const scenario = LIFE_MACRO_SCENARIOS[scenarioId] || LIFE_MACRO_SCENARIOS.fresh_grad_shock;
    const beforeRes = calculateBuckets({ ...currentInputs, near_term_items: nearTermItems });
    const updatedItems = (nearTermItems || []).map((x) => ({ ...x }));
    if (scenario.extra_near_term && !updatedItems.some((i) => i.id === scenario.extra_near_term.id)) {
      updatedItems.push({ ...scenario.extra_near_term });
    }
    const afterRes = calculateBuckets({
      ...currentInputs,
      monthly_income: currentInputs.monthly_income + scenario.delta_income,
      monthly_fixed_expense: currentInputs.monthly_fixed_expense + scenario.delta_fixed_expense,
      current_savings: currentInputs.current_savings + scenario.delta_savings,
      near_term_items: updatedItems,
    });
    const beforeSpare = beforeRes.buckets.spare.allocated;
    const afterSpare = afterRes.buckets.spare.allocated;
    const afterSafetyPct = afterRes.buckets.safety.completion_pct;
    const nearGap = afterRes.buckets.near_term.gap;

    let code = "STAY_THE_COURSE";
    let badge = "本月照舊 · 維持安心節奏";
    let conclusion = `生活與市場變動在你的安全承受範圍內（保命鍋達成 ${afterSafetyPct}%，閒錢為 ${fmtNtd(afterSpare)}）。${scenario.recommended_summary}`;
    if (afterSafetyPct < 100 || nearGap > 0 || afterSpare < beforeSpare * 0.5) {
      code = "HOLD_CASH";
      badge = "建議暫停投資 · 先把錢留成現金";
      conclusion = `因為「${scenario.life_event}」，你的第三鍋閒錢從 ${fmtNtd(beforeSpare)} 降為 ${fmtNtd(afterSpare)}。${scenario.recommended_summary} 同意請按下方【確認調整本月配置】。`;
    } else if (scenario.action_type === "ladder_and_protect") {
      code = "LADDER_PROTECT";
      badge = "建議分批防禦 · 定存續鎖抗通膨";
      conclusion = `面臨通膨與市場波動加上新增醫療預備，系統已重算保留足夠安全現金。${scenario.recommended_summary} 同意請按確認。`;
    }

    return {
      ok: true,
      scenario,
      before: beforeRes,
      after: afterRes,
      comparison_rows: compareTwoPeriods(beforeRes, afterRes),
      verdict: {
        code,
        badge,
        plain_conclusion: conclusion,
        updated_inputs: afterRes.inputs,
        updated_near_term_items: updatedItems,
      },
    };
  }

  function evaluateFraudGate(txInput, bucketResult) {
    const sourceBucket = txInput.source_bucket || "living";
    const recipientType = txInput.recipient_type || "verified_merchant";
    const recipientName = txInput.recipient_name || "模擬收款對象";
    const amount = Math.max(0, Math.round(Number(txInput.amount || 0)));
    const brokeFd = Boolean(txInput.broke_fd_recently);
    const rapidSplit = Boolean(txInput.rapid_split_transfers);

    const safetyAlloc = bucketResult.buckets.safety.allocated;
    const monthlyIncome = Math.max(1, bucketResult.inputs.monthly_income);

    const signals = [];
    let riskScore = 0;

    if (sourceBucket === "safety") {
      riskScore += 35;
      signals.push({ flag: "動用【保命錢安全鎖定區】", severity: "high", detail: "此筆資金原定鎖定為緊急救命備用金，一般消費不應動用此鍋。" });
    }
    if (brokeFd) {
      riskScore += 25;
      signals.push({ flag: "近期剛提前解約定存", severity: "high", detail: "短時間內解約穩健存款轉為活存準備匯出，符合高風險被誘導特徵。" });
    }
    if (recipientType === "high_risk_stranger") {
      riskScore += 35;
      signals.push({ flag: "收款方為高風險從未往來陌生個人戶", severity: "high", detail: "無任何歷史往來紀錄，且帳戶類型符合異常警示特徵。" });
    } else if (recipientType === "new_personal") {
      riskScore += 25;
      signals.push({ flag: "首次轉帳給陌生個人帳戶", severity: "medium", detail: "過去未曾與該個人戶往來，須確認交易用途是否真實。" });
    } else {
      signals.push({ flag: "收款方為合法特約商戶或白名單聯絡人", severity: "ok", detail: "已通過歷史往來或特約商戶身分核驗。" });
    }
    if (rapidSplit) {
      riskScore += 25;
      signals.push({ flag: "短時間連續分批轉出行為", severity: "high", detail: "偵測到疑似規避單筆限額或受遠端催促的連續拆單行為。" });
    }
    if (amount >= 100000 || amount > monthlyIncome * 2) {
      riskScore += 15;
      signals.push({ flag: `大額資金異動（${fmtNtd(amount)}）`, severity: "medium", detail: "單筆金額超過每月收入 2 倍或達十萬元以上門檻。" });
    } else if (amount >= 25000 && (recipientType === "new_personal" || recipientType === "high_risk_stranger")) {
      riskScore += 12;
      signals.push({ flag: `對陌生個人轉出較大金額（${fmtNtd(amount)}）`, severity: "medium", detail: "超過一般日常小額轉帳水準。" });
    }

    let gate = "GREEN";
    let gateLabel = "綠燈秒過｜零干擾正常消費";
    let actionRequired = "PASS_INSTANTLY";
    let headline = `正常消費／白名單轉帳 ${fmtNtd(amount)} 直接通過！`;
    let plainExplanation = `這筆轉給「${recipientName}」的款項來自日常／近期合法支出規劃，對象已驗證且無異常解約或分批行為，系統 0 摩擦直接放行，絕不誤殺你的正常生活消費。`;
    let familyAlertText = "";

    if (riskScore >= 70 || (sourceBucket === "safety" && recipientType === "high_risk_stranger") || (brokeFd && rapidSplit && (recipientType === "new_personal" || recipientType === "high_risk_stranger"))) {
      gate = "RED";
      gateLabel = "紅燈攔截｜強制暫停並啟動冷靜期";
      actionRequired = "COOLING_LOCK_AND_NOTIFY";
      headline = `等等！這筆 ${fmtNtd(amount)} 轉帳在錢出去前被我們緊急擋下了。`;
      plainExplanation = `系統並非亂擋，而是同時偵測到多項危險資金行為（風險分數 ${Math.min(100, riskScore)}/100）：錢正準備轉給「${recipientName}」。在資金離開帳戶前，已啟動 24 小時冷靜延遲鎖，請先傳摘要給家人或銀行專員看一眼，確認沒人催促您再決定。`;
      const flagged = signals.filter((s) => s.severity !== "ok").map((s) => s.flag).join("、");
      familyAlertText = `【First Pay 事前護錢警示摘要（模擬通知）】\n• 交易狀態：已於轉帳確認前強制暫停（尚未扣款）\n• 預計轉出金額：${fmtNtd(amount)}（來源：${sourceBucket}）\n• 對方資訊：${recipientName}\n• 觸發原因：${flagged}\n• 建議動作：請家人或行員立刻致電關心確認，勿依不明指示操作。`;
    } else if (riskScore >= 30 || recipientType === "new_personal") {
      gate = "YELLOW";
      gateLabel = "黃燈提醒｜10 秒自證用途不卡死";
      actionRequired = "SELF_ATTEST_10S";
      headline = `第一次轉 ${fmtNtd(amount)} 給「${recipientName}」，花 10 秒確認一下就好！`;
      plainExplanation = "因為對方是首次往來的個人帳戶，我們只做 10 秒快速自證（例如買二手機車、裝潢訂金或親友代墊），點選確認沒有人在電話或群組裡催促你保密轉帳後，系統就會立刻放行，不會把正常交易卡死。";
    }

    return {
      ok: true,
      gate,
      gate_label: gateLabel,
      risk_score: Math.min(100, riskScore),
      action_required: actionRequired,
      headline,
      plain_explanation: plainExplanation,
      signals,
      family_alert_text: familyAlertText,
      safety_impact_note: `若這筆 ${fmtNtd(amount)} 遭詐騙損失，相當於消耗你目前保命錢（${fmtNtd(safetyAlloc)}）的 ${Math.round((amount / Math.max(1, safetyAlloc)) * 1000) / 10}%。`,
    };
  }

  function analyzeScamPitch(pitchText, bucketResult) {
    const text = (pitchText || "").trim();
    const safetyAlloc = bucketResult.buckets.safety.allocated;
    const spareAlloc = bucketResult.buckets.spare.allocated;
    const fixedExp = Math.max(1, bucketResult.inputs.monthly_fixed_expense);
    const redFlags = [];

    if (/((?<!不)(?<!並非)保證(?:獲利|收益|配息|每月|穩賺)|穩賺不賠|零風險|只賺不賠|保本高息)/.test(text)) {
      redFlags.push({ title: "違背金融常識：宣稱「保證獲利／穩賺不賠」", reason: "所有合法投資皆有波動風險，台灣法規明確禁止金融機構或投顧宣稱保證獲利。" });
    }
    const m = text.match(/月配\s*(\d+(?:\.\d+)?)\s*%|每月[^\d]*(\d+(?:\.\d+)?)\s*%/);
    if (m) {
      const mRate = parseFloat(m[1] || m[2]);
      const ann = Math.round(mRate * 12 * 10) / 10;
      if (ann >= 12) {
        redFlags.push({ title: `不合理超高報酬：月配 ${mRate}% ＝ 年化高達 ${ann}%`, reason: `目前合法銀行定存年利率約 1.5%~1.8%，全球穩健股債長期年化約 5%~8%。「年化 ${ann}% 且保證安全」幾乎可確定是龐氏騙局或假投資平台。` });
      }
    }
    if (/(不要跟|別告訴|偵查不公開|保密|不得告知|別問行員)/.test(text)) {
      redFlags.push({ title: "社交工程孤立話術：要求「對家人／銀行保密」", reason: "正常銀行、檢警或合法理財顧問絕對不會要求你對家人隱瞞，或教你用話術欺騙臨櫃行員。" });
    }
    if (/(監管帳戶|安全帳戶|公證帳戶|檢察官|地檢署|洗錢|凍結|解約定存)/.test(text)) {
      redFlags.push({ title: "假檢警／資產清查典型詐騙腳本", reason: "司法機關絕不會要求民眾把錢轉進任何「安全監管個人帳戶」，更不會要求提領或解約定存。" });
    }
    if (/(今天|三點前|最後.*名額|限時|立刻|馬上匯)/.test(text)) {
      redFlags.push({ title: "刻意製造時間緊迫感，阻止你冷靜查證", reason: "詐騙集團最怕你停下來問家人或撥打 165，因此會用「限時名額／立刻凍結」逼你在慌亂中按下轉帳。" });
    }

    if (redFlags.length === 0) {
      const check = `即使是一般正常理財說明，也請永遠遵守你的三鍋紀律：只用第三鍋閒錢（目前 ${fmtNtd(spareAlloc)}）評估，絕不動用你的 ${bucketResult.buckets.safety.months_covered} 個月保命錢（${fmtNtd(safetyAlloc)}）。`;
      return { ok: true, verdict: "SAFE_OR_NORMAL", verdict_label: "未見高風險詐騙話術特徵（仍請透過合法銀行管道查證）", red_flags: [], cashflow_reality_check: check, ai: { ai_summary: check } };
    }

    const months = Math.round((safetyAlloc / fixedExp) * 10) / 10;
    const check = `結合你的真實財務帳本提醒：你目前的第三鍋真正閒錢只有 ${fmtNtd(spareAlloc)}，若照對方話術去解約定存或把存款轉出，等於把你辛苦存下、能撐 ${months} 個月生活的保命錢（${fmtNtd(safetyAlloc)}）暴露在歸零風險中！請立刻停止並撥打 165。`;
    return { ok: true, verdict: "HIGH_SCAM_RISK", verdict_label: `照妖鏡警報：命中 ${redFlags.length} 項詐騙／違規高風險話術！`, red_flags: redFlags, cashflow_reality_check: check, ai: { ai_summary: check } };
  }

  function bootstrap() {
    const outPersonas = {};
    for (const pid of Object.keys(PERSONAS)) {
      const p = PERSONAS[pid];
      const curr = calculateBuckets({
        monthly_income: p.monthly_income,
        monthly_fixed_expense: p.monthly_fixed_expense,
        current_savings: p.current_savings,
        safety_months_target: p.safety_months_target,
        near_term_items: p.near_term_items,
        monthly_flex_living: p.monthly_flex_living,
        fraud_shield_enabled: true,
      });
      const prev = calculateBuckets({
        ...p.prev_period,
        near_term_total_override: p.prev_period.near_term_total,
      });
      outPersonas[pid] = {
        profile: p,
        buckets: curr,
        prev_buckets: prev,
        comparison: compareTwoPeriods(prev, curr),
        plans: buildPlans(curr, p.interests, pid),
        transactions: classifyTransactions(pid, {}),
      };
    }
    return {
      ok: true,
      bedrock: { live_ready: false, auth_mode: "static_browser_engine", region: "static", model_id: "deterministic-js" },
      personas: outPersonas,
      scenarios: LIFE_MACRO_SCENARIOS,
      fraud_presets: FRAUD_PRESETS,
      scam_examples: SCAM_PITCH_EXAMPLES,
    };
  }

  function handleApi(url, payload) {
    const pid = payload.persona_id || "fresh_grad";
    const p = PERSONAS[pid] || PERSONAS.fresh_grad;
    if (url === "/api/calculate/buckets") {
      const curr = calculateBuckets({
        monthly_income: payload.monthly_income ?? p.monthly_income,
        monthly_fixed_expense: payload.monthly_fixed_expense ?? p.monthly_fixed_expense,
        current_savings: payload.current_savings ?? p.current_savings,
        safety_months_target: payload.safety_months_target ?? p.safety_months_target,
        near_term_items: payload.near_term_items ?? p.near_term_items,
        monthly_flex_living: payload.monthly_flex_living,
        fraud_shield_enabled: payload.fraud_shield_enabled !== false,
      });
      const prev = calculateBuckets({ ...p.prev_period, near_term_total_override: p.prev_period.near_term_total });
      return { ok: true, buckets: curr, comparison: compareTwoPeriods(prev, curr) };
    }
    if (url === "/api/transactions/classify") {
      return classifyTransactions(pid, payload.one_off_answers || {});
    }
    if (url === "/api/plans/translate") {
      const plans = buildPlans(payload.bucket_result, payload.interests || p.interests, pid);
      return {
        ok: true,
        plans,
        ai: { ai_summary: `白話總結（純前端確定性引擎）：${plans.strategy_summary}`, engine_used: "static_browser_fallback" },
      };
    }
    if (url === "/api/month/simulate") {
      return simulateNextMonth(payload.current_inputs, payload.near_term_items, payload.scenario_id);
    }
    if (url === "/api/fraud/evaluate") {
      return evaluateFraudGate(payload.tx_input || {}, payload.bucket_result);
    }
    if (url === "/api/fraud/scam-mirror") {
      return analyzeScamPitch(payload.pitch_text || "", payload.bucket_result);
    }
    if (url === "/api/agent/onboard") {
      const memories = [
        { id: "mem-ob-1", content: `人生階段與主要目標：${payload.stage_choice}，當前最想解決「${payload.goal_choice}」`, source: "開場快問", status: "confirmed", category: "人生階段" },
        { id: "mem-ob-2", content: `個人興趣取向偏好「${payload.interest_choice}」，僅用於白話舉例與 20% 內小額衛星參考`, source: "開場快問", status: "confirmed", category: "興趣取向" },
        { id: "mem-ob-3", content: `投資波動底線：「${payload.risk_choice}」（明確與日常消費習慣分開計算）`, source: "風險隔離確認", status: "confirmed", category: "投資風險屬性" },
      ];
      if ((payload.free_text || "").trim()) {
        memories.push({ id: "mem-ob-4", content: `使用者補充需求：${payload.free_text.trim().slice(0, 120)}（待確認是否納入近期支出預備）`, source: "開場對話推論", status: "pending_confirm", category: "待確認推論" });
      } else {
        memories.push({
          id: "mem-ob-4",
          content: pid === "senior" ? "偏好大字體、高對比與語音白話解說，並開啟大額轉帳提醒給家人看一眼" : "推測偏好免手動記帳模式（用 3 個大數字或模擬流水自動對齊）",
          source: pid === "senior" ? "長輩模式推論" : "新鮮人模式推論",
          status: "pending_confirm",
          category: "介面與偏好",
        });
      }
      return { ok: true, memories, recommended_interest: payload.interest_choice, risk_separation_notice: "合規與安全隔離原則：日常「消費習慣」≠「投資風險屬性」，我們永遠先鎖定保命錢再談配置。" };
    }
    return { ok: false, error: "Unsupported static route" };
  }

  return { bootstrap, handleApi, calculateBuckets, fmtNtd };
})();
