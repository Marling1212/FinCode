(function () {
  "use strict";

  const state = {
    view: "customer", // 'customer' | 'rm'
    step: "student", // 'student' | 'first_pay' | 'authorize'
    stages: null,
    memories: [],
    authorizationFields: [],
    selectedFieldIds: new Set(),
    handoff: null,
    dcaRisk: null,
  };

  const fmtNtd = (n) => `NT$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

  async function apiGet(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function setView(viewName) {
    state.view = viewName;
    document.getElementById("customer-view").classList.toggle("hidden", viewName !== "customer");
    document.getElementById("rm-view").classList.toggle("hidden", viewName !== "rm");
    document.getElementById("btn-view-customer").classList.toggle("active", viewName === "customer");
    document.getElementById("btn-view-rm").classList.toggle("active", viewName === "rm");
    updateStepperUI();
  }

  function setCustomerStep(stepName) {
    state.step = stepName;
    setView("customer");
    document.getElementById("panel-student").classList.toggle("hidden", stepName !== "student");
    document.getElementById("panel-firstpay").classList.toggle("hidden", stepName !== "first_pay");
    document.getElementById("panel-authorize").classList.toggle("hidden", stepName !== "authorize");
    updateStepperUI();
  }

  function updateStepperUI() {
    const activeKey = state.view === "rm" ? "rm" : state.step;
    document.querySelectorAll(".step-pill").forEach((btn) => {
      const s = btn.dataset.step;
      btn.classList.remove("active", "active-accent");
      if (s === activeKey) {
        btn.classList.add(s === "authorize" || s === "rm" ? "active-accent" : "active");
      }
    });
  }

  function renderStudent(snap) {
    const sv = snap.student_view;
    if (!sv) return;

    document.getElementById("student-remaining").textContent = fmtNtd(sv.remaining_budget);
    document.getElementById("student-days-meta").textContent = `距離下次入帳 ${sv.days_until_next_income} 天`;
    document.getElementById("student-daily").textContent = fmtNtd(sv.daily_safe_spend);

    const chip = document.getElementById("student-alert-chip");
    chip.textContent = sv.alert_label;
    chip.className = "alert-chip " + sv.alert_level.toLowerCase();

    const catWrap = document.getElementById("student-categories");
    catWrap.innerHTML = sv.categories
      .map((c) => {
        const fillClass = c.used_pct >= 90 ? "danger" : c.used_pct >= 75 ? "warn" : "";
        return `
          <div>
            <div class="bar-head">
              <span>${c.name}</span>
              <span>已用 ${fmtNtd(c.spent)} / ${fmtNtd(c.budget)}（剩 ${fmtNtd(c.remaining)}）</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill ${fillClass}" style="width:${c.used_pct}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    document.getElementById("student-audit-list").innerHTML = sv.audit_steps
      .map((s) => `<li>${s}</li>`)
      .join("");
  }

  function renderFirstPay(snap) {
    const p = snap.profile;
    const b = snap.buckets;
    const cf = b.cashflow;
    const safety = b.buckets.safety;
    const near = b.buckets.near_term;
    const spare = b.buckets.spare;

    document.getElementById("fp-income").textContent = fmtNtd(p.monthly_income);
    document.getElementById("fp-cashflow-split").textContent =
      `固定 ${fmtNtd(b.inputs.monthly_fixed_expense)} · 生活 ${fmtNtd(cf.monthly_flex_living)} · 儲蓄 ${fmtNtd(cf.monthly_saved)}`;
    document.getElementById("fp-safety-pct").textContent = `${safety.completion_pct}%`;
    document.getElementById("fp-safety-detail").textContent =
      `已備妥 ${fmtNtd(safety.allocated)} / 目標 ${fmtNtd(safety.target)}`;
    document.getElementById("fp-dca-amount").textContent = fmtNtd(p.recommended_dca_monthly || 5000);

    document.getElementById("fp-comparison-body").innerHTML = (snap.comparison || [])
      .map(
        (row) => `
          <tr>
            <td>${row.metric}</td>
            <td>${row.before}</td>
            <td><strong>${row.after}</strong></td>
          </tr>
        `
      )
      .join("");

    document.getElementById("fp-audit-list").innerHTML = b.audit_steps
      .map((s) => `<li>${s}</li>`)
      .join("");

    const bucketBars = [
      {
        label: safety.name,
        val: `${fmtNtd(safety.allocated)} / ${fmtNtd(safety.target)}`,
        pct: safety.completion_pct,
      },
      {
        label: near.name,
        val: `${fmtNtd(near.allocated)} / ${fmtNtd(near.target)}`,
        pct: near.target > 0 ? Math.min(100, Math.round((near.allocated / near.target) * 100)) : 100,
      },
      {
        label: spare.name,
        val: fmtNtd(spare.allocated),
        pct: spare.allocated > 0 ? 100 : 15,
      },
    ];
    document.getElementById("fp-buckets-bars").innerHTML = bucketBars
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
              <button class="btn btn-ghost btn-sm" data-mem-del="${m.id}" type="button">刪除</button>
            </div>
          </div>
        `;
      })
      .join("");

    wrap.querySelectorAll("[data-mem-confirm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.memConfirm;
        const item = state.memories.find((x) => x.id === id);
        if (item) {
          item.status = "confirmed";
          item.tag = "本人確認・對話";
          renderMemories();
        }
      });
    });

    wrap.querySelectorAll("[data-mem-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.memDel;
        state.memories = state.memories.filter((x) => x.id !== id);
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

  function renderRMView(handoff) {
    if (!handoff) return;
    const brief = handoff.rm_brief;
    document.getElementById("rm-customer-alias").textContent = brief.customer_alias;
    document.getElementById("rm-summary-line").textContent = brief.summary_line;
    document.getElementById("rm-north-star-tag").textContent = brief.north_star_tag;
    document.getElementById("rm-compliance-boundary").textContent = brief.compliance_boundary;

    const itemsWrap = document.getElementById("rm-authorized-items");
    if (handoff.authorized_items.length === 0) {
      itemsWrap.innerHTML = `<p class="muted">客戶目前未授權任何欄位。</p>`;
    } else {
      itemsWrap.innerHTML = handoff.authorized_items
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

    document.getElementById("rm-questions-list").innerHTML = brief.suggested_questions
      .map((q) => `<li>${q}</li>`)
      .join("");

    document.getElementById("rm-withheld-list").textContent =
      handoff.withheld_labels.length > 0
        ? handoff.withheld_labels.join("、") + `（另有 ${handoff.private_memories_hidden_count} 項個人端私人記憶未傳送）`
        : `無未授權欄位（另有 ${handoff.private_memories_hidden_count} 項個人端私人記憶未傳送）`;
  }

  async function refreshStudentFromInputs() {
    const allowance = Number(document.getElementById("input-allowance").value) || 12000;
    const spent = Number(document.getElementById("input-spent").value) || 0;
    const days = Number(document.getElementById("input-days").value) || 16;

    try {
      const res = await apiPost("/api/firstpay/stage", {
        stage_id: "student",
        overrides: {
          monthly_allowance: allowance,
          spent_so_far: spent,
          days_until_next_income: days,
        },
      });
      renderStudent(res);
    } catch (_err) {
      const sv = window.FirstPayFallback.computeStudent(allowance, spent, days);
      renderStudent({ student_view: sv });
    }
  }

  async function submitAuthorizationAndOpenRM() {
    const selected = Array.from(state.selectedFieldIds);
    try {
      const res = await apiPost("/api/firstpay/authorize", {
        selected_fields: selected,
        memories: state.memories,
      });
      state.handoff = res;
    } catch (_err) {
      const authorizedItems = state.authorizationFields.filter((f) => state.selectedFieldIds.has(f.id));
      const withheldLabels = state.authorizationFields
        .filter((f) => !state.selectedFieldIds.has(f.id))
        .map((f) => f.label);
      state.handoff = {
        authorized_items: authorizedItems,
        withheld_labels: withheldLabels,
        private_memories_hidden_count: state.memories.filter((m) => m.is_private_only).length,
        rm_brief: {
          customer_alias: "林宇翔（首次薪轉潛力戶・合成模擬）",
          north_star_tag: "首次薪轉轉換漏斗（First Pay）",
          summary_line: `客戶已授權 ${authorizedItems.length} 項需求欄位（未授權 ${withheldLabels.length} 項）。`,
          suggested_questions: ["依華南正式 KYC 流程確認每月扣款日與費用結構。"],
          compliance_boundary: "Agent 僅轉交授權摘要；正式商品建議由華南理專依法執行。",
        },
      };
    }
    renderRMView(state.handoff);
    setView("rm");
  }

  function bindEvents() {
    document.getElementById("btn-view-customer").addEventListener("click", () => setView("customer"));
    document.getElementById("btn-view-rm").addEventListener("click", () => {
      renderRMView(state.handoff);
      setView("rm");
    });

    document.querySelectorAll(".step-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = btn.dataset.step;
        if (s === "rm") {
          renderRMView(state.handoff);
          setView("rm");
        } else {
          setCustomerStep(s);
        }
      });
    });

    ["input-allowance", "input-spent", "input-days"].forEach((id) => {
      document.getElementById(id).addEventListener("input", refreshStudentFromInputs);
    });

    document.getElementById("btn-trigger-firstpay").addEventListener("click", () => {
      setCustomerStep("first_pay");
    });
    document.getElementById("btn-back-student").addEventListener("click", () => {
      setCustomerStep("student");
    });
    document.getElementById("btn-start-dca").addEventListener("click", () => {
      setCustomerStep("authorize");
    });
    document.getElementById("btn-back-firstpay").addEventListener("click", () => {
      setCustomerStep("first_pay");
    });
    document.getElementById("btn-submit-auth").addEventListener("click", submitAuthorizationAndOpenRM);
    document.getElementById("btn-rm-back-customer").addEventListener("click", () => {
      setCustomerStep("authorize");
    });
  }

  async function init() {
    bindEvents();
    try {
      const boot = await apiGet("/api/firstpay/bootstrap");
      state.stages = boot.stages;
      state.memories = boot.memories || [];
      state.authorizationFields = boot.authorization_fields || [];
      state.selectedFieldIds = new Set(
        state.authorizationFields.filter((f) => f.default_checked).map((f) => f.id)
      );
      state.handoff = boot.default_handoff;
      state.dcaRisk = boot.dca_risk_explanation;

      renderStudent(state.stages.student);
      renderFirstPay(state.stages.first_pay);
      renderRiskExplanation(state.dcaRisk);
      renderMemories();
      renderAuthFields();
      renderRMView(state.handoff);
    } catch (_err) {
      renderStudent({ student_view: window.FirstPayFallback.computeStudent(12000, 5600, 16) });
    }
  }

  init();
})();
