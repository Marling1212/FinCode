/**
 * Budgetly-Inspired Personal Financial App Assistant Flow
 * - Home (Total Balance, Safe to Spend, Hide Amounts, Accounts, Spend/Inflow/Transfer, Limits, Transactions)
 * - Categories & Limits (Search, Visibility toggles, Flexible limit slider)
 * - Savings (Active/Archive, Mint-green funded state + Transfer CTA, Goal projection)
 * - Statistics (Period pills, SVG Area Cash-Flow Chart, Interesting Numbers KPIs, Top Categories bars)
 * - Dark Entry Sheet (Spend/Inflow/Transfer + Simulated Camera OCR Receipt Scan)
 * - Bank Sync / Onboarding Modal (AES-256 BankID + 247 tx auto-categorization)
 */

const budgetlyState = {
  tab: "home", // home | categories | savings | stats
  hideAmounts: false,
  showAllAccounts: false,
  dismissedInsight: false,
  darkSheetOpen: false,
  sheetType: "spend", // spend | inflow | transfer
  catFilterType: "spend",
  catSearch: "",
  savingsTab: "active", // active | archive
  statsPeriod: "month", // week | month | year
  statsFlow: "spent", // spent | received
  bankSynced: false,
  activeTooltipIdx: 3,

  accounts: [
    { id: "debit", name: "華南薪轉活存", type: "活存", balance: 28245.54, color: "#0e6b4e" },
    { id: "credit", name: "日常信用卡", type: "信用", balance: -3420.0, color: "#ff6b2c" },
    { id: "vault", name: "緊急預備金庫", type: "儲蓄", balance: 24000.0, color: "#2d7ff9" },
  ],
  limits: [
    { id: "food", name: "餐飲飲食", color: "#ff6b2c", spent: 4850, limit: 6000, visible: true },
    { id: "coffee", name: "咖啡飲料", color: "#a855f7", spent: 1620, limit: 1500, visible: true },
    { id: "transport", name: "交通通勤", color: "#2d7ff9", spent: 1180, limit: 2000, visible: true },
    { id: "shopping", name: "購物娛樂", color: "#ec4899", spent: 2100, limit: 3500, visible: true },
  ],
  savings: [
    { id: "trip", name: "30 歲出國進修基金", saved: 24000, target: 72000, archived: false },
    { id: "racket", name: "比賽用網球拍", saved: 15000, target: 15000, archived: false },
    { id: "grad", name: "畢業旅行基金", saved: 20000, target: 20000, archived: true },
  ],
  transactions: [
    { id: 1, title: "全家便利商店", cat: "餐飲飲食", color: "#ff6b2c", amount: -135, date: "今天 12:20" },
    { id: 2, title: "星巴克那堤", cat: "咖啡飲料", color: "#a855f7", amount: -145, date: "今天 09:05" },
    { id: 3, title: "家教薪資入帳", cat: "收入", color: "#169859", amount: 3200, date: "昨天" },
    { id: 4, title: "TPASS 月票", cat: "交通通勤", color: "#2d7ff9", amount: -1200, date: "3 天前" },
  ],
};

function fmtB(n) {
  if (budgetlyState.hideAmounts) return "•••••";
  return Math.round(n).toLocaleString("zh-TW");
}

function fmtHeroBalance(n) {
  if (budgetlyState.hideAmounts) return `NT$ •••••`;
  const abs = Math.abs(n).toFixed(2);
  const [intPart, decPart] = abs.split(".");
  return `NT$ ${Number(intPart).toLocaleString("zh-TW")}<span class="bgly-dec">.${decPart}</span>`;
}

function renderHome() {
  const total = budgetlyState.accounts.reduce((s, a) => s + a.balance, 0);
  const totalLimitLeft = budgetlyState.limits.reduce((s, l) => s + Math.max(0, l.limit - l.spent), 0);
  const accountsToShow = budgetlyState.showAllAccounts
    ? budgetlyState.accounts
    : budgetlyState.accounts.slice(0, 3);

  return `
    <div class="bgly-hero-card">
      <div class="bgly-row-between">
        <span class="bgly-muted">總資產淨額</span>
        <button type="button" class="bgly-circle-btn" id="bglyToggleHide" title="一鍵隱藏/顯示金額">
          ${budgetlyState.hideAmounts ? "🙈" : "👁️"}
        </button>
      </div>
      <div class="bgly-balance">${fmtHeroBalance(total)}</div>
      <div class="bgly-sts-pill">
        ✨ 本月安心可花 (Safe to Spend)：NT$ ${fmtB(totalLimitLeft)}
      </div>
    </div>

    <div class="bgly-action-pills">
      <button type="button" class="bgly-action-btn" data-open-sheet="spend">− 支出</button>
      <button type="button" class="bgly-action-btn ghost" data-open-sheet="inflow">+ 收入</button>
      <button type="button" class="bgly-action-btn ghost" data-open-sheet="transfer">⇄ 轉帳</button>
    </div>

    ${
      !budgetlyState.dismissedInsight
        ? `<div class="bgly-insight-banner">
            <div class="bgly-insight-icon">🌱</div>
            <div style="flex:1;">
              <div class="bgly-row-between">
                <strong style="font-size:0.82rem;color:#8c320d;">關鍵洞察 Key Insight</strong>
                <button type="button" id="bglyDismissInsight" style="border:none;background:none;cursor:pointer;color:#8c320d;font-weight:700;">✕</button>
              </div>
              <div style="font-size:0.78rem;color:#5c2810;margin-top:2px;">
                「咖啡飲料」已超過本月限額 8%，建議本週改用自備環保杯省下 NT$ 300！
              </div>
            </div>
          </div>`
        : ""
    }

    <div class="bgly-card">
      <div class="bgly-row-between" style="margin-bottom:8px;">
        <strong style="font-size:0.88rem;">我的帳戶</strong>
        <button type="button" id="bglyBankSyncBtn" style="border:none;background:none;color:#ff6b2c;font-size:0.76rem;font-weight:700;cursor:pointer;">
          ${budgetlyState.bankSynced ? "✓ 銀行已同步" : "🏦 銀行自動匯入"}
        </button>
      </div>
      <div class="bgly-acct-grid">
        ${accountsToShow
          .map(
            (a) => `
            <div class="bgly-acct-mini">
              <div class="bgly-muted" style="font-size:0.7rem;">${a.type}</div>
              <div style="font-weight:700;font-size:0.78rem;margin:2px 0;">${a.name}</div>
              <div style="font-weight:800;font-size:0.84rem;color:${a.balance < 0 ? "#d63f3f" : "#141414"};">
                ${a.balance < 0 ? "-" : ""}NT$ ${fmtB(Math.abs(a.balance))}
              </div>
            </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="bgly-card">
      <div class="bgly-row-between" style="margin-bottom:8px;">
        <strong style="font-size:0.88rem;">已設定限額 Established Limits</strong>
        <button type="button" data-btab="categories" style="border:none;background:none;color:#6f6d66;font-size:0.75rem;cursor:pointer;">調整 ›</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${budgetlyState.limits
          .filter((l) => l.visible)
          .slice(0, 3)
          .map((l) => {
            const pct = Math.min(100, Math.round((l.spent / l.limit) * 100));
            const over = l.spent > l.limit;
            return `
              <div class="bgly-card ${over ? "overdrawn" : ""}" style="padding:10px 12px;">
                <div class="bgly-row-between" style="font-size:0.8rem;">
                  <strong>${l.name} ${over ? "⚠️ 超支" : ""}</strong>
                  <span>NT$ ${fmtB(l.spent)} / ${fmtB(l.limit)}</span>
                </div>
                <div class="bgly-bar-track">
                  <div class="bgly-bar-fill ${over ? "red" : "orange"}" style="width:${pct}%;"></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    </div>

    <div class="bgly-card">
      <strong style="font-size:0.88rem;">近期交易明細</strong>
      <div style="margin-top:6px;">
        ${budgetlyState.transactions
          .slice(0, 5)
          .map(
            (tx) => `
            <div class="bgly-tx-row">
              <div>
                <div><span class="bgly-tx-cat" style="background:${tx.color};"></span><strong>${tx.title}</strong></div>
                <div class="bgly-muted" style="font-size:0.72rem;padding-left:14px;">${tx.cat} · ${tx.date}</div>
              </div>
              <div class="${tx.amount < 0 ? "bgly-neg" : "bgly-pos"}">
                ${tx.amount < 0 ? "-" : "+"}NT$ ${fmtB(Math.abs(tx.amount))}
              </div>
            </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderCategories() {
  const filtered = budgetlyState.limits.filter((l) =>
    l.name.includes(budgetlyState.catSearch.trim())
  );
  return `
    <div class="bgly-card">
      <strong style="font-size:0.95rem;">分類與彈性限額</strong>
      <div class="bgly-muted" style="margin:4px 0 10px;">拖動滑桿即時調整各分類每月上限</div>
      <input type="text" id="bglyCatSearch" placeholder="搜尋分類（如：餐飲、咖啡）" value="${budgetlyState.catSearch}"
        style="width:100%;padding:9px 12px;border-radius:12px;border:1px solid #e2dfd7;background:#f8f7f3;" />
    </div>

    ${filtered
      .map((l) => {
        const over = l.spent > l.limit;
        return `
          <div class="bgly-card ${over ? "overdrawn" : ""}">
            <div class="bgly-row-between">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="bgly-tx-cat" style="background:${l.color};width:10px;height:10px;"></span>
                <strong>${l.name}</strong>
              </div>
              <label style="font-size:0.76rem;color:#6f6d66;display:flex;align-items:center;gap:4px;">
                <input type="checkbox" data-cat-vis="${l.id}" ${l.visible ? "checked" : ""} /> 顯示於首頁
              </label>
            </div>
            <div class="bgly-row-between" style="margin-top:8px;font-size:0.8rem;">
              <span class="bgly-muted">已花 NT$ ${fmtB(l.spent)}</span>
              <strong>上限 NT$ ${fmtB(l.limit)}</strong>
            </div>
            <input type="range" min="500" max="10000" step="250" value="${l.limit}" data-cat-slider="${l.id}"
              style="width:100%;accent-color:#ff6b2c;margin-top:8px;" />
          </div>
        `;
      })
      .join("")}
  `;
}

function renderSavings() {
  const list = budgetlyState.savings.filter((g) =>
    budgetlyState.savingsTab === "active" ? !g.archived : g.archived
  );
  return `
    <div class="bgly-seg-row">
      <button type="button" class="bgly-seg-btn ${budgetlyState.savingsTab === "active" ? "active" : ""}" data-sav-tab="active">進行中目標</button>
      <button type="button" class="bgly-seg-btn ${budgetlyState.savingsTab === "archive" ? "active" : ""}" data-sav-tab="archive">已達成封存</button>
    </div>

    <div class="bgly-insight-banner">
      <div class="bgly-insight-icon">🦈</div>
      <div style="font-size:0.78rem;color:#5c2810;">
        <strong>小紅鯊加速預測：</strong>每月多存 NT$ 1,500，「30 歲出國進修基金」可提前 3 個月達標！
      </div>
    </div>

    ${list
      .map((g) => {
        const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
        const funded = g.saved >= g.target;
        return `
          <div class="bgly-card ${funded ? "funded" : ""}">
            <div class="bgly-row-between">
              <strong>${g.name}</strong>
              <span style="font-size:0.78rem;font-weight:800;color:${funded ? "#169859" : "#ff6b2c"};">${pct}%</span>
            </div>
            <div class="bgly-muted" style="margin-top:4px;">已存 NT$ ${fmtB(g.saved)} / 目標 NT$ ${fmtB(g.target)}</div>
            <div class="bgly-bar-track">
              <div class="bgly-bar-fill ${funded ? "green" : "orange"}" style="width:${pct}%;"></div>
            </div>
            <div style="display:flex;gap:8px;margin-top:8px;">
              ${
                funded
                  ? `<button type="button" class="bgly-action-btn" style="flex:1;padding:8px;" data-transfer-goal="${g.id}">✓ 已達標 · 建立轉帳</button>`
                  : `<button type="button" class="bgly-action-btn ghost" style="flex:1;padding:8px;" data-boost-goal="${g.id}">+ 存入 NT$ 1,000</button>`
              }
            </div>
          </div>
        `;
      })
      .join("")}
  `;
}

function renderStats() {
  const pts = [
    { label: "W1", val: 3100, count: 6 },
    { label: "W2", val: 2450, count: 5 },
    { label: "W3", val: 3820, count: 8 },
    { label: "W4", val: 2150, count: 4 },
  ];
  const sel = pts[budgetlyState.activeTooltipIdx] || pts[0];
  return `
    <div class="bgly-seg-row">
      <button type="button" class="bgly-seg-btn ${budgetlyState.statsPeriod === "week" ? "active" : ""}" data-speriod="week">本週</button>
      <button type="button" class="bgly-seg-btn ${budgetlyState.statsPeriod === "month" ? "active" : ""}" data-speriod="month">本月</button>
      <button type="button" class="bgly-seg-btn ${budgetlyState.statsPeriod === "year" ? "active" : ""}" data-speriod="year">今年</button>
    </div>

    <div class="bgly-card">
      <div class="bgly-row-between">
        <strong style="font-size:0.88rem;">現金流趨勢 Cash Flow</strong>
        <span class="bgly-sts-pill">${sel.label}：NT$ ${fmtB(sel.val)}（${sel.count} 筆）</span>
      </div>
      <svg viewBox="0 0 320 110" style="width:100%;height:110px;margin-top:8px;">
        <defs>
          <linearGradient id="bglyArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ff6b2c" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#ff6b2c" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <path d="M20 40 L110 62 L205 22 L300 68 L300 100 L20 100 Z" fill="url(#bglyArea)"/>
        <path d="M20 40 L110 62 L205 22 L300 68" fill="none" stroke="#ff6b2c" stroke-width="3" stroke-linecap="round"/>
        ${[
          { x: 20, y: 40 },
          { x: 110, y: 62 },
          { x: 205, y: 22 },
          { x: 300, y: 68 },
        ]
          .map(
            (p, idx) =>
              `<circle cx="${p.x}" cy="${p.y}" r="${idx === budgetlyState.activeTooltipIdx ? 6 : 4}" fill="${idx === budgetlyState.activeTooltipIdx ? "#141414" : "#ff6b2c"}" stroke="#fff" stroke-width="2" data-stat-pt="${idx}" style="cursor:pointer;"/>`
          )
          .join("")}
      </svg>
    </div>

    <div class="bgly-kpi-grid">
      <div class="bgly-pastel-kpi p1">
        <div class="bgly-muted">交易筆數</div>
        <strong style="font-size:1.2rem;">${budgetlyState.transactions.length + 19} 筆</strong>
      </div>
      <div class="bgly-pastel-kpi p2">
        <div class="bgly-muted">平均單筆</div>
        <strong style="font-size:1.2rem;">NT$ 423</strong>
      </div>
      <div class="bgly-pastel-kpi p3">
        <div class="bgly-muted">連續記帳</div>
        <strong style="font-size:1.2rem;">14 天 🔥</strong>
      </div>
      <div class="bgly-pastel-kpi p4">
        <div class="bgly-muted">最高消費分類</div>
        <strong style="font-size:1.1rem;">餐飲飲食</strong>
      </div>
    </div>
  `;
}

function renderDarkSheet() {
  if (!budgetlyState.darkSheetOpen) return "";
  return `
    <div class="bgly-dark-sheet-backdrop" id="bglySheetBackdrop">
      <form class="bgly-dark-sheet" id="bglySheetForm">
        <div class="bgly-row-between">
          <strong>快速記帳（Budgetly 深色抽屜）</strong>
          <button type="button" id="bglyCloseSheet" style="background:none;border:none;color:#aaa;font-size:1.1rem;cursor:pointer;">✕</button>
        </div>
        <div class="bgly-seg-row" style="background:#242426;">
          <button type="button" class="bgly-seg-btn ${budgetlyState.sheetType === "spend" ? "active" : ""}" data-stype="spend" style="color:#fff;">支出</button>
          <button type="button" class="bgly-seg-btn ${budgetlyState.sheetType === "inflow" ? "active" : ""}" data-stype="inflow" style="color:#fff;">收入</button>
          <button type="button" class="bgly-seg-btn ${budgetlyState.sheetType === "transfer" ? "active" : ""}" data-stype="transfer" style="color:#fff;">轉帳</button>
        </div>
        <button type="button" class="bgly-ocr-btn" id="bglyOcrScan">📷 模擬掃描收據 / 發票（OCR 自動帶入）</button>
        <input type="number" id="bglySheetAmt" placeholder="金額（NT$）" required min="1" />
        <input type="text" id="bglySheetTitle" placeholder="備註（如：7-11 午餐、家教收入）" required />
        <select id="bglySheetCat">
          ${budgetlyState.limits.map((l) => `<option value="${l.name}">${l.name}</option>`).join("")}
          <option value="收入">收入</option>
        </select>
        <button type="submit" class="bgly-dark-cta">儲存這筆紀錄</button>
      </form>
    </div>
  `;
}

export function renderBudgetlyView() {
  let body = "";
  if (budgetlyState.tab === "home") body = renderHome();
  else if (budgetlyState.tab === "categories") body = renderCategories();
  else if (budgetlyState.tab === "savings") body = renderSavings();
  else body = renderStats();

  return `
    <div class="bgly-shell">
      <header class="bgly-glow-header">
        <button type="button" class="bgly-circle-btn" id="bglyBankQuick" title="銀行同步與安全設定">⚙️</button>
        <div class="bgly-brand"><span class="bgly-brand-dot"></span>Future Pal · Budgetly 體驗</div>
        <button type="button" class="bgly-circle-btn" id="bglyNotifBtn" title="通知中心">
          🔔<span class="bgly-badge-dot">3</span>
        </button>
      </header>

      <div class="bgly-body">${body}</div>

      <nav class="bgly-bottom-nav" aria-label="Budgetly 底部導覽">
        <button type="button" class="bgly-nav-btn ${budgetlyState.tab === "home" ? "active" : ""}" data-btab="home">🏠<span>首頁</span></button>
        <button type="button" class="bgly-nav-btn ${budgetlyState.tab === "categories" ? "active" : ""}" data-btab="categories">🗂️<span>分類</span></button>
        <button type="button" class="bgly-nav-btn ${budgetlyState.tab === "savings" ? "active" : ""}" data-btab="savings">🐖<span>儲蓄</span></button>
        <button type="button" class="bgly-nav-btn ${budgetlyState.tab === "stats" ? "active" : ""}" data-btab="stats">📊<span>統計</span></button>
      </nav>

      ${renderDarkSheet()}
    </div>
  `;
}

export function bindBudgetlyEvents(root, rerender, showToast) {
  root.querySelectorAll("[data-btab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      budgetlyState.tab = btn.dataset.btab;
      rerender();
    });
  });

  root.querySelector("#bglyToggleHide")?.addEventListener("click", () => {
    budgetlyState.hideAmounts = !budgetlyState.hideAmounts;
    rerender();
  });

  root.querySelector("#bglyDismissInsight")?.addEventListener("click", () => {
    budgetlyState.dismissedInsight = true;
    rerender();
  });

  const syncHandler = () => {
    budgetlyState.bankSynced = true;
    rerender();
    showToast("AES-256 BankID 同步完成：已自動分類 247 筆交易（89% 準確率）");
  };
  root.querySelector("#bglyBankSyncBtn")?.addEventListener("click", syncHandler);
  root.querySelector("#bglyBankQuick")?.addEventListener("click", syncHandler);
  root.querySelector("#bglyNotifBtn")?.addEventListener("click", () => {
    showToast("🔔 3 則提醒：咖啡飲料超支 8%、薪水入帳通知、目標達標提醒");
  });

  root.querySelectorAll("[data-open-sheet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      budgetlyState.sheetType = btn.dataset.openSheet;
      budgetlyState.darkSheetOpen = true;
      rerender();
    });
  });

  root.querySelector("#bglyCloseSheet")?.addEventListener("click", () => {
    budgetlyState.darkSheetOpen = false;
    rerender();
  });

  root.querySelectorAll("[data-stype]").forEach((btn) => {
    btn.addEventListener("click", () => {
      budgetlyState.sheetType = btn.dataset.stype;
      rerender();
    });
  });

  root.querySelector("#bglyOcrScan")?.addEventListener("click", () => {
    const amt = root.querySelector("#bglySheetAmt");
    const title = root.querySelector("#bglySheetTitle");
    if (amt) amt.value = "165";
    if (title) title.value = "摩斯漢堡（發票 OCR 自動帶入）";
    showToast("📷 已透過 OCR 辨識收據金額與店家！");
  });

  root.querySelector("#bglySheetForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const amt = Number(root.querySelector("#bglySheetAmt")?.value || 0);
    const title = root.querySelector("#bglySheetTitle")?.value.trim() || "日常消費";
    const cat = root.querySelector("#bglySheetCat")?.value || "餐飲飲食";
    if (!amt) return;
    const isInflow = budgetlyState.sheetType === "inflow";
    const signed = isInflow ? amt : -amt;
    budgetlyState.transactions.unshift({
      id: Date.now(),
      title,
      cat,
      color: isInflow ? "#169859" : "#ff6b2c",
      amount: signed,
      date: "剛剛",
    });
    budgetlyState.accounts[0].balance += signed;
    if (!isInflow) {
      const lim = budgetlyState.limits.find((l) => l.name === cat);
      if (lim) lim.spent += amt;
    }
    budgetlyState.darkSheetOpen = false;
    rerender();
    showToast(`已記下 ${title} NT$ ${amt}`);
  });

  root.querySelector("#bglyCatSearch")?.addEventListener("input", (e) => {
    budgetlyState.catSearch = e.target.value;
    rerender();
  });

  root.querySelectorAll("[data-cat-vis]").forEach((el) => {
    el.addEventListener("change", () => {
      const lim = budgetlyState.limits.find((l) => l.id === el.dataset.catVis);
      if (lim) lim.visible = el.checked;
      rerender();
    });
  });

  root.querySelectorAll("[data-cat-slider]").forEach((el) => {
    el.addEventListener("input", () => {
      const lim = budgetlyState.limits.find((l) => l.id === el.dataset.catSlider);
      if (lim) lim.limit = Number(el.value);
      rerender();
    });
  });

  root.querySelectorAll("[data-sav-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      budgetlyState.savingsTab = btn.dataset.savTab;
      rerender();
    });
  });

  root.querySelectorAll("[data-boost-goal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = budgetlyState.savings.find((x) => x.id === btn.dataset.boostGoal);
      if (g) g.saved += 1000;
      rerender();
      showToast("已存入 NT$ 1,000 至儲蓄目標！");
    });
  });

  root.querySelectorAll("[data-transfer-goal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = budgetlyState.savings.find((x) => x.id === btn.dataset.transferGoal);
      if (g) g.archived = true;
      rerender();
      showToast("🎉 目標已轉帳並封存至「已達成封存」！");
    });
  });

  root.querySelectorAll("[data-speriod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      budgetlyState.statsPeriod = btn.dataset.speriod;
      rerender();
    });
  });

  root.querySelectorAll("[data-stat-pt]").forEach((pt) => {
    pt.addEventListener("click", () => {
      budgetlyState.activeTooltipIdx = Number(pt.dataset.statPt);
      rerender();
    });
  });
}
