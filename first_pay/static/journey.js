/**
 * Interactive 8-Screen "First Pay UI/UX" Journey (Claude Design Spec)
 * Row 1 (Client): 1 Main -> 2 Payday -> 3 Future -> 4 Plan -> 5 Consent -> 6 Handoff
 * Row 2 (Bank & AfterCare): 7 Advisor Workbench (Desktop) -> 8 AfterCare (Mobile)
 */

const SCREENS = [
  { id: "main", num: 1, label: "1 學生首頁", group: "client" },
  { id: "payday", num: 2, label: "2 第一份薪水入帳", group: "client" },
  { id: "future", num: 3, label: "3 從未來往回推", group: "client" },
  { id: "plan", num: 4, label: "4 薪水分配＋定期定額", group: "client" },
  { id: "consent", num: 5, label: "5 授權摘要", group: "client" },
  { id: "handoff", num: 6, label: "6 已交給理專", group: "client" },
  { id: "advisor", num: 7, label: "7 理專端：接手畫面", group: "bank" },
  { id: "aftercare", num: 8, label: "8 成交後陪伴", group: "bank" },
];

const FUTURE_GOALS = [
  "出國進修",
  "存到買房頭期款",
  "創業",
  "成家",
  "不怕失業的底氣",
  "每年出國旅行",
];

const FUTURE_AMOUNTS = [
  { val: 300000, label: "30 萬" },
  { val: 500000, label: "50 萬" },
  { val: 1000000, label: "100 萬" },
  { val: 2000000, label: "200 萬" },
];

const FUTURE_METHODS = ["定存", "定期定額", "單筆"];

const FUTURE_STEPS = [
  { key: "age30", label: "30 歲", title: "30 歲的你，在過什麼生活？", prompt: "想像一下 30 歲的自己，過著什麼樣的日子？（隨時都能再調整）" },
  { key: "amount", label: "多少錢", title: "這個目標大概需要多少錢？", prompt: "我會用年報酬 4% 幫你往回推，算出每個月只要準備多少。" },
  { key: "how", label: "怎麼投", title: "你想用哪種方式慢慢累積？", prompt: "不用一次拿出一大筆錢，選一個讓生活最輕鬆的節奏。" },
  { key: "calc", label: "試算結果", title: "每月需要投入的金額算好了", prompt: "這是照你的 30 歲目標，用年報酬 4%（7 年）往回推的結果。" },
  { key: "why", label: "為什麼", title: "我為什麼要投資", prompt: "市場起伏時，記得你當初為自己許下的這個理由。" },
];

export function computeMonthlyDca(targetAmount, years = 7, annualRate = 0.04) {
  const r = annualRate / 12;
  const n = years * 12;
  if (r <= 0 || n <= 0) return Math.round(targetAmount / Math.max(1, n));
  return Math.round((targetAmount * r) / (Math.pow(1 + r, n) - 1));
}

const CONSENT_ITEMS = [
  {
    id: "investment_need",
    title: "投資需求",
    badge: "必要",
    required: true,
    summary: "每月 {dca} 定期定額，打算放 5 年以上",
    advisorLabel: "投資目標與需求",
  },
  {
    id: "income",
    title: "月收入與薪轉",
    required: false,
    summary: "38,000 元，7 月起薪轉華南",
    advisorLabel: "月收入",
    advisorValue: "38,000",
  },
  {
    id: "fixed_expense",
    title: "固定支出",
    required: false,
    summary: "房租、生活費、學貸合計 24,000 元",
    advisorLabel: "固定支出",
    advisorValue: "24,000",
  },
  {
    id: "emergency_fund",
    title: "緊急預備金進度",
    required: false,
    summary: "已存 18,000／目標 72,000",
    advisorLabel: "緊急預備金",
    advisorValue: "18,000 / 72,000",
  },
  {
    id: "student_loan",
    title: "學貸明細",
    required: false,
    summary: "剩餘本金、還款年限",
    advisorLabel: "學貸明細",
    advisorValue: "剩餘本金 320,000・8 年期",
  },
  {
    id: "chat_history",
    title: "我們聊過的內容",
    required: false,
    summary: "這是我們之間的對話，預設不給",
    advisorLabel: "對話全文",
    advisorValue: "完整 AI 對話紀錄",
  },
];

const ADVISOR_CLIENTS = [
  {
    id: "chen",
    name: "陳小魚",
    age: 23,
    sub: "定期定額諮詢・7/8 12:30 視訊",
    meta: "7 月起薪轉戶・學生時期使用 First Pay 14 個月",
    needs: "想每月定期定額 {dca} 元，放 5 年以上。已理解「可能虧損」，問過「跌了要不要先暫停每月扣款」。尚未決定標的。",
    concerns: [
      "市場下跌時，要不要先暫停每月扣款",
      "預備金還沒存滿，能不能同時投資",
      "費用到底一年多少錢",
    ],
  },
  {
    id: "wang",
    name: "王同學",
    age: 22,
    sub: "第一份薪水規劃・待預約",
    meta: "8 月起薪轉戶・學生時期使用 First Pay 6 個月",
    needs: "剛收到錄取通知，想了解薪水入帳後如何分配生活費、緊急預備金與小額投資。",
    concerns: [
      "剛畢業還沒存到緊急預備金，該先存錢還是先投資",
      "薪轉帳戶有沒有跨轉免手續費優惠",
    ],
  },
  {
    id: "lee",
    name: "李同學",
    age: 24,
    sub: "成交後追蹤・費用疑問",
    meta: "已開始定期定額第 60 天・公館分行",
    needs: "已啟動每月 5,000 元定期定額，對基金年化內扣費用與對帳單呈現方式有疑問。",
    concerns: [
      "帳面小幅虧損時是否需要調整扣款日",
      "內扣費用與信託管理費怎麼計算",
    ],
  },
];

const TIME_SLOTS = ["7/8 週二 12:30", "7/9 週三 19:00", "7/12 週六 10:00"];

export const journeyState = {
  screen: "main",
  futureStepIdx: 0,
  selectedGoal: "出國進修",
  futureTargetAmount: 300000,
  futureMethod: "定期定額",
  dcaAmount: 3101,
  consents: {
    investment_need: true,
    income: true,
    fixed_expense: true,
    emergency_fund: true,
    student_loan: false,
    chat_history: false,
  },
  selectedSlot: "7/9 週三 19:00",
  selectedAdvisorClient: "chen",
  advisorTodos: {
    kyc: false,
    fees: false,
    emergency: false,
  },
  navTab: "home",
  waterCount: 3,
};

function renderMascotAvatar() {
  return `
    <span class="fp-shark-avatar" aria-hidden="true">
      <svg width="30" height="30" viewBox="0 0 40 40" fill="none">
        <path d="M20 4C12 4 6 12 6 22C6 30 12 35 20 35C28 35 34 30 34 22C34 12 28 4 20 4Z" fill="#A8182E"/>
        <path d="M20 3L24 9L17 9L20 3Z" fill="#A8182E"/>
        <ellipse cx="20" cy="25" rx="10" ry="7.5" fill="#FFFFFF"/>
        <circle cx="14.5" cy="18" r="2.2" fill="#3A1A1E"/>
        <circle cx="25.5" cy="18" r="2.2" fill="#3A1A1E"/>
        <circle cx="15.1" cy="17.3" r="0.7" fill="#FFFFFF"/>
        <circle cx="26.1" cy="17.3" r="0.7" fill="#FFFFFF"/>
        <ellipse cx="11.5" cy="21" rx="2.5" ry="1.4" fill="#F4A3AE"/>
        <ellipse cx="28.5" cy="21" rx="2.5" ry="1.4" fill="#F4A3AE"/>
        <path d="M16 25.5C18 27.5 22 27.5 24 25.5" stroke="#3A1A1E" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    </span>
  `;
}

function svgBellIcon() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
}

function renderMiniPlantSvg(waterCount) {
  const stage = Math.min(5, Math.max(1, Math.ceil(((waterCount + 1) / 7) * 5)));
  const stemHeight = 14 + stage * 6;
  const leafScale = 0.6 + stage * 0.12;
  const hasFlower = waterCount >= 6;
  return `
    <svg width="68" height="68" viewBox="0 0 140 140" aria-hidden="true" style="flex-shrink:0;">
      <rect x="8" y="8" width="124" height="124" rx="28" fill="#e6f2ed"/>
      <circle cx="106" cy="34" r="12" fill="#f2c96d"/>
      <ellipse cx="70" cy="112" rx="34" ry="7" fill="#c7d5c6"/>
      <path d="M48 84h44l-6 26H54z" fill="#c48763"/>
      <rect x="44" y="78" width="52" height="8" rx="3" fill="#d39672"/>
      <line x1="70" y1="78" x2="70" y2="${78 - stemHeight * 1.4}" stroke="#0e6b4e" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="${70 - 12 * leafScale}" cy="${72 - stemHeight * 0.65}" rx="${11 * leafScale}" ry="${5.5 * leafScale}" transform="rotate(-22 ${70 - 12 * leafScale} ${72 - stemHeight * 0.65})" fill="#6c9a8b"/>
      <ellipse cx="${70 + 12 * leafScale}" cy="${66 - stemHeight * 0.75}" rx="${11 * leafScale}" ry="${5.5 * leafScale}" transform="rotate(22 ${70 + 12 * leafScale} ${66 - stemHeight * 0.75})" fill="#0e6b4e"/>
      ${
        hasFlower
          ? `<circle cx="70" cy="${78 - stemHeight * 1.4}" r="10" fill="#e87a70"/><circle cx="70" cy="${78 - stemHeight * 1.4}" r="4.5" fill="#f2c96d"/>`
          : ""
      }
    </svg>
  `;
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("zh-TW");
}

function getConsentCounts() {
  const values = Object.values(journeyState.consents);
  const allowed = values.filter(Boolean).length;
  return { allowed, hidden: values.length - allowed, total: values.length };
}

function renderPhoneBottomNav() {
  const tabs = [
    { id: "home", icon: "⌂", label: "首頁", target: "main" },
    { id: "partner", icon: "✦", label: "夥伴", target: "plan" },
    { id: "goal", icon: "◎", label: "目標", target: "future" },
    { id: "me", icon: "○", label: "我的", target: "consent" },
  ];
  return `
    <nav class="fp-bottom-nav" aria-label="手機底部導覽">
      ${tabs
        .map(
          (t) => `
          <button type="button" class="fp-bnav-item ${journeyState.navTab === t.id ? "active" : ""}" data-bnav="${t.id}" data-go="${t.target}">
            <span class="fp-bnav-icon">${t.icon}</span>
            <span>${t.label}</span>
          </button>`
        )
        .join("")}
    </nav>
  `;
}

function renderScreen1Main() {
  return `
    <div class="fp-phone-body">
      <div class="fp-header-row">
        <div>
          <div class="fp-kicker">大四下・距離畢業 42 天</div>
          <h2 class="fp-title">早安，小魚</h2>
        </div>
        <button type="button" class="fp-icon-btn" title="通知" data-toast="目前沒有新的帳務異常通知">${svgBellIcon()}</button>
      </div>

      <div class="fp-card">
        <div class="fp-card-label">本月生活費還剩</div>
        <div class="fp-kpi-row">
          <span class="fp-kpi-num">4,250</span>
          <span class="fp-kpi-unit">/ 8,000 元</span>
        </div>
        <div class="fp-progress-track">
          <div class="fp-progress-fill" style="width: 53%;"></div>
        </div>
        <div class="fp-card-footer">
          <span>剩 12 天・每天約 354 元</span>
          <span class="fp-positive">家教收入 +3,200</span>
        </div>
      </div>

      <div class="fp-mint-card">
        <div class="fp-companion-head">
          ${renderMascotAvatar()}
          <div class="fp-companion-name">你的理財夥伴</div>
        </div>
        <p class="fp-companion-body">
          上週你問我「第一份薪水要怎麼分」，我一直記著。畢業前花 3 分鐘，我們先一起看看？
        </p>
        <button type="button" class="fp-pill-cta" data-go="plan">好，一起看看</button>
      </div>

      <div class="fp-card fp-plant-card">
        <div class="fp-plant-row">
          ${renderMiniPlantSvg(journeyState.waterCount)}
          <div class="fp-plant-info">
            <div class="fp-card-title">我的理財小植物</div>
            <div class="fp-card-sub">已澆水 ${journeyState.waterCount} / 7 次${journeyState.waterCount >= 6 ? "（開花啦 🌸）" : "・記帳或回顧都能長大"}</div>
            <button type="button" class="fp-water-btn" id="btnWaterPlant">💧 幫小植物澆水 +1</button>
          </div>
        </div>
      </div>

      <div class="fp-section-title">我的小目標</div>
      <div class="fp-two-col">
        <button type="button" class="fp-mini-card" data-go="future">
          <div class="fp-mini-label">畢業旅行</div>
          <div class="fp-mini-num">12,400</div>
          <div class="fp-mini-sub">目標 20,000・62%</div>
        </button>
        <button type="button" class="fp-mini-card" data-go="plan">
          <div class="fp-mini-label">理財小課</div>
          <div class="fp-mini-num">4 / 6</div>
          <div class="fp-mini-sub">下一課：什麼是定期定額</div>
        </button>
      </div>
    </div>
    ${renderPhoneBottomNav()}
  `;
}

function renderScreen2Payday() {
  return `
    <div class="fp-dark-hero">
      <div class="fp-hero-top">
        <button type="button" class="fp-back-link light" data-go="main">‹ 返回</button>
        <span class="fp-hero-badge">新鮮人模式・已切換</span>
      </div>
      <div class="fp-hero-date">7 月 5 日・薪轉帳戶</div>
      <div class="fp-hero-msg">恭喜！你的第一份薪水入帳了</div>
      <div class="fp-hero-amount">+38,000 元</div>
      <div class="fp-hero-source">來源：OO 科技股份有限公司　薪資轉帳</div>
    </div>

    <div class="fp-phone-body">
      <div class="fp-card">
        <div class="fp-card-title">首頁換了：學生版 → 新鮮人版</div>
        <div class="fp-card-sub">人生階段改變，為下一步做準備。</div>
        <div class="fp-transition-list">
          <div class="fp-transition-row">
            <span class="fp-strike">本月生活費</span>
            <span class="fp-arrow">→</span>
            <strong>薪水分配與固定支出</strong>
          </div>
          <div class="fp-transition-row">
            <span class="fp-strike">畢業旅行</span>
            <span class="fp-arrow">→</span>
            <strong>緊急預備金（3 個月）</strong>
          </div>
          <div class="fp-transition-row">
            <span class="fp-strike">理財小課</span>
            <span class="fp-arrow">→</span>
            <strong>開始投資前要知道的事</strong>
          </div>
        </div>
      </div>

      <div class="fp-mint-card">
        <div class="fp-companion-head">
          ${renderMascotAvatar()}
          <div class="fp-companion-name">你的理財夥伴</div>
        </div>
        <p class="fp-companion-body">
          辛苦了，第一份薪水值得好好慶祝。你說過想「每個月存一點去投資」。不急著決定，我們先從你想過的生活開始聊。
        </p>
        <button type="button" class="fp-pill-cta" data-go="future">先聊聊我想過的生活</button>
      </div>

      <p class="fp-footnote">
        因為薪水入帳了，首頁換成新鮮人版。不習慣的話，「我的 › 人生階段」隨時能切回來。
      </p>
    </div>
  `;
}

function renderScreen3Future() {
  const idx = journeyState.futureStepIdx;
  const step = FUTURE_STEPS[idx] || FUTURE_STEPS[0];
  const dca = journeyState.dcaAmount;
  const free = 38000 - 24000 - 6000 - dca;

  let stepBody = "";
  if (idx === 0) {
    stepBody = `
      <div class="fp-goal-grid">
        ${FUTURE_GOALS.map(
          (g) => `
          <button type="button" class="fp-goal-pill ${journeyState.selectedGoal === g ? "selected" : ""}" data-select-goal="${g}">
            ${g}
          </button>`
        ).join("")}
      </div>
    `;
  } else if (idx === 1) {
    stepBody = `
      <div class="fp-goal-grid">
        ${FUTURE_AMOUNTS.map(
          (a) => `
          <button type="button" class="fp-goal-pill ${journeyState.futureTargetAmount === a.val ? "selected" : ""}" data-target-amt="${a.val}">
            ${a.label}
          </button>`
        ).join("")}
      </div>
    `;
  } else if (idx === 2) {
    stepBody = `
      <div class="fp-goal-grid">
        ${FUTURE_METHODS.map(
          (m) => `
          <button type="button" class="fp-goal-pill ${journeyState.futureMethod === m ? "selected" : ""}" data-future-method="${m}">
            ${m}
          </button>`
        ).join("")}
      </div>
    `;
  } else if (idx === 3) {
    stepBody = `
      <div class="fp-card">
        <div class="fp-card-label">年報酬 4% 試算（7 年達成 ${fmtNum(journeyState.futureTargetAmount)} 元）</div>
        <div class="fp-kpi-row">
          <span class="fp-kpi-num">${fmtNum(dca)}</span>
          <span class="fp-kpi-unit">元 / 每月</span>
        </div>
        <div class="fp-card-footer">
          <span>方式：${journeyState.futureMethod}</span>
          <span>扣掉固定與預備金後，自由花用剩 ${fmtNum(free)} 元</span>
        </div>
      </div>
    `;
  } else {
    stepBody = `
      <div class="fp-commit-card">
        <div class="fp-commit-kicker">我的投資承諾卡</div>
        <div class="fp-commit-title">為了 30 歲的「${journeyState.selectedGoal}」</div>
        <div class="fp-commit-body">
          我願意從第一份薪水開始，每月透過「${journeyState.futureMethod}」投入 ${fmtNum(dca)} 元，朝 ${fmtNum(journeyState.futureTargetAmount)} 元目標前進，同時保留 ${fmtNum(free)} 元安心生活。
        </div>
      </div>
    `;
  }

  return `
    <div class="fp-phone-body">
      <div class="fp-top-nav-row">
        <button type="button" class="fp-back-link" data-go="payday">‹ 返回</button>
        <span class="fp-step-indicator">從未來往回推・${idx + 1} / 5</span>
      </div>

      <h2 class="fp-title" style="margin-top:8px;">${step.title}</h2>

      <div class="fp-step-pills">
        ${FUTURE_STEPS.map(
          (s, sIdx) => `
          <button type="button" class="fp-step-pill ${sIdx === idx ? "active" : sIdx < idx ? "done" : ""}" data-future-step="${sIdx}">
            ${s.label}
          </button>`
        ).join("")}
      </div>

      <p class="fp-lead-copy">${step.prompt}</p>

      ${stepBody}

      <div class="fp-sticky-bottom">
        <button type="button" class="fp-primary-btn" id="btnFutureNext">
          ${idx < 4 ? "下一步" : "帶入我的薪水分配"}
        </button>
      </div>
    </div>
  `;
}

function renderScreen4Plan() {
  const fixed = 24000;
  const emergency = 6000;
  const dca = journeyState.dcaAmount;
  const free = Math.max(0, 38000 - fixed - emergency - dca);
  const yearly = dca * 12;
  const drawdown = Math.round(yearly * 0.8);
  const computedDca = computeMonthlyDca(journeyState.futureTargetAmount);
  const presets = Array.from(new Set([2000, computedDca, 5000])).sort((a, b) => a - b);

  const pFixed = (fixed / 38000) * 100;
  const pEmerg = (emergency / 38000) * 100;
  const pDca = (dca / 38000) * 100;
  const pFree = Math.max(0, 100 - pFixed - pEmerg - pDca);

  return `
    <div class="fp-phone-body">
      <div class="fp-top-nav-row">
        <button type="button" class="fp-back-link" data-go="future">‹ 返回</button>
      </div>

      <h2 class="fp-title">38,000 如何分配</h2>
      <div class="fp-card-sub" style="margin-bottom:8px;">照你的實際收支與 30 歲目標試算</div>

      <div class="fp-stacked-bar" aria-label="薪水四段分配比例">
        <div class="fp-seg fixed" style="width:${pFixed.toFixed(1)}%;" title="固定支出"></div>
        <div class="fp-seg emergency" style="width:${pEmerg.toFixed(1)}%;" title="緊急預備金"></div>
        <div class="fp-seg dca" style="width:${pDca.toFixed(1)}%;" title="定期定額"></div>
        <div class="fp-seg free" style="width:${pFree.toFixed(1)}%;" title="自由花用"></div>
      </div>

      <div class="fp-card">
        <div class="fp-alloc-row">
          <div>
            <div class="fp-alloc-name">固定支出（房租・生活・學貸）</div>
          </div>
          <strong class="fp-alloc-val">${fmtNum(fixed)}</strong>
        </div>
        <div class="fp-alloc-row">
          <div>
            <div class="fp-alloc-name">緊急預備金</div>
            <div class="fp-alloc-sub">9 個月存滿 72,000</div>
          </div>
          <strong class="fp-alloc-val">${fmtNum(emergency)}</strong>
        </div>
        <div class="fp-alloc-row highlight">
          <div>
            <div class="fp-alloc-name">定期定額（${journeyState.futureMethod}）</div>
          </div>
          <strong class="fp-alloc-val green">${fmtNum(dca)}</strong>
        </div>
        <div class="fp-alloc-row">
          <div>
            <div class="fp-alloc-name">自由花用</div>
          </div>
          <strong class="fp-alloc-val">${fmtNum(free)}</strong>
        </div>
      </div>

      <div class="fp-segment-label">每月想投入多少？</div>
      <div class="fp-segment-group">
        ${presets
          .map(
            (amt) => `
            <button type="button" class="fp-segment-btn ${dca === amt ? "active" : ""}" data-dca="${amt}">
              ${fmtNum(amt)}${amt === computedDca ? "（目標試算）" : ""}
            </button>`
          )
          .join("")}
      </div>

      <div class="fp-user-bubble-wrap">
        <div class="fp-user-bubble">我想開始定期定額</div>
      </div>

      <div class="fp-mint-card">
        <div class="fp-companion-head">
          ${renderMascotAvatar()}
          <div class="fp-companion-name">你的理財夥伴</div>
        </div>
        <div class="fp-companion-body">
          好，開始之前，有三件事我想先跟你說清楚：
          <ol class="fp-risk-list">
            <li>每月 ${fmtNum(dca)} 元，薪水入帳隔天扣款。</li>
            <li>會虧錢：市場跌 20% 時，一年投入的 ${fmtNum(yearly)} 元可能暫時剩約 ${fmtNum(drawdown)} 元。</li>
            <li>要買什麼，我不會替你選。理專會先了解你能承受多少起伏，再陪你一起挑。</li>
          </ol>
        </div>
      </div>

      <button type="button" class="fp-primary-btn" data-go="consent">我懂了，想找理專聊聊</button>
      <div class="fp-center-caption">放心，理專能看到什麼，下一步由你決定</div>
    </div>
  `;
}

function renderScreen5Consent() {
  const { allowed, hidden } = getConsentCounts();
  return `
    <div class="fp-phone-body">
      <div class="fp-top-nav-row">
        <button type="button" class="fp-back-link" data-go="plan">‹ 返回</button>
      </div>

      <h2 class="fp-title">交給理專前，你來決定</h2>
      <p class="fp-lead-copy">
        我幫你整理好了，你先看過。有勾的理專才看得到，沒勾的只留在你的手機裡。
      </p>

      <div class="fp-consent-list">
        ${CONSENT_ITEMS.map((item) => {
          const checked = !!journeyState.consents[item.id];
          const summary = item.summary.replace("{dca}", fmtNum(journeyState.dcaAmount));
          return `
            <label class="fp-consent-card ${checked ? "checked" : ""} ${item.required ? "locked" : ""}">
              <input type="checkbox" data-consent="${item.id}" ${checked ? "checked" : ""} ${item.required ? "disabled" : ""} />
              <div class="fp-consent-check">${checked ? "✓" : ""}</div>
              <div class="fp-consent-content">
                <div class="fp-consent-head">
                  <strong>${item.title}</strong>
                  ${item.badge ? `<span class="fp-req-badge">${item.badge}</span>` : ""}
                </div>
                <div class="fp-consent-sub">${summary}</div>
              </div>
            </label>
          `;
        }).join("")}
      </div>

      <div class="fp-policy-box">
        <div><strong>有效 30 天</strong> ・ 到期自動收回</div>
        <div><strong>隨時撤回</strong> ・ 「我的 › 授權紀錄」</div>
      </div>

      <div class="fp-consent-counter">
        理專會看到 <strong>${allowed}</strong> 項，看不到 <strong>${hidden}</strong> 項
      </div>

      <button type="button" class="fp-primary-btn" data-go="handoff">確認，交給理專</button>
    </div>
  `;
}

function renderScreen6Handoff() {
  const { allowed } = getConsentCounts();
  return `
    <div class="fp-phone-body">
      <div class="fp-handoff-hero">
        <div class="fp-check-circle">✓</div>
        <h2 class="fp-title" style="text-align:center;">已交給理專</h2>
        <p class="fp-lead-copy" style="text-align:center;">
          你不用再從頭講一次。林理專會先看過你同意給的 ${allowed} 項資料。
        </p>
      </div>

      <div class="fp-card fp-advisor-card">
        <div class="fp-advisor-avatar">林</div>
        <div>
          <div class="fp-advisor-name">林理專</div>
          <div class="fp-card-sub">華南銀行 公館分行・新鮮人專案</div>
        </div>
      </div>

      <div class="fp-section-title">選一個方便的時間</div>
      <div class="fp-slot-list">
        ${TIME_SLOTS.map(
          (slot) => `
          <button type="button" class="fp-slot-btn ${journeyState.selectedSlot === slot ? "active" : ""}" data-slot="${slot}">
            <span>${slot}</span>
            <span>${journeyState.selectedSlot === slot ? "✓" : ""}</span>
          </button>`
        ).join("")}
      </div>
      <div class="fp-footnote" style="margin-top:6px;">線上視訊 20 分鐘，也可以改成到分行。</div>

      <div class="fp-mint-card">
        <div class="fp-companion-head">
          ${renderMascotAvatar()}
          <div class="fp-companion-name">下一步</div>
        </div>
        <p class="fp-companion-body">
          林理專會先了解你能承受多少起伏，再陪你一起挑。買完之後我還在，費用和進度看不懂都可以問我。
        </p>
      </div>

      <button type="button" class="fp-dark-btn" data-go="aftercare">確認預約</button>
      <div class="fp-handoff-links">
        <button type="button" class="fp-text-link" data-go="consent">我改變主意了，撤回授權</button>
        <button type="button" class="fp-text-link green" data-go="advisor">切換至理專端畫面 ›</button>
      </div>
    </div>
  `;
}

function renderScreen7Advisor() {
  const client =
    ADVISOR_CLIENTS.find((c) => c.id === journeyState.selectedAdvisorClient) || ADVISOR_CLIENTS[0];
  const isMainClient = client.id === "chen";
  const { allowed, total } = getConsentCounts();
  const needs = client.needs.replace("{dca}", fmtNum(journeyState.dcaAmount));

  const metricCards = isMainClient
    ? [
        {
          label: "月收入",
          authorized: journeyState.consents.income,
          value: "38,000",
        },
        {
          label: "固定支出",
          authorized: journeyState.consents.fixed_expense,
          value: "24,000",
        },
        {
          label: "緊急預備金",
          authorized: journeyState.consents.emergency_fund,
          value: "18,000 / 72,000",
        },
        {
          label: "學貸明細・對話全文",
          authorized: journeyState.consents.student_loan && journeyState.consents.chat_history,
          value: journeyState.consents.student_loan ? "剩餘本金 320,000" : "完整對話已授權",
        },
      ]
    : [
        { label: "月收入", authorized: true, value: "36,000" },
        { label: "固定支出", authorized: true, value: "21,000" },
        { label: "緊急預備金", authorized: true, value: "24,000 / 63,000" },
        { label: "學貸明細・對話全文", authorized: false, value: "" },
      ];

  return `
    <div class="fp-advisor-shell">
      <header class="fp-advisor-topbar">
        <div class="fp-advisor-brand">理專工作台 ・ First Pay 交接</div>
        <div class="fp-advisor-user">林理專・公館分行</div>
      </header>

      <div class="fp-advisor-grid">
        <aside class="fp-advisor-sidebar">
          <div class="fp-sidebar-title">今日新交接・${ADVISOR_CLIENTS.length}</div>
          <div class="fp-queue-list">
            ${ADVISOR_CLIENTS.map(
              (c) => `
              <button type="button" class="fp-queue-card ${c.id === client.id ? "active" : ""}" data-adv-client="${c.id}">
                <div class="fp-queue-name">${c.name}・${c.age} 歲</div>
                <div class="fp-queue-sub">${c.id === "chen" ? `定期定額諮詢・${journeyState.selectedSlot} 視訊` : c.sub}</div>
              </button>`
            ).join("")}
          </div>
        </aside>

        <section class="fp-advisor-main">
          <div class="fp-advisor-detail-head">
            <div>
              <h2 class="fp-title">${client.name}</h2>
              <div class="fp-card-sub">${client.meta}</div>
            </div>
            <span class="fp-mint-badge">
              客戶授權 ${isMainClient ? allowed : 3} / ${total} 項・8/4 到期
            </span>
          </div>

          <div class="fp-muted-summary">
            <strong>夥伴整理的需求：</strong>${needs}
          </div>

          <div class="fp-metric-grid">
            ${metricCards
              .map((m) =>
                m.authorized
                  ? `
                  <div class="fp-metric-card">
                    <div class="fp-metric-label">${m.label}</div>
                    <div class="fp-metric-val">${m.value}</div>
                  </div>`
                  : `
                  <div class="fp-metric-card locked">
                    <div class="fp-metric-label">${m.label}</div>
                    <div class="fp-locked-tag">客戶未授權</div>
                  </div>`
              )
              .join("")}
          </div>

          <div class="fp-advisor-bottom-grid">
            <div class="fp-card">
              <div class="fp-section-title" style="margin-top:0;">面談前待辦</div>
              <div class="fp-todo-list">
                <label class="fp-todo-item">
                  <input type="checkbox" data-adv-todo="kyc" ${journeyState.advisorTodos.kyc ? "checked" : ""} />
                  <span>完成風險屬性評估（KYC）</span>
                </label>
                <label class="fp-todo-item">
                  <input type="checkbox" data-adv-todo="fees" ${journeyState.advisorTodos.fees ? "checked" : ""} />
                  <span>說明手續費與管理費</span>
                </label>
                <label class="fp-todo-item">
                  <input type="checkbox" data-adv-todo="emergency" ${journeyState.advisorTodos.emergency ? "checked" : ""} />
                  <span>確認緊急預備金優先順序</span>
                </label>
              </div>
            </div>

            <div class="fp-card">
              <div class="fp-section-title" style="margin-top:0;">客戶在意的面向</div>
              <ol class="fp-concern-list">
                ${client.concerns.map((c) => `<li>${c}</li>`).join("")}
              </ol>
              <div class="fp-footnote" style="margin-top:10px;">由夥伴從客戶授權的摘要整理，不含對話原文</div>
            </div>
          </div>

          <div class="fp-advisor-actions">
            <button type="button" class="btn" data-go="handoff">回客戶端</button>
            <button type="button" class="fp-primary-btn" style="width:auto;padding:12px 22px;" data-go="aftercare">
              完成面談，啟動成交後陪伴
            </button>
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderScreen8AfterCare() {
  const dca = journeyState.dcaAmount;
  const val = Math.round(dca * 0.96);
  const yearly = dca * 12;
  return `
    <div class="fp-phone-body">
      <div class="fp-top-nav-row">
        <button type="button" class="fp-back-link" data-go="handoff">‹ 返回</button>
        <span class="fp-step-indicator">8 月 9 日・開始定期定額第 30 天</span>
      </div>

      <h2 class="fp-title">第一筆扣款完成了</h2>

      <div class="fp-card">
        <div class="fp-two-stat">
          <div>
            <div class="fp-card-label">投入</div>
            <div class="fp-kpi-num">${fmtNum(dca)}</div>
          </div>
          <div class="fp-stat-divider"></div>
          <div>
            <div class="fp-card-label">目前價值</div>
            <div class="fp-kpi-num">${fmtNum(val)} <span class="fp-neg">−4%</span></div>
          </div>
        </div>
      </div>

      <div class="fp-mint-card">
        <div class="fp-companion-head">
          ${renderMascotAvatar()}
          <div class="fp-companion-name">你的理財夥伴</div>
        </div>
        <p class="fp-companion-body">
          先別緊張。投資是為了 30 歲${journeyState.selectedGoal}。離那天還有 7 年，中間跌個 4% 很常見。林理專當時也建議：先照原計畫扣款，三個月後再一起看看。
        </p>
      </div>

      <div class="fp-card">
        <div class="fp-section-title" style="margin-top:0;">費用，用白話講</div>
        <p class="fp-companion-body" style="margin:6px 0;">
          以年費率 0.5% 試算，一年投入 ${fmtNum(yearly)} 元，大約付 ${fmtNum(Math.round(yearly * 0.005))} 元。費用會直接從淨值扣，不會另外跟你收。
        </p>
        <div class="fp-card-sub">實際費率依理專為你選定的標的</div>
      </div>

      <div class="fp-card">
        <div class="fp-row-between">
          <span class="fp-card-label">緊急預備金</span>
          <strong>24,000 / 72,000</strong>
        </div>
        <div class="fp-progress-track" style="margin:10px 0 8px;">
          <div class="fp-progress-fill" style="width: 33%;"></div>
        </div>
        <div class="fp-card-sub">照目前速度，明年 4 月存滿</div>
      </div>

      <div class="fp-two-btn-row">
        <button type="button" class="btn" data-go="plan">跟我聊聊</button>
        <button type="button" class="fp-primary-btn" style="margin:0;" data-go="handoff">約理專調整</button>
      </div>
    </div>
  `;
}

export function renderJourneyView() {
  const active = SCREENS.find((s) => s.id === journeyState.screen) || SCREENS[0];
  let screenHtml = "";
  switch (active.id) {
    case "main":
      screenHtml = renderScreen1Main();
      break;
    case "payday":
      screenHtml = renderScreen2Payday();
      break;
    case "future":
      screenHtml = renderScreen3Future();
      break;
    case "plan":
      screenHtml = renderScreen4Plan();
      break;
    case "consent":
      screenHtml = renderScreen5Consent();
      break;
    case "handoff":
      screenHtml = renderScreen6Handoff();
      break;
    case "advisor":
      screenHtml = renderScreen7Advisor();
      break;
    case "aftercare":
      screenHtml = renderScreen8AfterCare();
      break;
  }

  const isDesktopScreen = active.id === "advisor";

  return `
    <div class="fp-journey-wrap">
      <div class="fp-stage ${isDesktopScreen ? "desktop" : "mobile"}">
        ${isDesktopScreen ? screenHtml : `<div class="fp-phone-frame">${screenHtml}</div>`}
      </div>
    </div>
  `;
}

export function bindJourneyEvents(root, rerender, showToast) {
  root.querySelectorAll("[data-go]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.screen = el.dataset.go;
      if (el.dataset.bnav) {
        journeyState.navTab = el.dataset.bnav;
      } else if (journeyState.screen === "main") {
        journeyState.navTab = "home";
      }
      rerender();
    });
  });

  root.querySelectorAll("[data-toast]").forEach((el) => {
    el.addEventListener("click", () => showToast(el.dataset.toast));
  });

  root.querySelectorAll("[data-future-step]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.futureStepIdx = Number(el.dataset.futureStep);
      rerender();
    });
  });

  root.querySelectorAll("[data-select-goal]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.selectedGoal = el.dataset.selectGoal;
      rerender();
    });
  });

  root.querySelectorAll("[data-target-amt]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.futureTargetAmount = Number(el.dataset.targetAmt);
      journeyState.dcaAmount = computeMonthlyDca(journeyState.futureTargetAmount);
      rerender();
    });
  });

  root.querySelectorAll("[data-future-method]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.futureMethod = el.dataset.futureMethod;
      rerender();
    });
  });

  const btnFutureNext = root.querySelector("#btnFutureNext");
  if (btnFutureNext) {
    btnFutureNext.addEventListener("click", () => {
      if (journeyState.futureStepIdx < FUTURE_STEPS.length - 1) {
        journeyState.futureStepIdx += 1;
      } else {
        journeyState.screen = "plan";
      }
      rerender();
    });
  }

  root.querySelectorAll("[data-dca]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.dcaAmount = Number(el.dataset.dca);
      rerender();
    });
  });

  root.querySelectorAll("[data-consent]").forEach((el) => {
    el.addEventListener("change", () => {
      const id = el.dataset.consent;
      if (id === "investment_need") return;
      journeyState.consents[id] = el.checked;
      rerender();
    });
  });

  root.querySelectorAll("[data-slot]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.selectedSlot = el.dataset.slot;
      rerender();
    });
  });

  root.querySelectorAll("[data-adv-client]").forEach((el) => {
    el.addEventListener("click", () => {
      journeyState.selectedAdvisorClient = el.dataset.advClient;
      rerender();
    });
  });

  root.querySelectorAll("[data-adv-todo]").forEach((el) => {
    el.addEventListener("change", () => {
      journeyState.advisorTodos[el.dataset.advTodo] = el.checked;
    });
  });

  const btnWater = root.querySelector("#btnWaterPlant");
  if (btnWater) {
    btnWater.addEventListener("click", () => {
      journeyState.waterCount += 1;
      rerender();
      showToast(journeyState.waterCount >= 6 ? "小植物開花囉！🌸" : "已幫理財小植物澆水 +1 💧");
    });
  }
}
