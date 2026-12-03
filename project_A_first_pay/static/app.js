(function () {
  "use strict";

  const fb = window.FirstPayFallback;
  const fmtNtd = fb.fmtNtd;

  const state = {
    view: "customer", // 'customer' | 'rm'
    mode: "fresh_grad", // 'student' | 'fresh_grad' | 'senior'
    inputState: { ...fb.getModePreset("fresh_grad").input },
    analysis: null,
    memories: [],
    authorizationFields: [],
    selectedFieldIds: new Set(),
    actionExecuted: false,
  };

  function setView(viewName) {
    state.view = viewName;
    document.getElementById("customer-view").classList.toggle("hidden", viewName !== "customer");
    document.getElementById("rm-view").classList.toggle("hidden", viewName !== "rm");
    document.getElementById("btn-view-customer").classList.toggle("active", viewName === "customer");
    document.getElementById("btn-view-rm").classList.toggle("active", viewName === "rm");
  }

  function appendChatBubble(role, text) {
    const box = document.getElementById("chat-messages");
    const div = document.createElement("div");
    div.className = `chat-bubble ${role}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function switchMode(mode) {
    state.mode = mode;
    const preset = fb.getModePreset(mode);
    state.inputState = { ...preset.input };
    state.actionExecuted = false;

    // Toggle senior large-font high-contrast mode
    document.body.classList.toggle("senior-mode", mode === "senior");

    // Highlight active mode button
    document.querySelectorAll(".mode-card-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === mode);
    });

    // Update left chat header, starters, welcome bubble & placeholder
    document.getElementById("active-mode-badge").textContent = preset.badge;
    document.getElementById("chat-input").placeholder = preset.placeholder;
    document.getElementById("starter-pills").innerHTML = preset.starters
      .map(
        (s) =>
          `<button class="starter-btn" data-prompt="${s.prompt}" type="button">${s.label}</button>`
      )
      .join("");
    document.querySelectorAll("#starter-pills .starter-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleChatMessage(btn.dataset.prompt));
    });

    const chatBox = document.getElementById("chat-messages");
    chatBox.innerHTML = `<div class="chat-bubble ai">${preset.welcome}</div>`;

    // Update right-side card titles
    document.getElementById("live-card-title").textContent = preset.cardTitle;
    document.getElementById("live-card-subtitle").textContent = preset.cardSubtitle;

    // Hide action card on mode switch until user clicks CTA
    document.getElementById("ai-action-card").classList.add("hidden");
    resetActionCardUI();

    const analysis = fb.analyzeFinances(state.inputState, mode);
    applyAnalysisToUI(analysis);
  }

  function applyAnalysisToUI(analysis) {
    state.analysis = analysis;

    // Alert chip
    const chip = document.getElementById("live-alert-chip");
    chip.textContent = analysis.alertLabel;
    chip.className = "alert-chip " + analysis.alertLevel.toLowerCase();

    // 3 KPIs
    document.getElementById("kpi-1-label").textContent = analysis.kpis.kpi1Label;
    document.getElementById("kpi-1-val").textContent = analysis.kpis.kpi1Val;
    document.getElementById("kpi-2-label").textContent = analysis.kpis.kpi2Label;
    document.getElementById("kpi-2-val").textContent = analysis.kpis.kpi2Val;
    document.getElementById("kpi-3-label").textContent = analysis.kpis.kpi3Label;
    document.getElementById("kpi-3-val").textContent = analysis.kpis.kpi3Val;

    // Progress bars
    document.getElementById("live-buckets").innerHTML = analysis.bars
      .map((item) => {
        const toneClass = item.tone === "danger" ? "danger" : item.tone === "warn" ? "warn" : "";
        return `
          <div>
            <div class="bar-head">
              <span>${item.label}</span>
              <span>${item.val}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill ${toneClass}" style="width:${item.pct}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    // Insights & Audit
    document.getElementById("live-insights").innerHTML = analysis.insights
      .map((s) => `<li>${s}</li>`)
      .join("");
    document.getElementById("live-audit").innerHTML = analysis.auditSteps
      .map((s) => `<li>${s}</li>`)
      .join("");

    // Plain-language Translator Section
    renderTranslatorCards(analysis);

    // AI Action Card parameters
    renderActionPlanCard(analysis);

    // Sync Memories, Authorization Fields, and RM View
    state.memories = fb.getDefaultMemories(analysis);
    state.authorizationFields = fb.getAuthorizationFields(analysis);
    state.selectedFieldIds = new Set(
      state.authorizationFields.filter((f) => f.default_checked).map((f) => f.id)
    );
    renderMemories();
    renderAuthFields();
    renderRMView();
  }

  function renderTranslatorCards(analysis) {
    const spareDisplay =
      analysis.kpis.spareCash > 0 ? analysis.kpis.spareCash : analysis.kpis.recommendedDca * 6;
    document.getElementById("translator-spare-pill").textContent = `本次可運用餘裕：${fmtNtd(spareDisplay)}`;

    const cards = fb.buildPlainTranslatorCards(state.mode, analysis);
    document.getElementById("translator-cards").innerHTML = cards
      .map(
        (c) => `
          <div class="translator-card ${c.type === "safe" ? "safe-choice" : "growth-choice"}">
            <h4>${c.title}</h4>
            <div class="translator-highlight">${c.highlight}</div>
            <ul class="translator-bullets">
              ${c.bullets.map((b) => `<li>${b}</li>`).join("")}
            </ul>
          </div>
        `
      )
      .join("");
  }

  function renderActionPlanCard(analysis) {
    const plan = fb.buildActionPlan(state.mode, analysis);
    const params = [
      { label: "轉入帳戶", val: plan.transferAccount },
      { label: "每月自動轉存金額", val: plan.monthlyAmount },
      { label: "扣款／執行日期", val: plan.deductDate },
      { label: "預期達成目標時間", val: plan.targetTimeline },
    ];
    document.getElementById("action-params-grid").innerHTML = params
      .map(
        (p) => `
          <div class="action-param-box">
            <span>${p.label}</span>
            <strong>${p.val}</strong>
          </div>
        `
      )
      .join("");
    document.getElementById("risk-confirm-label").textContent = plan.riskLabel;
    document.getElementById("action-success-desc").textContent = plan.successDesc;
    document.getElementById("post-action-bar-label").textContent = plan.barLabel;
    document.getElementById("post-action-bar-pct").textContent = `${plan.barPct}%`;
    document.getElementById("post-action-bar-fill").style.width = `${plan.barPct}%`;
  }

  function resetActionCardUI() {
    document.getElementById("chk-risk-understood").checked = false;
    document.getElementById("action-error-msg").classList.add("hidden");
    document.getElementById("action-form-area").classList.remove("hidden");
    document.getElementById("action-success-area").classList.add("hidden");
  }

  function handleChatMessage(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    appendChatBubble("user", clean);

    const parsed = fb.parseChatMessage(clean, state.inputState, state.mode);
    state.inputState = parsed.input;
    appendChatBubble("ai", parsed.reply);

    document.getElementById("live-card-title").textContent = "已依你的對話即時更新｜財務排程總覽";
    applyAnalysisToUI(parsed.analysis);
  }

  function renderMemories() {
    const wrap = document.getElementById("memory-list");
    wrap.innerHTML = state.memories
      .map((m) => {
        const prefix = m.status === "inferred" ? "?" : "✓";
        const tagClass = m.is_private_only ? "private" : m.status === "inferred" ? "inferred" : "";
        return `
          <div class="memory-row ${m.is_private_only ? "private" : ""}">
            <div>
              <div class="mem-tag ${tagClass}">${prefix} ${m.tag}</div>
              <div>${m.label}</div>
            </div>
            <div class="mem-actions">
              ${
                m.status === "inferred"
                  ? `<button class="btn btn-ghost btn-sm" data-mem-confirm="${m.id}" type="button">確認</button>`
                  : ""
              }
              <button class="btn btn-ghost btn-sm" data-mem-edit="${m.id}" type="button">修改</button>
              <button class="btn btn-ghost btn-sm" data-mem-del="${m.id}" type="button">刪除</button>
            </div>
          </div>
        `;
      })
      .join("");

    wrap.querySelectorAll("[data-mem-confirm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.memories.find((x) => x.id === btn.dataset.memConfirm);
        if (item) {
          item.status = "confirmed";
          item.tag = item.is_private_only ? "個人端私人備忘（永不傳給銀行）" : "本人確認・記憶";
          renderMemories();
        }
      });
    });

    wrap.querySelectorAll("[data-mem-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.memories.find((x) => x.id === btn.dataset.memEdit);
        if (!item) return;
        const nextText = window.prompt("修改這筆記憶：", item.label);
        if (nextText && nextText.trim()) {
          item.label = nextText.trim();
          item.status = "confirmed";
          renderMemories();
        }
      });
    });

    wrap.querySelectorAll("[data-mem-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.memories = state.memories.filter((x) => x.id !== btn.dataset.memDel);
        renderMemories();
      });
    });
  }

  function renderAuthFields() {
    const wrap = document.getElementById("auth-fields-list");
    document.getElementById("auth-count-badge").textContent =
      `已授權 ${state.selectedFieldIds.size} / ${state.authorizationFields.length} 項`;

    wrap.innerHTML = state.authorizationFields
      .map((f) => {
        const checked = state.selectedFieldIds.has(f.id) ? "checked" : "";
        return `
          <label class="auth-row">
            <input type="checkbox" data-auth-id="${f.id}" ${checked} />
            <div>
              <div><strong>${f.label}</strong></div>
              <div class="small">${f.value}</div>
              <div class="small muted">用途：${f.purpose}</div>
            </div>
          </label>
        `;
      })
      .join("");

    wrap.querySelectorAll("[data-auth-id]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.authId;
        if (cb.checked) state.selectedFieldIds.add(id);
        else state.selectedFieldIds.delete(id);
        document.getElementById("auth-count-badge").textContent =
          `已授權 ${state.selectedFieldIds.size} / ${state.authorizationFields.length} 項`;
        renderRMView();
      });
    });
  }

  function renderRMView() {
    const preset = fb.getModePreset(state.mode);
    const authorizedItems = state.authorizationFields.filter((f) => state.selectedFieldIds.has(f.id));
    const withheldLabels = state.authorizationFields
      .filter((f) => !state.selectedFieldIds.has(f.id))
      .map((f) => f.label);
    const privateCount = state.memories.filter((m) => m.is_private_only).length;

    document.getElementById("rm-customer-alias").textContent =
      `First Pay 客戶（${preset.badge}・白話需求接續）`;
    document.getElementById("rm-summary-line").textContent =
      `客戶已授權 ${authorizedItems.length} 項需求欄位（未授權 ${withheldLabels.length} 項）` +
      (state.actionExecuted ? " · 已於個人端完成 AI 代勞模擬排程確認" : "");
    document.getElementById("rm-mode-summary").textContent =
      `${preset.badge} · 首次薪轉與長期留存漏斗`;

    const itemsWrap = document.getElementById("rm-authorized-items");
    itemsWrap.innerHTML =
      authorizedItems.length === 0
        ? `<p class="muted">客戶目前未授權任何欄位。</p>`
        : authorizedItems
            .map(
              (item) => `
                <div class="rm-item-card">
                  <div class="rm-item-label">${item.label}</div>
                  <div class="rm-item-val">${item.value}</div>
                  <div class="small muted">授權用途：${item.purpose}</div>
                </div>
              `
            )
            .join("");

    const questions = [
      `客戶目前處於「${preset.badge}」，AI 已先整理收支與第三鍋餘裕（${fmtNtd(state.analysis ? state.analysis.kpis.spareCash : 0)}），請接續進行正式核身（KYC）。`,
      "依客戶授權之需求與風險認知摘要，提供符合法規之華南商品適合度說明。",
    ];
    document.getElementById("rm-questions-list").innerHTML = questions.map((q) => `<li>${q}</li>`).join("");

    document.getElementById("rm-withheld-list").textContent =
      withheldLabels.length > 0
        ? withheldLabels.join("、") + `（另有 ${privateCount} 項個人端私人備忘未傳送）`
        : `無未授權欄位（另有 ${privateCount} 項個人端私人備忘未傳送）`;

    document.getElementById("rm-compliance-boundary").textContent =
      "合規聲明：AI 僅整理白話需求與財務摘要，不代替正式核身（KYC）與投資建議；正式交易須由華南合格理專依法執行。";
  }

  function bindEvents() {
    // Top View Switcher
    document.getElementById("btn-view-customer").addEventListener("click", () => setView("customer"));
    document.getElementById("btn-view-rm").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });

    // 3 Life-Stage Mode Switcher
    document.querySelectorAll(".mode-card-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchMode(btn.dataset.mode));
    });

    // Chat form
    document.getElementById("chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("chat-input");
      handleChatMessage(input.value);
      input.value = "";
    });

    // AI Action Card open/close/confirm
    document.getElementById("btn-open-ai-action").addEventListener("click", () => {
      const card = document.getElementById("ai-action-card");
      card.classList.remove("hidden");
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    document.getElementById("btn-close-action-card").addEventListener("click", () => {
      document.getElementById("ai-action-card").classList.add("hidden");
    });
    document.getElementById("btn-confirm-action-plan").addEventListener("click", () => {
      const chk = document.getElementById("chk-risk-understood");
      const err = document.getElementById("action-error-msg");
      if (!chk.checked) {
        err.classList.remove("hidden");
        return;
      }
      err.classList.add("hidden");
      state.actionExecuted = true;
      document.getElementById("action-form-area").classList.add("hidden");
      document.getElementById("action-success-area").classList.remove("hidden");
      renderRMView();
    });

    // Need Human RM CTA (both from translator section and auth section)
    document.getElementById("btn-need-human-rm").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });
    document.getElementById("btn-submit-auth").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });
    document.getElementById("btn-rm-back-customer").addEventListener("click", () => setView("customer"));
  }

  bindEvents();
  // Default initial state: Mode B (職場新鮮人 $42,000), right panel fully loaded
  switchMode("fresh_grad");
})();
