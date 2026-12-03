/**
 * First Pay — Frontend Interactive Application Controller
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
  periodLabel: "第 1 期：本月基準",
  latestMonthSim: null,
  yellowAttested: false,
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
  } catch (err) {
    state.staticMode = true;
    return window.FirstPayFallback.handleApi(url, payload);
  }
}

async function initApp() {
  let data = null;
  if (window.location.protocol !== "file:") {
    try {
      const resp = await fetch("/api/bootstrap");
      if (resp.ok) {
        data = await resp.json();
      }
    } catch (_) {
      data = null;
    }
  }
  if (!data || !data.ok) {
    state.staticMode = true;
    data = window.FirstPayFallback.bootstrap();
  }
  state.bootstrap = data;
  updateBedrockPill(data.bedrock);
  loadPersonaState("fresh_grad");
  populateScenariosAndExamples();
  loadFraudPreset("green_laptop");
  if (data.scam_examples && data.scam_examples.length > 0) {
    document.getElementById("scam-pitch-input").value = data.scam_examples[0].text;
  }
}

function updateBedrockPill(bedrock) {
  const pill = document.getElementById("pill-ai-status");
  if (!bedrock) return;
  if (bedrock.live_ready) {
    pill.className = "pill pill-ai-live";
    pill.textContent = `🟢 Bedrock Live (${bedrock.model_id})`;
  } else if (state.staticMode) {
    pill.className = "pill pill-ai-mock";
    pill.textContent = "🌐 純靜態雲端互動模式";
  } else {
    pill.className = "pill pill-ai-mock";
    pill.textContent = "⚙️ 本機確定性＋Mock 備援";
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
  state.aiSummary = `白話總結：${pBundle.plans.strategy_summary}`;
  state.periodLabel = "第 1 期：本月基準";
  state.latestMonthSim = null;

  // Theme morphing
  document.body.className = pid === "senior" ? "theme-senior" : "theme-fresh";
  document.getElementById("btn-mode-fresh").classList.toggle("active", pid === "fresh_grad");
  document.getElementById("btn-mode-senior").classList.toggle("active", pid === "senior");
  document.getElementById("period-label").textContent = state.periodLabel;
  document.getElementById("risk-separation-text").textContent =
    `${prof.risk_profile.spending_habit_note} ≠ ${prof.risk_profile.true_risk_tolerance}`;

  // Sync onboarding dropdown defaults for persona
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

  // Sync Path A form fields
  syncInputsToForm();
  renderAll();
}

function switchPersona(pid) {
  stopSpeech();
  loadPersonaState(pid);
  populateScenariosAndExamples();
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === tabId);
  });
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
  renderHero();
  renderMemories();
  renderTransactions();
  renderBucketsAndComparison();
  renderInterestChips();
  renderPlans();
}

function renderHero() {
  const prof = state.bootstrap.personas[state.personaId].profile;
  const b = state.bucketResult;
  const cf = b.cashflow;
  const safety = b.buckets.safety;
  const spare = b.buckets.spare.allocated;
  const isSenior = state.personaId === "senior";

  document.getElementById("hero-badge").textContent = isSenior
    ? `🌿 長輩／熟齡安心介面 · ${prof.account_alias}`
    : `🎓 新鮮人清爽介面 · ${prof.account_alias}`;
  document.getElementById("hero-title").textContent = isSenior
    ? `${prof.name}您好，您的資金安全防護目前全部正常`
    : `${prof.name} 的白話理財總覽`;
  document.getElementById("hero-subtitle").textContent = `${prof.stage} ｜ ${state.periodLabel}`;

  const actionsEl = document.getElementById("hero-actions");
  if (isSenior) {
    actionsEl.innerHTML = `
      <button class="btn btn-primary" onclick="openFamilyModal()">👨‍👩‍👧 傳給家人／理專看一眼</button>
      <button class="btn btn-warn" onclick="switchTab('tab-fraud')">🛡️ 測試防詐大額保護</button>
    `;
    document.getElementById("voice-banner").style.display = "flex";
  } else {
    actionsEl.innerHTML = `
      <button class="btn btn-primary" onclick="switchTab('tab-plans')">💡 我的閒錢可以幹嘛</button>
      <button class="btn" onclick="switchTab('tab-month')">⏩ 推進到下個月測試</button>
    `;
    document.getElementById("voice-banner").style.display = "none";
  }

  const grid = document.getElementById("spotlight-grid");
  if (isSenior) {
    grid.innerHTML = `
      <div class="spot-card">
        <div class="spot-label">🛡️ 存款安全底線（${state.currentInputs.safety_months_target} 個月保命錢）</div>
        <div class="spot-value">${fmt(safety.allocated)}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${safety.completion_pct}%"></div></div>
        <div class="spot-sub">安全鎖定達成率 <strong>${safety.completion_pct}%</strong>（不進高風險投資）</div>
      </div>
      <div class="spot-card">
        <div class="spot-label">🍲 每月安心生活費</div>
        <div class="spot-value">${fmt(state.currentInputs.monthly_fixed_expense + cf.monthly_flex_living)}</div>
        <div class="spot-sub">含固定開銷 ${fmt(state.currentInputs.monthly_fixed_expense)} ＋ 彈性零用 ${fmt(cf.monthly_flex_living)}；每月還可存 ${fmt(cf.monthly_saved)}</div>
      </div>
      <div class="spot-card">
        <div class="spot-label">🔒 防詐與大額轉帳保護</div>
        <div class="spot-value" style="color: var(--green);">已開啟護錢鎖</div>
        <div class="spot-sub">另備醫療與修繕預備 ${fmt(b.buckets.near_term.allocated)}；安心餘裕 ${fmt(spare)}</div>
      </div>
    `;
  } else {
    grid.innerHTML = `
      <div class="spot-card">
        <div class="spot-label">💳 本月可支配餘額</div>
        <div class="spot-value">${fmt(cf.monthly_disposable)}</div>
        <div class="spot-sub">扣掉彈性生活費 ${fmt(cf.monthly_flex_living)} 後，每月穩定存下 <strong>${fmt(cf.monthly_saved)}</strong>（儲蓄率 ${cf.savings_rate_pct}%）</div>
      </div>
      <div class="spot-card">
        <div class="spot-label">🛡️ ${state.currentInputs.safety_months_target} 個月備用金進度</div>
        <div class="spot-value">${safety.completion_pct}%</div>
        <div class="progress-track"><div class="progress-fill" style="width:${safety.completion_pct}%"></div></div>
        <div class="spot-sub">已備妥 ${fmt(safety.allocated)} / 目標 ${fmt(safety.target)}（純保命 ${safety.months_covered} 個月）</div>
      </div>
      <div class="spot-card">
        <div class="spot-label">🌱 小額投資起點（第三鍋閒錢）</div>
        <div class="spot-value">${fmt(spare)}</div>
        <div class="spot-sub">${spare > 0 ? `核心穩健 ${fmt(spare * 0.8)} ＋ 興趣衛星 ${fmt(spare * 0.2)}` : "目前先優先把保命鍋補滿，暫不冒險"}</div>
      </div>
    `;
  }
}

async function applyThreeNumbers() {
  state.currentInputs.monthly_income = Number(document.getElementById("inp-income").value || 0);
  state.currentInputs.monthly_fixed_expense = Math.max(1000, Number(document.getElementById("inp-fixed").value || 1000));
  state.currentInputs.current_savings = Number(document.getElementById("inp-savings").value || 0);
  state.currentInputs.monthly_flex_living = Number(document.getElementById("inp-flex").value || 0);
  state.currentInputs.safety_months_target = Number(document.getElementById("inp-safety-months").value || 3);

  await recalculateFromBackend();
}

async function recalculateFromBackend() {
  try {
    const res = await apiPost("/api/calculate/buckets", {
      persona_id: state.personaId,
      ...state.currentInputs,
      near_term_items: state.nearTermItems,
    });
    state.bucketResult = res.buckets;
    state.comparisonRows = res.comparison;
  } catch (e) {
    state.bucketResult = window.FirstPayFallback.calculateBuckets({
      ...state.currentInputs,
      near_term_items: state.nearTermItems,
    });
  }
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
  try {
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
  } catch (err) {
    console.error(err);
  }
}

function renderTransactions() {
  const data = state.transactionsData;
  if (!data) return;
  const qBox = document.getElementById("anomaly-questions-box");
  qBox.innerHTML = data.anomaly_questions
    .map(
      (q) => `
      <div class="alert-box warn" style="margin-bottom: 10px;">
        <div style="font-weight: 800; margin-bottom: 6px;">❓ 僅問一次異常確認：${escapeHtml(q.question)}</div>
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
          <button class="btn btn-sm ${q.is_one_off ? "btn-primary" : ""}" onclick="answerAnomaly('${q.tx_id}', true)">
            ✅ 是，一次性（不計入每月固定開銷）
          </button>
          <button class="btn btn-sm ${!q.is_one_off ? "btn-danger" : ""}" onclick="answerAnomaly('${q.tx_id}', false)">
            🔁 否，每月固定會花
          </button>
        </div>
      </div>`
    )
    .join("");

  const tbody = document.getElementById("tx-table-body");
  tbody.innerHTML = data.transactions
    .map((tx) => {
      const amtStr = tx.amount >= 0 ? `+${fmt(tx.amount)}` : `-${fmt(Math.abs(tx.amount))}`;
      const color = tx.amount >= 0 ? "var(--green)" : "var(--ink)";
      const note = tx.resolved_note ? `<div class="muted" style="font-size:0.78rem;">${escapeHtml(tx.resolved_note)}</div>` : "";
      return `
        <tr>
          <td>${escapeHtml(tx.date)}</td>
          <td>${escapeHtml(tx.merchant)}${note}</td>
          <td><span class="badge ${tx.type === "cash_lump" ? "badge-brand" : tx.is_anomaly ? "badge-warn" : "badge-neutral"}">${escapeHtml(tx.category)}</span></td>
          <td style="font-weight: 700; color: ${color};">${amtStr}</td>
        </tr>`;
    })
    .join("");
}

async function submitOnboarding() {
  const payload = {
    persona_id: state.personaId,
    stage_choice: document.getElementById("ob-stage").value,
    goal_choice: document.getElementById("ob-goal").value,
    interest_choice: document.getElementById("ob-interest").value,
    risk_choice: document.getElementById("ob-risk").value,
    free_text: document.getElementById("ob-free").value,
  };
  try {
    const res = await apiPost("/api/agent/onboard", payload);
    state.memories = res.memories;
    state.interests = [res.recommended_interest];
    document.getElementById("risk-separation-text").textContent = res.risk_separation_notice;
    renderMemories();
    renderInterestChips();
    await refreshPlans(true);
  } catch (err) {
    console.error(err);
  }
}

function renderMemories() {
  const container = document.getElementById("memory-list");
  container.innerHTML = state.memories
    .map((m) => {
      const isPending = m.status === "pending_confirm";
      return `
        <div class="memory-item">
          <div class="memory-meta">
            <div>
              <span class="badge badge-neutral">${escapeHtml(m.source)}</span>
              <span class="badge ${isPending ? "badge-warn" : "badge-ok"}">${isPending ? "⏳ 待確認推論" : "✅ 已確認"}</span>
              <span class="badge badge-brand">${escapeHtml(m.category || "記憶")}</span>
            </div>
            <div style="display: flex; gap: 6px;">
              ${isPending ? `<button class="btn btn-sm btn-primary" onclick="confirmMemory('${m.id}')">確認</button>` : ""}
              <button class="btn btn-sm" onclick="editMemory('${m.id}')">編輯</button>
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
  const updated = window.prompt("修改這條 AI 記憶內容：", item.content);
  if (updated !== null && updated.trim()) {
    item.content = updated.trim();
    item.source = "用戶手動修改";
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
    source: "用戶手動補充",
    status: "confirmed",
    category: "個人備忘",
  });
  inp.value = "";
  renderMemories();
}

function renderBucketsAndComparison() {
  const b = state.bucketResult;
  const safety = b.buckets.safety;
  const near = b.buckets.near_term;
  const spare = b.buckets.spare;
  const totalAlloc = Math.max(1, safety.allocated + near.allocated + spare.allocated);

  const pSafety = Math.round((safety.allocated / totalAlloc) * 100);
  const pNear = Math.round((near.allocated / totalAlloc) * 100);
  const pSpare = Math.max(0, 100 - pSafety - pNear);

  document.getElementById("bucket-bar").innerHTML = `
    ${pSafety > 0 ? `<div class="seg-safety" style="width:${pSafety}%">保命 ${pSafety}%</div>` : ""}
    ${pNear > 0 ? `<div class="seg-near" style="width:${pNear}%">近期 ${pNear}%</div>` : ""}
    ${pSpare > 0 ? `<div class="seg-spare" style="width:${pSpare}%">閒錢 ${pSpare}%</div>` : ""}
  `;

  document.getElementById("bucket-cards-grid").innerHTML = `
    <div class="spot-card" style="border-top: 4px solid #0f766e;">
      <div class="spot-label">🛡️ ${escapeHtml(safety.name)}</div>
      <div class="spot-value">${fmt(safety.allocated)}</div>
      <div class="progress-track"><div class="progress-fill" style="width:${safety.completion_pct}%"></div></div>
      <div class="spot-sub">目標：${fmt(safety.target)}（${safety.completion_pct}% 達標）${safety.gap > 0 ? `<br><strong style="color:var(--red);">尚缺 ${fmt(safety.gap)}</strong>` : "<br>✅ 安全鎖定完成"}</div>
    </div>
    <div class="spot-card" style="border-top: 4px solid #f59e0b;">
      <div class="spot-label">📅 ${escapeHtml(near.name)}</div>
      <div class="spot-value" style="color: #b45309;">${fmt(near.allocated)}</div>
      <div class="spot-sub">計畫預留總額：${fmt(near.target)}${near.gap > 0 ? `<br><strong style="color:var(--red);">尚缺 ${fmt(near.gap)}</strong>` : "<br>✅ 近期花費已全額預備"}</div>
    </div>
    <div class="spot-card" style="border-top: 4px solid #3b82f6;">
      <div class="spot-label">🌱 ${escapeHtml(spare.name)}</div>
      <div class="spot-value" style="color: #1d4ed8;">${fmt(spare.allocated)}</div>
      <div class="spot-sub">總存款扣掉前兩鍋後的純餘裕，可用於「核心穩健＋小額興趣衛星」</div>
    </div>
  `;

  document.getElementById("audit-steps-list").innerHTML = b.audit_steps
    .map((s) => `<li style="margin-bottom:4px;">${escapeHtml(s)}</li>`)
    .join("");

  // Near-term list
  document.getElementById("near-term-list").innerHTML =
    state.nearTermItems.length === 0
      ? `<p class="muted">目前無近期預計大額支出。</p>`
      : state.nearTermItems
          .map(
            (it) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid var(--border);">
            <div><strong>${escapeHtml(it.label)}</strong> <span class="badge badge-neutral">${escapeHtml(it.due || "近期")}</span></div>
            <div style="display:flex; align-items:center; gap:10px;">
              <strong>${fmt(it.amount)}</strong>
              <button class="btn btn-sm" onclick="removeNearTermItem('${it.id}')">移除</button>
            </div>
          </div>`
          )
          .join("");

  // Comparison table
  document.getElementById("comparison-table-body").innerHTML = state.comparisonRows
    .map((r) => {
      const sign = r.delta > 0 ? "+" : "";
      const badgeCls = r.delta > 0 ? "badge-ok" : r.delta < 0 ? "badge-warn" : "badge-neutral";
      const deltaStr = r.unit === "元" ? `${sign}${fmt(r.delta)}` : `${sign}${r.delta} ${r.unit}`;
      return `
        <tr>
          <td><strong>${escapeHtml(r.metric)}</strong></td>
          <td>${escapeHtml(r.before)}</td>
          <td><strong>${escapeHtml(r.after)}</strong></td>
          <td><span class="badge ${badgeCls}">${escapeHtml(deltaStr)}</span></td>
        </tr>`;
    })
    .join("");
}

function toggleAuditDrawer() {
  const el = document.getElementById("audit-drawer");
  el.style.display = el.style.display === "none" ? "block" : "none";
}

async function addNearTermItem() {
  const label = document.getElementById("new-nt-label").value.trim();
  const amount = Number(document.getElementById("new-nt-amount").value || 0);
  if (!label || amount <= 0) return;
  state.nearTermItems.push({
    id: "nt-" + Date.now(),
    label,
    amount,
    due: "6 個月內",
  });
  document.getElementById("new-nt-label").value = "";
  document.getElementById("new-nt-amount").value = "";
  await recalculateFromBackend();
}

async function removeNearTermItem(id) {
  state.nearTermItems = state.nearTermItems.filter((x) => x.id !== id);
  await recalculateFromBackend();
}

function renderInterestChips() {
  const box = document.getElementById("interest-chips");
  box.innerHTML = ALL_INTERESTS.map((tag) => {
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
  try {
    const res = await apiPost("/api/plans/translate", {
      persona_id: state.personaId,
      interests: state.interests,
      bucket_result: state.bucketResult,
      use_ai_polish: useAiPolish,
    });
    state.plansData = res.plans;
    state.aiSummary = `${res.ai.ai_summary}（引擎：${res.ai.engine_used}）`;
  } catch (err) {
    console.error(err);
  }
  renderPlans();
}

function renderPlans() {
  const p = state.plansData;
  if (!p) return;
  document.getElementById("plan-ai-summary").innerHTML = `<strong>🤖 白話翻譯總結：</strong> ${escapeHtml(state.aiSummary)}`;
  document.getElementById("compliance-notice").textContent = p.compliance_guardrails.notice;

  document.getElementById("plan-cards-grid").innerHTML = p.cards
    .map(
      (c) => `
      <div class="plan-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span class="badge badge-brand">${escapeHtml(c.badge)}</span>
          <strong>${fmt(c.allocated_amount)}</strong>
        </div>
        <h3>${escapeHtml(c.title)}</h3>
        <div>
          <div class="plan-section-label">1. 這是做什麼的</div>
          <div>${escapeHtml(c.what_it_is)}</div>
        </div>
        <div>
          <div class="plan-section-label">2. 放 1–3 年大概會發生什麼</div>
          <div>${escapeHtml(c.horizon_1_3y)}</div>
        </div>
        <div>
          <div class="plan-section-label">3. 最壞情況會怎樣</div>
          <div style="color: var(--red);">${escapeHtml(c.worst_case)}</div>
        </div>
      </div>`
    )
    .join("");
}

function populateScenariosAndExamples() {
  const scSel = document.getElementById("scenario-select");
  const scenarios = Object.values(state.bootstrap.scenarios);
  scSel.innerHTML = scenarios
    .map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`)
    .join("");
  if (state.personaId === "senior") {
    scSel.value = "senior_maturity";
  } else {
    scSel.value = "fresh_grad_shock";
  }

  const exBox = document.getElementById("scam-example-btns");
  exBox.innerHTML = state.bootstrap.scam_examples
    .map(
      (ex) => `<button class="btn btn-sm" onclick="fillScamExample('${ex.id}')">${escapeHtml(ex.title)}</button>`
    )
    .join("");
}

async function runMonthSimulation() {
  const scenarioId = document.getElementById("scenario-select").value;
  try {
    const sim = await apiPost("/api/month/simulate", {
      persona_id: state.personaId,
      current_inputs: state.currentInputs,
      near_term_items: state.nearTermItems,
      scenario_id: scenarioId,
    });
    state.latestMonthSim = sim;

    const compHtml = sim.comparison_rows
      .map(
        (r) => `<tr>
          <td>${escapeHtml(r.metric)}</td>
          <td>${escapeHtml(r.before)}</td>
          <td><strong>${escapeHtml(r.after)}</strong></td>
          <td><span class="badge ${r.delta >= 0 ? "badge-ok" : "badge-warn"}">${r.delta >= 0 ? "+" : ""}${r.unit === "元" ? fmt(r.delta) : r.delta + " " + r.unit}</span></td>
        </tr>`
      )
      .join("");

    document.getElementById("month-sim-result").innerHTML = `
      <div class="grid-2" style="margin-bottom:14px;">
        <div class="alert-box warn">
          <strong>📌 生活事件發生：</strong><br/>${escapeHtml(sim.scenario.life_event)}
        </div>
        <div class="alert-box">
          <strong>📰 總經時事掃描：</strong><br/>${escapeHtml(sim.scenario.macro_news)}
        </div>
      </div>

      <div class="alert-box ${sim.verdict.code === "STAY_THE_COURSE" ? "ok" : "danger"}">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
          <span class="badge ${sim.verdict.code === "STAY_THE_COURSE" ? "badge-ok" : "badge-bad"}">${escapeHtml(sim.verdict.badge)}</span>
          <button class="btn btn-primary" onclick="confirmMonthAdjustment()">✅ 同意，確認調整本月配置</button>
        </div>
        <div style="font-size:1.03rem; font-weight:700;">${escapeHtml(sim.verdict.plain_conclusion)}</div>
      </div>

      <table>
        <thead><tr><th>項目</th><th>本月（調整前）</th><th>下月（事件後重算）</th><th>變化</th></tr></thead>
        <tbody>${compHtml}</tbody>
      </table>
    `;
  } catch (err) {
    console.error(err);
  }
}

async function confirmMonthAdjustment() {
  if (!state.latestMonthSim) return;
  const sim = state.latestMonthSim;
  state.currentInputs = { ...sim.verdict.updated_inputs };
  state.nearTermItems = sim.verdict.updated_near_term_items.map((x) => ({ ...x }));
  state.bucketResult = sim.after;
  state.comparisonRows = sim.comparison_rows;
  state.periodLabel = sim.scenario.month_label;
  document.getElementById("period-label").textContent = state.periodLabel;
  document.getElementById("comparison-badge").textContent = "上月 vs 本月事件調整後";
  syncInputsToForm();
  await refreshPlans(false);
  renderAll();

  state.memories.unshift({
    id: "mem-sim-" + Date.now(),
    content: `已於「${sim.scenario.month_label}」確認微調建議：${sim.verdict.badge}`,
    source: "低頻體檢確認",
    status: "confirmed",
    category: "月度決策",
  });
  renderMemories();
  window.alert("已確認調整！首頁、三鍋水位與白話翻譯方案已全部同步更新。");
}

function resetMonthSimulation() {
  loadPersonaState(state.personaId);
  document.getElementById("month-sim-result").innerHTML = `
    <div class="alert-box ok">已重設回「第 1 期：本月基準」。可隨時再次模擬推進。</div>
  `;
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
  state.yellowAttested = false;

  const txInput = {
    source_bucket: document.getElementById("fg-source").value,
    recipient_type: document.getElementById("fg-recipient-type").value,
    recipient_name: document.getElementById("fg-recipient-name").value,
    amount: Number(document.getElementById("fg-amount").value || 0),
    broke_fd_recently: document.getElementById("fg-broke-fd").checked,
    rapid_split_transfers: document.getElementById("fg-rapid-split").checked,
  };

  try {
    const res = await apiPost("/api/fraud/evaluate", {
      tx_input: txInput,
      bucket_result: state.bucketResult,
    });
    renderFraudGateResult(res);
  } catch (err) {
    console.error(err);
  }
}

function renderFraudGateResult(res) {
  const out = document.getElementById("fraud-gate-output");
  const signalsHtml = res.signals
    .map(
      (s) => `
      <div class="signal-row">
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
    actionArea = `<div class="alert-box ok" style="margin-top:12px; margin-bottom:0;">✅ <strong>銀行交易已直接放行（0 秒無摩擦）</strong> — 不耽誤您的正常消費或付房租。</div>`;
  } else if (res.gate === "YELLOW") {
    actionArea = `
      <div id="yellow-attest-box" class="alert-box warn" style="margin-top:12px; margin-bottom:0;">
        <strong>⏱️ 10 秒快速自證確認（點完即放行，不把好人卡死）：</strong>
        <div class="form-row" style="margin-top:8px;">
          <label for="yellow-purpose">1. 這筆轉帳用途是？</label>
          <select id="yellow-purpose">
            <option>面交二手物品（如機車／3C）</option>
            <option>室內裝潢／修繕訂金</option>
            <option>親友／同事代墊款項</option>
          </select>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-weight:700; margin-bottom:10px;">
          <input id="yellow-confirm-chk" type="checkbox" /> 2. 我已親自核對對方實物與帳號，且沒有任何「投資老師／檢警」叫我保密轉帳。
        </label>
        <button class="btn btn-primary" onclick="completeYellowAttest()">🔓 完成 10 秒確認，立刻放行</button>
      </div>`;
  } else {
    actionArea = `
      <div class="alert-box danger" style="margin-top:12px; margin-bottom:0;">
        <div style="font-size:1.05rem; font-weight:900; margin-bottom:6px;">🛑 已於按下確認轉帳前強制暫停！</div>
        <p>${escapeHtml(res.safety_impact_note)}</p>
        <div style="background:#fff; padding:10px 12px; border-radius:10px; border:1px solid #fca5a5; margin-bottom:10px;">
          ⏳ <strong>24 小時冷靜延遲鎖已啟動：</strong> 剩餘冷靜時間 <span id="cooling-timer" class="mono" style="font-weight:900;">23:59:58</span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button class="btn btn-primary" onclick="openFamilyModal(true)">📲 一鍵傳摘要給家人／銀行專員看</button>
          <button class="btn btn-danger" onclick="alert('請直接用手機撥打 165 反詐騙專線，或聯絡華南模擬防詐關懷專員查證！')">📞 165 反詐騙查證指引</button>
        </div>
      </div>`;
    window._lastRedAlertText = res.family_alert_text;
  }

  out.innerHTML = `
    <div class="gate-result gate-${res.gate}">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <span class="badge ${res.gate === "GREEN" ? "badge-ok" : res.gate === "YELLOW" ? "badge-warn" : "badge-bad"}">${escapeHtml(res.gate_label)}</span>
        <span class="muted">行為風險分數：<strong>${res.risk_score} / 100</strong></span>
      </div>
      <h3 style="margin-bottom:6px;">${escapeHtml(res.headline)}</h3>
      <p>${escapeHtml(res.plain_explanation)}</p>
      <div>${signalsHtml}</div>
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
    <div class="alert-box ok" style="margin-top:12px; margin-bottom:0;">
      ✅ <strong>10 秒自證完成，已立即放行轉帳！</strong><br/>
      已記錄用途「${escapeHtml(purpose)}」，系統保留完整安全留證，不耽誤您的正常交易。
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
  const text = document.getElementById("scam-pitch-input").value;
  try {
    const res = await apiPost("/api/fraud/scam-mirror", {
      pitch_text: text,
      bucket_result: state.bucketResult,
    });
    const isRisk = res.verdict === "HIGH_SCAM_RISK";
    const flagsHtml = res.red_flags
      .map(
        (f) => `
        <div class="signal-row">
          <span>🚨</span>
          <div><strong>${escapeHtml(f.title)}</strong><div class="muted">${escapeHtml(f.reason)}</div></div>
        </div>`
      )
      .join("");

    document.getElementById("scam-mirror-output").innerHTML = `
      <div class="gate-result ${isRisk ? "gate-RED" : "gate-GREEN"}">
        <span class="badge ${isRisk ? "badge-bad" : "badge-ok"}" style="margin-bottom:8px;">${escapeHtml(res.verdict_label)}</span>
        ${flagsHtml}
        <div class="alert-box ${isRisk ? "danger" : "ok"}" style="margin-top:10px; margin-bottom:0;">
          <strong>💰 對比你自己的真實三鍋現金流：</strong><br/>
          ${escapeHtml(res.ai ? res.ai.ai_summary : res.cashflow_reality_check)}
        </div>
      </div>
    `;
  } catch (err) {
    console.error(err);
  }
}

// Voice Readout for Senior Mode
function speakSeniorSummary() {
  const b = state.bucketResult;
  const safety = b.buckets.safety;
  const cf = b.cashflow;
  const msg = `陳阿姨您好，您目前的安全保命錢已經存滿 ${fmt(safety.allocated)}，完全鎖定保護中。您每個月可以安心使用的生活費總共是 ${fmt(state.currentInputs.monthly_fixed_expense + cf.monthly_flex_living)}。系統也已經開啟大額轉帳事前保護，如果有人叫您把定存解約轉給陌生人，我們會先幫您擋下來通知家人。`;
  document.getElementById("voice-subtitle").textContent = "🔊 播報中：" + msg;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg);
    utter.lang = "zh-TW";
    utter.rate = 0.88;
    window.speechSynthesis.speak(utter);
  }
}

function stopSpeech() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  const el = document.getElementById("voice-subtitle");
  if (el) el.textContent = "點擊右側按鈕，系統會用放慢的白話語音念給您聽。";
}

function openFamilyModal(fromRedAlert = false) {
  const prof = state.bootstrap.personas[state.personaId].profile;
  const b = state.bucketResult;
  let txt = "";
  if (fromRedAlert && window._lastRedAlertText) {
    txt = window._lastRedAlertText + `\n\n${prof.family_summary_contact}`;
  } else {
    txt =
      `【First Pay 家人／理專安心關懷摘要（合成模擬）】\n` +
      `• 對象：${prof.name}（${prof.account_alias}）\n` +
      `• 目前階段：${state.periodLabel}\n` +
      `• 第一鍋保命錢（安全鎖定）：${fmt(b.buckets.safety.allocated)}（達成 ${b.buckets.safety.completion_pct}%）\n` +
      `• 第二鍋近期預備（醫療／生活）：${fmt(b.buckets.near_term.allocated)}\n` +
      `• 第三鍋安心餘裕：${fmt(b.buckets.spare.allocated)}\n` +
      `• 每月安心生活費：${fmt(state.currentInputs.monthly_fixed_expense + b.cashflow.monthly_flex_living)}\n` +
      `• 防詐三道閘門狀態：已開啟事前保護與 24 小時冷靜延遲鎖\n` +
      `• ${prof.family_summary_contact}`;
  }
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
  window.alert("已複製安心摘要，可直接貼到 LINE 傳給家人或銀行專員！");
}

window.addEventListener("DOMContentLoaded", initApp);
