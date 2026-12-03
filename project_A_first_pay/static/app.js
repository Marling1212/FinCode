(function () {
  "use strict";

  const fb = window.FirstPayFallback;
  const fmtNtd = fb.fmtNtd;

  const state = {
    view: "customer", // 'customer' | 'rm'
    dir: "chat", // 'chat' | 'bank' | 'slider'
    chatInputState: { income: 0, fixed: 0, savings: 25000, days: 16, goalText: "" },
    bankPreset: "salary",
    analysis: fb.analyzeFinances(fb.getSampleInput()),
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

  function setDirection(dir) {
    state.dir = dir;
    document.getElementById("dir-chat").classList.toggle("hidden", dir !== "chat");
    document.getElementById("dir-bank").classList.toggle("hidden", dir !== "bank");
    document.getElementById("dir-slider").classList.toggle("hidden", dir !== "slider");

    document.querySelectorAll(".step-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.dir === dir);
    });

    if (dir === "bank") {
      renderBankPreset(state.bankPreset);
    } else if (dir === "slider") {
      refreshSliders();
    }
  }

  function syncSharedAuthFromAnalysis(analysis) {
    state.analysis = analysis;
    state.memories = fb.getDefaultMemories(analysis);
    state.authorizationFields = fb.getAuthorizationFields(analysis);
    state.selectedFieldIds = new Set(
      state.authorizationFields.filter((f) => f.default_checked).map((f) => f.id)
    );
    renderMemories();
    renderAuthFields();
    renderRMView();
  }

  function renderBucketListHtml(buckets) {
    const bars = [
      {
        label: buckets.safety.name,
        val: `${fmtNtd(buckets.safety.allocated)} / ${fmtNtd(buckets.safety.target)}`,
        pct: buckets.safety.pct,
      },
      {
        label: buckets.near.name,
        val:
          buckets.near.target > 0
            ? `${fmtNtd(buckets.near.allocated)} / ${fmtNtd(buckets.near.target)}`
            : fmtNtd(buckets.near.allocated),
        pct: buckets.near.pct,
      },
      {
        label: buckets.spare.name,
        val: fmtNtd(buckets.spare.allocated),
        pct: buckets.spare.pct,
      },
    ];
    return bars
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

  // ==================== 方向 1：對話優先 ====================
  function appendChatBubble(role, text) {
    const box = document.getElementById("chat-messages");
    const div = document.createElement("div");
    div.className = `chat-bubble ${role}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function handleChatMessage(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    appendChatBubble("user", clean);

    const parsed = fb.parseChatMessage(clean, state.chatInputState);
    state.chatInputState = parsed.input;
    const analysis = fb.analyzeFinances(parsed.input);
    syncSharedAuthFromAnalysis(analysis);

    appendChatBubble("ai", parsed.reply);

    document.getElementById("chat-empty-hint").classList.add("hidden");
    document.getElementById("chat-live-card").classList.remove("hidden");
    document.getElementById("chat-status-tag").textContent = "已依你的對話即時生成";
    document.getElementById("chat-daily").textContent = fmtNtd(analysis.kpis.dailySafe);
    document.getElementById("chat-safety").textContent = `${analysis.buckets.safety.pct}%`;
    document.getElementById("chat-dca").textContent = fmtNtd(analysis.kpis.recommendedDca);
    document.getElementById("chat-insights").innerHTML = analysis.insights.map((s) => `<li>${s}</li>`).join("");
    document.getElementById("chat-audit").innerHTML = analysis.auditSteps.map((s) => `<li>${s}</li>`).join("");
  }

  // ==================== 方向 2：銀行帳戶視角 ====================
  const BANK_PRESETS = {
    salary: {
      input: {
        income: 42000,
        fixed: 16000,
        savings: 68000,
        days: 16,
        goalText: "剛領第一份薪水，想開始定期定額",
      },
      callout:
        "💡 <strong>AI 主動提醒：</strong>偵測到本月薪資 NT$42,000 已入帳！扣除固定扣款與 3 個月保命錢後，每月還有 NT$5,000 可安全投入長期規劃。",
      tx: [
        { name: "科技公司薪資轉帳", cat: "薪轉入帳", amt: "+NT$42,000", pos: true },
        { name: "房租自動轉帳", cat: "固定支出", amt: "-NT$14,000", pos: false },
        { name: "電信費與悠遊卡自動加值", cat: "固定支出", amt: "-NT$2,000", pos: false },
        { name: "超商／餐飲消費", cat: "日常花費", amt: "-NT$4,850", pos: false },
      ],
    },
    allowance: {
      input: {
        income: 12000,
        fixed: 4500,
        savings: 18000,
        days: 16,
        goalText: "月底前生活費控管與小額儲蓄",
      },
      callout:
        "💡 <strong>AI 主動提醒：</strong>距離下次入帳還有 16 天，扣除固定支出後每天可安心花 NT$256，建議先把「未來儲蓄」留起來。",
      tx: [
        { name: "家庭生活費轉入", cat: "入帳", amt: "+NT$12,000", pos: true },
        { name: "校外分租房租", cat: "固定支出", amt: "-NT$4,500", pos: false },
        { name: "學餐與咖啡", cat: "日常花費", amt: "-NT$2,400", pos: false },
        { name: "書局與生活採買", cat: "日常花費", amt: "-NT$1,000", pos: false },
      ],
    },
  };

  function renderBankPreset(key) {
    state.bankPreset = key;
    const preset = BANK_PRESETS[key];
    document.querySelectorAll("[data-bank-preset]").forEach((b) => {
      b.classList.toggle("active", b.dataset.bankPreset === key);
    });

    const analysis = fb.analyzeFinances(preset.input);
    syncSharedAuthFromAnalysis(analysis);

    document.getElementById("bank-balance").textContent = fmtNtd(preset.input.savings);
    document.getElementById("bank-ai-callout").innerHTML = preset.callout;
    document.getElementById("bank-tx-list").innerHTML = preset.tx
      .map(
        (t) => `
          <div class="tx-row">
            <div>
              <strong>${t.name}</strong>
              <span class="tx-cat">${t.cat}</span>
            </div>
            <span class="tx-amt ${t.pos ? "pos" : "neg"}">${t.amt}</span>
          </div>
        `
      )
      .join("");
    document.getElementById("bank-buckets").innerHTML = renderBucketListHtml(analysis.buckets);
    document.getElementById("bank-audit").innerHTML = analysis.auditSteps.map((s) => `<li>${s}</li>`).join("");
  }

  // ==================== 方向 3：情境卡片＋滑桿 ====================
  const SLIDER_PRESETS = {
    survive: { income: 12000, fixed: 4000, savings: 16000, days: 16, goal: "撐到下次領錢" },
    goal: { income: 36000, fixed: 13000, savings: 42000, days: 18, goal: "半年內存 20,000 搬家押金" },
    dca: { income: 42000, fixed: 16000, savings: 68000, days: 16, goal: "開始每月小額定期定額" },
  };
  let activeSliderGoal = "撐到下次領錢";

  function refreshSliders() {
    const income = Number(document.getElementById("sl-income").value) || 0;
    const fixed = Number(document.getElementById("sl-fixed").value) || 0;
    const savings = Number(document.getElementById("sl-savings").value) || 0;
    const days = Number(document.getElementById("sl-days").value) || 16;

    document.getElementById("sl-val-income").textContent = fmtNtd(income);
    document.getElementById("sl-val-fixed").textContent = fmtNtd(fixed);
    document.getElementById("sl-val-savings").textContent = fmtNtd(savings);
    document.getElementById("sl-val-days").textContent = `${days} 天`;

    const analysis = fb.analyzeFinances({ income, fixed, savings, days, goalText: activeSliderGoal });
    syncSharedAuthFromAnalysis(analysis);

    document.getElementById("sl-res-daily").textContent = fmtNtd(analysis.kpis.dailySafe);
    document.getElementById("sl-res-safety").textContent = `${analysis.buckets.safety.pct}%`;
    document.getElementById("sl-res-dca").textContent = fmtNtd(analysis.kpis.recommendedDca);
    document.getElementById("sl-buckets").innerHTML = renderBucketListHtml(analysis.buckets);
    document.getElementById("sl-insights").innerHTML = analysis.insights.map((s) => `<li>${s}</li>`).join("");
  }

  // ==================== 共用：授權摘要與 RM View ====================
  function renderSharedRisk() {
    document.getElementById("shared-risk-items").innerHTML = state.dcaRisk.items
      .map(
        (it) => `
          <div class="risk-item">
            <h4>${it.heading}</h4>
            <p>${it.body}</p>
          </div>
        `
      )
      .join("");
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
      "確認客戶 3 個月保命錢水位與急用彈性，再討論正式扣款日。",
      "客戶已閱讀白話波動與費用說明，可直接進入華南正式 KYC 與適合度評估。",
    ];
    document.getElementById("rm-questions-list").innerHTML = questions.map((q) => `<li>${q}</li>`).join("");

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

    document.querySelectorAll(".step-pill").forEach((btn) => {
      btn.addEventListener("click", () => setDirection(btn.dataset.dir));
    });

    // 方向 1 events
    document.querySelectorAll(".starter-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleChatMessage(btn.dataset.prompt));
    });
    document.getElementById("chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("chat-input");
      handleChatMessage(input.value);
      input.value = "";
    });

    // 方向 2 events
    document.querySelectorAll("[data-bank-preset]").forEach((btn) => {
      btn.addEventListener("click", () => renderBankPreset(btn.dataset.bankPreset));
    });
    document.getElementById("bank-csv-upload").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const analysis = fb.analyzeFinances({
          income: 42000,
          fixed: 0,
          savings: 68000,
          days: 16,
          expenseText: String(reader.result || ""),
        });
        syncSharedAuthFromAnalysis(analysis);
        document.getElementById("bank-ai-callout").innerHTML =
          `💡 <strong>已匯入你的 CSV 明細：</strong>系統自動歸類固定支出 ${fmtNtd(analysis.inputs.fixed)}，每日可安心花 ${fmtNtd(analysis.kpis.dailySafe)}。`;
        document.getElementById("bank-buckets").innerHTML = renderBucketListHtml(analysis.buckets);
        document.getElementById("bank-audit").innerHTML = analysis.auditSteps.map((s) => `<li>${s}</li>`).join("");
      };
      reader.readAsText(file, "UTF-8");
    });

    // 方向 3 events
    document.querySelectorAll("[data-slider-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-slider-preset]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const p = SLIDER_PRESETS[btn.dataset.sliderPreset];
        if (!p) return;
        activeSliderGoal = p.goal;
        document.getElementById("sl-income").value = p.income;
        document.getElementById("sl-fixed").value = p.fixed;
        document.getElementById("sl-savings").value = p.savings;
        document.getElementById("sl-days").value = p.days;
        refreshSliders();
      });
    });
    ["sl-income", "sl-fixed", "sl-savings", "sl-days"].forEach((id) => {
      document.getElementById(id).addEventListener("input", refreshSliders);
    });

    // 共用授權區塊
    document.querySelectorAll(".btn-open-auth").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sec = document.getElementById("shared-auth-section");
        sec.classList.remove("hidden");
        sec.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    document.getElementById("btn-close-auth").addEventListener("click", () => {
      document.getElementById("shared-auth-section").classList.add("hidden");
    });
    document.getElementById("btn-submit-auth").addEventListener("click", () => {
      renderRMView();
      setView("rm");
    });
    document.getElementById("btn-rm-back-customer").addEventListener("click", () => setView("customer"));
  }

  renderSharedRisk();
  syncSharedAuthFromAnalysis(state.analysis);
  bindEvents();
})();
