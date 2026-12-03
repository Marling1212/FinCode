(function () {
  "use strict";

  const fb = window.FirstPayFallback;

  const state = {
    view: "customer", // 'customer' | 'rm'
    largePlain: false,
    parsed: null,
    selectedChoice: null, // 'safe' | 'growth'
    actionDone: false,
  };

  function setView(viewName) {
    state.view = viewName;
    document.getElementById("customer-view").classList.toggle("hidden", viewName !== "customer");
    document.getElementById("rm-view").classList.toggle("hidden", viewName !== "rm");
    document.getElementById("btn-view-customer").classList.toggle("active", viewName === "customer");
    document.getElementById("btn-view-rm").classList.toggle("active", viewName === "rm");
    if (viewName === "rm") {
      renderRMView();
    }
  }

  function toggleLargePlain() {
    state.largePlain = !state.largePlain;
    document.body.classList.toggle("large-plain-mode", state.largePlain);
    const btn = document.getElementById("btn-large-plain");
    btn.classList.toggle("active", state.largePlain);
    btn.setAttribute("aria-pressed", String(state.largePlain));
    if (state.parsed) {
      renderResults();
      if (state.selectedChoice) {
        renderActionBlock(state.selectedChoice);
      }
    }
  }

  function renderResults() {
    if (!state.parsed) return;
    const area = document.getElementById("results-area");
    area.classList.remove("hidden");

    const content = fb.buildResultContent(state.parsed, state.largePlain);
    document.getElementById("conclusion-text").innerHTML = content.conclusionHtml;
    document.getElementById("result-audit").innerHTML = state.parsed.auditSteps
      .map((s) => `<li>${s}</li>`)
      .join("");

    document.getElementById("choice-1-title").textContent = content.safeChoice.title;
    document.getElementById("choice-1-amount").textContent = content.safeChoice.amount;
    document.getElementById("choice-1-desc").textContent = content.safeChoice.desc;

    document.getElementById("choice-2-title").textContent = content.growthChoice.title;
    document.getElementById("choice-2-amount").textContent = content.growthChoice.amount;
    document.getElementById("choice-2-desc").textContent = content.growthChoice.desc;
  }

  function renderActionBlock(choiceType) {
    if (!state.parsed) return;
    state.selectedChoice = choiceType;
    const plan = fb.buildActionPlan(state.parsed, choiceType, state.largePlain);

    const block = document.getElementById("action-confirm-block");
    block.classList.remove("hidden");

    document.getElementById("action-plan-title").textContent = `已為你選好：${plan.choiceName}`;
    document.getElementById("action-params-grid").innerHTML = plan.params
      .map(
        (p) => `
          <div class="action-param-box">
            <span>${p.label}</span>
            <strong>${p.val}</strong>
          </div>
        `
      )
      .join("");
    document.getElementById("action-risk-note").textContent = plan.riskNote;
    document.getElementById("action-done-desc").textContent = plan.doneDesc;

    document.getElementById("action-pending-controls").classList.toggle("hidden", state.actionDone);
    document.getElementById("action-done-banner").classList.toggle("hidden", !state.actionDone);

    block.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function runAnalysis(parsed) {
    state.parsed = parsed;
    state.selectedChoice = null;
    state.actionDone = false;
    document.getElementById("action-confirm-block").classList.add("hidden");
    renderResults();
    document.getElementById("results-area").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderRMView() {
    const wrap = document.getElementById("rm-summary-cards");
    const steps = document.getElementById("rm-next-steps");

    if (!state.parsed) {
      document.getElementById("rm-subtitle").textContent =
        "客戶尚未於個人端輸入或帶入帳務資料。";
      wrap.innerHTML = `<p class="muted">目前尚無摘要資料。</p>`;
      steps.innerHTML = `<li>請引導客戶於個人端輸入需求或帶入模擬帳戶。</li>`;
      return;
    }

    const p = state.parsed;
    document.getElementById("rm-subtitle").textContent =
      "以下為 AI 依客戶授權整理之白話需求摘要（僅供理專接手參考）。";

    const items = [
      { label: "客戶原始輸入需求", val: p.rawText },
      { label: "本期入帳／資金總額", val: fb.fmtNtd(p.total) },
      { label: "已扣除必要開銷／急用保留", val: fb.fmtNtd(p.fixed) },
      { label: "可安心運用餘裕（每日可花）", val: `${fb.fmtNtd(p.usable)}（約 ${fb.fmtNtd(p.dailySafe)} / 天）` },
      {
        label: "客戶目前偏好方向",
        val: state.selectedChoice
          ? fb.buildActionPlan(p, state.selectedChoice, state.largePlain).choiceName +
            (state.actionDone ? "（已於個人端完成模擬確認）" : "（待理專說明）")
          : "尚未選定方案（可由理專協助比較活存與定期定額）",
      },
    ];

    wrap.innerHTML = items
      .map(
        (it) => `
          <div class="rm-item-card">
            <span>${it.label}</span>
            <strong>${it.val}</strong>
          </div>
        `
      )
      .join("");

    steps.innerHTML = [
      "依華南正式流程進行身分核實（KYC）與商品適合度評估。",
      "確認客戶已先保留急用資金後，再討論正式申購金額與扣款日期。",
      "以白話補充揭露相關費用結構與市場波動風險。",
    ]
      .map((s) => `<li>${s}</li>`)
      .join("");
  }

  function bindEvents() {
    document.getElementById("btn-large-plain").addEventListener("click", toggleLargePlain);
    document.getElementById("btn-view-customer").addEventListener("click", () => setView("customer"));
    document.getElementById("btn-view-rm").addEventListener("click", () => setView("rm"));
    document.getElementById("btn-rm-back").addEventListener("click", () => setView("customer"));

    // Entry A: Free-text submit
    document.getElementById("entry-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("entry-input");
      const val = input.value.trim();
      if (!val) return;
      runAnalysis(fb.parsePrompt(val));
    });

    // Entry B: Import mock bank account
    document.getElementById("btn-import-mock").addEventListener("click", () => {
      document.getElementById("entry-input").value =
        "已帶入模擬華南帳戶：本月薪轉 42,000，固定扣款 16,000";
      runAnalysis(fb.getMockBankResult());
    });

    // 3 life scenario chips
    document.querySelectorAll(".scenario-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const prompt = chip.dataset.prompt;
        document.getElementById("entry-input").value = prompt;
        runAnalysis(fb.parsePrompt(prompt));
      });
    });

    // Pick Choice 1 or 2 -> Show Block 3 AI Action Confirm
    document.querySelectorAll(".btn-pick-choice").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.actionDone = false;
        renderActionBlock(btn.dataset.choice);
      });
    });

    // Confirm Plan
    document.getElementById("btn-confirm-plan").addEventListener("click", () => {
      state.actionDone = true;
      document.getElementById("action-pending-controls").classList.add("hidden");
      document.getElementById("action-done-banner").classList.remove("hidden");
    });

    // Handoff to RM View
    document.getElementById("btn-handoff-rm").addEventListener("click", () => setView("rm"));
    document.getElementById("btn-done-to-rm").addEventListener("click", () => setView("rm"));
  }

  bindEvents();
})();
