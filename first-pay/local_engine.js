/**
 * Deterministic Local JS Engine for First Pay V1.0
 * Provides full offline / static-hosting (e.g. GitHub Pages) support
 * with zero backend dependency, mirroring the Python finance & NLU engines.
 */

const STORAGE_KEY = "fp_local_state_v2";
const MAX_AMOUNT = 10_000_000;

export const WIDGET_CATALOG = {
  daily_budget: { title: "今日花費卡", description: "今日花費與極簡記帳" },
  income_schedule: { title: "入帳卡", description: "收入金額與日期" },
  expense_categories: { title: "消費分類卡", description: "自訂分類及支出" },
  cashflow_forecast: { title: "財務預報卡", description: "未來金流及資金缺口" },
  goal_progress: { title: "目標進度卡", description: "金額與完成比例" },
  travel_budget: { title: "旅行預算卡", description: "剩餘天數與每日額度" },
  piggy_bank: { title: "金庫卡", description: "累積預留的預算" },
  daily_summary: { title: "每日回顧卡", description: "當日收入、支出" },
  agent_insight: { title: "AI 回饋卡", description: "提醒、解釋及行動選項" },
  portfolio_summary: { title: "投資組合總覽", description: "分幣別持倉總值與未實現損益" },
  holdings_list: { title: "持有標的清單", description: "台股與美股持倉明細" },
  watchlist: { title: "關注標的清單", description: "追蹤中的台股與美股" },
  market_price_chart: { title: "市場價格趨勢", description: "近期價格走勢圖（Demo 行情）" },
  investment_brief: { title: "今日 AI 投資預報", description: "最多 3 則市場與持倉重點" },
  industry_discovery: { title: "從生活認識投資", description: "依生活興趣生成產業學習主題" },
  learning_progress: { title: "金融知識學習進度", description: "累積學習時間與六大主題紀錄" },
};

const DEFAULT_MODE_CONFIGS = {
  daily: {
    mode: "daily",
    widgets: ["daily_budget", "cashflow_forecast", "agent_insight"],
    categories: ["食", "衣", "住", "行"],
  },
  travel: {
    mode: "travel",
    widgets: ["travel_budget", "cashflow_forecast", "expense_categories", "daily_summary", "agent_insight"],
    categories: ["食", "衣", "住", "行"],
  },
  goal: {
    mode: "goal",
    widgets: ["goal_progress", "piggy_bank", "cashflow_forecast", "daily_budget", "agent_insight"],
    categories: ["食", "衣", "住", "行"],
  },
  investment: {
    mode: "investment",
    widgets: [
      "portfolio_summary",
      "investment_brief",
      "industry_discovery",
      "holdings_list",
      "watchlist",
      "market_price_chart",
      "learning_progress",
      "agent_insight",
    ],
    categories: ["食", "衣", "住", "行"],
  },
};

const MOCK_QUOTES = {
  "0050": { symbol: "0050", market: "TW", name: "元大台灣50 ETF", price: 196.5, change_pct: 1.24, currency: "TWD" },
  "2330": { symbol: "2330", market: "TW", name: "台積電", price: 1065.0, change_pct: 1.91, currency: "TWD" },
  "9910": { symbol: "9910", market: "TW", name: "豐泰企業", price: 148.0, change_pct: -0.67, currency: "TWD" },
  AAPL: { symbol: "AAPL", market: "US", name: "Apple Inc.", price: 229.4, change_pct: 0.85, currency: "USD" },
  NKE: { symbol: "NKE", market: "US", name: "NIKE, Inc.", price: 78.2, change_pct: 1.43, currency: "USD" },
  VOO: { symbol: "VOO", market: "US", name: "Vanguard S&P 500 ETF", price: 548.6, change_pct: 0.62, currency: "USD" },
};

const DEMO_NEWS_POOL = [
  {
    symbol: "2330",
    title: "先進製程產能利用率維持高檔，AI 晶片需求支撐晶圓代工營收",
    plain_summary: "AI 伺服器晶片持續熱賣，讓高階晶片代工訂單維持滿載，帶動半導體供應鏈穩定表現。",
    impact: "正向觀察",
  },
  {
    symbol: "0050",
    title: "台股大型權值股輪動，市值型 ETF 反映整體產業景氣",
    plain_summary: "持有市值型 ETF 等於一次分散投資台灣前 50 大公司，能降低單一股票波動的風險。",
    impact: "穩健分散",
  },
  {
    symbol: "AAPL",
    title: "消費性電子新品週期與服務營收占比提升",
    plain_summary: "除了賣手機與電腦，雲端與訂閱服務收入穩定成長，讓公司現金流較過去更平穩。",
    impact: "基本面觀察",
  },
  {
    symbol: "NKE",
    title: "運動品牌聚焦專業跑鞋與網球系列產品線調整",
    plain_summary: "運動用品產業受到賽事熱度與庫存調整影響，觀察新品銷售與毛利率變化是關鍵。",
    impact: "產業學習",
  },
];

const CN_DIGITS = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const TRAVEL_WORDS = ["旅行", "旅遊", "出國", "自由行", "出遊", "度假"];
const DESTINATIONS = ["日本", "東京", "大阪", "京都", "沖繩", "韓國", "首爾", "泰國", "新加坡", "歐洲", "美國"];
const TRAVEL_WIDGETS = ["travel_budget", "cashflow_forecast", "expense_categories", "daily_summary", "agent_insight"];
const TRAVEL_CATS = ["交通", "住宿", "餐飲", "購物", "其他"];
const SPORT_WORDS = ["比賽", "運動", "訓練", "飲食"];
const LAYOUT_WORDS = ["分開", "首頁", "儀表板", "預算", "分類"];

/**
 * Detect whether the app is running on a static host (e.g. GitHub Pages or file://).
 */
export function isStaticHost() {
  if (typeof window === "undefined") return false;
  const host = (window.location.hostname || "").toLowerCase();
  const proto = window.location.protocol || "";
  return host.endsWith("github.io") || host.includes("github.io") || proto === "file:";
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function deepMerge(target, patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && target[k] && typeof target[k] === "object" && !Array.isArray(target[k])) {
      deepMerge(target[k], v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDays(d, days) {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return next;
}

function parseIsoDate(str, fallbackDate) {
  if (!str) return fallbackDate;
  const part = String(str).slice(0, 10);
  const m = part.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return fallbackDate;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysBetween(a, b) {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

function nowIso() {
  const d = new Date();
  return `${formatDate(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function roundCurrency(amount) {
  return Math.round(Number(amount) || 0);
}

export function buildSeedState() {
  const today = new Date();
  const ts = (daysAgo, hhmm = "12:30:00") => `${formatDate(addDays(today, -daysAgo))}T${hhmm}`;
  return {
    version: "1.0",
    onboarding_completed: true,
    active_mode: "daily",
    data_source_policy: {
      default_source: "simulated",
      ai_memory_enabled: true,
      allow_proactive_suggestions: true,
    },
    profile: {
      nickname: "小安",
      life_stage: "student",
      finance_experience: "excel_simple",
      finance_needs: ["daily_budget", "goal_saving", "travel_control"],
      available_balance: 18500,
      expected_income: 12000,
      next_income_date: formatDate(addDays(today, 2)),
      budget_period: "monthly",
      budget_amount: 15000,
      category_preferences: ["食", "衣", "住", "行"],
      onboarding_answers: {
        life_priority: "把生活費管好，同時存錢準備比賽與旅行",
        money_habit: "習慣簡單記帳、看剩餘額度",
        top_question: "今天還能花多少、月底會不會不夠",
        reminder_preference: "早晚各一次溫和提醒",
      },
      reminder_preferences: {
        notification_enabled: true,
        reminder_frequency: "twice_daily",
        morning_reminder_time: "08:00",
        evening_reminder_time: "21:00",
        weekly_review_enabled: true,
        monthly_review_enabled: true,
        timezone: "Asia/Taipei",
      },
    },
    budgets: {
      daily_limit: 520,
      piggy_bank_balance: 3200,
      essential_expenses: [
        { id: "ess_rent", name: "宿舍／房租分攤", amount: 5500, date: formatDate(addDays(today, 4)), paid: false },
        { id: "ess_phone", name: "電信費", amount: 499, date: formatDate(addDays(today, 6)), paid: false },
      ],
      travel: {
        destination: "東京五日自由行",
        budget_amount: 35000,
        currency: "JPY",
        start_date: formatDate(today),
        end_date: formatDate(addDays(today, 4)),
      },
    },
    goals: [
      {
        id: "goal_tennis",
        goal_name: "購買網球拍",
        target_amount: 15000,
        current_amount: 12000,
        duration_months: 3,
        target_date: formatDate(addDays(today, 45)),
        currency: "TWD",
        status: "active",
        source: "simulated",
      },
    ],
    transactions: [
      { id: "tx_01", type: "expense", amount: 110, category: "食", note: "早餐蛋餅與豆漿", mode: "daily", timestamp: ts(6, "08:30:00"), source: "simulated" },
      { id: "tx_02", type: "expense", amount: 260, category: "食", note: "晚餐便當與水果", mode: "daily", timestamp: ts(5, "19:10:00"), source: "simulated" },
      { id: "tx_03", type: "expense", amount: 580, category: "衣", note: "運動短袖", mode: "daily", timestamp: ts(4, "16:20:00"), source: "simulated" },
      { id: "tx_04", type: "expense", amount: 180, category: "食", note: "能量飲與香蕉", mode: "daily", timestamp: ts(3, "14:00:00"), source: "simulated" },
      { id: "tx_05", type: "expense", amount: 145, category: "食", note: "雞胸肉沙拉", mode: "daily", timestamp: ts(2, "12:15:00"), source: "simulated" },
      { id: "tx_06", type: "expense", amount: 320, category: "其他", note: "網球拍握把布", mode: "daily", timestamp: ts(1, "17:40:00"), source: "simulated" },
      { id: "tx_07", type: "expense", amount: 120, category: "食", note: "午餐麵食", mode: "daily", timestamp: ts(0, "12:10:00"), source: "simulated" },
      { id: "tx_08", type: "expense", amount: 4200, category: "食", note: "築地海鮮丼", mode: "travel", timestamp: ts(0, "11:30:00"), source: "simulated" },
    ],
    agent_memory: {
      confirmed_preferences: [
        { id: "mem_1", key: "記帳習慣", value: "偏好 3 次點擊內完成極簡記帳", confirmed: true },
        { id: "mem_2", key: "近期生活重心", value: "準備網球校隊比賽，注重飲食與運動花費", confirmed: true },
        { id: "mem_3", key: "介面深度", value: "優先看今日可用預算與目標進度，不喜歡複雜圖表", confirmed: true },
      ],
      adaptation_history: [],
      chat_history: [
        {
          role: "assistant",
          content: "早安！今天預計還有預算可以安心安排。如果有新的花費或生活計畫變動，隨時跟我說。",
          timestamp: ts(0, "08:00:00"),
        },
      ],
    },
    dashboard: {
      mode_configs: deepClone(DEFAULT_MODE_CONFIGS),
      pending_proposal: null,
      previous_mode_configs: {},
      active_trial: null,
    },
    portfolio: {
      holdings: [
        { id: "holding_001", symbol: "0050", market: "TW", company_name: "元大台灣50 ETF", quantity: 100, average_cost: 180, currency: "TWD" },
        { id: "holding_002", symbol: "2330", market: "TW", company_name: "台積電", quantity: 10, average_cost: 900, currency: "TWD" },
        { id: "holding_003", symbol: "AAPL", market: "US", company_name: "Apple Inc.", quantity: 2, average_cost: 215, currency: "USD" },
      ],
      watchlist: ["NKE", "VOO", "9910"],
      selected_chart_symbol: "2330",
      followed_industries: ["Sportswear", "Semiconductors"],
      dismissed_industries: [],
    },
    rewards: {
      scheme: "garden",
      water_count: 3,
      target_count: 7,
      current_plant: "向日葵幼苗",
      unlocked_plants: ["薄荷小盆栽"],
      claimed_event_ids: ["seed_day_1", "seed_day_2", "seed_day_3"],
    },
    learning_records: [
      {
        topic_id: "know_1",
        topic_title: "什麼是「可用預算」與「必要支出隔離」？",
        category: "預算與儲蓄",
        duration_minutes: 5,
        completed: true,
        understanding_status: "understood",
        completed_at: ts(2, "21:15:00"),
      },
    ],
    knowledge_logs: [
      {
        id: "know_1",
        topic: "什麼是「可用預算」與「必要支出隔離」？",
        understanding: "high",
        completed_at: ts(2, "21:15:00"),
      },
    ],
  };
}

function readLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.profile && parsed.budgets) {
        return parsed;
      }
    }
  } catch (_e) {
    // ignore storage errors
  }
  const seed = buildSeedState();
  writeLocalState(seed);
  return seed;
}

function writeLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_e) {
    // ignore storage errors
  }
}

export function computeGoalMetrics(goal) {
  const today = new Date();
  const target = Math.max(0, Number(goal.target_amount || 0));
  const current = Math.max(0, Number(goal.current_amount || 0));
  const gap = Math.max(0, target - current);
  const progressPct = target > 0 ? Math.round(Math.min(100, (current / target) * 100) * 10) / 10 : 100;

  let monthsLeft = 3;
  let daysLeft = 90;
  if (goal.target_date) {
    const targetD = parseIsoDate(goal.target_date, addDays(today, 30));
    daysLeft = Math.max(1, daysBetween(today, targetD));
    monthsLeft = Math.max(1, daysLeft / 30);
  } else if (goal.duration_months) {
    monthsLeft = Math.max(1, Number(goal.duration_months));
    daysLeft = Math.round(monthsLeft * 30);
  }

  return {
    ...goal,
    target_amount: roundCurrency(target),
    current_amount: roundCurrency(current),
    remaining_gap: roundCurrency(gap),
    progress_pct: progressPct,
    monthly_required: gap > 0 ? roundCurrency(gap / monthsLeft) : 0,
    daily_required: gap > 0 ? roundCurrency(gap / Math.max(1, daysLeft)) : 0,
    days_left: daysLeft,
    is_completed: gap <= 0,
  };
}

function periodBounds(budgetPeriod, today, nextIncomeDate) {
  if (budgetPeriod === "weekly") {
    const weekday = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const daysUntilSunday = 6 - weekday;
    return [today, addDays(today, Math.max(1, daysUntilSunday))];
  }
  if (budgetPeriod === "payday" && nextIncomeDate && daysBetween(today, nextIncomeDate) > 0) {
    return [today, nextIncomeDate];
  }
  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return [today, endOfMonth];
}

const PERIOD_LABELS = { monthly: "本月", weekly: "本週", payday: "本期" };
const PERIOD_END_WORDS = { monthly: "月底", weekly: "週末", payday: "下次入帳日" };

// Mirrors the fallbacks in periodBounds so labels match the window actually used.
function effectivePeriodType(budgetPeriod, today, nextIncomeDate) {
  if (budgetPeriod === "weekly") return "weekly";
  if (budgetPeriod === "payday" && nextIncomeDate && daysBetween(today, nextIncomeDate) > 0) return "payday";
  return "monthly";
}

function categoryWindowStart(budgetPeriod, today, nextIncomeDate) {
  if (budgetPeriod === "weekly") return addDays(today, -((today.getDay() + 6) % 7));
  if (budgetPeriod === "payday" && nextIncomeDate && daysBetween(today, nextIncomeDate) > 0) {
    return addDays(nextIncomeDate, -30);
  }
  return new Date(today.getFullYear(), today.getMonth(), 1);
}

function computeTravelForecast(state, today) {
  const travel = state.budgets?.travel || {};
  const transactions = state.transactions || [];
  const totalBudget = Number(travel.budget_amount || 30000);
  const currency = travel.currency || "JPY";
  const startD = parseIsoDate(travel.start_date, today);
  let endD = parseIsoDate(travel.end_date, addDays(today, 4));
  if (daysBetween(startD, endD) < 0) endD = startD;

  const totalDays = Math.max(1, daysBetween(startD, endD) + 1);
  const effectiveStart = daysBetween(today, startD) > 0 ? startD : today;
  const remainingDays = daysBetween(today, endD) >= 0 ? Math.max(1, daysBetween(effectiveStart, endD) + 1) : 0;

  const startStr = formatDate(startD);
  const travelSpent = transactions
    .filter((tx) => tx.type === "expense" && tx.mode === "travel" && String(tx.timestamp || "").slice(0, 10) >= startStr)
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  const remainingBudget = totalBudget - travelSpent;
  const todayStr = formatDate(today);
  const todaySpent = transactions
    .filter((tx) => tx.type === "expense" && tx.mode === "travel" && String(tx.timestamp || "").startsWith(todayStr))
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  // travelSpent already includes today's spend; add it back so today_remaining is not double-counted
  const dailyAllowance = roundCurrency(Math.max(0, remainingBudget + todaySpent) / Math.max(1, remainingDays));

  let weather = "sunny";
  let label = "晴天｜旅費充裕";
  let summary = `剩下的 ${remainingDays} 天，每天還有 ${currency} ${dailyAllowance.toLocaleString()} 可以使用。`;
  if (remainingBudget < 0) {
    weather = "rainy";
    label = "雨天｜旅費超支";
    summary = "目前旅費已超過設定上限，建議調整後續行程花費。";
  } else if (remainingDays > 0 && travelSpent > totalBudget * 0.8 && remainingDays > totalDays * 0.4) {
    weather = "cloudy";
    label = "多雲｜留意花費";
    summary = "旅費消耗速度比預期快一些，可以稍微控制每日額度。";
  }

  return {
    mode: "travel",
    period_type: "travel",
    period_label: "",
    avg_daily_spendable: remainingBudget > 0 && remainingDays > 0 ? roundCurrency(remainingBudget / remainingDays) : 0,
    currency,
    destination: travel.destination || "日本旅行",
    period_start: startStr,
    period_end: formatDate(endD),
    total_days: totalDays,
    remaining_days: remainingDays,
    formula: {
      A_available_balance: roundCurrency(totalBudget),
      I_confirmed_income: 0,
      E_unpaid_essentials: roundCurrency(travelSpent),
      G_goal_reserve: 0,
      B_free_budget: roundCurrency(remainingBudget),
    },
    travel_budget_total: roundCurrency(totalBudget),
    travel_spent: roundCurrency(travelSpent),
    daily_available_budget: dailyAllowance,
    today_spent: roundCurrency(todaySpent),
    today_remaining_budget: roundCurrency(dailyAllowance - todaySpent),
    weather,
    weather_label: label,
    weather_summary: summary,
    missing_fields: [],
    proactive_tips: [
      {
        trigger: "travel_daily",
        message: `${travel.destination || "旅行"}模式進行中：剩餘 ${remainingDays} 天，今日旅費額度為 ${currency} ${dailyAllowance.toLocaleString()}。`,
      },
    ],
  };
}

export function computeForecast(state, modeOverride = null, todayOverride = null) {
  const today = todayOverride ? parseIsoDate(todayOverride, new Date()) : new Date();
  const profile = state.profile || {};
  const budgets = state.budgets || {};
  const transactions = state.transactions || [];
  const goals = state.goals || [];
  const activeMode = modeOverride || state.active_mode || "daily";

  if (activeMode === "travel") {
    return computeTravelForecast(state, today);
  }

  const missingFields = [];
  if (profile.available_balance === null || profile.available_balance === undefined) missingFields.push("可動用資金");
  if (!profile.next_income_date && profile.expected_income) missingFields.push("下次入帳日");

  const A = Number(profile.available_balance || 0);
  const nextIncomeDate = profile.next_income_date ? parseIsoDate(profile.next_income_date, null) : null;
  const [startDate, endDate] = periodBounds(profile.budget_period || "monthly", today, nextIncomeDate);
  const remainingDays = Math.max(1, daysBetween(today, endDate) + 1);
  const periodType = effectivePeriodType(profile.budget_period || "monthly", today, nextIncomeDate);
  const periodLabel = PERIOD_LABELS[periodType];

  const scheduledIncomes = [];
  let I = 0;
  if (profile.expected_income && nextIncomeDate && daysBetween(today, nextIncomeDate) >= 0 && daysBetween(nextIncomeDate, endDate) >= 0) {
    I = Number(profile.expected_income);
    scheduledIncomes.push({ date: formatDate(nextIncomeDate), amount: I, label: "預計入帳" });
  }

  const essentialItems = budgets.essential_expenses || [];
  const unpaidEssentials = essentialItems.filter((item) => {
    if (item.paid) return false;
    const itemDate = parseIsoDate(item.date, today);
    return daysBetween(startDate, itemDate) >= 0 && daysBetween(itemDate, endDate) >= 0;
  });
  const E = unpaidEssentials.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const activeGoals = goals.filter((g) => (g.status || "active") === "active").map(computeGoalMetrics);
  const G = activeGoals.reduce((sum, g) => sum + Number(g.monthly_required || 0), 0);
  const piggyBankBalance = Number(budgets.piggy_bank_balance || 0);

  const B = A + I - E - G;

  const todayStr = formatDate(today);
  const todaySpent = transactions
    .filter((tx) => tx.type === "expense" && tx.mode !== "travel" && String(tx.timestamp || "").startsWith(todayStr))
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  // A is already reduced by today's logged expenses, so add them back before splitting
  // the budget across days; otherwise today's spend is subtracted twice from todayRemaining.
  const bTodayBase = B + todaySpent;
  const dailyAvailable = bTodayBase > 0 ? roundCurrency(bTodayBase / remainingDays) : 0;
  const todayRemaining = roundCurrency(dailyAvailable - todaySpent);

  const sevenDaysAgo = formatDate(addDays(today, -6));
  const recentExpenses = transactions
    .filter((tx) => tx.type === "expense" && tx.mode !== "travel" && String(tx.timestamp || "").slice(0, 10) >= sevenDaysAgo)
    .map((tx) => Number(tx.amount || 0));
  const recentDailyAvg = recentExpenses.length ? recentExpenses.reduce((a, b) => a + b, 0) / 7 : 0;

  // Cashflow sequence check
  let running = A;
  let minBalance = A;
  let minBalanceDate = todayStr;
  let firstShortfallDate = null;
  const timeline = [];
  const incMap = {};
  for (const inc of scheduledIncomes) incMap[inc.date] = (incMap[inc.date] || 0) + Number(inc.amount || 0);
  const essMap = {};
  for (const ess of unpaidEssentials) {
    const dStr = ess.date || todayStr;
    essMap[dStr] = (essMap[dStr] || 0) + Number(ess.amount || 0);
  }
  for (let i = 0; i < remainingDays; i++) {
    const curStr = formatDate(addDays(today, i));
    running += (incMap[curStr] || 0) - (essMap[curStr] || 0) - recentDailyAvg;
    if (running < minBalance) {
      minBalance = running;
      minBalanceDate = curStr;
    }
    if (running < 0 && !firstShortfallDate) firstShortfallDate = curStr;
    timeline.push({ date: curStr, projected_balance: roundCurrency(running) });
  }
  const hasMidPeriodGap = Boolean(firstShortfallDate);

  // Live average per remaining day (includes today). Unlike daily_available_budget, this drops
  // as soon as an expense is logged, because B already reflects today's spending.
  const avgDailySpendable = B > 0 ? roundCurrency(B / remainingDays) : 0;

  let weather = "sunny";
  let weatherLabel = `${periodLabel}晴天｜資金寬裕`;
  let weatherSummary = `照目前步調，撐到${PERIOD_END_WORDS[periodType]}沒問題，可以安心花。`;
  if (missingFields.length) {
    weather = "cloudy";
    weatherLabel = "資料待補充";
    weatherSummary = `還缺少「${missingFields.join("、")}」，補齊後預報會更精準。`;
  } else if (B < 0 || hasMidPeriodGap) {
    weather = "rainy";
    weatherLabel = `${periodLabel}雨天｜資金吃緊`;
    weatherSummary = "近期必要支出或目標預留較多，建議先放慢非必要消費步調。";
  } else if (dailyAvailable > 0 && recentDailyAvg > dailyAvailable * 1.15) {
    weather = "cloudy";
    weatherLabel = `${periodLabel}多雲｜留意花費`;
    weatherSummary = "最近 7 天平均花費略高於每日可花額度，稍微節制就能回到晴天。";
  }

  const categoryTotals = {};
  const catStart = formatDate(categoryWindowStart(profile.budget_period || "monthly", today, nextIncomeDate));
  const catEnd = formatDate(endDate);
  for (const tx of transactions) {
    const txDay = String(tx.timestamp || "").slice(0, 10);
    if (tx.type === "expense" && tx.mode !== "travel" && txDay >= catStart && txDay <= catEnd) {
      const cat = tx.category || "其他";
      categoryTotals[cat] = (categoryTotals[cat] || 0) + roundCurrency(tx.amount || 0);
    }
  }

  const proactiveTips = [];
  if (todayRemaining >= 0) {
    proactiveTips.push({ trigger: "daily_budget", message: `今日剩餘可用預算 NT$ ${todayRemaining.toLocaleString()}，可以從容安排三餐與日常花費。` });
  } else {
    proactiveTips.push({ trigger: "daily_over", message: `今日花費已超出建議額度 NT$ ${Math.abs(todayRemaining).toLocaleString()}，明天再把步調放慢一點就好。` });
  }
  if (activeGoals.length) {
    const g = activeGoals[0];
    proactiveTips.push({ trigger: "goal", message: `「${g.goal_name}」目前進度 ${g.progress_pct}%，距離目標還差 NT$ ${g.remaining_gap.toLocaleString()}。` });
  }

  return {
    mode: activeMode,
    currency: "TWD",
    period_type: periodType,
    period_label: periodLabel,
    period_start: formatDate(startDate),
    period_end: formatDate(endDate),
    remaining_days: remainingDays,
    avg_daily_spendable: avgDailySpendable,
    formula: {
      A_available_balance: roundCurrency(A),
      I_confirmed_income: roundCurrency(I),
      E_unpaid_essentials: roundCurrency(E),
      G_goal_reserve: roundCurrency(G),
      B_free_budget: roundCurrency(B),
    },
    daily_available_budget: dailyAvailable,
    today_spent: roundCurrency(todaySpent),
    today_remaining_budget: todayRemaining,
    recent_daily_avg_spend: roundCurrency(recentDailyAvg),
    piggy_bank_balance: roundCurrency(piggyBankBalance),
    next_income_date: profile.next_income_date,
    expected_income: roundCurrency(profile.expected_income || 0),
    weather,
    weather_label: weatherLabel,
    weather_summary: weatherSummary,
    missing_fields: missingFields,
    cashflow_check: {
      has_mid_period_gap: hasMidPeriodGap,
      first_shortfall_date: firstShortfallDate,
      min_projected_balance: roundCurrency(minBalance),
      min_balance_date: minBalanceDate,
      timeline: timeline.slice(0, 14),
    },
    goals: activeGoals,
    category_totals: categoryTotals,
    proactive_tips: proactiveTips,
  };
}

export function computeReviews(state) {
  const today = new Date();
  const transactions = (state.transactions || []).filter((t) => t.mode !== "travel");
  const goals = state.goals || [];
  const forecast = computeForecast(state, "daily");
  const todayStr = formatDate(today);
  const weekStart = formatDate(addDays(today, -6));
  const monthPrefix = todayStr.slice(0, 7);

  const summarize = (txList) => {
    let income = 0;
    let expense = 0;
    const byCat = {};
    for (const t of txList) {
      const amt = Number(t.amount || 0);
      if (t.type === "income") income += amt;
      else if (t.type === "expense") {
        expense += amt;
        const cat = t.category || "其他";
        byCat[cat] = (byCat[cat] || 0) + roundCurrency(amt);
      }
    }
    let topCat = null;
    let maxVal = -1;
    for (const [k, v] of Object.entries(byCat)) {
      if (v > maxVal) {
        maxVal = v;
        topCat = k;
      }
    }
    return {
      total_income: roundCurrency(income),
      total_expense: roundCurrency(expense),
      net: roundCurrency(income - expense),
      count: txList.length,
      by_category: byCat,
      top_category: topCat,
    };
  };

  const dailySummary = summarize(transactions.filter((t) => String(t.timestamp || "").startsWith(todayStr)));
  dailySummary.today_remaining_budget = forecast.today_remaining_budget;
  dailySummary.daily_available_budget = forecast.daily_available_budget;

  const weeklySummary = summarize(transactions.filter((t) => String(t.timestamp || "").slice(0, 10) >= weekStart));
  const monthlySummary = summarize(transactions.filter((t) => String(t.timestamp || "").startsWith(monthPrefix)));
  monthlySummary.goals = goals.map(computeGoalMetrics);
  monthlySummary.piggy_bank_balance = forecast.piggy_bank_balance;

  return { date: todayStr, daily: dailySummary, weekly: weeklySummary, monthly: monthlySummary };
}

function getQuote(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  return MOCK_QUOTES[sym] || {
    symbol: sym || "2330",
    market: /^\d+$/.test(sym) ? "TW" : "US",
    name: sym || "台積電",
    price: 100.0,
    change_pct: 0.45,
    currency: /^\d+$/.test(sym) ? "TWD" : "USD",
  };
}

function getHistory(symbol) {
  const q = getQuote(symbol);
  const base = q.price;
  const prices = [0.95, 0.965, 0.97, 0.985, 0.98, 0.992, 1.0].map((r) => Math.round(base * r * 100) / 100);
  return {
    symbol: q.symbol,
    name: q.name,
    currency: q.currency,
    labels: ["D-6", "D-5", "D-4", "D-3", "D-2", "D-1", "今日"],
    prices,
  };
}

function computePortfolioSummary(portfolio) {
  const holdings = portfolio?.holdings || [];
  const watchlist = portfolio?.watchlist || [];
  const totalsByCurrency = { TWD: 0, USD: 0 };
  const pnlByCurrency = { TWD: 0, USD: 0 };

  const enrichedHoldings = holdings.map((h) => {
    const q = getQuote(h.symbol);
    const qty = Number(h.quantity || 0);
    const cost = Number(h.average_cost || 0);
    const cur = h.currency || q.currency || "TWD";
    const value = Math.round(q.price * qty * 100) / 100;
    const pnl = Math.round((q.price - cost) * qty * 100) / 100;
    const pnlPct = cost > 0 ? Math.round(((q.price - cost) / cost) * 10000) / 100 : 0;
    totalsByCurrency[cur] = (totalsByCurrency[cur] || 0) + value;
    pnlByCurrency[cur] = (pnlByCurrency[cur] || 0) + pnl;
    return { ...h, current_price: q.price, market_value: value, unrealized_pnl: pnl, pnl_pct: pnlPct, change_pct: q.change_pct };
  });

  const enrichedWatchlist = watchlist.map((sym) => getQuote(sym));
  return {
    holdings: enrichedHoldings,
    watchlist: enrichedWatchlist,
    totals_by_currency: totalsByCurrency,
    pnl_by_currency: pnlByCurrency,
  };
}

function buildInvestmentBrief(state) {
  const holdings = state.portfolio?.holdings || [];
  const syms = new Set(holdings.map((h) => h.symbol));
  const items = DEMO_NEWS_POOL.filter((n) => syms.has(n.symbol)).slice(0, 3);
  if (!items.length) items.push(...DEMO_NEWS_POOL.slice(0, 2));
  return {
    items,
    summary_plain: "今日投資重點已用白話整理完成，幫助你了解持倉背後的產業變化，不做任何買賣推薦。",
  };
}

function generateInvestmentDiscovery(state) {
  const followed = state.portfolio?.followed_industries || [];
  const dismissed = new Set(state.portfolio?.dismissed_industries || []);
  const catalog = [
    { industry: "Sportswear", title: "運動用品與賽事經濟", reason: "你在生活中常買運動裝備，可觀察品牌庫存與新品週期。", sample_symbols: ["NKE", "9910"] },
    { industry: "Semiconductors", title: "半導體與 AI 算力供應鏈", reason: "台灣科技產業核心，適合認識晶圓代工與 ETF 分散概念。", sample_symbols: ["2330", "0050"] },
    { industry: "ConsumerTech", title: "消費性電子與訂閱生態系", reason: "從日常使用的手機與服務，理解軟硬體整合的護城河。", sample_symbols: ["AAPL", "VOO"] },
  ];
  return {
    topics: catalog.filter((t) => !dismissed.has(t.industry)).map((t) => ({ ...t, followed: followed.includes(t.industry) })),
  };
}

function aiUnlockStatus(state) {
  const criteria = {
    has_confirmed_goal: (state.goals || []).length > 0,
    has_transactions: (state.transactions || []).length >= 3,
    has_display_prefs: (state.profile?.category_preferences || []).length > 0,
    has_interaction: (state.agent_memory?.chat_history || []).length > 0,
  };
  const score = Object.values(criteria).filter(Boolean).length;
  return { unlocked: score >= 3, score, total: 4, criteria };
}

export function buildFullSnapshot(state, modeOverride = null) {
  let mode = modeOverride || state.active_mode || "daily";
  if (!["daily", "travel", "goal", "investment"].includes(mode)) mode = "daily";
  const chartSym = state.portfolio?.selected_chart_symbol || "2330";
  return {
    ...deepClone(state),
    goals: (state.goals || []).map(computeGoalMetrics),
    forecast: computeForecast(state, mode),
    reviews: computeReviews(state),
    portfolio_summary: computePortfolioSummary(state.portfolio || {}),
    market_history: getHistory(chartSym),
    investment_brief: buildInvestmentBrief(state),
    investment_discovery: generateInvestmentDiscovery(state),
    widget_catalog: WIDGET_CATALOG,
    ai_unlock: aiUnlockStatus(state),
  };
}

/* ---------------- Deterministic NLU Engine (mirrors bedrock_client.py) ---------------- */

function parseChineseNumber(text) {
  const m = String(text || "").match(/([\d,]+(?:\.\d+)?)\s*(萬|千)?/);
  if (!m) return null;
  const val = parseFloat(m[1].replace(/,/g, ""));
  if (Number.isNaN(val)) return null;
  if (m[2] === "萬") return Math.round(val * 10000);
  if (m[2] === "千") return Math.round(val * 1000);
  return Math.round(val);
}

function cnInt(raw) {
  const s = String(raw || "").trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (CN_DIGITS[s]) return CN_DIGITS[s];
  if (s.startsWith("十") && s.length === 2 && CN_DIGITS[s[1]]) return 10 + CN_DIGITS[s[1]];
  if (s.length === 2 && s[1] === "十" && CN_DIGITS[s[0]]) return CN_DIGITS[s[0]] * 10;
  return null;
}

function extractDurationMonths(text) {
  const mMonth = String(text).match(/([一二兩三四五六七八九十\d]+)\s*個?月/);
  if (mMonth) {
    const n = cnInt(mMonth[1]);
    if (n) return Math.max(1, Math.min(n, 60));
  }
  const mYear = String(text).match(/([一二兩三四五六七八九十\d]+)\s*年/);
  if (mYear) {
    const n = cnInt(mYear[1]);
    if (n) return Math.max(1, Math.min(n * 12, 60));
  }
  return 3;
}

function goalFromMessage(msg) {
  if (!(/(存|買|目標|計畫|準備)/.test(msg) && /(\d|萬|千)/.test(msg))) return null;
  let saved = 0;
  const mSaved = msg.match(/(?:已經存了|已存|目前存了|存了|已有)\s*([\d,.]+\s*[萬千]?)/);
  if (mSaved) saved = parseChineseNumber(mSaved[1]) || 0;

  const allNums = [];
  const re = /[\d,]+(?:\.\d+)?\s*[萬千]?/g;
  let match;
  while ((match = re.exec(msg)) !== null) {
    const n = parseChineseNumber(match[0]);
    if (n !== null && n >= 100) allNums.push(n);
  }
  const target = allNums.length ? Math.max(...allNums) : 10000;
  let goalName = "生活目標";
  const mName = msg.match(/(?:買|購買|存錢買|存|完成)\s*(?:一支|一台|一個|一雙|一趟)?\s*[\d,.萬千元]*的?\s*([^\s，,。！!]+)/);
  if (mName) {
    const candidate = mName[1].replace(/[\d,.萬千元]+/g, "").trim();
    if (candidate) goalName = msg.includes("買") ? `購買${candidate}` : candidate;
  }
  return computeGoalMetrics({
    goal_name: goalName,
    target_amount: target,
    current_amount: saved,
    duration_months: extractDurationMonths(msg),
    currency: "TWD",
    status: "pending_confirmation",
  });
}

function isCompound(msg) {
  return SPORT_WORDS.some((k) => msg.includes(k)) && LAYOUT_WORDS.some((k) => msg.includes(k)) && goalFromMessage(msg) !== null;
}

function isTravelMessage(msg) {
  if (TRAVEL_WORDS.some((k) => msg.includes(k))) return true;
  return DESTINATIONS.some((d) => msg.includes(d)) && /[一二兩三四五六七八九十\d]+\s*(?:天|日)/.test(msg);
}

function fallbackTravel(msg, state) {
  if (!isTravelMessage(msg)) return null;
  const mDays = msg.match(/([一二兩三四五六七八九十\d]+)\s*(?:天|日)/);
  const parsedDays = mDays ? cnInt(mDays[1]) : null;
  const days = Math.max(1, Math.min(parsedDays || 5, 60));
  const dest = DESTINATIONS.find((d) => msg.includes(d)) || "";
  const travel = { destination: `${dest}${days}天旅行`, days };
  const mBudget = msg.match(/預算\s*([\d,.]+\s*[萬千]?)/);
  const budget = mBudget ? parseChineseNumber(mBudget[1]) : null;
  if (budget && budget >= 1 && budget <= MAX_AMOUNT) travel.budget_amount = budget;
  if (/(日圓|日幣|円|JPY)/i.test(msg)) travel.currency = "JPY";
  else if ("budget_amount" in travel) travel.currency = "TWD";

  const cfg = state.dashboard?.mode_configs?.travel || {};
  const reason = `你提到要去${dest}旅行 ${days} 天，已為你換上旅行預算與每日額度卡片`;
  return {
    intent: "dashboard_proposal",
    reply: `好的！我幫你切換成旅行模式，行程 ${days} 天。每天可以花多少，會由程式依剩餘旅費精準算出。確認後馬上套用，不喜歡隨時可以復原。`,
    proposal: {
      active_mode: "travel",
      widgets: [...TRAVEL_WIDGETS],
      categories: cfg.categories ? [...cfg.categories] : [...TRAVEL_CATS],
      adaptation_reason: reason,
      reason,
      trial_days: 3,
      requires_confirmation: true,
      travel,
    },
    memory_patch: { key: "旅行計畫", value: `${dest}旅行 ${days} 天` },
    provider: "deterministic_local_js",
  };
}

export function processAgentChat(message, state) {
  const msg = String(message || "").trim();

  const travelRes = fallbackTravel(msg, state);
  if (travelRes) return travelRes;

  const goalComputed = goalFromMessage(msg);
  if (goalComputed && !isCompound(msg)) {
    return {
      intent: "goal_draft",
      reply:
        `我幫你整理好了「${goalComputed.goal_name}」目標草稿：\n` +
        `目標金額 NT$ ${goalComputed.target_amount.toLocaleString()}、已準備 NT$ ${goalComputed.current_amount.toLocaleString()}，` +
        `還需要 NT$ ${goalComputed.remaining_gap.toLocaleString()}（約每月 NT$ ${goalComputed.monthly_required.toLocaleString()}）。\n` +
        "確認沒問題的話，點一下就可以加入你的目標與財務預報！",
      goal_draft: goalComputed,
      provider: "deterministic_local_js",
    };
  }

  if (/(比賽|運動|飲食|分開|首頁|儀表板|分類|調整|訓練|畢業|投資|學理財)/.test(msg)) {
    if (/(投資|股票|ETF|學理財|產業)/i.test(msg)) {
      const reason = "使用者開始探索投資與產業知識，已為你組合投資追蹤與學習卡片";
      return {
        intent: "dashboard_proposal",
        reply: "好的！我幫你把 AI 投資模式整理成最適合入門的組合（投資預報、產業探索與學習進度），確認後即可試用 3 天，隨時都能復原。",
        proposal: {
          active_mode: "investment",
          widgets: ["portfolio_summary", "investment_brief", "industry_discovery", "learning_progress", "agent_insight"],
          categories: state.profile?.category_preferences || ["食", "衣", "住", "行"],
          adaptation_reason: reason,
          reason,
          trial_days: 3,
          requires_confirmation: true,
        },
        memory_patch: { key: "學習與投資偏好", value: reason },
        provider: "deterministic_local_js",
      };
    }
    if (msg.includes("畢業") || msg.includes("薪資")) {
      const reason = "偵測到準備畢業與生活階段轉換，將儀表板調整為薪資與未來規劃重心";
      return {
        intent: "dashboard_proposal",
        reply: "恭喜即將邁入新階段！我幫你把原本的訓練預算收斂，換上入帳排程與未來生活目標卡片，確認後先試用 3 天看看。",
        proposal: {
          active_mode: state.active_mode || "daily",
          widgets: ["daily_budget", "income_schedule", "goal_progress", "cashflow_forecast", "agent_insight"],
          categories: ["房租與生活", "飲食", "儲蓄規劃", "其他"],
          adaptation_reason: reason,
          reason,
          trial_days: 3,
          requires_confirmation: true,
        },
        memory_patch: { key: "人生階段轉換", value: "準備畢業與後續生活薪資規劃" },
        provider: "deterministic_local_js",
      };
    }

    const isSport = msg.includes("運動") || msg.includes("比賽") || msg.includes("訓練");
    const newCats = isSport ? ["飲食與營養", "運動與訓練", "其他生活"] : ["吃的", "生活必需", "其他"];
    const reason = isSport ? "使用者目前以準備比賽為生活重心，希望將飲食與運動預算分開檢視" : "依近期對話調整首頁分類與重點卡片";
    const result = {
      intent: "dashboard_proposal",
      reply: `了解！那我幫你把「${newCats[0]}」與「${newCats[1]}」預算放在首頁，每日可用預算也會保留。我們先試用 3 天看看，不習慣隨時可以復原。`,
      proposal: {
        active_mode: state.active_mode || "daily",
        widgets: ["daily_budget", "expense_categories", "goal_progress", "agent_insight"],
        categories: newCats,
        adaptation_reason: reason,
        reason,
        trial_days: 3,
        requires_confirmation: true,
      },
      memory_patch: { key: "生活與分類偏好", value: reason },
      provider: "deterministic_local_js",
    };
    if (goalComputed) {
      result.goal_draft = goalComputed;
      result.reply += `\n另外也算好了「${goalComputed.goal_name}」目標草稿：還需要 NT$ ${goalComputed.remaining_gap.toLocaleString()}（約每月 NT$ ${goalComputed.monthly_required.toLocaleString()}），確認後才會加入。`;
    }
    return result;
  }

  const amount = parseChineseNumber(msg);
  if (amount && amount > 0 && msg.length <= 24) {
    let cat = "食";
    if (/(衣|鞋|帽|穿|褲|襯衫|外套|襪)/.test(msg)) cat = "衣";
    else if (/(住|房租|水電|電費|瓦斯|管理費|網路|家具)/.test(msg)) cat = "住";
    else if (/(行|車|捷運|高鐵|台鐵|火車|公車|計程車|油錢|停車|車資|悠遊卡|TPASS|交通)/.test(msg)) cat = "行";
    else if (/(網球|運動|健身)/.test(msg)) {
      const prefs = state.profile?.category_preferences || ["食", "衣", "住", "行"];
      cat = prefs[prefs.length - 1] || "行";
    }
    const note = msg.replace(/[\d,.萬千元塊]+/g, "").trim() || cat;
    return {
      intent: "expense_draft",
      reply: `幫你記好草稿了：${note}（${cat}）NT$ ${amount.toLocaleString()}，確認後就會立即更新本月生活費與收支紀錄。`,
      expense_draft: { type: "expense", amount, category: cat, note },
      provider: "deterministic_local_js",
    };
  }

  return {
    intent: "chat",
    reply:
      "我在這裡！你可以直接對我說：\n" +
      "• 「手搖 50」或「午餐 120 元」→ 幫你快速記帳\n" +
      "• 「買 15000 網球拍」→ 建立生活目標\n" +
      "• 「日本旅行七天」→ 切換旅行模式與每日旅費估算",
    provider: "deterministic_local_js",
  };
}

function applyProposalToState(state, proposal) {
  let targetMode = proposal.active_mode || proposal.mode || state.active_mode || "daily";
  if (!["daily", "travel", "goal", "investment"].includes(targetMode)) targetMode = state.active_mode || "daily";
  const currentCfg = deepClone(state.dashboard.mode_configs[targetMode] || {});
  state.dashboard.previous_mode_configs = state.dashboard.previous_mode_configs || {};
  state.dashboard.previous_mode_configs[targetMode] = currentCfg;
  const reason = proposal.adaptation_reason || proposal.reason || "使用者確認套用";
  const newConfig = {
    mode: targetMode,
    widgets: proposal.widgets || currentCfg.widgets || [],
    categories: proposal.categories || currentCfg.categories || [],
    reason,
    trial_days: Number(proposal.trial_days || 3),
  };
  state.dashboard.mode_configs[targetMode] = newConfig;
  state.dashboard.pending_proposal = null;

  if (proposal.travel && typeof proposal.travel === "object") {
    const days = Number(proposal.travel.days || 0);
    if (days >= 1 && days <= 60) {
      const trip = (state.budgets.travel = state.budgets.travel || {});
      state.dashboard.previous_travel = deepClone(trip);
      const start = new Date();
      trip.start_date = formatDate(start);
      trip.end_date = formatDate(addDays(start, days - 1));
      trip.destination = String(proposal.travel.destination || trip.destination || "旅行").slice(0, 20);
      if (Number(proposal.travel.budget_amount) > 0) trip.budget_amount = Math.round(Number(proposal.travel.budget_amount));
      if (["JPY", "TWD", "USD"].includes(proposal.travel.currency)) trip.currency = proposal.travel.currency;
    }
  }

  state.dashboard.active_trial = {
    mode: targetMode,
    started_at: nowIso(),
    trial_days: newConfig.trial_days,
    reason,
  };
  if (newConfig.categories?.length) state.profile.category_preferences = [...newConfig.categories];
  state.active_mode = targetMode;
  state.agent_memory.adaptation_history.push({
    action: "apply",
    mode: targetMode,
    reason,
    widgets: newConfig.widgets,
    timestamp: nowIso(),
  });
  return newConfig;
}

/* ---------------- Local API Router ---------------- */

export async function localApi(path, method = "GET", body = null) {
  const cleanPath = String(path || "").split("?")[0];
  const state = readLocalState();
  const payload = body || {};

  if (method === "GET") {
    if (cleanPath === "/state") return buildFullSnapshot(state);
    return buildFullSnapshot(state);
  }

  if (method === "POST") {
    if (cleanPath === "/mode") {
      const mode = payload.mode || "daily";
      if (["daily", "travel", "goal", "investment"].includes(mode)) state.active_mode = mode;
      writeLocalState(state);
      return buildFullSnapshot(state);
    }

    if (cleanPath === "/transactions") {
      const amount = Math.round(Number(payload.amount || 0));
      if (amount <= 0) return { _failed: true, error: "Amount must be positive", snapshot: buildFullSnapshot(state) };
      const txType = payload.type === "income" ? "income" : "expense";
      const mode = payload.mode || state.active_mode || "daily";
      const tx = {
        id: newId("tx"),
        type: txType,
        amount,
        category: String(payload.category || "其他"),
        note: String(payload.note || ""),
        mode,
        timestamp: String(payload.timestamp || nowIso()),
        source: String(payload.source || "manual"),
      };
      state.transactions.unshift(tx);
      if (mode !== "travel") {
        const bal = Number(state.profile.available_balance || 0);
        state.profile.available_balance = txType === "expense" ? Math.max(0, bal - amount) : bal + amount;
      }
      writeLocalState(state);
      return { transaction: tx, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/budgets") {
      deepMerge(state.budgets, payload);
      writeLocalState(state);
      return { budgets: state.budgets, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/goals") {
      const goalName = String(payload.goal_name || "").trim();
      const targetAmount = Math.round(Number(payload.target_amount || 0));
      if (!goalName || targetAmount <= 0) return { _failed: true, error: "Invalid goal", snapshot: buildFullSnapshot(state) };
      const goal = {
        id: newId("goal"),
        goal_name: goalName,
        target_amount: targetAmount,
        current_amount: Math.round(Number(payload.current_amount || 0)),
        duration_months: Number(payload.duration_months || 3),
        target_date: payload.target_date || null,
        currency: String(payload.currency || "TWD"),
        status: "active",
        source: String(payload.source || "manual"),
      };
      state.goals.push(goal);
      writeLocalState(state);
      return { goal: computeGoalMetrics(goal), snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/agent/chat") {
      const msg = String(payload.message || "").trim();
      if (!msg) return { _failed: true, error: "message is required", snapshot: buildFullSnapshot(state) };
      const result = processAgentChat(msg, state);
      const now = nowIso();
      state.agent_memory.chat_history.push({ role: "user", content: msg, timestamp: now });
      state.agent_memory.chat_history.push({ role: "assistant", content: result.reply || "", timestamp: now });
      if (result.proposal) state.dashboard.pending_proposal = result.proposal;
      writeLocalState(state);
      return { ...result, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/dashboard/propose" || cleanPath === "/api/dashboard/propose") {
      const cfg = state.dashboard.mode_configs[state.active_mode] || DEFAULT_MODE_CONFIGS.daily;
      const proposal = {
        active_mode: state.active_mode,
        widgets: [...(cfg.widgets || [])],
        categories: [...(state.profile.category_preferences || ["食", "衣", "住", "行"])],
        adaptation_reason: "依目前生活重心整理最精簡的重點卡片",
        reason: "依目前生活重心整理最精簡的重點卡片",
        trial_days: 3,
        requires_confirmation: true,
      };
      state.dashboard.pending_proposal = proposal;
      writeLocalState(state);
      return { proposal, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/dashboard/apply" || cleanPath === "/api/dashboard/apply") {
      const proposal = payload.proposal || state.dashboard.pending_proposal;
      if (!proposal) return { _failed: true, error: "No proposal to apply", snapshot: buildFullSnapshot(state) };
      const applied = applyProposalToState(state, proposal);
      writeLocalState(state);
      return { applied, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/dashboard/rollback" || cleanPath === "/api/dashboard/rollback") {
      const targetMode = payload.mode || state.active_mode || "daily";
      const prevMap = state.dashboard.previous_mode_configs || {};
      const prev = prevMap[targetMode];
      delete prevMap[targetMode];
      if (!prev) {
        state.dashboard.pending_proposal = null;
        writeLocalState(state);
        return { rolled_back: false, snapshot: buildFullSnapshot(state) };
      }
      state.dashboard.mode_configs[targetMode] = prev;
      state.dashboard.pending_proposal = null;
      state.dashboard.active_trial = null;
      if (state.dashboard.previous_travel && targetMode === "travel") {
        state.budgets.travel = state.dashboard.previous_travel;
        delete state.dashboard.previous_travel;
      }
      if (prev.categories) state.profile.category_preferences = [...prev.categories];
      state.agent_memory.adaptation_history.push({ action: "rollback", mode: targetMode, timestamp: nowIso() });
      writeLocalState(state);
      return { rolled_back: true, mode: targetMode, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/rewards/claim") {
      const eventId = String(payload.event_id || `ev_${Date.now()}`);
      const claimed = state.rewards.claimed_event_ids;
      if (claimed.includes(eventId)) return { duplicate: true, rewards: state.rewards, snapshot: buildFullSnapshot(state) };
      claimed.push(eventId);
      state.rewards.water_count = Number(state.rewards.water_count || 0) + 1;
      if (state.rewards.water_count >= Number(state.rewards.target_count || 7)) {
        if (!state.rewards.unlocked_plants.includes(state.rewards.current_plant)) {
          state.rewards.unlocked_plants.push(state.rewards.current_plant);
        }
        state.rewards.water_count = 0;
        state.rewards.current_plant = "藍莓小灌木";
      }
      writeLocalState(state);
      return { duplicate: false, rewards: state.rewards, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/knowledge") {
      state.knowledge_logs.push({
        id: newId("know"),
        topic: String(payload.topic || "理財基礎"),
        understanding: String(payload.understanding || "medium"),
        completed_at: nowIso(),
      });
      writeLocalState(state);
      return { ok: true, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/demo/reset") {
      const fresh = buildSeedState();
      writeLocalState(fresh);
      return buildFullSnapshot(fresh);
    }

    if (cleanPath === "/api/portfolio/holdings") {
      const symbol = String(payload.symbol || "").trim().toUpperCase();
      const q = getQuote(symbol);
      const holding = {
        id: newId("holding"),
        symbol,
        market: q.market,
        company_name: q.name,
        quantity: Number(payload.quantity || 1),
        average_cost: Number(payload.average_cost || q.price),
        currency: q.currency,
      };
      state.portfolio.holdings.push(holding);
      writeLocalState(state);
      return { holding, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/api/portfolio/watchlist") {
      if (payload.selected_chart_symbol) state.portfolio.selected_chart_symbol = String(payload.selected_chart_symbol).toUpperCase();
      if (payload.symbol) {
        const sym = String(payload.symbol).trim().toUpperCase();
        if (payload.action === "remove") state.portfolio.watchlist = state.portfolio.watchlist.filter((s) => s !== sym);
        else if (!state.portfolio.watchlist.includes(sym)) state.portfolio.watchlist.push(sym);
      }
      if (payload.follow_industry && !state.portfolio.followed_industries.includes(payload.follow_industry)) {
        state.portfolio.followed_industries.push(payload.follow_industry);
      }
      if (payload.dismiss_industry && !state.portfolio.dismissed_industries.includes(payload.dismiss_industry)) {
        state.portfolio.dismissed_industries.push(payload.dismiss_industry);
      }
      writeLocalState(state);
      return { snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/api/learning/records") {
      state.learning_records.push({
        topic_id: payload.topic_id || newId("learn"),
        topic_title: payload.topic_title || "金融知識",
        category: payload.category || "基礎",
        duration_minutes: Number(payload.duration_minutes || 5),
        completed: true,
        understanding_status: payload.understanding_status || "understood",
        completed_at: nowIso(),
      });
      writeLocalState(state);
      return { ok: true, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/api/agent/investment-brief") {
      return { brief: buildInvestmentBrief(state), snapshot: buildFullSnapshot(state) };
    }
  }

  if (method === "PATCH") {
    if (cleanPath === "/profile") {
      deepMerge(state.profile, payload);
      if (Array.isArray(payload.categories)) {
        state.profile.category_preferences = payload.categories;
        const cfg = state.dashboard.mode_configs[state.active_mode];
        if (cfg) cfg.categories = [...payload.categories];
      }
      writeLocalState(state);
      return buildFullSnapshot(state);
    }

    if (cleanPath === "/budgets") {
      deepMerge(state.budgets, payload);
      writeLocalState(state);
      return { budgets: state.budgets, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath.startsWith("/goals/")) {
      const id = cleanPath.split("/").pop();
      const goal = state.goals.find((g) => g.id === id);
      if (goal) Object.assign(goal, payload);
      writeLocalState(state);
      return { goal: goal ? computeGoalMetrics(goal) : null, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath === "/agent/memory") {
      if (payload.data_source_policy) deepMerge(state.data_source_policy, payload.data_source_policy);
      if (payload.action === "delete" && payload.id) {
        state.agent_memory.confirmed_preferences = state.agent_memory.confirmed_preferences.filter((m) => m.id !== payload.id);
      } else if (payload.action === "add" && payload.value) {
        state.agent_memory.confirmed_preferences.push({
          id: newId("mem"),
          key: String(payload.key || "偏好"),
          value: String(payload.value),
          confirmed: true,
        });
      }
      writeLocalState(state);
      return buildFullSnapshot(state);
    }
  }

  if (method === "DELETE") {
    if (cleanPath.startsWith("/transactions/")) {
      const id = cleanPath.split("/").pop();
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx !== -1) {
        const [removed] = state.transactions.splice(idx, 1);
        if (removed.mode !== "travel") {
          const bal = Number(state.profile.available_balance || 0);
          state.profile.available_balance = removed.type === "expense" ? bal + Number(removed.amount || 0) : Math.max(0, bal - Number(removed.amount || 0));
        }
      }
      writeLocalState(state);
      return { deleted: true, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath.startsWith("/goals/")) {
      const id = cleanPath.split("/").pop();
      state.goals = state.goals.filter((g) => g.id !== id);
      writeLocalState(state);
      return { deleted: true, snapshot: buildFullSnapshot(state) };
    }

    if (cleanPath.startsWith("/api/portfolio/holdings/")) {
      const id = cleanPath.split("/").pop();
      state.portfolio.holdings = state.portfolio.holdings.filter((h) => h.id !== id);
      writeLocalState(state);
      return { deleted: true, snapshot: buildFullSnapshot(state) };
    }
  }

  return buildFullSnapshot(state);
}
