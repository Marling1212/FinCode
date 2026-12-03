/**
 * First Pay — Clean Product-First Interactive Controller
 */

const state = {
  personaId: "fresh_grad",
  staticMode: false,
  bootstrap: null,
  currentInputs: null,
  nearTermItems: [],
  memories: [],
  interests: ["科技趨勢"],
  oneOffAnswers: {},
  transactionsData: null,
  bucketResult: null,
  comparisonRows: [],
  plansData: null,
  aiSummary: "",
  periodLabel: "本月狀況",
  latestMonthSim: null,
  coolingCountdownInterval: null,
};

const ALL_INTERESTS = ["科技趨勢", "綠能永續", "高股息現金流"];

function fmt(n) {
  return "NT$" + Math.round(Number(n || 0)).toLocaleString("en-US");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function apiPost(url, payload) {
  if (state.staticMode) {
    return window.FirstPayFallback.handleApi(url, payload);
  }
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) throw new Error("API error " + resp.status);
    return await resp.json();
  } catch (_) {
    state.staticMode = true;
    return window.FirstPayFallback.handleApi(url, payload);
  }
}

async function initApp() {
  let data = null;
  if (window.location.protocol !== "file:") {
    try {
      const resp = await fetch("/api/bootstrap");
      if (resp.ok) data = await resp.json();
    } catch (_) {
      data = null;
    }
  }
  if (!data || !data.ok) {
    state.staticMode = true;
    data = window.FirstPayFallback.bootstrap();
  }
  state.bootstrap = data;
  loadPersonaState("fresh_grad");
  populateScenariosAndExamples();
  loadFraudPreset("green_laptop");
  if (data.scam_examples && data.scam_examples.length > 0) {
    document.getElementById("scam-pitch-input").value = data.scam_examples[0].text;
  }
}

function loadPersonaState(pid) {
  const pBundle = state.bootstrap.personas[pid];
  const prof = pBundle.profile;
  state.personaId = pid;
  state.currentInputs = {
    monthly_income: prof.monthly_income,
    monthly_fixed_expense: prof.monthly_fixed_expense,
    monthly_flex_living: prof.monthly_flex_living,
    current_savings: prof.current_savings,
    safety_months_target: prof.safety_months_target,
    fraud_shield_enabled: true,
  };
  state.nearTermItems = prof.near_term_items.map((x) => ({ ...x }));
  state.memories = prof.initial_memories.map((x) => ({ ...x }));
  state.interests = [...prof.interests];
  state.oneOffAnswers = {};
  state.transactionsData = pBundle.transactions;
  state.bucketResult = pBundle.buckets;
  state.comparisonRows = pBundle.comparison;
  state.plansData = pBundle.plans;
  state.aiSummary = pBundle.plans.strategy_summary;
  state.periodLabel = "本月狀況";
  state.latestMonthSim = null;

  document.body.className = pid === "senior" ? "theme-senior" : "theme-fresh";
  document.getElementById("btn-mode-fresh").classList.toggle("active", pid === "fresh_grad");
  document.getElementById("btn-mode-senior").classList.toggle("active", pid === "senior");

  const displayName = prof.name.replace("（合成模擬角色）", "");
  document.getElementById("header-user-tag").textContent =
    pid === "senior"
      ? `${displayName} · 樂齡安心帳戶`
      : `${displayName} · 年輕理財帳戶`;

  document.getElementById("risk-separation-text").textContent =
    `${prof.risk_profile.spending_habit_note} ≠ ${prof.risk_profile.true_risk_tolerance}`;

  if (pid === "senior") {
    document.getElementById("ob-stage").value = "熟齡／退休穩健生活期";
    document.getElementById("ob-goal").value = "看懂目前資金安不安全、防範詐騙";
    document.getElementById("ob-interest").value = "高股息現金流";
    document.getElementById("ob-risk").value = "極保守：本金絕不能大幅縮水";
  } else {
    document.getElementById("ob-stage").value = "剛出社會 1–3 年新鮮人";
    document.getElementById("ob-goal").value = "先存滿保命錢，再找小額投資起點";
    document.getElementById("ob-interest").value = "科技趨勢";
    document.getElementById("ob-risk").value = "穩健偏保守：最多接受短期波動 15%";
  }

  syncInputsToForm();
  renderAll();
}

function switchPersona(pid) {
  stopSpeech();
  loadPersonaState(pid);
  populateScenariosAndExamples();
}

function switchTab(tabId) {
  document.querySelectorAll(".nav-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === tabId);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function switchInputPath(path) {
  const isA = path === "pathA";
  document.getElementById("btn-path-a").classList.toggle("active", isA);
  document.getElementById("btn-path-b").classList.toggle("active", !isA);
  document.getElementById("panel-path-a").style.display = isA ? "block" : "none";
  document.getElementById("panel-path-b").style.display = isA ? "none" : "block";
}

function syncInputsToForm() {
  document.getElementById("inp-income").value = state.currentInputs.monthly_income;
  document.getElementById("inp-fixed").value = state.currentInputs.monthly_fixed_expense;
  document.getElementById("inp-savings").value = state.currentInputs.current_savings;
  document.getElementById("inp-flex").value = state.currentInputs.monthly_flex_living;
  document.getElementById("inp-safety-months").value = String(state.currentInputs.safety_months_target);
}

function renderAll() {
  renderHome();
  renderMemories();
  renderTransactions();
  renderInterestChips();
  renderPlans();
}

function renderHome() {
  const prof = state.bootstrap.personas[state.personaId].profile;
  const displayName = prof.name.replace("（合成模擬角色）", "");
  const b = state.bucketResult;
  const cf = b.cashflow;
  const safety = b.buckets.safety;
  const near = b.buckets.near_term;
  const spare = b.buckets.spare.allocated;
  const isSenior = state.personaId === "senior";

  if (isSenior) {
    document.getElementById("hero-kicker").textContent = `${displayName} 您好 · ${state.periodLabel}`;
    document.getElementById("hero-big-number").textContent = fmt(safety.allocated);
    document.getElementById("hero-desc").textContent =
      `您的 ${state.currentInputs.safety_months_target} 個月保命錢已安全鎖定（達成 ${safety.completion_pct}%），不會拿去冒險。扣除近期醫療與修繕預備，還有 ${fmt(spare)} 安心餘裕。`;
    document.getElementById("hero-actions").innerHTML = `
      <button class="btn btn-white" onclick="speakSeniorSummary()">🔊 語音念給你聽</button>
      <button class="btn btn-ghost-light" onclick="openFamilyModal(false)">👨‍👩‍👧 傳給家人報平安</button>
    `;
    document.getElementById("voice-banner").style.display = "block";

    document.getElementById("home-metrics-grid").innerHTML = `
      <div class="metric-tile">
        <div class="metric-label">每月安心生活費</div>
        <div class="metric-val">${fmt(state.currentInputs.monthly_fixed_expense + cf.monthly_flex_living)}</div>
        <div class="muted">每月開銷安心夠用，還能存下 ${fmt(cf.monthly_saved)}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">大額轉帳護錢鎖</div>
        <div class="metric-val" style="color:var(--green);">保護開啟中</div>
        <div class="muted">陌生匯款或解定存會先幫您擋下來</div>
      </div>
    `;
  } else {
    document.getElementById("hero-kicker").textContent = `${displayName} · ${state.periodLabel}`;
    document.getElementById("hero-big-number").textContent = fmt(spare);
    document.getElementById("hero-desc").textContent =
      spare > 0
        ? `已經先幫你扣掉 ${state.currentInputs.safety_months_target} 個月保命錢和近期要花的費用，這筆 ${fmt(spare)} 是真正能自由安排的閒錢。`
        : `目前先全力把 ${state.currentInputs.safety_months_target} 個月保命錢存滿（還差 ${fmt(safety.gap + near.gap)}），暫時不急著投資。`;
    document.getElementById("hero-actions").innerHTML = `
      <button class="btn btn-white" onclick="switchTab('tab-plans')">看看這筆錢可以幹嘛 →</button>
      <button class="btn btn-ghost-light" onclick="switchTab('tab-guard')">轉帳前安全檢查</button>
    `;
    document.getElementById("voice-banner").style.display = "none";

    document.getElementById("home-metrics-grid").innerHTML = `
      <div class="metric-tile">
        <div class="metric-label">本月可支配餘額</div>
        <div class="metric-val">${fmt(cf.monthly_disposable)}</div>
        <div class="muted">扣掉彈性生活費，每月可存 ${fmt(cf.monthly_saved)}（${cf.savings_rate_pct}%）</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">${state.currentInputs.safety_months_target} 個月保命金進度</div>
        <div class="metric-val">${safety.completion_pct}%</div>
        <div class="muted">已備妥 ${fmt(safety.allocated)} / 目標 ${fmt(safety.target)}</div>
      </div>
    `;
  }

  // Three-bucket visual bar & readable rows
  const totalAlloc = Math.max(1, safety.allocated + near.allocated + spare);
  const pSafety = Math.round((safety.allocated / totalAlloc) * 100);
  const pNear = Math.round((near.allocated / totalAlloc) * 100);
  const pSpare = Math.max(0, 100 - pSafety - pNear);

  document.getElementById("bucket-bar").innerHTML = `
    <div class="seg-safety" style="width:${pSafety}%"></div>
    <div class="seg-near" style="width:${pNear}%"></div>
    <div class="seg-spare" style="width:${pSpare}%"></div>
  `;

  document.getElementById("bucket-rows").innerHTML = `
    <div class="bucket-row">
      <div>
        <div class="bucket-title"><span class="dot" style="background:#0f766e;"></span> 第一鍋：保命錢（安全鎖定區）</div>
        <div class="muted">${safety.gap > 0 ? `目標 ${fmt(safety.target)}，尚缺 ${fmt(safety.gap)}` : `已達標 ${state.currentInputs.safety_months_target} 個月生活安全底線`}</div>
      </div>
      <div class="bucket-amount" style="color:#0f766e;">${fmt(safety.allocated)}</div>
    </div>
    <div class="bucket-row">
      <div>
        <div class="bucket-title"><span class="dot" style="background:#f59e0b;"></span> 第二鍋：近期確定要花</div>
        <div class="muted">${state.nearTermItems.map((i) => escapeHtml(i.label)).join("、") || "尚無近期大筆開銷"}</div>
      </div>
      <div class="bucket-amount" style="color:#b45309;">${fmt(near.allocated)}</div>
    </div>
    <div class="bucket-row">
      <div>
        <div class="bucket-title"><span class="dot" style="background:#2563eb;"></span> 第三鍋：真的多出來的閒錢</div>
        <div class="muted">不會影響生活與緊急預備，可安心規劃用途</div>
      </div>
      <div class="bucket-amount" style="color:#1d4ed8;">${fmt(spare)}</div>
    </div>
  `;

  // Audit math & Comparison inside <details>
  document.getElementById("audit-steps-list").innerHTML = b.audit_steps
    .map((s) => `<li style="margin-bottom:6px;">${escapeHtml(s)}</li>`)
    .join("");

  document.getElementById("comparison-table-body").innerHTML = state.comparisonRows
    .map((r) => {
      const sign = r.delta > 0 ? "+" : "";
      const deltaStr = r.unit === "元" ? `${sign}${fmt(r.delta)}` : `${sign}${r.delta} ${r.unit}`;
      return `
        <tr>
          <td><strong>${escapeHtml(r.metric)}</strong></td>
          <td>${escapeHtml(r.before)}</td>
          <td><strong>${escapeHtml(r.after)}</strong></td>
          <td><span class="badge ${r.delta >= 0 ? "badge-ok" : "badge-warn"}">${escapeHtml(deltaStr)}</span></td>
        </tr>`;
    })
    .join("");

  // Near-term list in Setup tab
  document.getElementById("near-term-list").innerHTML =
    state.nearTermItems.length === 0
      ? `<p class="muted">目前沒有近期預計大額支出。</p>`
      : state.nearTermItems
          .map(
            (it) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid var(--border); gap:8px;">
            <div><strong>${escapeHtml(it.label)}</strong> <span class="muted">(${escapeHtml(it.due || "近期")})</span></div>
            <div style="display:flex; align-items:center; gap:10px;">
              <strong>${fmt(it.amount)}</strong>
              <button class="btn btn-sm" onclick="removeNearTermItem('${it.id}')">刪除</button>
            </div>
          </div>`
          )
          .join("");
}

async function applyThreeNumbers() {
  state.currentInputs.monthly_income = Number(document.getElementById("inp-income").value || 0);
  state.currentInputs.monthly_fixed_expense = Math.max(1000, Number(document.getElementById("inp-fixed").value || 1000));
  state.currentInputs.current_savings = Number(document.getElementById("inp-savings").value || 0);
  state.currentInputs.monthly_flex_living = Number(document.getElementById("inp-flex").value || 0);
  state.currentInputs.safety_months_target = Number(document.getElementById("inp-safety-months").value || 3);

  await recalculateFromBackend();
  switchTab("tab-home");
}

async function recalculateFromBackend() {
  const res = await apiPost("/api/calculate/buckets", {
    persona_id: state.personaId,
    ...state.currentInputs,
    near_term_items: state.nearTermItems,
  });
  state.bucketResult = res.buckets;
  state.comparisonRows = res.comparison;
  await refreshPlans(false);
  renderAll();
}

async function importMockTransactions() {
  await updateTransactionsFromBackend();
}

async function answerAnomaly(txId, isOneOff) {
  state.oneOffAnswers[txId] = isOneOff;
  await updateTransactionsFromBackend();
}

async function updateTransactionsFromBackend() {
  const res = await apiPost("/api/transactions/classify", {
    persona_id: state.personaId,
    one_off_answers: state.oneOffAnswers,
  });
  state.transactionsData = res;
  state.bucketResult = res.bucket_result;
  state.comparisonRows = res.comparison;
  state.currentInputs = { ...res.bucket_result.inputs };
  syncInputsToForm();
  await refreshPlans(false);
  renderAll();
}

function renderTransactions() {
  const data = state.transactionsData;
  if (!data) return;
  document.getElementById("anomaly-questions-box").innerHTML = data.anomaly_questions
    .map(
      (q) => `
      <div class="callout warn" style="margin-bottom: 12px;">
        <div style="font-weight: 800; margin-bottom: 8px;">❓ ${escapeHtml(q.question)}</div>
        <div style="display: flex; flex-wrap: wrap; gap: 8px;">
          <button class="btn btn-sm ${q.is_one_off ? "btn-primary" : ""}" onclick="answerAnomaly('${q.tx_id}', true)">是，只有這一次</button>
          <button class="btn btn-sm ${!q.is_one_off ? "btn-danger" : ""}" onclick="answerAnomaly('${q.tx_id}', false)">否，每個月都會花</button>
        </div>
      </div>`
    )
    .join("");

  document.getElementById("tx-table-body").innerHTML = data.transactions
    .map((tx) => {
      const amtStr = tx.amount >= 0 ? `+${fmt(tx.amount)}` : `-${fmt(Math.abs(tx.amount))}`;
      return `
        <tr>
          <td>${escapeHtml(tx.date)}</td>
          <td>${escapeHtml(tx.merchant)}</td>
          <td><span class="badge ${tx.type === "cash_lump" ? "badge-brand" : tx.is_anomaly ? "badge-warn" : "badge-ok"}">${escapeHtml(tx.category)}</span></td>
          <td style="font-weight:700;">${amtStr}</td>
        </tr>`;
    })
    .join("");
}

async function submitOnboarding() {
  const res = await apiPost("/api/agent/onboard", {
    persona_id: state.personaId,
    stage_choice: document.getElementById("ob-stage").value,
    goal_choice: document.getElementById("ob-goal").value,
    interest_choice: document.getElementById("ob-interest").value,
    risk_choice: document.getElementById("ob-risk").value,
    free_text: document.getElementById("ob-free").value,
  });
  state.memories = res.memories;
  state.interests = [res.recommended_interest];
  document.getElementById("risk-separation-text").textContent = res.risk_separation_notice;
  renderMemories();
  renderInterestChips();
  await refreshPlans(true);
}

function renderMemories() {
  document.getElementById("memory-list").innerHTML = state.memories
    .map((m) => {
      const isPending = m.status === "pending_confirm";
      return `
        <div class="mem-card">
          <div class="mem-top">
            <div>
              <span class="badge badge-brand">${escapeHtml(m.category || "記憶")}</span>
              <span class="badge ${isPending ? "badge-warn" : "badge-ok"}">${isPending ? "待你確認" : "已確認"}</span>
            </div>
            <div style="display:flex; gap:6px;">
              ${isPending ? `<button class="btn btn-sm btn-primary" onclick="confirmMemory('${m.id}')">確認</button>` : ""}
              <button class="btn btn-sm" onclick="editMemory('${m.id}')">修改</button>
              <button class="btn btn-sm" onclick="deleteMemory('${m.id}')">刪除</button>
            </div>
          </div>
          <div>${escapeHtml(m.content)}</div>
        </div>`;
    })
    .join("");
}

function confirmMemory(id) {
  const item = state.memories.find((m) => m.id === id);
  if (item) item.status = "confirmed";
  renderMemories();
}

function editMemory(id) {
  const item = state.memories.find((m) => m.id === id);
  if (!item) return;
  const updated = window.prompt("修改這條記憶內容：", item.content);
  if (updated !== null && updated.trim()) {
    item.content = updated.trim();
    item.status = "confirmed";
    renderMemories();
  }
}

function deleteMemory(id) {
  state.memories = state.memories.filter((m) => m.id !== id);
  renderMemories();
}

function addManualMemory() {
  const inp = document.getElementById("new-memory-input");
  const txt = inp.value.trim();
  if (!txt) return;
  state.memories.push({
    id: "mem-manual-" + Date.now(),
    content: txt,
    source: "手動補充",
    status: "confirmed",
    category: "個人備忘",
  });
  inp.value = "";
  renderMemories();
}

async function addNearTermItem() {
  const label = document.getElementById("new-nt-label").value.trim();
  const amount = Number(document.getElementById("new-nt-amount").value || 0);
  if (!label || amount <= 0) return;
  state.nearTermItems.push({ id: "nt-" + Date.now(), label, amount, due: "6 個月內" });
  document.getElementById("new-nt-label").value = "";
  document.getElementById("new-nt-amount").value = "";
  await recalculateFromBackend();
}

async function removeNearTermItem(id) {
  state.nearTermItems = state.nearTermItems.filter((x) => x.id !== id);
  await recalculateFromBackend();
}

function renderInterestChips() {
  document.getElementById("interest-chips").innerHTML = ALL_INTERESTS.map((tag) => {
    const active = state.interests[0] === tag;
    return `<button class="chip ${active ? "active" : ""}" onclick="selectInterest('${tag}')">${tag}</button>`;
  }).join("");
}

async function selectInterest(tag) {
  state.interests = [tag];
  renderInterestChips();
  await refreshPlans(true);
}

async function refreshPlans(useAiPolish) {
  const res = await apiPost("/api/plans/translate", {
    persona_id: state.personaId,
    interests: state.interests,
    bucket_result: state.bucketResult,
    use_ai_polish: useAiPolish,
  });
  state.plansData = res.plans;
  state.aiSummary = res.ai ? res.ai.ai_summary : res.plans.strategy_summary;
  renderPlans();
}

function renderPlans() {
  const p = state.plansData;
  if (!p) return;
  document.getElementById("plan-ai-summary").innerHTML = `<strong>白話建議：</strong>${escapeHtml(state.aiSummary)}`;
  document.getElementById("compliance-notice").textContent = p.compliance_guardrails.notice;

  document.getElementById("plan-cards-list").innerHTML = p.cards
    .map(
      (c) => `
      <div class="plan-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
          <span class="badge badge-brand">${escapeHtml(c.badge)}</span>
          <strong style="font-size:1.18rem; color:var(--brand);">${fmt(c.allocated_amount)}</strong>
        </div>
        <h3>${escapeHtml(c.title)}</h3>
        <div class="plan-q">
          <div class="plan-q-label">這是做什麼的</div>
          <div>${escapeHtml(c.what_it_is)}</div>
        </div>
        <div class="plan-q">
          <div class="plan-q-label">放 1–3 年大概會發生什麼</div>
          <div>${escapeHtml(c.horizon_1_3y)}</div>
        </div>
        <div class="plan-q">
          <div class="plan-q-label" style="color:var(--red);">最壞情況會怎樣</div>
          <div>${escapeHtml(c.worst_case)}</div>
        </div>
      </div>`
    )
    .join("");
}

function populateScenariosAndExamples() {
  const scSel = document.getElementById("scenario-select");
  scSel.innerHTML = Object.values(state.bootstrap.scenarios)
    .map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`)
    .join("");
  scSel.value = state.personaId === "senior" ? "senior_maturity" : "fresh_grad_shock";

  document.getElementById("scam-example-btns").innerHTML = state.bootstrap.scam_examples
    .map((ex) => `<button class="chip" onclick="fillScamExample('${ex.id}')">${escapeHtml(ex.title.split("：")[0])}</button>`)
    .join("");
}

async function runMonthSimulation() {
  const scenarioId = document.getElementById("scenario-select").value;
  const sim = await apiPost("/api/month/simulate", {
    persona_id: state.personaId,
    current_inputs: state.currentInputs,
    near_term_items: state.nearTermItems,
    scenario_id: scenarioId,
  });
  state.latestMonthSim = sim;

  document.getElementById("month-sim-result").innerHTML = `
    <div class="callout warn">
      <strong>遇到狀況：</strong>${escapeHtml(sim.scenario.life_event)}<br/>
      <strong>市場現況：</strong>${escapeHtml(sim.scenario.macro_news)}
    </div>
    <div class="callout ${sim.verdict.code === "STAY_THE_COURSE" ? "ok" : "danger"}">
      <div style="font-weight:900; font-size:1.05rem; margin-bottom:6px;">${escapeHtml(sim.verdict.badge)}</div>
      <p style="margin-bottom:12px;">${escapeHtml(sim.verdict.plain_conclusion)}</p>
      <button class="btn btn-primary" onclick="confirmMonthAdjustment()">✅ 同意，把我的帳戶更新為這個月狀況</button>
    </div>
  `;
}

async function confirmMonthAdjustment() {
  if (!state.latestMonthSim) return;
  const sim = state.latestMonthSim;
  state.currentInputs = { ...sim.verdict.updated_inputs };
  state.nearTermItems = sim.verdict.updated_near_term_items.map((x) => ({ ...x }));
  state.bucketResult = sim.after;
  state.comparisonRows = sim.comparison_rows;
  state.periodLabel = sim.scenario.month_label;
  syncInputsToForm();
  await refreshPlans(false);
  renderAll();
  switchTab("tab-home");
}

function resetMonthSimulation() {
  loadPersonaState(state.personaId);
  document.getElementById("month-sim-result").innerHTML = "";
}

function loadFraudPreset(presetId) {
  const preset = state.bootstrap.fraud_presets[presetId];
  if (!preset) return;
  document.getElementById("fg-source").value = preset.source_bucket;
  document.getElementById("fg-recipient-type").value = preset.recipient_type;
  document.getElementById("fg-recipient-name").value = preset.recipient_name;
  document.getElementById("fg-amount").value = preset.amount;
  document.getElementById("fg-broke-fd").checked = preset.broke_fd_recently;
  document.getElementById("fg-rapid-split").checked = preset.rapid_split_transfers;
  evaluateFraudGate();
}

async function evaluateFraudGate() {
  if (state.coolingCountdownInterval) {
    clearInterval(state.coolingCountdownInterval);
    state.coolingCountdownInterval = null;
  }
  const res = await apiPost("/api/fraud/evaluate", {
    tx_input: {
      source_bucket: document.getElementById("fg-source").value,
      recipient_type: document.getElementById("fg-recipient-type").value,
      recipient_name: document.getElementById("fg-recipient-name").value,
      amount: Number(document.getElementById("fg-amount").value || 0),
      broke_fd_recently: document.getElementById("fg-broke-fd").checked,
      rapid_split_transfers: document.getElementById("fg-rapid-split").checked,
    },
    bucket_result: state.bucketResult,
  });

  const signalsHtml = res.signals
    .map(
      (s) => `
      <div class="signal-item">
        <span>${s.severity === "high" ? "🔴" : s.severity === "medium" ? "🟡" : "🟢"}</span>
        <div>
          <strong>${escapeHtml(s.flag)}</strong>
          <div class="muted">${escapeHtml(s.detail)}</div>
        </div>
      </div>`
    )
    .join("");

  let actionArea = "";
  if (res.gate === "GREEN") {
    actionArea = `<div class="callout ok" style="margin-bottom:0;">✅ <strong>可直接正常付款／轉帳</strong>，系統不打擾。</div>`;
  } else if (res.gate === "YELLOW") {
    actionArea = `
      <div id="yellow-attest-box" class="callout warn" style="margin-bottom:0;">
        <strong>⏱️ 花 10 秒確認用途即可放行：</strong>
        <div class="form-group" style="margin-top:10px;">
          <label for="yellow-purpose">這筆轉帳用途是？</label>
          <select id="yellow-purpose">
            <option>面交二手物品（如機車／3C）</option>
            <option>室內裝潢／修繕訂金</option>
            <option>親友／同事代墊款項</option>
          </select>
        </div>
        <label style="display:flex; align-items:flex-start; gap:10px; font-weight:700; margin-bottom:12px;">
          <input id="yellow-confirm-chk" type="checkbox" style="width:20px; height:20px; margin-top:3px;" />
          我已親自核對對方實物與帳號，且沒有任何「投資老師／檢警」叫我保密轉帳。
        </label>
        <button class="btn btn-primary btn-block" onclick="completeYellowAttest()">🔓 確認無誤，立刻放行</button>
      </div>`;
  } else {
    window._lastRedAlertText = res.family_alert_text;
    actionArea = `
      <div class="callout danger" style="margin-bottom:0;">
        <div style="font-weight:900; font-size:1.08rem; margin-bottom:6px;">🛑 錢出去前已緊急暫停！</div>
        <p>${escapeHtml(res.safety_impact_note)}</p>
        <div style="background:#fff; padding:12px; border-radius:10px; border:1px solid #fca5a5; margin-bottom:12px;">
          ⏳ <strong>24 小時冷靜保護倒數：</strong> <span id="cooling-timer" class="mono" style="font-weight:900;">23:59:58</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">
          <button class="btn btn-primary btn-block" onclick="openFamilyModal(true)">📲 傳這筆警示給家人／銀行專員看</button>
          <button class="btn btn-danger btn-block" onclick="alert('請直接用手機撥打 165 反詐騙專線查證！')">📞 撥打 165 反詐騙查證</button>
        </div>
      </div>`;
  }

  document.getElementById("fraud-gate-output").innerHTML = `
    <div class="gate-box gate-${res.gate}">
      <span class="badge ${res.gate === "GREEN" ? "badge-ok" : res.gate === "YELLOW" ? "badge-warn" : "badge-bad"}" style="margin-bottom:8px;">${escapeHtml(res.gate_label)}</span>
      <h3>${escapeHtml(res.headline)}</h3>
      <p>${escapeHtml(res.plain_explanation)}</p>
      ${signalsHtml}
      ${actionArea}
    </div>
  `;

  if (res.gate === "RED") {
    let sec = 24 * 3600 - 2;
    state.coolingCountdownInterval = setInterval(() => {
      sec = Math.max(0, sec - 1);
      const h = String(Math.floor(sec / 3600)).padStart(2, "0");
      const m = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
      const s = String(sec % 60).padStart(2, "0");
      const el = document.getElementById("cooling-timer");
      if (el) el.textContent = `${h}:${m}:${s}`;
    }, 1000);
  }
}

function completeYellowAttest() {
  const chk = document.getElementById("yellow-confirm-chk");
  if (!chk || !chk.checked) {
    window.alert("請先勾選確認「已親自核對且無人催促保密」。");
    return;
  }
  const purpose = document.getElementById("yellow-purpose").value;
  document.getElementById("yellow-attest-box").outerHTML = `
    <div class="callout ok" style="margin-bottom:0;">
      ✅ <strong>已放行這筆轉帳</strong>（用途紀錄：${escapeHtml(purpose)}）。
    </div>
  `;
}

function fillScamExample(exId) {
  const ex = state.bootstrap.scam_examples.find((x) => x.id === exId);
  if (ex) {
    document.getElementById("scam-pitch-input").value = ex.text;
    runScamMirror();
  }
}

async function runScamMirror() {
  const res = await apiPost("/api/fraud/scam-mirror", {
    pitch_text: document.getElementById("scam-pitch-input").value,
    bucket_result: state.bucketResult,
  });
  const isRisk = res.verdict === "HIGH_SCAM_RISK";
  const flagsHtml = res.red_flags
    .map(
      (f) => `
      <div class="signal-item">
        <span>🚨</span>
        <div><strong>${escapeHtml(f.title)}</strong><div class="muted">${escapeHtml(f.reason)}</div></div>
      </div>`
    )
    .join("");

  document.getElementById("scam-mirror-output").innerHTML = `
    <div class="gate-box ${isRisk ? "gate-RED" : "gate-GREEN"}">
      <span class="badge ${isRisk ? "badge-bad" : "badge-ok"}" style="margin-bottom:8px;">${escapeHtml(res.verdict_label)}</span>
      ${flagsHtml}
      <div class="callout ${isRisk ? "danger" : "ok"}" style="margin-bottom:0;">
        <strong>對比你目前的真實三鍋現金流：</strong><br/>
        ${escapeHtml(res.ai ? res.ai.ai_summary : res.cashflow_reality_check)}
      </div>
    </div>
  `;
}

function speakSeniorSummary() {
  const b = state.bucketResult;
  const safety = b.buckets.safety;
  const cf = b.cashflow;
  const msg = `陳女士您好，您目前的安全保命錢已經存滿 ${fmt(safety.allocated)}，完全鎖定保護中。您每個月可以安心使用的生活費總共是 ${fmt(state.currentInputs.monthly_fixed_expense + cf.monthly_flex_living)}。系統也已經開啟大額轉帳保護，如果有人叫您解約定存轉給陌生人，我們會先幫您擋下來。`;
  document.getElementById("voice-subtitle").textContent = "播報中：" + msg;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg);
    utter.lang = "zh-TW";
    utter.rate = 0.88;
    window.speechSynthesis.speak(utter);
  }
}

function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  const el = document.getElementById("voice-subtitle");
  if (el) el.textContent = "點上方「語音念給你聽」，系統會用白話慢速念出您目前的存款與生活費。";
}

function openFamilyModal(fromRedAlert = false) {
  const prof = state.bootstrap.personas[state.personaId].profile;
  const b = state.bucketResult;
  const txt =
    fromRedAlert && window._lastRedAlertText
      ? window._lastRedAlertText + `\n\n${prof.family_summary_contact}`
      : `【First Pay 安心關懷摘要】\n• 帳戶：${prof.name.replace("（合成模擬角色）", "")}（${prof.account_alias}）\n• 保命錢（安全鎖定）：${fmt(b.buckets.safety.allocated)}（達成 ${b.buckets.safety.completion_pct}%）\n• 近期預備：${fmt(b.buckets.near_term.allocated)}\n• 安心餘裕：${fmt(b.buckets.spare.allocated)}\n• 每月安心生活費：${fmt(state.currentInputs.monthly_fixed_expense + b.cashflow.monthly_flex_living)}\n• 大額轉帳保護：已開啟\n• ${prof.family_summary_contact}`;
  document.getElementById("family-summary-text").value = txt;
  document.getElementById("family-modal").classList.add("open");
}

function closeFamilyModal() {
  document.getElementById("family-modal").classList.remove("open");
}

function copyFamilySummary() {
  const ta = document.getElementById("family-summary-text");
  ta.select();
  navigator.clipboard?.writeText(ta.value);
  window.alert("已複製摘要內容，可直接貼給家人或銀行專員！");
}

window.addEventListener("DOMContentLoaded", initApp);
