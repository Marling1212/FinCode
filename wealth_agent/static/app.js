let state = null;

const fmtNTD = (n) => `NT$ ${Math.round(n || 0).toLocaleString("en-US")}`;

async function api(path, method = "GET", body = null) {
  const opts = { method, headers: { "Content-Type": "application/json" } };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "API error");
  return data;
}

function renderHero(opt) {
  const s = opt.summary;
  const p = opt.projections;

  document.getElementById("mOpportunityCost").textContent = fmtNTD(s.total_annual_opportunity_cost_ntd);
  document.getElementById("mRiskFreeMissed").textContent = `其中零風險活存利息少賺 ${fmtNTD(s.risk_free_annual_missed_ntd)} / 年`;
  document.getElementById("mLazyCash").textContent = fmtNTD(s.lazy_cash_ntd);
  document.getElementById("mWeightedApy").textContent = `目前現金加權年利率 ${s.weighted_cash_apy_pct.toFixed(2)}%`;
  document.getElementById("mDeployableSurplus").textContent = fmtNTD(s.deployable_surplus_ntd);
  document.getElementById("mLiquidityFloor").textContent = `安全水位需留 ${fmtNTD(s.liquidity_floor_ntd)}（${s.emergency_months} 個月開銷）`;
  document.getElementById("mWealthGap5y").textContent = `+${fmtNTD(p.wealth_gap_5y_ntd)}`;
  document.getElementById("mWealthGap10y").textContent = `10 年差距預估 +${fmtNTD(p.wealth_gap_10y_ntd)}`;

  document.querySelectorAll("#stancePills button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stance === s.risk_stance);
  });
}

function renderActions(opt, profile) {
  const list = document.getElementById("actionList");
  const doneSet = new Set(profile.completed_action_steps || []);
  document.getElementById("actionCountBadge").textContent = `${opt.actions.length} 項動作`;

  if (!opt.actions.length) {
    list.innerHTML = `<div class="action-item"><div class="action-body">目前資金配置已經很有效率，暫無急迫轉帳動作。</div></div>`;
    return;
  }

  list.innerHTML = opt.actions
    .map((a) => {
      const isDone = doneSet.has(a.step);
      return `
        <div class="action-item ${isDone ? "done" : ""}">
          <input type="checkbox" class="action-check" data-step="${a.step}" ${isDone ? "checked" : ""} />
          <div class="action-body">
            <div class="action-route">${a.from_label} → ${a.to_label}</div>
            <div class="action-meta">
              <strong>${fmtNTD(a.amount_ntd)}</strong>
              <span class="tag">${a.impact_tag}</span>
              <span class="gain-pill">預估 +${fmtNTD(a.annual_benefit_ntd)} / 年</span>
            </div>
            <div class="action-why">${a.why}</div>
          </div>
        </div>
      `;
    })
    .join("");

  list.querySelectorAll(".action-check").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const step = Number(cb.dataset.step);
      const res = await api("/api/toggle-action", "POST", { step });
      state.profile = res.profile;
      renderActions(state.optimization, state.profile);
    });
  });
}

function renderProjections(opt) {
  const p = opt.projections;
  const maxVal = Math.max(p.optimized_5y_ntd, p.status_quo_5y_ntd, 1);
  const sqPct = Math.round((p.status_quo_5y_ntd / maxVal) * 100);
  const optPct = Math.round((p.optimized_5y_ntd / maxVal) * 100);

  document.getElementById("projectionBars").innerHTML = `
    <div class="proj-row">
      <div class="proj-label"><span>維持現狀（5 年後）</span><span>${fmtNTD(p.status_quo_5y_ntd)}</span></div>
      <div class="bar-track"><div class="bar-fill muted" style="width:${sqPct}%"></div></div>
    </div>
    <div class="proj-row">
      <div class="proj-label"><span>執行分身配置（5 年後）</span><strong>${fmtNTD(p.optimized_5y_ntd)}</strong></div>
      <div class="bar-track"><div class="bar-fill emerald" style="width:${optPct}%"></div></div>
    </div>
  `;
}

function renderCatalog(catalog) {
  const el = document.getElementById("hyCatalogList");
  el.innerHTML = (catalog.high_yield_accounts || [])
    .map(
      (h) => `
      <div class="catalog-item">
        <div class="catalog-top">
          <span>${h.bank_name} ${h.account_name}</span>
          <span class="catalog-apy">${h.apy_pct.toFixed(1)}%（上限 ${fmtNTD(h.cap_ntd)}）</span>
        </div>
        <div class="catalog-note">${h.condition_note}</div>
      </div>
    `
    )
    .join("");
}

function renderAccountsEditor(profile) {
  document.getElementById("inputIncome").value = profile.monthly_income_ntd;
  document.getElementById("inputBurn").value = profile.monthly_burn_ntd;
  document.getElementById("inputMonths").value = profile.emergency_months;

  const container = document.getElementById("accountsEditor");
  container.innerHTML = (profile.accounts || [])
    .map(
      (acc, i) => `
      <div class="account-row" data-idx="${i}">
        <input type="text" class="acc-name" value="${acc.name}" placeholder="帳戶名稱" />
        <select class="acc-kind">
          <option value="checking" ${acc.kind === "checking" ? "selected" : ""}>一般活存</option>
          <option value="high_yield" ${acc.kind === "high_yield" ? "selected" : ""}>高利活存</option>
          <option value="time_deposit" ${acc.kind === "time_deposit" ? "selected" : ""}>定存</option>
          <option value="etf" ${acc.kind === "etf" ? "selected" : ""}>ETF / 投資</option>
        </select>
        <input type="number" class="acc-balance" value="${acc.balance_ntd}" min="0" step="1000" />
        <input type="number" class="acc-apy" value="${acc.apy_pct}" min="0" step="0.05" />
        <button class="btn-danger-sm acc-del" title="刪除">✕</button>
      </div>
    `
    )
    .join("");

  container.querySelectorAll(".acc-del").forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      state.profile.accounts.splice(idx, 1);
      renderAccountsEditor(state.profile);
    });
  });
}

function collectProfileFromForm() {
  const rows = Array.from(document.querySelectorAll("#accountsEditor .account-row"));
  const accounts = rows.map((row, idx) => ({
    id: state.profile.accounts[idx]?.id || `acc_${idx}`,
    name: row.querySelector(".acc-name").value.trim() || `帳戶 ${idx + 1}`,
    kind: row.querySelector(".acc-kind").value,
    balance_ntd: Math.max(0, Number(row.querySelector(".acc-balance").value || 0)),
    apy_pct: Math.max(0, Number(row.querySelector(".acc-apy").value || 0)),
    is_primary_debit: idx === 0,
  }));
  return {
    monthly_income_ntd: Math.max(0, Number(document.getElementById("inputIncome").value || 0)),
    monthly_burn_ntd: Math.max(0, Number(document.getElementById("inputBurn").value || 0)),
    emergency_months: Math.max(1, Math.min(12, Number(document.getElementById("inputMonths").value || 3))),
    risk_stance: state.profile.risk_stance || "balanced",
    accounts,
  };
}

function renderAll() {
  renderHero(state.optimization);
  renderActions(state.optimization, state.profile);
  renderProjections(state.optimization);
  renderCatalog(state.catalog);
  renderAccountsEditor(state.profile);
}

async function init() {
  state = await api("/api/state");
  renderAll();

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  document.querySelectorAll("#stancePills button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/api/profile", "POST", { risk_stance: btn.dataset.stance });
      state.profile = res.profile;
      state.optimization = res.optimization;
      renderAll();
    });
  });

  document.getElementById("addAccountBtn").addEventListener("click", () => {
    state.profile.accounts.push({
      id: `acc_${Date.now()}`,
      name: "新帳戶",
      kind: "checking",
      balance_ntd: 50000,
      apy_pct: 0.05,
      is_primary_debit: false,
    });
    renderAccountsEditor(state.profile);
  });

  document.getElementById("saveProfileBtn").addEventListener("click", async () => {
    const payload = collectProfileFromForm();
    const res = await api("/api/profile", "POST", payload);
    state.profile = res.profile;
    state.optimization = res.optimization;
    renderAll();
    document.querySelector('.tab-btn[data-tab="plan"]').click();
  });

  document.getElementById("parseSnapshotBtn").addEventListener("click", async () => {
    const text = document.getElementById("snapshotInput").value.trim();
    if (!text) return;
    const res = await api("/api/parse-snapshot", "POST", { text });
    state.profile = res.profile;
    state.optimization = res.optimization;
    renderAll();
    document.querySelector('.tab-btn[data-tab="plan"]').click();
  });

  document.getElementById("resetBtn").addEventListener("click", async () => {
    const res = await api("/api/reset", "POST", {});
    state.profile = res.profile;
    state.optimization = res.optimization;
    renderAll();
  });

  async function submitQuestion(q) {
    if (!q.trim()) return;
    const box = document.getElementById("egoAnswerBox");
    const txt = document.getElementById("egoAnswerText");
    const badge = document.getElementById("egoSourceBadge");
    box.classList.remove("hidden");
    txt.textContent = "正在帶入你的真實帳戶數字進行分析...";
    const res = await api("/api/ask", "POST", { question: q });
    badge.textContent = res.source === "bedrock_llm" ? "Alter-Ego AI（已帶入你的真實資產）" : "Alter-Ego 本地金融引擎";
    txt.textContent = res.answer;
  }

  document.getElementById("askBtn").addEventListener("click", () => {
    submitQuestion(document.getElementById("askInput").value);
  });

  document.querySelectorAll("#quickPrompts .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.getElementById("askInput").value = chip.dataset.q;
      submitQuestion(chip.dataset.q);
    });
  });
}

init();
