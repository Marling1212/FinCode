(function () {
  "use strict";

  const fb = window.FirstPayFallback;
  const fmtNtd = fb.fmtNtd;

  const state = {
    view: "customer", // 'customer' | 'rm'
    isSample: false,
    analysis: null,
    memories: [],
    authorizationFields: [],
    selectedFieldIds: new Set(),
    dcaRisk: fb.getDcaRisk(),
  };

  function setView(viewName) {
    state.view = viewName;
    document.getElementById("customer-view").classList.toggle("hidden", viewName !== "customer");
    document.getElementById("rm-view").classList.toggle("hidden", viewName !== "rm");
    document.getElementById("btn-view-customer").classList.toggle("active", viewName === "customer");
    document.getElementById("btn-view-rm").classList.toggle("active", viewName === "rm");
  }

  function showInputStep() {
    document.getElementById("panel-input").classList.remove("hidden");
    document.getElementById("panel-result").classList.add("hidden");
  }

  function showResultStep() {
    document.getElementById("panel-input").classList.add("hidden");
    document.getElementById("panel-result").classList.remove("hidden");
  }

  function runAnalysisFromInput(inputData, isSample) {
    state.isSample = Boolean(isSample);
    const analysis = fb.analyzeFinances(inputData);
    state.analysis = analysis;
    state.memories = fb.getDefaultMemories(analysis);
    state.authorizationFields = fb.getAuthorizationFields(analysis);
    state.selectedFieldIds = new Set(
      state.authorizationFields.filter((f) => f.default_checked).map((f) => f.id)
    );

    renderAnalysisResult();
    renderRiskExplanation(state.dcaRisk);
    renderMemories();
    renderAuthFields();
    renderRMView();
    showResultStep();
  }

  function renderAnalysisResult() {
    const a = state.analysis;
    if (!a) return;

    const badge = document.getElementById("result-mode-badge");
    badge.textContent = state.isSample ? "範例資料預覽（可隨時修改為你的數字）" : "你的專屬財務分析";
    document.getElementById("result-input-summary").textContent =
      `入帳 ${fmtNtd(a.inputs.income)} · 固定支出 ${fmtNtd(a.inputs.fixed)} · 存款 ${fmtNtd(a.inputs.savings)}`;

    document.getElementById("res-disposable").textContent = fmtNtd(a.kpis.disposable);
    document.getElementById("res-daily-meta").textContent =
      `距離下次入帳 ${a.inputs.days} 天 · 每日安心可花約 ${fmtNtd(a.kpis.dailySafe)}`;

    const safety = a.buckets.safety;
    document.getElementById("res-safety-pct").textContent = `${safety.pct}%`;
    document.getElementById("res-safety-detail").textContent =
      `已備妥 ${fmtNtd(safety.allocated)} / 目標 ${fmtNtd(safety.target)}`;

    document.getElementById("res-dca").textContent = fmtNtd(a.kpis.recommendedDca);

    // Buckets bars
    const bars = [
      {
        label: safety.name,
        val: `${fmtNtd(safety.allocated)} / ${fmtNtd(safety.target)}`,
        pct: safety.pct,
      },
      {
        label: a.buckets.near.name,
        val:
          a.buckets.near.target > 0
            ? `${fmtNtd(a.buckets.near.allocated)} / ${fmtNtd(a.buckets.near.target)}`
            : fmtNtd(a.buckets.near.allocated),
        pct: a.buckets.near.pct,
      },
      {
        label: a.buckets.spare.name,
        val: fmtNtd(a.buckets.spare.allocated),
        pct: a.buckets.spare.pct,
      },
    ];
    document.getElementById("res-buckets-bars").innerHTML = bars
      .map(
        (item) => `
          <div>
            <div class="bar-head">
              <span>${item.label}</span>
              <span>${item.val}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${item.pct}%"></div>
            </div>
          </div>
        `
      )
      .join("");

    document.getElementById("res-audit-list").innerHTML = a.auditSteps
      .map((s) => `<li>${s}</li>`)
      .join("");

    document.getElementById("res-insights-list").innerHTML = a.insights
      .map((s) => `<li>${s}</li>`)
      .join("");

    const expBox = document.getElementById("res-expense-summary");
    if (a.parsedExpenses && a.parsedExpenses.items.length > 0) {
      expBox.classList.remove("hidden");
      expBox.innerHTML =
        `<strong>已自動歸類你的 ${a.parsedExpenses.items.length} 筆明細：</strong>` +
        `固定支出 ${fmtNtd(a.parsedExpenses.fixed)}、日常花費 ${fmtNtd(a.parsedExpenses.living)}。`;
    } else {
      expBox.classList.add("hidden");
      expBox.innerHTML = "";
    }
  }

  function renderRiskExplanation(risk) {
    if (!risk) return;
    document.getElementById("risk-title").textContent = risk.title;
    document.getElementById("risk-items").innerHTML = risk.items
      .map(
        (it) => `
          <div class="risk-item">
            <h4>${it.heading}</h4>
            <p>${it.body}</p>
          </div>
        `
      )
      .join("");
    document.getElementById("risk-compliance").textContent = risk.compliance_note;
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
    const total = state.authorizationFields.length;
    const count = state.selectedFieldIds.size;
    document.getElementById("auth-count-badge").textContent = `已授權 ${count} / ${total} 項`;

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
      });
    });
  }

  function renderRMView() {
    const authorizedItems = state.authorizationFields.filter((f) => state.selectedFieldIds.has(f.id));
    const withheldLabels = state.authorizationFields
      .filter((f) => !state.selectedFieldIds.has(f.id))
      .map((f) => f.label);
    const privateCount = state.memories.filter((m) => m.is_private_only).length;

    document.getElementById("rm-summary-line").textContent =
      `客戶已授權 ${authorizedItems.length} 項需求欄位（未授權 ${withheldLabels.length} 項）。`;

    const itemsWrap = document.getElementById("rm-authorized-items");
    if (authorizedItems.length === 0) {
      itemsWrap.innerHTML = `<p class="muted">客戶目前尚未授權任何欄位，請先於個人端完成分析並勾選授權。</p>`;
    } else {
      itemsWrap.innerHTML = authorizedItems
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
    }

    const questions = [];
    if (state.selectedFieldIds.has("safety_status")) {
      questions.push("確認客戶 3 個月保命錢水位與急用彈性，再討論正式扣款日。");
    }
    if (state.selectedFieldIds.has("user_goal")) {
      questions.push("與客戶確認短期用錢目標時程，避免誤投入長期波動商品。");
    }
    if (state.selectedFieldIds.has("risk_understood")) {
      questions.push("客戶已閱讀白話波動與費用說明，可直接進入華南正式 KYC 與適合度評估。");
    }
    if (questions.length === 0) {
      questions.push("客戶僅授權少量資訊，請依華南正式流程重新訪談需求與 KYC。");
    }

    document.getElementById("rm-questions-list").innerHTML = questions
      .map((q) => `<li>${q}</li>`)
      .join("");

    document.getElementById("rm-withheld-list").textContent =
      withheldLabels.length > 0
        ? withheldLabels.join("、") + `（另有 ${privateCount} 項個人端私人備忘未傳送）`
        : `無未授權欄位（另有 ${privateCount} 項個人端私人備忘未傳送）`;

    document.getElementById("rm-compliance-boundary").textContent =
      "個人 Agent 僅轉交客戶授權摘要；正式商品推薦與適合度評估由華南銀行理專依法執行。";
  }

  function bindEvents() {
    document.getElementById("btn-view-customer").addEventListener("click", () => setView("customer"));
    document.getElementById("btn-view-rm").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });

    document.getElementById("in-csv-file").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById("in-expenses").value = String(reader.result || "").trim();
      };
      reader.readAsText(file, "UTF-8");
    });

    document.getElementById("analyze-form").addEventListener("submit", (e) => {
      e.preventDefault();
      runAnalysisFromInput(
        {
          income: document.getElementById("in-income").value,
          fixed: document.getElementById("in-fixed").value,
          savings: document.getElementById("in-savings").value,
          days: document.getElementById("in-days").value,
          expenseText: document.getElementById("in-expenses").value,
          goalText: document.getElementById("in-goal").value,
        },
        false
      );
    });

    document.getElementById("btn-load-sample").addEventListener("click", () => {
      const s = fb.getSampleInput();
      document.getElementById("in-income").value = s.income;
      document.getElementById("in-fixed").value = s.fixed;
      document.getElementById("in-savings").value = s.savings;
      document.getElementById("in-days").value = s.days;
      document.getElementById("in-expenses").value = s.expenseText;
      document.getElementById("in-goal").value = s.goalText;
      runAnalysisFromInput(s, true);
    });

    document.getElementById("btn-edit-inputs").addEventListener("click", showInputStep);

    document.getElementById("btn-submit-auth").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });

    document.getElementById("btn-rm-back-customer").addEventListener("click", () => {
      setView("customer");
    });
  }

  bindEvents();
  renderRMView();
})();
