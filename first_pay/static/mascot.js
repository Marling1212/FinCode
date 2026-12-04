/**
 * 3D Glossy Red Shark Mascot ("First Pay 小紅鯊 AI 小幫手")
 * - Single floating mascot button that swims around & opens the unified AI assistant dialog
 * - Consolidates ALL mascot features: quick expense/income entry & save, AI chat,
 *   proactive insights, dashboard adaptation proposals, and memory management
 */

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtMoneyLocal(n) {
  const num = Number(n || 0);
  return `NT$ ${Math.round(num).toLocaleString("zh-TW")}`;
}

export function getForecastStatus(snapshot) {
  const forecast = snapshot?.forecast || {};
  const risk = String(forecast.risk_level || "").toLowerCase();
  const safeToday = Number(forecast.safe_to_spend_today ?? 0);
  if (risk === "high" || safeToday < 0) return "rainy";
  if (risk === "medium" || risk === "warn") return "cloudy";
  return "sunny";
}

const FORECAST_LABEL = {
  sunny: "☀️ 財務晴天 · 步調穩健",
  cloudy: "⛅ 財務多雲 · 留意彈性支出",
  rainy: "🌧️ 財務警戒 · 建議先控管花費",
};

export function renderMascotStage() {
  return "";
}

let floatingController = null;

export function mountMascotStage() {
  return floatingController;
}

function renderMiniSharkSvg(size = 30) {
  return `<img src="mascot.png?v=20261204q" alt="小紅鯊" width="${size}" height="${size}" style="width:${size}px;height:${size}px;object-fit:contain;border-radius:50%;background:#fff5f5;border:1px solid #f4c2c6;flex-shrink:0;" />`;
}

(function initStandaloneMascot() {
  if (document.getElementById("fpFloatingMascot")) return;

  const wrapper = document.createElement("div");
  wrapper.id = "fpFloatingMascot";
  wrapper.className = "fp-floating-mascot";
  wrapper.dataset.state = "idle";
  wrapper.setAttribute("role", "button");
  wrapper.setAttribute("tabindex", "0");
  wrapper.setAttribute("aria-label", "點我打開小紅鯊 AI 小幫手");
  wrapper.title = "點我打開小紅鯊 AI 小幫手！";

  wrapper.innerHTML = `
    <button type="button" class="fp-mascot-toggle" id="fpMascotToggle" title="縮小 / 展開小紅鯊">–</button>
    <div class="mascot-stage-hint" id="mascotStatusPill">🦈 AI 小幫手 · 點擊記帳與對話</div>

    <div class="mascot-shadow-mover" id="mascotShadowMover" style="left: 50%;">
      <div class="mascot-floor-shadow"></div>
    </div>

    <div class="mascot-mover" id="mascotMover" style="left: 50%;">
      <div class="mascot-flip" id="mascotFlip">
        <div class="mascot-body-rig">
          <img class="mascot-img mascot-img-front" src="mascot.png?v=20261204q" alt="Future Pal 小紅鯊吉祥物" draggable="false" />
          <img class="mascot-img mascot-img-swim" src="mascot-swim.png?v=20261204q" alt="Future Pal 小紅鯊游泳中" draggable="false" />
          <svg class="mascot-fx-svg" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="shark-bubble" cx="14" cy="44" r="3.4" fill="#ffffff" stroke="#f4b8bc" stroke-width="1.2" />
            <circle class="shark-bubble shark-bubble-2" cx="106" cy="36" r="2.6" fill="#ffffff" stroke="#f4b8bc" stroke-width="1.2" />
            <g class="shark-sparkles">
              <path class="shark-star" d="M16 26 L19 19 L22 26 L29 29 L22 32 L19 39 L16 32 L9 29 Z" fill="#f5b82e" />
              <path class="shark-star" d="M100 22 L102 16 L104 22 L110 24 L104 26 L102 32 L100 26 L94 24 Z" fill="#ffd166" />
            </g>
            <text class="shark-question" x="94" y="28" font-size="20" font-weight="900" fill="#e62229">?</text>
          </svg>
        </div>
      </div>
    </div>
  `;

  // Unified AI Assistant Dialog (all mascot features in one button)
  const dialog = document.createElement("section");
  dialog.id = "fpMascotDialog";
  dialog.className = "fp-mascot-dialog hidden";
  dialog.setAttribute("aria-label", "小紅鯊 AI 小幫手對話框");
  dialog.innerHTML = `
    <div class="fp-dialog-header">
      <div class="fp-dialog-title-wrap">
        ${renderMiniSharkSvg(30)}
        <div>
          <div class="fp-dialog-title">小紅鯊 AI 小幫手</div>
          <div class="fp-dialog-sub" id="fpDialogStatusSub">☀️ 財務晴天 · 一站式記帳與理財</div>
        </div>
      </div>
      <button type="button" class="fp-dialog-close" id="fpDialogClose" title="關閉對話框">×</button>
    </div>

    <div class="fp-dialog-tabs" role="tablist">
      <button type="button" class="fp-dialog-tab active" data-tab="chat" role="tab">💬 記帳與對話</button>
      <button type="button" class="fp-dialog-tab" data-tab="insights" role="tab">✨ 回饋與調整</button>
      <button type="button" class="fp-dialog-tab" data-tab="memory" role="tab">🧠 記憶 (<span id="fpMemCount">0</span>)</button>
    </div>

    <div class="fp-dialog-body">
      <!-- Tab 1: Quick Save & AI Chat -->
      <div class="fp-dialog-pane" data-pane="chat">
        <form class="fp-quick-entry-card" id="fpQuickSaveForm">
          <div class="fp-quick-type-row">
            <span style="font-size:0.78rem;font-weight:800;color:#7d0d1a;">極簡記帳 & 儲存</span>
            <div class="fp-type-pills" role="group" aria-label="收支類型">
              <button type="button" class="fp-type-pill active" data-entry-type="expense">支出</button>
              <button type="button" class="fp-type-pill" data-entry-type="income">收入</button>
            </div>
          </div>
          <div class="fp-quick-inputs">
            <input id="fpQuickAmt" type="number" min="1" step="1" placeholder="金額 (例: 120)" required />
            <input id="fpQuickNote" type="text" placeholder="品項備註（選填，如：午餐）" />
          </div>
          <div class="fp-quick-cats" id="fpQuickCats"></div>
          <div class="fp-quick-feedback hidden" id="fpQuickFeedback"></div>
        </form>

        <div class="fp-dialog-chat-box" id="fpDialogChatBox" style="margin-top:8px;"></div>
        <div id="fpDialogDraftSlot" style="margin-top:6px;"></div>

        <form class="fp-dialog-chat-form" id="fpMascotChatForm" style="margin-top:6px;">
          <input id="fpMascotChatInput" type="text" placeholder="或說「午餐 120」、「想存 3 萬去東京」…" required />
          <button type="submit" id="fpMascotChatSubmit">送出</button>
        </form>
      </div>

      <!-- Tab 2: Proactive Insights & Dashboard Adaptation -->
      <div class="fp-dialog-pane hidden" data-pane="insights">
        <div id="fpInsightsContent" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>

      <!-- Tab 3: Memory Management -->
      <div class="fp-dialog-pane hidden" data-pane="memory">
        <div id="fpMemoryContent" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>
    </div>
  `;

  document.body.appendChild(dialog);
  document.body.appendChild(wrapper);

  const mover = wrapper.querySelector("#mascotMover");
  const shadowMover = wrapper.querySelector("#mascotShadowMover");
  const flip = wrapper.querySelector("#mascotFlip");
  const statusPill = wrapper.querySelector("#mascotStatusPill");
  const toggleBtn = wrapper.querySelector("#fpMascotToggle");

  const closeBtn = dialog.querySelector("#fpDialogClose");
  const statusSubEl = dialog.querySelector("#fpDialogStatusSub");
  const memCountEl = dialog.querySelector("#fpMemCount");
  const quickForm = dialog.querySelector("#fpQuickSaveForm");
  const quickAmtEl = dialog.querySelector("#fpQuickAmt");
  const quickNoteEl = dialog.querySelector("#fpQuickNote");
  const quickCatsEl = dialog.querySelector("#fpQuickCats");
  const quickFeedbackEl = dialog.querySelector("#fpQuickFeedback");
  const chatBoxEl = dialog.querySelector("#fpDialogChatBox");
  const draftSlotEl = dialog.querySelector("#fpDialogDraftSlot");
  const chatFormEl = dialog.querySelector("#fpMascotChatForm");
  const chatInputEl = dialog.querySelector("#fpMascotChatInput");
  const chatSubmitEl = dialog.querySelector("#fpMascotChatSubmit");
  const insightsContentEl = dialog.querySelector("#fpInsightsContent");
  const memoryContentEl = dialog.querySelector("#fpMemoryContent");

  let posX = 50;
  let facing = 1;
  let state = "idle";
  let swimTimer = null;
  let stateTimer = null;
  let entryType = "expense";
  let selectedCat = "食";
  let activeTab = "chat";
  let localMessages = [
    { role: "assistant", content: "嗨！我是小紅鯊 AI 小幫手 🦈 在上面輸入金額就能立刻儲存，或直接打字跟我說喔！" },
  ];
  let dialogExpenseDraft = null;
  let dialogGoalDraft = null;

  const STATUS_TEXT = {
    idle: "🦈 AI 小幫手 · 點擊記帳與對話",
    thinking: "🤔 思考中… 正在幫你算",
    happy: "✨ 已儲存！做得好",
    hop: "🎉 切換模式囉！",
  };

  function swimTo(targetX) {
    if (wrapper.classList.contains("is-minimized")) return;
    const clamped = Math.max(16, Math.min(84, targetX));
    const delta = clamped - posX;
    if (Math.abs(delta) < 2) return;

    facing = delta >= 0 ? 1 : -1;
    flip.style.transform = `scaleX(${facing})`;
    posX = clamped;
    wrapper.classList.add("is-swimming");
    mover.style.left = `${posX}%`;
    shadowMover.style.left = `${posX}%`;

    clearTimeout(swimTimer);
    swimTimer = setTimeout(() => wrapper.classList.remove("is-swimming"), 1150);
  }

  function setState(nextState, customMsg) {
    state = nextState;
    wrapper.dataset.state = nextState;
    statusPill.textContent = customMsg || STATUS_TEXT[nextState] || STATUS_TEXT.idle;

    clearTimeout(stateTimer);
    if (nextState === "thinking") {
      swimTo(24);
      facing = 1;
      flip.style.transform = "scaleX(1)";
    } else if (nextState === "happy" || nextState === "hop") {
      wrapper.classList.remove("is-swimming");
      stateTimer = setTimeout(() => setState("idle"), 2000);
    }
  }

  async function callAppApi(path, method = "GET", body = null) {
    const app = window.__fpApp;
    if (app?.api) {
      return app.api(path, method, body);
    }
    const init = { method, headers: { "Content-Type": "application/json" } };
    if (body !== null) init.body = JSON.stringify(body);
    const res = await fetch(path, init);
    return res.json();
  }

  function switchTab(tabName) {
    activeTab = tabName;
    dialog.querySelectorAll(".fp-dialog-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === tabName);
    });
    dialog.querySelectorAll(".fp-dialog-pane").forEach((p) => {
      p.classList.toggle("hidden", p.dataset.pane !== tabName);
    });
  }

  function renderDialogAll() {
    const appSnap = window.__fpApp?.getSnapshot?.();
    const forecastSt = getForecastStatus(appSnap);
    const aiUnlock = appSnap?.ai_unlock || { score: 4, total: 4 };
    statusSubEl.textContent = `${FORECAST_LABEL[forecastSt] || FORECAST_LABEL.sunny} · 解鎖 ${aiUnlock.score}/${aiUnlock.total}`;

    // 1. Chat & drafts
    const serverHistory = appSnap?.agent_memory?.chat_history || [];
    const history = serverHistory.length ? serverHistory.slice(-6) : localMessages.slice(-6);
    chatBoxEl.innerHTML = history
      .map((m) => `<div class="fp-dialog-msg ${m.role === "user" ? "user" : "assistant"}">${escapeHtml(m.content)}</div>`)
      .join("");
    chatBoxEl.scrollTop = chatBoxEl.scrollHeight;

    if (dialogExpenseDraft) {
      draftSlotEl.innerHTML = `
        <div class="fp-dialog-draft">
          <span>📝 ${escapeHtml(dialogExpenseDraft.note || "記帳")}（${escapeHtml(dialogExpenseDraft.category || "食")}）· <strong>${fmtMoneyLocal(dialogExpenseDraft.amount)}</strong></span>
          <button type="button" class="fp-quick-save-btn" id="fpConfirmDialogExp">確認儲存</button>
        </div>
      `;
      draftSlotEl.querySelector("#fpConfirmDialogExp")?.addEventListener("click", async () => {
        const res = await callAppApi("/transactions", "POST", dialogExpenseDraft);
        dialogExpenseDraft = null;
        if (res?.snapshot && window.__fpApp?.applySnapshot) window.__fpApp.applySnapshot(res.snapshot);
        setState("happy", "✨ 已儲存記帳！");
        window.__fpApp?.showToast?.("已透過小紅鯊儲存記帳！");
        renderDialogAll();
      });
    } else if (dialogGoalDraft) {
      draftSlotEl.innerHTML = `
        <div class="fp-dialog-draft">
          <span>🎯 ${escapeHtml(dialogGoalDraft.goal_name)} · 目標 <strong>${fmtMoneyLocal(dialogGoalDraft.target_amount)}</strong></span>
          <button type="button" class="fp-quick-save-btn" id="fpConfirmDialogGoal">建立目標</button>
        </div>
      `;
      draftSlotEl.querySelector("#fpConfirmDialogGoal")?.addEventListener("click", async () => {
        const res = await callAppApi("/goals", "POST", dialogGoalDraft);
        dialogGoalDraft = null;
        if (res?.snapshot && window.__fpApp?.applySnapshot) window.__fpApp.applySnapshot(res.snapshot);
        setState("happy", "✨ 已建立目標！");
        window.__fpApp?.showToast?.("目標已建立並加入預報！");
        renderDialogAll();
      });
    } else {
      draftSlotEl.innerHTML = "";
    }

    // 2. Insights & Dashboard Adaptation
    const tips = appSnap?.forecast?.proactive_tips || [];
    const pendingProp = appSnap?.dashboard?.pending_proposal;
    const hasPrev = Boolean(appSnap?.dashboard?.previous_mode_configs?.[appSnap?.active_mode]);

    insightsContentEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <strong style="font-size:0.82rem;color:#7d0d1a;">小紅鯊主動回饋</strong>
        <div style="display:flex;gap:6px;">
          ${hasPrev ? `<button type="button" class="btn btn-sm" id="fpBtnRollback">↺ 復原配置</button>` : ""}
          <button type="button" class="btn btn-sm btn-primary" id="fpBtnProposeAdapt">✨ 調整儀表板</button>
        </div>
      </div>
      ${
        tips.length
          ? tips.slice(0, 3).map((t) => `<div class="fp-tip-card">${escapeHtml(t.message)}</div>`).join("")
          : `<div class="fp-tip-card">目前財務步調穩定，繼續保持每天記帳的好習慣！</div>`
      }
      ${
        pendingProp
          ? `<div class="fp-dialog-draft" style="flex-direction:column;align-items:stretch;">
              <strong>建議的新儀表板（試用 ${pendingProp.trial_days || 3} 天）</strong>
              <span class="muted">理由：${escapeHtml(pendingProp.reason)}</span>
              <div style="display:flex;gap:6px;margin-top:4px;">
                <button type="button" class="fp-quick-save-btn" id="fpBtnApplyProp" style="margin-left:0;">接受調整</button>
                <button type="button" class="btn btn-sm" id="fpBtnRejectProp">維持原樣</button>
              </div>
            </div>`
          : ""
      }
    `;

    insightsContentEl.querySelector("#fpBtnProposeAdapt")?.addEventListener("click", async () => {
      setState("thinking", "✨ 產生建議中…");
      const res = await callAppApi("/dashboard/propose", "POST", {});
      if (!res?._failed && res?.snapshot) {
        window.__fpApp?.applySnapshot?.(res.snapshot);
        setState("happy", "✨ 已產生儀表板建議！");
        window.__fpApp?.showToast?.("已產生個人化儀表板建議");
      } else {
        setState("idle");
      }
      renderDialogAll();
    });

    insightsContentEl.querySelector("#fpBtnApplyProp")?.addEventListener("click", async () => {
      const res = await callAppApi("/dashboard/apply", "POST", {});
      if (!res?._failed && res?.snapshot) {
        window.__fpApp?.applySnapshot?.(res.snapshot);
        setState("happy", "✨ 已套用新儀表板！");
        window.__fpApp?.showToast?.("已套用新儀表板（試用 3 天，可隨時復原）");
      }
      renderDialogAll();
    });

    insightsContentEl.querySelector("#fpBtnRejectProp")?.addEventListener("click", async () => {
      const res = await callAppApi("/dashboard/reject", "POST", {});
      if (!res?._failed && res?.snapshot) {
        window.__fpApp?.applySnapshot?.(res.snapshot);
      }
      renderDialogAll();
    });

    insightsContentEl.querySelector("#fpBtnRollback")?.addEventListener("click", async () => {
      const res = await callAppApi("/dashboard/rollback", "POST", {});
      if (!res?._failed && res?.snapshot) {
        window.__fpApp?.applySnapshot?.(res.snapshot);
        window.__fpApp?.showToast?.("已復原上一版儀表板配置");
      }
      renderDialogAll();
    });

    // 3. Memory Management
    const memories = appSnap?.agent_memory?.confirmed_preferences || [];
    memCountEl.textContent = String(memories.length);
    memoryContentEl.innerHTML = `
      <div style="font-size:0.78rem;color:#7c565b;">小紅鯊記住的生活偏好（可隨時移除）：</div>
      <div class="fp-mascot-memory-list">
        ${
          memories.length
            ? memories
                .map(
                  (m) => `
                  <span class="fp-mascot-memory-chip">
                    <span>${escapeHtml(m.key ? `${m.key}：${m.value}` : m.value || m.text || "")}</span>
                    <button type="button" data-del-mem="${escapeHtml(m.id)}" title="移除記憶">×</button>
                  </span>`
                )
                .join("")
            : `<span class="muted" style="font-size:0.78rem;">目前還沒有生活偏好記憶，跟我聊天就會自動記住喔！</span>`
        }
      </div>
    `;
    memoryContentEl.querySelectorAll("[data-del-mem]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await callAppApi("/agent/memory", "PATCH", { action: "delete", id: btn.dataset.delMem });
        if (!res?._failed && res) {
          window.__fpApp?.applySnapshot?.(res);
          window.__fpApp?.showToast?.("已移除該項生活偏好記憶");
        }
        renderDialogAll();
      });
    });
  }

  function renderCategoryChips() {
    const cats = entryType === "income" ? ["收入"] : ["食", "衣", "住", "行"];
    if (!cats.includes(selectedCat)) selectedCat = cats[0];
    const chipHtml = cats
      .map(
        (c) =>
          `<button type="button" class="fp-quick-cat-chip ${c === selectedCat ? "active" : ""}" data-cat="${c}">${c}</button>`
      )
      .join("");
    quickCatsEl.innerHTML = `${chipHtml}<button type="submit" class="fp-quick-save-btn" id="fpQuickSaveBtn">💾 儲存</button>`;
    quickCatsEl.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedCat = btn.dataset.cat;
        renderCategoryChips();
      });
    });
  }

  function openDialog(focusAmount = true) {
    if (wrapper.classList.contains("is-minimized")) {
      wrapper.classList.remove("is-minimized");
      toggleBtn.textContent = "–";
    }
    dialog.classList.remove("hidden");
    renderDialogAll();
    if (focusAmount && activeTab === "chat") {
      setTimeout(() => quickAmtEl?.focus(), 40);
    }
  }

  function closeDialog() {
    dialog.classList.add("hidden");
  }

  floatingController = {
    setState,
    setLoading: (loading) => setState(loading ? "thinking" : "idle"),
    openDialog,
    closeDialog,
  };

  // Dialog tabs
  dialog.querySelectorAll(".fp-dialog-tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      switchTab(tabBtn.dataset.tab);
      renderDialogAll();
    });
  });

  // Type pills (支出 / 收入)
  dialog.querySelectorAll("[data-entry-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      entryType = btn.dataset.entryType;
      dialog.querySelectorAll("[data-entry-type]").forEach((b) => b.classList.toggle("active", b === btn));
      quickNoteEl.placeholder = entryType === "income" ? "來源備註（選填，如：薪水、打工）" : "品項備註（選填，如：午餐）";
      renderCategoryChips();
    });
  });
  renderCategoryChips();

  // Quick save form submit
  quickForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = Number(quickAmtEl.value);
    if (!amount || amount <= 0) return;
    const note = quickNoteEl.value.trim() || (entryType === "income" ? "快速收入" : "快速記帳");
    const category = entryType === "income" ? "收入" : selectedCat || "食";

    setState("thinking", "💾 儲存中…");
    const res = await callAppApi("/transactions", "POST", {
      type: entryType,
      amount,
      category,
      note,
    });

    if (res?._failed) {
      setState("idle");
      return;
    }

    if (res?.snapshot && window.__fpApp?.applySnapshot) {
      window.__fpApp.applySnapshot(res.snapshot);
    }

    quickAmtEl.value = "";
    quickNoteEl.value = "";
    quickFeedbackEl.textContent = `✅ 已儲存：${note}（${category}）${fmtMoneyLocal(amount)}`;
    quickFeedbackEl.classList.remove("hidden");
    setTimeout(() => quickFeedbackEl.classList.add("hidden"), 3200);

    setState("happy", "✨ 已儲存！");
    window.__fpApp?.showToast?.(`已記下 ${category} ${fmtMoneyLocal(amount)}`);
    renderDialogAll();
  });

  // AI Chat submit inside dialog
  chatFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = chatInputEl.value.trim();
    if (!text) return;
    chatInputEl.value = "";
    chatSubmitEl.disabled = true;
    chatSubmitEl.textContent = "思考中…";
    setState("thinking");

    localMessages.push({ role: "user", content: text });
    renderDialogAll();

    const res = await callAppApi("/agent/chat", "POST", { message: text });
    chatSubmitEl.disabled = false;
    chatSubmitEl.textContent = "送出";

    if (res?._failed) {
      setState("idle");
      chatInputEl.value = text;
      return;
    }

    dialogExpenseDraft = res?.expense_draft || null;
    dialogGoalDraft = res?.goal_draft || null;
    if (res?.reply) {
      localMessages.push({ role: "assistant", content: res.reply });
    }
    if (res?.snapshot && window.__fpApp?.applySnapshot) {
      window.__fpApp.applySnapshot(res.snapshot);
    }
    setState("happy");
    renderDialogAll();
  });

  // Toggle minimize
  toggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const min = wrapper.classList.toggle("is-minimized");
    toggleBtn.textContent = min ? "+" : "–";
    if (min) closeDialog();
  });

  closeBtn.addEventListener("click", closeDialog);

  // Click floating mascot to open/toggle the unified AI assistant dialog
  wrapper.addEventListener("click", () => {
    if (wrapper.classList.contains("is-minimized") || dialog.classList.contains("hidden")) {
      openDialog(true);
    } else {
      closeDialog();
    }
  });
  wrapper.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      wrapper.click();
    }
  });

  // Sync dialog whenever main app updates snapshot
  window.addEventListener("fp:snapshot-updated", () => {
    if (!dialog.classList.contains("hidden")) {
      renderDialogAll();
    }
  });

  // Autonomous swimming when idle
  setInterval(() => {
    if (state !== "idle" || wrapper.classList.contains("is-minimized") || !dialog.classList.contains("hidden")) return;
    swimTo(18 + Math.random() * 64);
  }, 4200);

  // Mode tab hop reaction
  document.addEventListener("click", (e) => {
    const modeBtn = e.target.closest(".mode-tab");
    if (modeBtn) {
      facing = facing === 1 ? -1 : 1;
      flip.style.transform = `scaleX(${facing})`;
      const label = modeBtn.querySelector("strong")?.textContent?.trim() || "模式";
      setState("hop", `🎉 切換到 ${label}`);
    }
  });

  // Gentle reaction while typing in chat input
  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "fpMascotChatInput") {
      if (e.target.value.trim() && state === "idle") {
        setState("thinking", "👀 聽你說中…");
      } else if (!e.target.value.trim() && state === "thinking") {
        setState("idle");
      }
    }
  });
})();
