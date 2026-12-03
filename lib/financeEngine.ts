/**
 * Deterministic Financial Engine (Neuro-Symbolic Pipeline Core)
 *
 * Strictly adheres to ARCHITECTURE.md:
 * - Zero LLM calls, zero network I/O, zero token consumption.
 * - 100% deterministic, reproducible, and hand-auditable arithmetic.
 * - Defines canonical `UserMemory` (input) and `PipelineResult` (output) contracts.
 */

export type LifeStageMode = "student" | "fresh_grad" | "senior";

export type AlertLevel = "SAFE" | "CAUTION" | "DANGER";
export type BarTone = "normal" | "warn" | "danger";
export type MemoryStatus = "confirmed" | "inferred";

export interface NearTermGoalItem {
  id: string;
  label: string;
  amount: number;
  due?: string;
}

export interface StructuredMemoryItem {
  id: string;
  tag: string;
  label: string;
  status: MemoryStatus;
  /** Private notes never leave the client or enter bank/RM authorization payloads. */
  is_private_only: boolean;
  category?: string;
  source?: string;
}

export interface UserMemoryFinancials {
  /** Monthly income or student allowance (NTD). */
  monthlyIncome: number;
  /** Monthly fixed essential expenses such as rent, utilities, or baseline living need (NTD). */
  monthlyFixedExpense: number;
  /** Amount already spent in the current cycle (mainly used in student mode, NTD). */
  spentSoFar: number;
  /** Current total liquid savings / maturing time deposit (NTD). */
  currentSavings: number;
  /** Days remaining until next payday / allowance (1 - 31). */
  daysUntilNextPay: number;
  /** Target emergency fund coverage in months (e.g., 3 for fresh_grad, 6 for senior). */
  safetyMonthsTarget: number;
  /** Optional custom near-term planned spending items. */
  nearTermItems?: NearTermGoalItem[];
}

export interface UserMemoryPreferences {
  largeFontHighContrast: boolean;
  fraudShieldEnabled: boolean;
  interests: string[];
  riskToleranceLabel: string;
}

/**
 * Canonical Structured User Memory (Input Contract).
 * Updated by Endpoint 1 (NLU JSON Patch), UI sliders, or the "AI 對我的了解" privacy panel.
 */
export interface UserMemory {
  schemaVersion: "1.0";
  mode: LifeStageMode;
  financials: UserMemoryFinancials;
  goals: {
    goalText: string;
    targetAmount?: number;
  };
  preferences: UserMemoryPreferences;
  memories: StructuredMemoryItem[];
  updatedAt: string;
}

export interface BucketSummary {
  name: string;
  target: number;
  allocated: number;
  gap: number;
  completionPct: number;
}

export interface ProgressBarItem {
  id: string;
  label: string;
  valueText: string;
  pct: number;
  tone: BarTone;
}

export interface PipelineMetrics {
  dailySafeBudget: number;
  monthlyDisposable: number;
  monthlySaved: number;
  savingsRatePct: number;
  emergencyFundMonths: number;
  safetyCompletionPct: number;
  spareCash: number;
  recommendedDca: number;
  peaceOfMindScore: number;
}

/**
 * Canonical Deterministic Pipeline Output (Output Contract).
 * Consumed directly by the UI for instant 0-token updates and by Endpoint 2 (LLM Translator).
 */
export interface PipelineResult {
  schemaVersion: "1.0";
  mode: LifeStageMode;
  /** Deterministic hash key of inputs for caching Endpoint 2 LLM translations. */
  cacheKey: string;
  inputsSnapshot: UserMemoryFinancials & { goalText: string };
  alert: {
    level: AlertLevel;
    label: string;
    colorToken: "emerald" | "amber" | "coral";
  };
  metrics: PipelineMetrics;
  buckets: {
    safety: BucketSummary;
    nearTerm: BucketSummary;
    spare: {
      name: string;
      allocated: number;
      pct: number;
    };
  };
  bars: ProgressBarItem[];
  auditSteps: string[];
  deterministicInsights: string[];
}

/**
 * JSON Schema descriptor for runtime validation & Endpoint 1 (NLU) structured output guidance.
 */
export const USER_MEMORY_JSON_SCHEMA = {
  type: "object",
  required: ["schemaVersion", "mode", "financials", "goals", "preferences", "memories"],
  properties: {
    schemaVersion: { type: "string", enum: ["1.0"] },
    mode: { type: "string", enum: ["student", "fresh_grad", "senior"] },
    financials: {
      type: "object",
      required: [
        "monthlyIncome",
        "monthlyFixedExpense",
        "spentSoFar",
        "currentSavings",
        "daysUntilNextPay",
        "safetyMonthsTarget",
      ],
      properties: {
        monthlyIncome: { type: "number", minimum: 0 },
        monthlyFixedExpense: { type: "number", minimum: 0 },
        spentSoFar: { type: "number", minimum: 0 },
        currentSavings: { type: "number", minimum: 0 },
        daysUntilNextPay: { type: "integer", minimum: 1, maximum: 31 },
        safetyMonthsTarget: { type: "integer", minimum: 1, maximum: 12 },
      },
    },
    goals: {
      type: "object",
      required: ["goalText"],
      properties: {
        goalText: { type: "string" },
        targetAmount: { type: "number", minimum: 0 },
      },
    },
  },
} as const;

export function formatNtd(val: number): string {
  return `NT$${Math.round(Number(val) || 0).toLocaleString("en-US")}`;
}

function clamp(val: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Compute a deterministic cache key from the UserMemory fields that affect calculations.
 * Ensures Endpoint 2 (LLM translation) is only re-invoked when financial state or mode changes.
 */
export function computeInputCacheKey(memory: UserMemory): string {
  const f = memory.financials;
  const payload = [
    memory.mode,
    Math.round(f.monthlyIncome),
    Math.round(f.monthlyFixedExpense),
    Math.round(f.spentSoFar),
    Math.round(f.currentSavings),
    Math.round(f.daysUntilNextPay),
    Math.round(f.safetyMonthsTarget),
    memory.goals.goalText.trim(),
    memory.preferences.fraudShieldEnabled ? "1" : "0",
  ].join("|");

  // Deterministic FNV-1a 32-bit hash (zero dependencies)
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fp_${memory.mode}_${(hash >>> 0).toString(16)}`;
}

/**
 * Create a clean default UserMemory for any of the 3 life-stage modes.
 */
export function createDefaultUserMemory(mode: LifeStageMode = "fresh_grad"): UserMemory {
  const now = new Date().toISOString();
  if (mode === "student") {
    return {
      schemaVersion: "1.0",
      mode: "student",
      financials: {
        monthlyIncome: 12000,
        monthlyFixedExpense: 0,
        spentSoFar: 5600,
        currentSavings: 18000,
        daysUntilNextPay: 16,
        safetyMonthsTarget: 3,
      },
      goals: { goalText: "存下未來小目標，避免月底破產" },
      preferences: {
        largeFontHighContrast: false,
        fraudShieldEnabled: true,
        interests: ["高利活存", "小額儲蓄"],
        riskToleranceLabel: "保守穩健（優先守住生活費）",
      },
      memories: [],
      updatedAt: now,
    };
  }
  if (mode === "senior") {
    return {
      schemaVersion: "1.0",
      mode: "senior",
      financials: {
        monthlyIncome: 32000,
        monthlyFixedExpense: 18000,
        spentSoFar: 8000,
        currentSavings: 500000,
        daysUntilNextPay: 16,
        safetyMonthsTarget: 6,
      },
      goals: { goalText: "50 萬定存到期，想要看病隨時能領、本金最安心的配置" },
      preferences: {
        largeFontHighContrast: true,
        fraudShieldEnabled: true,
        interests: ["高股息現金流", "保本抗通膨"],
        riskToleranceLabel: "極保守穩健（最重視本金安全與防詐保護）",
      },
      memories: [],
      updatedAt: now,
    };
  }
  return {
    schemaVersion: "1.0",
    mode: "fresh_grad",
    financials: {
      monthlyIncome: 42000,
      monthlyFixedExpense: 14000,
      spentSoFar: 12000,
      currentSavings: 68000,
      daysUntilNextPay: 16,
      safetyMonthsTarget: 3,
    },
    goals: { goalText: "剛領第一份薪水，想拆解吃穿未來並開始累積第一桶金" },
    preferences: {
      largeFontHighContrast: false,
      fraudShieldEnabled: true,
      interests: ["科技趨勢", "全球分散"],
      riskToleranceLabel: "穩健偏保守（最多承受 -15% 波動）",
    },
    memories: [],
    updatedAt: now,
  };
}

/**
 * Validate and sanitize a UserMemory object against schema invariants.
 */
export function validateUserMemory(input: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== "object") {
    return { valid: false, errors: ["UserMemory must be a non-null object."] };
  }
  const mem = input as Partial<UserMemory>;
  if (mem.schemaVersion !== "1.0") {
    errors.push("schemaVersion must be '1.0'.");
  }
  if (!mem.mode || !["student", "fresh_grad", "senior"].includes(mem.mode)) {
    errors.push("mode must be one of 'student' | 'fresh_grad' | 'senior'.");
  }
  if (!mem.financials || typeof mem.financials !== "object") {
    errors.push("financials object is required.");
  } else {
    const f = mem.financials;
    if (typeof f.monthlyIncome !== "number" || f.monthlyIncome < 0) errors.push("monthlyIncome must be >= 0.");
    if (typeof f.monthlyFixedExpense !== "number" || f.monthlyFixedExpense < 0) errors.push("monthlyFixedExpense must be >= 0.");
    if (typeof f.spentSoFar !== "number" || f.spentSoFar < 0) errors.push("spentSoFar must be >= 0.");
    if (typeof f.currentSavings !== "number" || f.currentSavings < 0) errors.push("currentSavings must be >= 0.");
    if (typeof f.daysUntilNextPay !== "number" || f.daysUntilNextPay < 1 || f.daysUntilNextPay > 31) {
      errors.push("daysUntilNextPay must be between 1 and 31.");
    }
    if (typeof f.safetyMonthsTarget !== "number" || f.safetyMonthsTarget < 1 || f.safetyMonthsTarget > 12) {
      errors.push("safetyMonthsTarget must be between 1 and 12.");
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Merge a partial NLU JSON patch (from Endpoint 1) into the current UserMemory.
 */
export function mergeUserMemoryPatch(
  current: UserMemory,
  patch: {
    mode?: LifeStageMode;
    financials?: Partial<UserMemoryFinancials>;
    goals?: Partial<UserMemory["goals"]>;
    preferences?: Partial<UserMemoryPreferences>;
  }
): UserMemory {
  const nextMode = patch.mode ?? current.mode;
  const f = patch.financials ?? {};
  return {
    ...current,
    mode: nextMode,
    financials: {
      ...current.financials,
      ...f,
      monthlyIncome: Math.max(0, Number(f.monthlyIncome ?? current.financials.monthlyIncome) || 0),
      monthlyFixedExpense: Math.max(0, Number(f.monthlyFixedExpense ?? current.financials.monthlyFixedExpense) || 0),
      spentSoFar: Math.max(0, Number(f.spentSoFar ?? current.financials.spentSoFar) || 0),
      currentSavings: Math.max(0, Number(f.currentSavings ?? current.financials.currentSavings) || 0),
      daysUntilNextPay: clamp(Math.round(Number(f.daysUntilNextPay ?? current.financials.daysUntilNextPay) || 16), 1, 31),
      safetyMonthsTarget: clamp(Math.round(Number(f.safetyMonthsTarget ?? current.financials.safetyMonthsTarget) || 3), 1, 12),
    },
    goals: {
      ...current.goals,
      ...(patch.goals ?? {}),
    },
    preferences: {
      ...current.preferences,
      ...(patch.preferences ?? {}),
      largeFontHighContrast: patch.preferences?.largeFontHighContrast ?? nextMode === "senior",
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Run the 100% deterministic financial pipeline.
 * Produces exact KPIs, 3-bucket allocations, alert colors, and hand-auditable equations.
 */
export function runFinancePipeline(memory: UserMemory): PipelineResult {
  const mode = memory.mode;
  const f = memory.financials;
  const days = clamp(Math.round(f.daysUntilNextPay || 16), 1, 31);
  const goalText = (memory.goals?.goalText || "").trim();
  const cacheKey = computeInputCacheKey(memory);

  if (mode === "student") {
    const allowance = Math.max(1000, Math.round(f.monthlyIncome || 12000));
    const spent = Math.max(0, Math.round(f.spentSoFar || 0));
    const remaining = Math.max(0, allowance - spent);
    const dailySafeBudget = Math.round(remaining / days);
    const usedPct = round1(Math.min(100, (spent / allowance) * 100));

    let alertLevel: AlertLevel = "SAFE";
    let alertLabel = "節奏穩健";
    let colorToken: "emerald" | "amber" | "coral" = "emerald";
    if (remaining <= 0 || dailySafeBudget < 180 || usedPct >= 85) {
      alertLevel = "DANGER";
      alertLabel = "橘紅預警：快超支了";
      colorToken = "coral";
    } else if (dailySafeBudget < 300 || usedPct >= 70) {
      alertLevel = "CAUTION";
      alertLabel = "注意：接近預算上限";
      colorToken = "amber";
    }

    const eatBudget = Math.round(allowance * 0.5);
    const wearBudget = Math.round(allowance * 0.25);
    const futureBudget = Math.max(1000, allowance - eatBudget - wearBudget);

    const eatSpent = Math.round(spent * 0.58);
    const wearSpent = Math.round(spent * 0.27);
    const futureSaved = Math.max(0, allowance - spent);

    const spareCash = Math.max(
      0,
      remaining >= 3000 ? Math.round(((remaining - 2000) * 0.6) / 500) * 500 : 1000
    );
    const recommendedDca = Math.max(1000, Math.min(3000, Math.round(futureBudget / 500) * 500));
    const savingsRatePct = allowance > 0 ? round1((remaining / allowance) * 100) : 0;
    const emergencyFundMonths = allowance > 0 ? round1(f.currentSavings / allowance) : 0;
    const peaceOfMindScore = round1(clamp(3.0 + (1 - usedPct / 100) * 5.5 + (memory.preferences.fraudShieldEnabled ? 1.0 : 0), 1, 10));

    return {
      schemaVersion: "1.0",
      mode: "student",
      cacheKey,
      inputsSnapshot: { ...f, monthlyIncome: allowance, spentSoFar: spent, daysUntilNextPay: days, goalText },
      alert: { level: alertLevel, label: alertLabel, colorToken },
      metrics: {
        dailySafeBudget,
        monthlyDisposable: remaining,
        monthlySaved: spareCash,
        savingsRatePct,
        emergencyFundMonths,
        safetyCompletionPct: round1(100 - usedPct),
        spareCash,
        recommendedDca,
        peaceOfMindScore,
      },
      buckets: {
        safety: {
          name: "吃與基本生活",
          target: allowance,
          allocated: remaining,
          gap: 0,
          completionPct: round1(100 - usedPct),
        },
        nearTerm: {
          name: "未來小目標",
          target: futureBudget,
          allocated: Math.min(futureSaved, futureBudget),
          gap: Math.max(0, futureBudget - futureSaved),
          completionPct: Math.min(100, Math.round((futureSaved / futureBudget) * 100)),
        },
        spare: {
          name: "第三鍋：可存下餘裕",
          allocated: spareCash,
          pct: 100,
        },
      },
      bars: [
        {
          id: "eat",
          label: "吃｜飲食日常進度（超支預警）",
          valueText: `已花 ${formatNtd(eatSpent)} / 預算 ${formatNtd(eatBudget)}`,
          pct: Math.min(100, Math.round((eatSpent / eatBudget) * 100)),
          tone: usedPct >= 75 ? "danger" : usedPct >= 60 ? "warn" : "normal",
        },
        {
          id: "wear",
          label: "穿｜生活採買進度",
          valueText: `已花 ${formatNtd(wearSpent)} / 預算 ${formatNtd(wearBudget)}`,
          pct: Math.min(100, Math.round((wearSpent / wearBudget) * 100)),
          tone: usedPct >= 80 ? "warn" : "normal",
        },
        {
          id: "future",
          label: "未來｜先留住的儲蓄空間",
          valueText: `預留目標 ${formatNtd(futureBudget)}（目前剩餘 ${formatNtd(futureSaved)}）`,
          pct: Math.min(100, Math.round((futureSaved / futureBudget) * 100)),
          tone: usedPct >= 85 ? "danger" : "normal",
        },
      ],
      auditSteps: [
        `1. 剩餘可用預算 = 生活費 ${formatNtd(allowance)} − 已花 ${formatNtd(spent)} = ${formatNtd(remaining)}`,
        `2. 每日安心可花 = ${formatNtd(remaining)} ÷ ${days} 天 = ${formatNtd(dailySafeBudget)} / 天`,
        `3. 預算消耗比例 = ${formatNtd(spent)} ÷ ${formatNtd(allowance)} = ${usedPct}%（狀態：${alertLabel}）`,
      ],
      deterministicInsights: [
        `距離下次入帳還有 ${days} 天，你今天起每天平均可以安心花 ${formatNtd(dailySafeBudget)}。`,
        usedPct >= 75
          ? `本月生活費已使用 ${usedPct}%（進度條已轉橘紅預警），建議這兩週先控制非必要網購。`
          : `目前花費節奏穩健（已用 ${usedPct}%），建議先把 ${formatNtd(spareCash)} 撥進高利活存，免得月底不知不覺花光。`,
      ],
    };
  }

  if (mode === "senior") {
    const totalFunds = Math.max(50000, Math.round(f.currentSavings || 500000));
    const monthlyNeed = Math.max(10000, Math.round(f.monthlyFixedExpense || 18000));
    const targetMonths = clamp(Math.round(f.safetyMonthsTarget || 6), 1, 12);
    const safetyTarget = monthlyNeed * targetMonths;
    const medicalReserve = Math.min(totalFunds, safetyTarget);
    const safetyGap = Math.max(0, safetyTarget - medicalReserve);
    const spareFunds = Math.max(0, totalFunds - medicalReserve);
    const safePct = round1((medicalReserve / safetyTarget) * 100);
    const monthlyDisposable = Math.max(0, f.monthlyIncome - monthlyNeed);
    const monthlySetAside = Math.max(3000, Math.round((monthlyDisposable * 0.5) / 1000) * 1000 || 5000);
    const savingsRatePct = f.monthlyIncome > 0 ? round1((monthlyDisposable / f.monthlyIncome) * 100) : 0;
    const emergencyFundMonths = round1(medicalReserve / monthlyNeed);
    const alertLevel: AlertLevel = safetyGap > 0 ? "CAUTION" : "SAFE";
    const alertLabel = safetyGap > 0 ? "建議先補滿半年看病急用金" : "本金安穩・看病急用隨時領";

    return {
      schemaVersion: "1.0",
      mode: "senior",
      cacheKey,
      inputsSnapshot: { ...f, monthlyFixedExpense: monthlyNeed, currentSavings: totalFunds, daysUntilNextPay: days, goalText },
      alert: {
        level: alertLevel,
        label: alertLabel,
        colorToken: alertLevel === "CAUTION" ? "amber" : "emerald",
      },
      metrics: {
        dailySafeBudget: Math.round(monthlyDisposable / days),
        monthlyDisposable,
        monthlySaved: monthlySetAside,
        savingsRatePct,
        emergencyFundMonths,
        safetyCompletionPct: safePct,
        spareCash: spareFunds,
        recommendedDca: monthlySetAside,
        peaceOfMindScore: round1(clamp(3.0 + (safePct / 100) * 5.8 + (memory.preferences.fraudShieldEnabled ? 1.2 : 0), 1, 10)),
      },
      buckets: {
        safety: {
          name: "看病與生活急用金",
          target: safetyTarget,
          allocated: medicalReserve,
          gap: safetyGap,
          completionPct: safePct,
        },
        nearTerm: {
          name: "一年生活緩衝",
          target: monthlyNeed,
          allocated: monthlyNeed,
          gap: 0,
          completionPct: 100,
        },
        spare: {
          name: "第三鍋：可安穩領息餘裕",
          allocated: spareFunds,
          pct: spareFunds > 0 ? 100 : 20,
        },
      },
      bars: [
        {
          id: "medical_safety",
          label: `第一鍋｜看病與生活急用金（放活存，明天就能領）`,
          valueText: `${formatNtd(medicalReserve)} / ${targetMonths} 個月目標 ${formatNtd(safetyTarget)}`,
          pct: Math.min(100, Math.round(safePct)),
          tone: safetyGap > 0 ? "warn" : "normal",
        },
        {
          id: "living_buffer",
          label: "第二鍋｜日常固定開銷緩衝",
          valueText: `每月固定開銷 ${formatNtd(monthlyNeed)}（退休現金流無虞）`,
          pct: 100,
          tone: "normal",
        },
        {
          id: "spare_growth",
          label: "第三鍋｜多出來可以安穩領息／抗通膨的錢",
          valueText: formatNtd(spareFunds),
          pct: spareFunds > 0 ? 100 : 20,
          tone: "normal",
        },
      ],
      auditSteps: [
        `1. ${targetMonths} 個月看病與生活急用金 = 每月基本開銷 ${formatNtd(monthlyNeed)} × ${targetMonths} 個月 = ${formatNtd(safetyTarget)}`,
        `2. 可安穩規劃餘裕 = 到期總額 ${formatNtd(totalFunds)} − 急用金 ${formatNtd(medicalReserve)} = ${formatNtd(spareFunds)}`,
        `3. 急用現金佔總資金比例 = ${Math.round((medicalReserve / totalFunds) * 100)}%，確保中途看病絕不缺錢。`,
      ],
      deterministicInsights: [
        `這筆 ${formatNtd(totalFunds)} 我們不一次全部鎖死！先留 ${formatNtd(medicalReserve)}（夠 ${targetMonths} 個月看病與生活開銷）放在活存，隨時領都不用違約金。`,
        `剩下的 ${formatNtd(spareFunds)} 才是真正多出來的錢，您可以依自己的安心程度選擇放高利活存或分批穩健抗通膨。`,
      ],
    };
  }

  // Default Mode B: fresh_grad (職場新鮮人)
  const effectiveIncome = Math.max(0, Math.round(f.monthlyIncome || 42000));
  const effectiveFixed = Math.max(0, Math.round(f.monthlyFixedExpense));
  const savings = Math.max(0, Math.round(f.currentSavings));
  const targetMonths = clamp(Math.round(f.safetyMonthsTarget || 3), 1, 12);

  const disposable = Math.max(0, effectiveIncome - effectiveFixed);
  const eatBudget = Math.round(disposable * 0.42);
  const wearBudget = Math.round(disposable * 0.18);
  const futureMonthly = Math.max(0, disposable - eatBudget - wearBudget);
  const dailySafeBudget = Math.round((eatBudget + wearBudget) / days);
  const savingsRatePct = effectiveIncome > 0 ? round1((futureMonthly / effectiveIncome) * 100) : 0;

  const monthlySafetyBase = Math.max(effectiveFixed, Math.round(effectiveIncome * 0.33));
  const safetyTarget = monthlySafetyBase * targetMonths;
  const safetyAllocated = Math.min(savings, safetyTarget);
  const safetyGap = Math.max(0, safetyTarget - safetyAllocated);
  const safetyPct = safetyTarget > 0 ? round1((safetyAllocated / safetyTarget) * 100) : 100;
  const emergencyFundMonths = monthlySafetyBase > 0 ? round1(safetyAllocated / monthlySafetyBase) : 0;

  const afterSafety = Math.max(0, savings - safetyAllocated);
  const customNearTotal = (f.nearTermItems || []).reduce((acc, item) => acc + Math.max(0, item.amount), 0);
  const nearGoal = customNearTotal > 0 ? customNearTotal : /搬家|押金|旅遊|出國/.test(goalText) ? 10000 : 0;
  const nearAllocated = Math.min(afterSafety, nearGoal);
  const spareAllocated = Math.max(0, afterSafety - nearAllocated);

  const recommendedDca =
    safetyGap === 0 && futureMonthly >= 3000
      ? Math.min(futureMonthly, Math.max(3000, Math.round((futureMonthly * 0.45) / 500) * 500))
      : Math.max(2000, Math.round((futureMonthly * 0.25) / 500) * 500);

  const alertLevel: AlertLevel = safetyPct < 50 ? "DANGER" : safetyGap > 0 ? "CAUTION" : "SAFE";
  const alertLabel = safetyGap > 0 ? "先補齊保命錢再加碼" : "節奏穩健";
  const colorToken = alertLevel === "DANGER" ? "coral" : alertLevel === "CAUTION" ? "amber" : "emerald";
  const peaceOfMindScore = round1(
    clamp(
      2.0 +
        (safetyPct / 100) * 4.5 +
        (spareAllocated > 0 ? 1.5 : 0.5) +
        (memory.preferences.fraudShieldEnabled ? 1.2 : 0),
      1,
      10
    )
  );

  return {
    schemaVersion: "1.0",
    mode: "fresh_grad",
    cacheKey,
    inputsSnapshot: { ...f, monthlyIncome: effectiveIncome, monthlyFixedExpense: effectiveFixed, currentSavings: savings, daysUntilNextPay: days, goalText },
    alert: { level: alertLevel, label: alertLabel, colorToken },
    metrics: {
      dailySafeBudget,
      monthlyDisposable: disposable,
      monthlySaved: futureMonthly,
      savingsRatePct,
      emergencyFundMonths,
      safetyCompletionPct: safetyPct,
      spareCash: spareAllocated,
      recommendedDca,
      peaceOfMindScore,
    },
    buckets: {
      safety: {
        name: `第一鍋：${targetMonths} 個月保命錢`,
        target: safetyTarget,
        allocated: safetyAllocated,
        gap: safetyGap,
        completionPct: safetyPct,
      },
      nearTerm: {
        name: "第二鍋：日常吃穿與近期緩衝",
        target: eatBudget + wearBudget + nearGoal,
        allocated: eatBudget + wearBudget + nearAllocated,
        gap: Math.max(0, nearGoal - nearAllocated),
        completionPct: 100,
      },
      spare: {
        name: "第三鍋：可運用餘裕",
        allocated: spareAllocated,
        pct: spareAllocated > 0 ? 100 : 25,
      },
    },
    bars: [
      {
        id: "eat_wear",
        label: `吃＋穿｜本月日常與採買預算（每日約 ${formatNtd(dailySafeBudget)}）`,
        valueText: `吃 ${formatNtd(eatBudget)} ＋ 穿 ${formatNtd(wearBudget)}（已扣房租 ${formatNtd(effectiveFixed)}）`,
        pct: 60,
        tone: "normal",
      },
      {
        id: "safety_bucket",
        label: `未來鍋①｜${targetMonths} 個月保命錢（安全鎖定區）`,
        valueText: `${formatNtd(safetyAllocated)} / 目標 ${formatNtd(safetyTarget)}`,
        pct: Math.min(100, Math.round(safetyPct)),
        tone: safetyPct < 50 ? "danger" : safetyGap > 0 ? "warn" : "normal",
      },
      {
        id: "spare_bucket",
        label: "未來鍋②｜第三鍋可運用餘裕（＋每月可存空間）",
        valueText: `現有餘裕 ${formatNtd(spareAllocated)}（每月可再存 ${formatNtd(futureMonthly)}）`,
        pct: spareAllocated > 0 ? 100 : 25,
        tone: "normal",
      },
    ],
    auditSteps: [
      `1. 可支配餘額 = 月薪 ${formatNtd(effectiveIncome)} − 固定房租 ${formatNtd(effectiveFixed)} = ${formatNtd(disposable)}`,
      `2. 吃／穿／未來拆解 = 吃 ${formatNtd(eatBudget)} ＋ 穿 ${formatNtd(wearBudget)} ＋ 未來儲蓄 ${formatNtd(futureMonthly)}（儲蓄率 ${savingsRatePct}%）`,
      `3. ${targetMonths} 個月保命錢 = ${formatNtd(monthlySafetyBase)} × ${targetMonths} = ${formatNtd(safetyTarget)}（已備妥 ${formatNtd(safetyAllocated)}）`,
      `4. 第三鍋可運用餘裕 = 存款 ${formatNtd(savings)} − 保命錢 ${formatNtd(safetyAllocated)} − 近期目標 ${formatNtd(nearAllocated)} = ${formatNtd(spareAllocated)}`,
    ],
    deterministicInsights: [
      `領到薪水 ${formatNtd(effectiveIncome)}、扣掉固定房租 ${formatNtd(effectiveFixed)} 後，每天吃穿可以安心花 ${formatNtd(dailySafeBudget)}，不用怕月底吃土。`,
      safetyGap === 0
        ? `你的 ${targetMonths} 個月保命錢（${formatNtd(safetyTarget)}）已經備齊！手邊還有 ${formatNtd(spareAllocated)} 餘裕，每月也能穩穩撥 ${formatNtd(recommendedDca)} 幫未來加薪。`
        : `保命錢還差 ${formatNtd(safetyGap)}，建議先用每月結餘把安全墊補滿，同時維持低門檻小額儲蓄習慣。`,
    ],
  };
}
