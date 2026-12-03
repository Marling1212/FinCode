(function () {
  "use strict";

  const fb = window.FirstPayFallback;
  const fmtNtd = (n) => `NT$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

  const state = {
    view: "customer", // 'customer' | 'rm'
    tab: "home", // 'home' | 'authorize' | 'companion'
    homeMode: "student", // 'student' | 'first_pay'
    studentSpentCats: null, // { eat, wear, future } when user logs quick expenses
    studentSnapshot: null,
    firstPaySnapshot: null,
    dcaAmount: 5000,
    memories: [],
    authorizationFields: [],
    selectedFieldIds: new Set(),
    dcaRisk: null,
    handoff: null,
  };

  function setView(viewName) {
    state.view = viewName;
    document.getElementById("customer-view").classList.toggle("hidden", viewName !== "customer");
    document.getElementById("rm-view").classList.toggle("hidden", viewName !== "rm");
    document.getElementById("btn-view-customer").classList.toggle("active", viewName === "customer");
    document.getElementById("btn-view-rm").classList.toggle("active", viewName === "rm");
  }

  function setTab(tabName) {
    state.tab = tabName;
    setView("customer");
    document.getElementById("panel-home").classList.toggle("hidden", tabName !== "home");
    document.getElementById("panel-authorize").classList.toggle("hidden", tabName !== "authorize");
    document.getElementById("panel-companion").classList.toggle("hidden", tabName !== "companion");

    document.querySelectorAll(".step-pill").forEach((btn) => {
      const t = btn.dataset.tab;
      btn.classList.remove("active", "active-accent");
      if (t === tabName) {
        btn.classList.add(t === "authorize" ? "active-accent" : "active");
      }
    });

    if (tabName === "authorize") {
      renderDcaStress();
      renderAuthFields();
    } else if (tabName === "companion") {
      refreshCompanionFromInputs();
    }
  }

  function setHomeMode(mode) {
    state.homeMode = mode;
    document.getElementById("home-student").classList.toggle("hidden", mode !== "student");
    document.getElementById("home-firstpay").classList.toggle("hidden", mode !== "first_pay");
    document.getElementById("btn-mode-student").classList.toggle("active", mode === "student");
    document.getElementById("btn-mode-firstpay").classList.toggle("active", mode === "first_pay");
  }

  function renderStudent(sv) {
    if (!sv) return;
    state.studentSnapshot = sv;

    document.getElementById("student-remaining").textContent = fmtNtd(sv.remaining_budget);
    document.getElementById("student-days-meta").textContent = `距離下次入帳 ${sv.days_until_next_income} 天`;
    document.getElementById("student-daily").textContent = fmtNtd(sv.daily_safe_spend);

    const chip = document.getElementById("student-alert-chip");
    chip.textContent = sv.alert_label;
    chip.className = "alert-chip " + sv.alert_level.toLowerCase();

    document.getElementById("student-categories").innerHTML = sv.categories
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

  function refreshStudentFromInputs() {
    const allowance = Number(document.getElementById("input-allowance").value) || 12000;
    const spent = Number(document.getElementById("input-spent").value) || 0;
    const days = Number(document.getElementById("input-days").value) || 16;
    const sv = fb.computeStudent(allowance, spent, days, state.studentSpentCats);
    renderStudent(sv);
  }

  function renderFirstPay(snap) {
    if (!snap) return;
    state.firstPaySnapshot = snap;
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
    document.getElementById("fp-dca-amount").textContent = fmtNtd(p.recommended_dca_monthly);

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

    syncAuthFieldValues();
  }

  function refreshFirstPayFromInputs() {
    const income = Number(document.getElementById("fp-input-income").value) || 0;
    const fixed = Number(document.getElementById("fp-input-fixed").value) || 0;
    const flex = Number(document.getElementById("fp-input-flex").value) || 0;
    const savings = Number(document.getElementById("fp-input-savings").value) || 0;

    const snap = fb.computeFirstPay({
      monthly_income: income,
      monthly_fixed_expense: fixed,
      monthly_flex_living: flex,
      current_savings: savings,
      near_term_goal: 20000,
    });
    renderFirstPay(snap);
  }

  function syncAuthFieldValues() {
    if (!state.firstPaySnapshot) return;
    const snap = state.firstPaySnapshot;
    const safety = snap.buckets.buckets.safety;
    const map = {
      income_band: `${fmtNtd(snap.profile.monthly_income)}（實領月薪）`,
      safety_status:
        safety.gap === 0
          ? `已備妥 3 個月保命錢（${fmtNtd(safety.allocated)}）`
          : `保命錢達成 ${safety.completion_pct}%（尚差 ${fmtNtd(safety.gap)}）`,
      dca_budget: `${fmtNtd(state.dcaAmount)} / 月`,
    };
    state.authorizationFields.forEach((f) => {
      if (map[f.id]) f.value = map[f.id];
    });
  }

  function renderDcaStress() {
    if (!state.firstPaySnapshot) return;
    const res = fb.computeDcaStressCheck(state.firstPaySnapshot, state.dcaAmount);
    const banner = document.getElementById("dca-stress-banner");
    banner.textContent = res.message;
    banner.className = "dca-stress-banner " + res.status.toLowerCase();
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
          item.tag = item.is_private_only ? "個人端私人記憶（永不傳給銀行）" : "本人確認・對話";
          renderMemories();
        }
      });
    });

    wrap.querySelectorAll("[data-mem-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.memories.find((x) => x.id === btn.dataset.memEdit);
        if (!item) return;
        const nextText = window.prompt("修改這筆個人記憶：", item.label);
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
    syncAuthFieldValues();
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

  function buildHandoffPayload() {
    syncAuthFieldValues();
    const authorizedItems = state.authorizationFields.filter((f) => state.selectedFieldIds.has(f.id));
    const withheldLabels = state.authorizationFields
      .filter((f) => !state.selectedFieldIds.has(f.id))
      .map((f) => f.label);

    const questions = [];
    if (state.selectedFieldIds.has("safety_status")) {
      questions.push("確認客戶 3 個月保命錢水位與是否保留急用彈性，再討論正式扣款日。");
    }
    if (state.selectedFieldIds.has("near_goal")) {
      questions.push("與客戶確認半年內租屋押金等短期用錢需求，確保不會被誤投入波動商品。");
    }
    if (state.selectedFieldIds.has("risk_understood")) {
      questions.push("客戶已先閱讀白話波動與費用概念，可直接進入華南正式 KYC 與商品適合度評估。");
    }
    if (questions.length === 0) {
      questions.push("客戶僅授權少量資訊，請依華南正式流程重新訪談需求與 KYC。");
    }

    return {
      authorized_items: authorizedItems,
      withheld_labels: withheldLabels,
      private_memories_hidden_count: state.memories.filter((m) => m.is_private_only).length,
      rm_brief: {
        customer_alias: "林宇翔（首次薪轉潛力戶・合成資料）",
        north_star_tag: "首次薪轉轉換漏斗（First Pay）",
        summary_line: `客戶已授權 ${authorizedItems.length} 項需求欄位（未授權 ${withheldLabels.length} 項）。`,
        suggested_questions: questions,
        compliance_boundary: "個人 Agent 僅轉交客戶授權摘要；正式商品推薦與適合度評估由華南銀行理專依法執行。",
      },
    };
  }

  function renderRMView(handoff) {
    const payload = handoff || buildHandoffPayload();
    state.handoff = payload;
    const brief = payload.rm_brief;

    document.getElementById("rm-customer-alias").textContent = brief.customer_alias;
    document.getElementById("rm-summary-line").textContent = brief.summary_line;
    document.getElementById("rm-north-star-tag").textContent = brief.north_star_tag;
    document.getElementById("rm-compliance-boundary").textContent = brief.compliance_boundary;

    const itemsWrap = document.getElementById("rm-authorized-items");
    if (payload.authorized_items.length === 0) {
      itemsWrap.innerHTML = `<p class="muted">客戶目前未授權任何欄位。</p>`;
    } else {
      itemsWrap.innerHTML = payload.authorized_items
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
      payload.withheld_labels.length > 0
        ? payload.withheld_labels.join("、") + `（另有 ${payload.private_memories_hidden_count} 項個人端私人記憶未傳送）`
        : `無未授權欄位（另有 ${payload.private_memories_hidden_count} 項個人端私人記憶未傳送）`;
  }

  function refreshCompanionFromInputs() {
    if (!state.firstPaySnapshot) return;
    const oneTime = Number(document.getElementById("ev-one-time").value) || 0;
    const fixedDelta = Number(document.getElementById("ev-fixed-delta").value) || 0;
    const incomeDelta = Number(document.getElementById("ev-income-delta").value) || 0;

    const impact = fb.computeLifeEventImpact(state.firstPaySnapshot, state.dcaAmount, {
      one_time_cost: oneTime,
      extra_monthly_fixed: fixedDelta,
      income_delta: incomeDelta,
    });

    document.getElementById("comp-new-saved").textContent = fmtNtd(impact.new_monthly_saved);
    document.getElementById("comp-safety-pct").textContent = `${impact.new_safety_pct}%`;
    document.getElementById("comp-buffer").textContent = fmtNtd(impact.buffer_after_dca);
    document.getElementById("comp-advice-title").textContent = impact.action_title;
    document.getElementById("comp-advice-body").textContent = impact.action_advice;
  }

  function bindEvents() {
    // Top view switcher
    document.getElementById("btn-view-customer").addEventListener("click", () => setView("customer"));
    document.getElementById("btn-view-rm").addEventListener("click", () => {
      renderRMView(buildHandoffPayload());
      setView("rm");
    });

    // Main feature tabs
    document.querySelectorAll(".step-pill").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });

    // Home mode pills
    document.getElementById("btn-mode-student").addEventListener("click", () => setHomeMode("student"));
    document.getElementById("btn-mode-firstpay").addEventListener("click", () => setHomeMode("first_pay"));
    document.getElementById("btn-switch-to-firstpay").addEventListener("click", () => setHomeMode("first_pay"));
    document.getElementById("btn-switch-to-student").addEventListener("click", () => setHomeMode("student"));

    // Quick intent chips
    document.querySelectorAll(".intent-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const intent = chip.dataset.intent;
        if (intent === "student") {
          setTab("home");
          setHomeMode("student");
        } else if (intent === "first_pay") {
          setTab("home");
          setHomeMode("first_pay");
        } else if (intent === "authorize") {
          setTab("authorize");
        }
      });
    });

    // Free-text intent bar
    document.getElementById("intent-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = document.getElementById("intent-text-input").value;
      const parsed = fb.parseNaturalIntent(text);
      if (parsed.intent === "first_pay") {
        document.getElementById("fp-input-income").value = parsed.income;
        document.getElementById("fp-input-fixed").value = parsed.fixed;
        refreshFirstPayFromInputs();
        setTab("home");
        setHomeMode("first_pay");
      } else if (parsed.intent === "authorize") {
        setTab("authorize");
      } else if (parsed.intent === "companion") {
        setTab("companion");
      } else {
        document.getElementById("input-allowance").value = parsed.allowance;
        state.studentSpentCats = null;
        refreshStudentFromInputs();
        setTab("home");
        setHomeMode("student");
      }
    });

    // Student inputs & quick expense
    ["input-allowance", "input-spent", "input-days"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => {
        state.studentSpentCats = null;
        refreshStudentFromInputs();
      });
    });

    document.getElementById("quick-expense-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const cat = document.getElementById("expense-cat").value;
      const amt = Number(document.getElementById("expense-amount").value) || 0;
      if (amt <= 0) return;

      if (!state.studentSpentCats && state.studentSnapshot) {
        const map = {};
        state.studentSnapshot.categories.forEach((c) => {
          map[c.id] = c.spent;
        });
        state.studentSpentCats = map;
      }
      state.studentSpentCats[cat] = (state.studentSpentCats[cat] || 0) + amt;

      const spentInput = document.getElementById("input-spent");
      spentInput.value = (Number(spentInput.value) || 0) + amt;
      document.getElementById("expense-amount").value = "";
      refreshStudentFromInputs();
    });

    // First Pay inputs
    ["fp-input-income", "fp-input-fixed", "fp-input-flex", "fp-input-savings"].forEach((id) => {
      document.getElementById(id).addEventListener("input", refreshFirstPayFromInputs);
    });

    // Navigation to Authorize tab & back
    document.getElementById("btn-start-dca").addEventListener("click", () => setTab("authorize"));
    document.getElementById("btn-back-home").addEventListener("click", () => setTab("home"));
    document.getElementById("btn-companion-back").addEventListener("click", () => setTab("home"));
    document.getElementById("btn-companion-to-auth").addEventListener("click", () => setTab("authorize"));

    // DCA presets & custom input
    document.querySelectorAll(".dca-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.dcaAmount = Number(pill.dataset.dca) || 5000;
        document.getElementById("dca-custom-input").value = state.dcaAmount;
        document.querySelectorAll(".dca-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        renderDcaStress();
        renderAuthFields();
      });
    });

    document.getElementById("dca-custom-input").addEventListener("input", (e) => {
      state.dcaAmount = Math.max(0, Number(e.target.value) || 0);
      document.querySelectorAll(".dca-pill").forEach((p) => {
        p.classList.toggle("active", Number(p.dataset.dca) === state.dcaAmount);
      });
      renderDcaStress();
      renderAuthFields();
    });

    // Add memory
    document.getElementById("add-memory-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("new-memory-input");
      const isPriv = document.getElementById("new-memory-private").checked;
      const val = input.value.trim();
      if (!val) return;
      state.memories.push({
        id: "mem-" + Date.now(),
        tag: isPriv ? "個人端私人記憶（永不傳給銀行）" : "本人新增・目標",
        label: val,
        status: "confirmed",
        is_private_only: isPriv,
      });
      input.value = "";
      document.getElementById("new-memory-private").checked = false;
      renderMemories();
    });

    // Submit authorization & open RM View
    document.getElementById("btn-submit-auth").addEventListener("click", () => {
      renderRMView(buildHandoffPayload());
      setView("rm");
    });
    document.getElementById("btn-rm-back-customer").addEventListener("click", () => setTab("authorize"));

    // Companion life events
    const eventPresets = {
      move: { oneTime: 24000, fixedDelta: 2000, incomeDelta: 0 },
      rent_up: { oneTime: 0, fixedDelta: 4500, incomeDelta: 0 },
      raise: { oneTime: 0, fixedDelta: 0, incomeDelta: 5000 },
    };
    document.querySelectorAll(".event-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".event-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        const p = eventPresets[chip.dataset.event];
        if (p) {
          document.getElementById("ev-one-time").value = p.oneTime;
          document.getElementById("ev-fixed-delta").value = p.fixedDelta;
          document.getElementById("ev-income-delta").value = p.incomeDelta;
          refreshCompanionFromInputs();
        }
      });
    });

    ["ev-one-time", "ev-fixed-delta", "ev-income-delta"].forEach((id) => {
      document.getElementById(id).addEventListener("input", refreshCompanionFromInputs);
    });
  }

  function init() {
    const defaults = fb.getDefaultState();
    state.memories = defaults.memories;
    state.authorizationFields = defaults.authorizationFields;
    state.selectedFieldIds = new Set(
      state.authorizationFields.filter((f) => f.default_checked).map((f) => f.id)
    );
    state.dcaRisk = defaults.dcaRisk;

    bindEvents();
    renderStudent(defaults.student);
    renderFirstPay(defaults.firstPay);
    renderRiskExplanation(state.dcaRisk);
    renderMemories();
    renderAuthFields();
    renderDcaStress();
    refreshCompanionFromInputs();
    renderRMView(buildHandoffPayload());
  }

  init();
})();
