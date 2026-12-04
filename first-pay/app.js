/**
 * Main Application Controller for First Pay V1.0
 */

import { escapeHtml, fmtMoney, renderWidget } from "./widgets.js?v=20261204r";
import { renderExtrasView, renderGardenView, renderPrivacyView, renderReviewsView } from "./extras.js?v=20261204r";
import { bindJourneyEvents, journeyState, renderJourneyView } from "./journey.js?v=20261204r";
import { getForecastStatus, mountMascotStage, renderMascotStage } from "./mascot.js?v=20261204r";
import { bindBudgetlyEvents, renderBudgetlyView } from "./budgetly.js?v=20261204e";
import { isStaticHost, localApi } from "./local_engine.js?v=20261204r";

let snapshot = null;
let currentView = "dashboard";
let briefPlainByTitle = {};
let offlineMode = false;
let selectedCategory = null;
let pendingGoalDraft = null;
let pendingExpenseDraft = null;
const expandedGoals = new Set();
let pendingMascotHappy = false;
let isMascotLoading = false;
let mascotMemoryOpen = false;

const API_TIMEOUT_MS = 30000; // Bedrock answers can take ~10s; local fallback is instant
const inflightWrites = new Map();
let lastApiFailAt = 0;
function ensureOfflineBadge() {
  if (typeof document === "undefined") return;
  let badge = document.getElementById("offlineEngineBadge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "offlineEngineBadge";
    badge.className = "offline-engine-badge";
    badge.textContent = "線上體驗模式（本機確定性引擎）";
    document.body.appendChild(badge);
  }
}

/**
 * Never throws. Automatically detects static hosting (e.g. github.io) or backend
 * network/timeout failures and seamlessly falls back to the deterministic Local JS Engine.
 * Identical in-flight writes are shared, so double-clicks cannot create duplicate records.
 */
async function api(path, method = "GET", body = null, opts = {}) {
  const key = method === "GET" ? "" : `${method} ${path} ${JSON.stringify(body)}`;
  if (key && inflightWrites.has(key)) return inflightWrites.get(key);
  const run = (async () => {
    if (offlineMode || isStaticHost()) {
      offlineMode = true;
      ensureOfflineBadge();
      return localApi(path, method, body);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
    try {
      const init = { method, headers: { "Content-Type": "application/json" }, signal: ctrl.signal };
      if (body !== null) init.body = JSON.stringify(body);
      const res = await fetch(path, init);
      let data = null;
      try {
        data = await res.json();
      } catch (_e) {
        data = null;
      }
      if (res.status === 400 && data && typeof data.error === "string") {
        if (!opts.silent) showToast(data.error, true);
        return { ...(snapshot || {}), snapshot, _failed: true, error: data.error };
      }
      if (!res.ok || data === null) throw new Error((data && data.error) || `HTTP ${res.status}`);
      return data;
    } catch (_err) {
      offlineMode = true;
      ensureOfflineBadge();
      return localApi(path, method, body);
    } finally {
      clearTimeout(timer);
    }
  })();
  if (key) {
    inflightWrites.set(key, run);
    run.then(() => inflightWrites.delete(key));
  }
  return run;
}
// Safe basic arithmetic for quick entry ("120+85"): digits and + - * / only, no eval.
function parseAmountExpr(raw) {
  const s = String(raw || "")
    .replace(/[,，\s]/g, "")
    .replace(/＋/g, "+")
    .replace(/[－−]/g, "-")
    .replace(/[×＊xX]/g, "*")
    .replace(/[÷／]/g, "/");
  if (!/^[0-9+\-*/.]+$/.test(s)) return null;
  let i = 0;
  const num = () => {
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error("num");
    i += m[0].length;
    return Number(m[0]);
  };
  const term = () => {
    let v = num();
    while (s[i] === "*" || s[i] === "/") {
      const op = s[i++];
      const r = num();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const expr = () => {
    let v = term();
    while (s[i] === "+" || s[i] === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    const out = Math.round(v);
    return out > 0 && out <= 10_000_000 ? out : null;
  } catch (_e) {
    return null;
  }
}
function showUndoToast(msg, onUndo) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = `${msg} `;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "復原";
  btn.style.cssText = "margin-left:8px;background:none;border:0;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;";
  btn.addEventListener("click", async () => {
    clearTimeout(showToast._t);
    el.classList.add("hidden");
    await onUndo();
  });
  el.appendChild(btn);
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 6000);
}
function showToast(msg, force = false) {
  // keep an error toast visible instead of overwriting it with a (wrong) success message
  if (!force && Date.now() - lastApiFailAt < 2000) return;
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}
function openModal(html) {
  const backdrop = document.getElementById("modalBackdrop");
  const card = document.getElementById("modalCard");
  card.innerHTML = html;
  backdrop.classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
}

function renderDynamicChatShortcuts(snap, chatHistory) {
  const chips = [];
  const seen = new Set();

  const userGoals = (snap?.goals || []).filter((g) => g && g.source !== "simulated" && g.goal_name);
  for (const g of userGoals.slice(-3)) {
    const prompt = `幫我看看「${g.goal_name}」目前的目標進度`;
    if (seen.has(prompt)) continue;
    seen.add(prompt);
    const label = g.goal_name.length > 10 ? `${g.goal_name.slice(0, 10)}…` : g.goal_name;
    chips.push(`<button type="button" class="chip" data-quick-chat="${escapeHtml(prompt)}">🎯 ${escapeHtml(label)}</button>`);
  }

  const userMsgs = (chatHistory || []).filter((m) => m && m.role === "user" && typeof m.content === "string" && m.content.trim());
  for (let i = userMsgs.length - 1; i >= 0 && chips.length < 4; i -= 1) {
    const text = userMsgs[i].content.trim();
    if (seen.has(text)) continue;
    seen.add(text);
    const label = text.length > 12 ? `${text.slice(0, 12)}…` : text;
    chips.push(`<button type="button" class="chip" data-quick-chat="${escapeHtml(text)}">💬 ${escapeHtml(label)}</button>`);
  }

  if (!chips.length) return "";
  return `<div class="chip-row" style="margin:0;">${chips.join("")}</div>`;
}

function renderDashboardView() {
  const mode = snapshot.active_mode || "daily";
  const config = snapshot.dashboard?.mode_configs?.[mode] || { widgets: ["daily_budget", "cashflow_forecast"] };
  const widgetsHtml = (config.widgets || [])
    .map((wId) =>
      renderWidget(wId, snapshot, {
        getSelectedCategory: (fallback) => selectedCategory || fallback,
        getBriefPlain: (title) => briefPlainByTitle[title] || null,
        getExpandedGoals: () => expandedGoals,
      })
    )
    .join("");

  const chatHistory = snapshot.agent_memory?.chat_history || [];
  const pendingProposal = snapshot.dashboard?.pending_proposal;
  const aiUnlock = snapshot.ai_unlock || { unlocked: true, score: 4, total: 4 };

  const paydayBannerHtml =
    mode === "daily"
      ? `<button type="button" class="fp-daily-payday-banner" id="btnDailyPaydayDemo">
          <span class="fp-daily-payday-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>
          </span>
          <span class="fp-daily-payday-text">
            <strong>模擬「第一份薪水入帳」</strong>
            <span>點這裡跳到 7 月 5 日</span>
          </span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E4C7CA" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        </button>`
      : "";

  return `
    ${paydayBannerHtml}
    <div class="layout-grid">
      <div class="widget-grid">
        ${widgetsHtml}
      </div>
    </div>
  `;
}

function setLargePlain(on) {
  document.documentElement.classList.toggle("large-plain", on);
  const btn = document.getElementById("btnLargePlain");
  if (btn) {
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "🔤 大字白話模式：開" : "🔤 大字白話模式：關";
  }
  try {
    localStorage.setItem("fp_large_plain", on ? "1" : "0");
  } catch (_e) {
    /* private mode: ignore */
  }
}
const TRAVEL_CURRENCY_OPTIONS = [
  ["JPY", "JPY (日圓)"],
  ["TWD", "TWD (新台幣)"],
  ["USD", "USD (美元)"],
  ["KRW", "KRW (韓元)"],
  ["EUR", "EUR (歐元)"],
  ["THB", "THB (泰銖)"],
];

function travelCurrencyOptionsHtml(selected) {
  const sel = String(selected || "JPY").toUpperCase();
  const opts = TRAVEL_CURRENCY_OPTIONS.slice();
  // Keep a previously saved, non-listed currency selectable so it is not silently changed.
  if (!opts.some(([code]) => code === sel)) opts.push([sel, sel]);
  return opts
    .map(([code, label]) => `<option value="${escapeHtml(code)}"${code === sel ? " selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");
}

/* Demo console: opened by long-pressing the top-bar logo (mouse + touch). */
function setupDemoConsole() {
  const logo = document.getElementById("brandLogoBtn");
  const backdrop = document.getElementById("demoConsoleBackdrop");
  if (!logo || !backdrop) return;
  const LONG_PRESS_MS = 800;
  let timer = null;
  let lastTouchAt = 0;
  let openedAt = 0;

  const open = () => {
    closeDemoMenu();
    openedAt = Date.now();
    backdrop.classList.remove("hidden");
  };
  const close = () => backdrop.classList.add("hidden");
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    logo.classList.remove("pressing");
  };
  const start = () => {
    cancel();
    logo.classList.add("pressing");
    timer = setTimeout(() => {
      timer = null;
      logo.classList.remove("pressing");
      open();
    }, LONG_PRESS_MS);
  };

  logo.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (Date.now() - lastTouchAt < 800) return; // ignore emulated mouse events after touch
    start();
  });
  ["mouseup", "mouseleave"].forEach((ev) => logo.addEventListener(ev, cancel));
  logo.addEventListener(
    "touchstart",
    () => {
      lastTouchAt = Date.now();
      start();
    },
    { passive: true }
  );
  ["touchend", "touchcancel", "touchmove"].forEach((ev) =>
    logo.addEventListener(ev, () => {
      lastTouchAt = Date.now();
      cancel();
    }, { passive: true })
  );
  // Prevent the mobile browser's long-press context menu / image drag on the logo.
  logo.addEventListener("contextmenu", (e) => e.preventDefault());
  logo.addEventListener("dragstart", (e) => e.preventDefault());

  backdrop.addEventListener("click", (e) => {
    // Ignore the click synthesized when the finger/mouse is released right after opening.
    if (Date.now() - openedAt < 500) return;
    if (e.target === backdrop) close();
  });
  document.getElementById("demoConsoleClose")?.addEventListener("click", close);
  backdrop.querySelectorAll(".demo-console-list button").forEach((b) => b.addEventListener("click", close));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}
function closeDemoMenu() {
  const d = document.querySelector(".demo-menu");
  if (d) d.removeAttribute("open");
}
function render() {
  if (!snapshot) return;
  window.dispatchEvent(new CustomEvent("fp:snapshot-updated", { detail: snapshot }));
  const isRm = currentView === "journey" && journeyState.screen === "advisor";
  document.getElementById("btnViewRm")?.classList.toggle("active", isRm);
  document.getElementById("btnViewCustomer")?.classList.toggle("active", !isRm);

  // Update Mode Tabs & Mode Dropdown Label
  document.querySelectorAll(".mode-tab").forEach((btn) => {
    const isActive = btn.dataset.mode === snapshot.active_mode;
    btn.classList.toggle("active", isActive);
    if (isActive) {
      const labelEl = document.getElementById("currentModeLabel");
      const titleEl = btn.querySelector("strong");
      if (labelEl && titleEl) labelEl.textContent = titleEl.textContent;
    }
  });
  const aiSub = document.getElementById("aiModeSub");
  if (aiSub) {
    aiSub.textContent = "持倉 · 預報 · 產業學習";
  }

  // Update Section Nav & Dashboard Button
  document.getElementById("btnGoDashboard")?.classList.toggle("active", currentView === "dashboard");
  document.querySelectorAll(".nav-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === currentView);
  });

  const main = document.getElementById("mainContent");
  if (currentView === "journey") main.innerHTML = renderJourneyView();
  else if (currentView === "budgetly") main.innerHTML = renderBudgetlyView();
  else if (currentView === "dashboard") main.innerHTML = renderDashboardView();
  else if (currentView === "reviews") main.innerHTML = renderReviewsView(snapshot);
  else if (currentView === "garden") main.innerHTML = renderGardenView(snapshot);
  else if (currentView === "extras") main.innerHTML = renderExtrasView(snapshot);
  else if (currentView === "privacy") main.innerHTML = renderPrivacyView(snapshot);

  bindViewEvents();
}

function bindViewEvents() {
  if (currentView === "journey") {
    const main = document.getElementById("mainContent");
    bindJourneyEvents(main, render, showToast);
    return;
  }
  if (currentView === "budgetly") {
    const main = document.getElementById("mainContent");
    bindBudgetlyEvents(main, render, showToast);
    return;
  }
  const btnPaydayDemo = document.getElementById("btnDailyPaydayDemo");
  if (btnPaydayDemo) {
    btnPaydayDemo.addEventListener("click", () => {
      journeyState.screen = "payday";
      currentView = "journey";
      render();
    });
  }

  // Quick Expense Form
  const quickForm = document.getElementById("quickExpenseForm");
  if (quickForm) {
    let selectedNote = "";
    document.querySelectorAll("#quickNoteChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        selectedNote = selectedNote === chip.dataset.note ? "" : chip.dataset.note;
        document.querySelectorAll("#quickNoteChips .chip").forEach((c) => c.classList.toggle("selected", c.dataset.note === selectedNote));
      });
    });
    document.querySelectorAll("#quickCatChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        selectedCategory = chip.dataset.cat;
        document.querySelectorAll("#quickCatChips .chip").forEach((c) => c.classList.toggle("selected", c === chip));
      });
    });

    quickForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const amount = parseAmountExpr(document.getElementById("quickAmountInput").value);
      if (!amount) {
        showToast("請輸入有效金額，例如 120 或 120+85", true);
        return;
      }
      const cats = snapshot.dashboard?.mode_configs?.[snapshot.active_mode]?.categories || ["食"];
      const cat = selectedCategory || cats[0];
      const res = await api("/transactions", "POST", { type: "expense", amount, category: cat, note: selectedNote || "快速記帳" });
      snapshot = res.snapshot;
      render();
      showToast(`已記下 ${cat} ${fmtMoney(amount)}`);
    });
  }

  // Pop-out shark interaction on main budget card
  const popoutBtn = document.getElementById("fpPopoutSharkBtn");
  const popoutQuoteEl = document.getElementById("fpPopoutQuote");
  if (popoutBtn && popoutQuoteEl) {
    const quotes = [
      "這週節奏很棒，繼續保持！",
      "記下一筆就是理財的開始 ✨",
      "小紅鯊幫你盯著預算，放心花也放心存！",
      "每一筆小節省，都在靠近你的目標 🎯",
    ];
    let qIdx = 0;
    popoutBtn.addEventListener("click", () => {
      qIdx = (qIdx + 1) % quotes.length;
      popoutQuoteEl.textContent = quotes[qIdx];
      popoutBtn.classList.remove("is-bouncing");
      void popoutBtn.offsetWidth;
      popoutBtn.classList.add("is-bouncing");
    });
  }

  // Delete Transaction
  document.querySelectorAll("[data-delete-tx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const removed = (snapshot.transactions || []).find((t) => t.id === btn.dataset.deleteTx);
      const res = await api(`/transactions/${btn.dataset.deleteTx}`, "DELETE");
      snapshot = res.snapshot;
      render();
      if (!removed) {
        showToast("已刪除紀錄並重算預算");
        return;
      }
      showUndoToast("已刪除紀錄並重算預算", async () => {
        const { type, amount, category, note, mode, timestamp, source } = removed;
        const back = await api("/transactions", "POST", { type, amount, category, note, mode, timestamp, source });
        if (back._failed) return;
        snapshot = back.snapshot;
        render();
        showToast("已復原紀錄");
      });
    });
  });

  // Add Category
  const btnAddCat = document.getElementById("btnAddCategory");
  if (btnAddCat) {
    btnAddCat.addEventListener("click", () => {
      openModal(`
        <h3>新增自訂消費分類</h3>
        <form id="addCatForm" class="stack">
          <input id="newCatName" placeholder="例如：咖啡、運動營養、交通" required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">儲存</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("addCatForm").onsubmit = async (e) => {
        e.preventDefault();
        const name = document.getElementById("newCatName").value.trim();
        if (!name) return;
        const cats = [...(snapshot.profile?.category_preferences || [])];
        if (!cats.includes(name)) cats.push(name);
        snapshot = await api("/profile", "PATCH", { categories: cats });
        closeModal();
        render();
        showToast(`已新增分類「${name}」`);
      };
    });
  }

  // Add Income
  const btnAddInc = document.getElementById("btnAddIncome");
  if (btnAddInc) {
    btnAddInc.addEventListener("click", () => {
      openModal(`
        <h3>新增收入紀錄</h3>
        <form id="addIncForm" class="stack">
          <input id="incAmt" type="number" min="1" placeholder="金額（NT$）" required />
          <input id="incNote" placeholder="來源（選填，例如：家教、獎學金）" />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">新增收入</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("addIncForm").onsubmit = async (e) => {
        e.preventDefault();
        const amt = Number(document.getElementById("incAmt").value);
        const note = document.getElementById("incNote").value.trim() || "收入入帳";
        const res = await api("/transactions", "POST", { type: "income", amount: amt, category: "收入", note });
        snapshot = res.snapshot;
        closeModal();
        render();
        showToast(`已記錄收入 ${fmtMoney(amt)}`);
      };
    });
  }

  // Add Goal / Deposit Goal
  const btnAddGoal = document.getElementById("btnAddGoal");
  if (btnAddGoal) {
    btnAddGoal.addEventListener("click", () => {
      openModal(`
        <h3>建立生活目標</h3>
        <form id="manualGoalForm" class="stack">
          <input id="gName" placeholder="目標名稱（例如：購買網球拍）" required />
          <input id="gTarget" type="number" min="1" placeholder="目標金額（NT$）" required />
          <input id="gCurrent" type="number" min="0" value="0" placeholder="目前已準備金額" />
          <input id="gMonths" type="number" min="1" value="3" placeholder="預計幾個月完成" />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">建立目標</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("manualGoalForm").onsubmit = async (e) => {
        e.preventDefault();
        const res = await api("/goals", "POST", {
          goal_name: document.getElementById("gName").value.trim(),
          target_amount: Number(document.getElementById("gTarget").value),
          current_amount: Number(document.getElementById("gCurrent").value || 0),
          duration_months: Number(document.getElementById("gMonths").value || 3),
        });
        snapshot = res.snapshot;
        closeModal();
        render();
        showToast("已建立目標並更新財務預報");
      };
    });
  }

  document.querySelectorAll("[data-toggle-goal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.toggleGoal;
      if (expandedGoals.has(id)) expandedGoals.delete(id);
      else expandedGoals.add(id);
      render();
    });
  });

  document.querySelectorAll("[data-deposit-goal]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const g = (snapshot.goals || []).find((item) => item.id === btn.dataset.depositGoal);
      if (!g) return;
      const inputEl = document.querySelector(`[data-deposit-input="${g.id}"]`);
      const depositAmt = Math.max(1, Number(inputEl?.value || 1000));
      const res = await api(`/goals/${g.id}`, "PATCH", { current_amount: g.current_amount + depositAmt });
      snapshot = res.snapshot;
      render();
      showToast(`已為「${g.goal_name}」存入 ${fmtMoney(depositAmt)}`);
    });
  });

  document.querySelectorAll("[data-withdraw-goal]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const g = (snapshot.goals || []).find((item) => item.id === btn.dataset.withdrawGoal);
      if (!g) return;
      const inputEl = document.querySelector(`[data-deposit-input="${g.id}"]`);
      const amt = Math.max(1, Number(inputEl?.value || 1000));
      const nextAmt = Math.max(0, g.current_amount - amt);
      const res = await api(`/goals/${g.id}`, "PATCH", { current_amount: nextAmt });
      snapshot = res.snapshot;
      render();
      showToast(`已從「${g.goal_name}」取出 ${fmtMoney(amt)}`);
    });
  });

  document.querySelectorAll("[data-transfer-piggy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const g = (snapshot.goals || []).find((item) => item.id === btn.dataset.transferPiggy);
      if (!g) return;
      const addAmt = Math.max(0, Math.round(g.current_amount));
      const nextPiggy = (snapshot.budgets?.piggy_bank_balance || 0) + addAmt;
      await api("/budgets", "POST", { piggy_bank_balance: nextPiggy });
      const res = await api(`/goals/${g.id}`, "DELETE");
      snapshot = res.snapshot;
      render();
      showToast(`已將「${g.goal_name}」${fmtMoney(addAmt)} 轉入虛擬預算金庫並封存`);
    });
  });

  document.querySelectorAll("[data-archive-goal]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const g = (snapshot.goals || []).find((item) => item.id === btn.dataset.archiveGoal);
      if (!g) return;
      const res = await api(`/goals/${g.id}`, "DELETE");
      snapshot = res.snapshot;
      render();
      showToast(`已封存達成的目標「${g.goal_name}」`);
    });
  });

  document.querySelectorAll("[data-delete-goal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = (snapshot.goals || []).find((item) => item.id === btn.dataset.deleteGoal);
      if (!g) return;
      openModal(`
        <h3>刪除生活目標</h3>
        <p class="muted">確定要刪除「<strong>${escapeHtml(g.goal_name)}</strong>」嗎？刪除後將從進度清單移除。</p>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
          <button type="button" class="btn" id="closeModalBtn">取消</button>
          <button type="button" class="btn btn-primary" id="confirmDeleteGoalBtn">確認刪除</button>
        </div>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("confirmDeleteGoalBtn").onclick = async () => {
        const res = await api(`/goals/${g.id}`, "DELETE");
        snapshot = res.snapshot;
        expandedGoals.delete(g.id);
        closeModal();
        render();
        showToast("已刪除該生活目標");
      };
    });
  });

  const travelCurrSel = document.getElementById("travelCurrencySelect");
  if (travelCurrSel) {
    travelCurrSel.addEventListener("change", async () => {
      const nextCurr = travelCurrSel.value;
      const res = await api("/budgets", "POST", {
        travel: { ...(snapshot.budgets?.travel || {}), currency: nextCurr },
      });
      snapshot = res.snapshot;
      render();
      showToast(`已切換旅費幣別為 ${nextCurr}（已自動換算台幣）`);
    });
  }

  // Edit Travel
  const btnTravel = document.getElementById("btnEditTravel");
  if (btnTravel) {
    btnTravel.addEventListener("click", () => {
      const tr = snapshot.budgets?.travel || {};
      openModal(`
        <h3>旅行模式設定</h3>
        <form id="travelForm" class="stack">
          <input id="trDest" value="${escapeHtml(tr.destination || "")}" placeholder="目的地" required />
          <input id="trBudget" type="number" value="${tr.budget_amount || 35000}" placeholder="總旅費預算" required />
          <select id="trCurr" aria-label="幣別" required>${travelCurrencyOptionsHtml(tr.currency || "JPY")}</select>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <input id="trStart" type="date" value="${escapeHtml(tr.start_date || "")}" required />
            <input id="trEnd" type="date" value="${escapeHtml(tr.end_date || "")}" required />
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">儲存旅費設定</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("travelForm").onsubmit = async (e) => {
        e.preventDefault();
        const res = await api("/budgets", "POST", {
          travel: {
            destination: document.getElementById("trDest").value.trim(),
            budget_amount: Number(document.getElementById("trBudget").value),
            currency: document.getElementById("trCurr").value.trim().toUpperCase(),
            start_date: document.getElementById("trStart").value,
            end_date: document.getElementById("trEnd").value,
          },
        });
        snapshot = res.snapshot;
        closeModal();
        render();
        showToast("已更新旅行預算");
      };
    });
  }

  // Piggy Bank
  const btnPiggy = document.getElementById("btnAllocatePiggy");
  if (btnPiggy) {
    btnPiggy.addEventListener("click", async () => {
      const nextPiggy = (snapshot.budgets?.piggy_bank_balance || 0) + 200;
      const res = await api("/budgets", "POST", { piggy_bank_balance: nextPiggy });
      snapshot = res.snapshot;
      render();
      showToast("已將 NT$ 200 撥入虛擬預算金庫");
    });
  }

  // Mount interactive 3D mascot stage
  const mascot = mountMascotStage(document.getElementById("mascotHub") || document.getElementById("mascotRoamStage"), {
    forecastStatus: getForecastStatus(snapshot),
    isLoading: isMascotLoading,
    onMemoryToggle: (open) => {
      mascotMemoryOpen = open;
    },
    onDeleteMemory: async (memId) => {
      const res = await api("/agent/memory", "PATCH", { action: "delete", id: memId });
      if (!res._failed) {
        snapshot = res;
        render();
        showToast("已移除該項生活偏好記憶");
      }
    },
    onFillChat: (text) => {
      const input = document.getElementById("chatInput");
      if (input) {
        input.value = text;
        input.focus();
      }
    },
    onOpenQuickExpense: (fallbackText) => {
      const quickAmt = document.getElementById("quickAmountInput");
      if (quickAmt) {
        quickAmt.scrollIntoView({ behavior: "smooth", block: "center" });
        quickAmt.focus();
        showToast("請輸入金額即可極簡記帳！");
        return;
      }
      const input = document.getElementById("chatInput");
      if (input) {
        if (fallbackText) input.value = fallbackText;
        input.focus();
      }
    },
  });
  if (mascot && pendingMascotHappy) {
    pendingMascotHappy = false;
    mascot.setState("happy");
  }

  // Chat & AI Proposals
  const chatForm = document.getElementById("chatForm");
  if (chatForm) {
    const chatInputEl = document.getElementById("chatInput");
    if (chatInputEl && mascot) {
      chatInputEl.addEventListener("input", () => {
        if (isMascotLoading) return;
        mascot.setState(chatInputEl.value.trim() ? "loading" : "idle");
      });
      chatInputEl.addEventListener("focus", () => {
        if (!isMascotLoading && chatInputEl.value.trim()) mascot.setState("loading");
      });
    }

    const sendChat = async (text) => {
      isMascotLoading = true;
      if (mascot) mascot.setLoading(true);
      const submitBtn = document.querySelector("#chatForm button[type=submit]");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "思考中…";
      }
      const res = await api("/agent/chat", "POST", { message: text });
      isMascotLoading = false;
      if (res._failed) {
        // backend unreachable or too slow: api() already showed a toast; keep the screen and the typed text
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "送出";
        }
        if (mascot) mascot.setLoading(false);
        const keep = document.getElementById("chatInput");
        if (keep) keep.value = text;
        return;
      }
      pendingGoalDraft = res.goal_draft || null;
      pendingExpenseDraft = res.expense_draft || null;
      snapshot = res.snapshot;
      pendingMascotHappy = true;
      render();
      const box = document.getElementById("chatMessages");
      if (box) box.scrollTop = box.scrollHeight;
    };

    chatForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("chatInput");
      const msg = input.value.trim();
      if (!msg) return;
      input.value = "";
      await sendChat(msg);
    });

    document.querySelectorAll("[data-quick-chat]").forEach((btn) => {
      btn.addEventListener("click", () => sendChat(btn.dataset.quickChat));
    });
  }

  const btnPropose = document.getElementById("btnProposeAdapt");
  if (btnPropose) {
    btnPropose.addEventListener("click", async () => {
      isMascotLoading = true;
      if (mascot) mascot.setLoading(true);
      const res = await api("/dashboard/propose", "POST", {});
      isMascotLoading = false;
      if (!res._failed) {
        snapshot = res.snapshot;
        pendingMascotHappy = true;
      }
      render();
      if (!res._failed) showToast("已產生個人化儀表板建議");
    });
  }

  const btnConfirmGoal = document.getElementById("btnConfirmGoalDraft");
  if (btnConfirmGoal) {
    btnConfirmGoal.addEventListener("click", async () => {
      const res = await api("/goals", "POST", pendingGoalDraft);
      pendingGoalDraft = null;
      snapshot = res.snapshot;
      render();
      showToast("目標已建立並加入財務預報！");
    });
  }

  const btnCancelGoal = document.getElementById("btnCancelGoalDraft");
  if (btnCancelGoal) {
    btnCancelGoal.addEventListener("click", () => {
      pendingGoalDraft = null;
      render();
    });
  }

  const btnConfirmExp = document.getElementById("btnConfirmExpenseDraft");
  if (btnConfirmExp) {
    btnConfirmExp.addEventListener("click", async () => {
      const res = await api("/transactions", "POST", pendingExpenseDraft);
      pendingExpenseDraft = null;
      snapshot = res.snapshot;
      render();
      showToast("已透過語意記帳完成紀錄！");
    });
  }

  const btnCancelExp = document.getElementById("btnCancelExpenseDraft");
  if (btnCancelExp) {
    btnCancelExp.addEventListener("click", () => {
      pendingExpenseDraft = null;
      render();
    });
  }

  const btnApply = document.getElementById("btnApplyProposal");
  if (btnApply) {
    btnApply.addEventListener("click", async () => {
      const res = await api("/dashboard/apply", "POST", {});
      snapshot = res.snapshot;
      render();
      showToast("已套用新儀表板（試用 3 天，可隨時復原）");
    });
  }

  const btnModify = document.getElementById("btnModifyProposal");
  if (btnModify) {
    btnModify.addEventListener("click", () => {
      const input = document.getElementById("chatInput");
      if (input) {
        input.value = "請幫我保留每日可用預算，再多顯示目標進度卡";
        input.focus();
      }
    });
  }

  const btnReject = document.getElementById("btnRejectProposal");
  if (btnReject) {
    btnReject.addEventListener("click", async () => {
      const res = await api("/dashboard/rollback", "POST", {});
      snapshot = res.snapshot;
      render();
      showToast("已維持原本的儀表板設定");
    });
  }

  const btnRollback = document.getElementById("btnRollbackDashboard");
  if (btnRollback) {
    btnRollback.addEventListener("click", async () => {
      const res = await api("/api/dashboard/rollback", "POST", { mode: snapshot.active_mode });
      snapshot = res.snapshot;
      render();
      showToast("已復原至上一版儀表板配置");
    });
  }

  // AI Investment Mode: Holdings, Watchlist, Chart, Brief, Discovery
  const btnAddHolding = document.getElementById("btnAddHolding");
  if (btnAddHolding) {
    btnAddHolding.addEventListener("click", () => {
      openModal(`
        <h3>新增持有標的（台股 / 美股）</h3>
        <form id="holdingForm" class="stack">
          <input id="hSymbol" placeholder="股票代號（如 0050、2330、AAPL、NKE）" required />
          <input id="hQty" type="number" step="0.01" min="0.01" placeholder="持有股數" required />
          <input id="hCost" type="number" step="0.01" min="0" placeholder="平均成本" required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">新增持倉</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("holdingForm").onsubmit = async (e) => {
        e.preventDefault();
        const res = await api("/api/portfolio/holdings", "POST", {
          symbol: document.getElementById("hSymbol").value.trim(),
          quantity: Number(document.getElementById("hQty").value),
          average_cost: Number(document.getElementById("hCost").value),
        });
        snapshot = res.snapshot;
        closeModal();
        render();
        showToast("已新增持倉並重算投資組合");
      };
    });
  }

  document.querySelectorAll("[data-delete-holding]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api(`/api/portfolio/holdings/${btn.dataset.deleteHolding}`, "DELETE");
      snapshot = res.snapshot;
      render();
      showToast("已移除該筆持倉");
    });
  });

  document.querySelectorAll("[data-chart-symbol]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/api/portfolio/watchlist", "POST", { selected_chart_symbol: btn.dataset.chartSymbol });
      snapshot = res.snapshot;
      render();
    });
  });

  const btnAddWatch = document.getElementById("btnAddWatchlist");
  if (btnAddWatch) {
    btnAddWatch.addEventListener("click", () => {
      openModal(`
        <h3>加入關注標的 Watchlist</h3>
        <form id="watchForm" class="stack">
          <input id="wSymbol" placeholder="輸入代號（如 VOO、NKE、9910、2330）" required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">加入關注</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("watchForm").onsubmit = async (e) => {
        e.preventDefault();
        const res = await api("/api/portfolio/watchlist", "POST", { symbol: document.getElementById("wSymbol").value.trim() });
        snapshot = res.snapshot;
        closeModal();
        render();
        showToast("已加入關注清單");
      };
    });
  }

  document.querySelectorAll("[data-remove-watch]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/api/portfolio/watchlist", "POST", { symbol: btn.dataset.removeWatch, action: "remove" });
      snapshot = res.snapshot;
      render();
      showToast("已從關注清單移除");
    });
  });

  document.querySelectorAll("[data-follow-ind]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/api/portfolio/watchlist", "POST", { follow_industry: btn.dataset.followInd });
      snapshot = res.snapshot;
      render();
      showToast(`已追蹤「${btn.dataset.followInd}」產業資訊`);
    });
  });

  document.querySelectorAll("[data-dismiss-ind]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/api/portfolio/watchlist", "POST", { dismiss_industry: btn.dataset.dismissInd });
      snapshot = res.snapshot;
      render();
      showToast("已隱藏類似產業主題");
    });
  });

  document.querySelectorAll("[data-ask-ai]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await api("/agent/chat", "POST", { message: btn.dataset.askAi });
      snapshot = res.snapshot;
      render();
      const box = document.getElementById("chatMessages");
      if (box) box.scrollTop = box.scrollHeight;
    });
  });

  document.querySelectorAll("[data-learn-topic]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const topic = (snapshot.investment_discovery?.topics || []).find((t) => t.topic_id === btn.dataset.learnTopic);
      const points = topic?.lesson || [];
      openModal(`
        <h3>${escapeHtml(btn.dataset.learnTitle)}</h3>
        <p class="muted" style="margin:4px 0 10px;">約 ${escapeHtml(btn.dataset.learnMins || "5")} 分鐘，用生活的角度認識這個行業。</p>
        <ol class="lesson-list">${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ol>
        <p class="muted" style="margin-top:10px;">這是學習用的介紹，不代表適合你投資，也不是買賣建議。</p>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn" id="lessonCloseBtn">先不要</button>
          <button type="button" class="btn btn-primary" id="lessonDoneBtn">我看完了，記錄進度</button>
        </div>
      `);
      document.getElementById("lessonCloseBtn").onclick = closeModal;
      document.getElementById("lessonDoneBtn").onclick = async () => {
        closeModal();
        const rec = await api("/api/learning/records", "POST", {
          topic_id: btn.dataset.learnTopic,
          topic_title: btn.dataset.learnTitle,
          category: btn.dataset.learnCat,
          duration_minutes: Number(btn.dataset.learnMins || 5),
          completed: true,
          understanding_status: "understood",
        });
        if (rec._failed) return;
        await api("/rewards/claim", "POST", { event_id: `learn_${btn.dataset.learnTopic}` });
        const fresh = await api("/state");
        if (!fresh._failed) snapshot = fresh;
        render();
        showToast(`已記錄「${btn.dataset.learnTitle}」的學習進度`);
      };
    });
  });
  const btnBriefAi = document.getElementById("btnBriefPlainAi");
  if (btnBriefAi) {
    btnBriefAi.addEventListener("click", async () => {
      btnBriefAi.disabled = true;
      btnBriefAi.textContent = "AI 整理中…";
      const res = await api("/api/agent/investment-brief", "POST", { plain: true });
      if (!res._failed && Array.isArray(res.items)) {
        briefPlainByTitle = Object.fromEntries(res.items.map((it) => [it.title, it.plain_text]));
        showToast(res.plain_provider === "aws_bedrock" ? "已用 AI 換成更口語的說法" : "AI 暫時忙線，先用內建的白話說明");
      }
      render();
    });
  }
  // Weekly Adaptation Trigger from Reviews View
  const btnWeekly = document.getElementById("btnTriggerWeeklyAdapt");
  if (btnWeekly) {
    btnWeekly.addEventListener("click", async () => {
      const res = await api("/dashboard/propose", "POST", {});
      snapshot = res.snapshot;
      currentView = "dashboard";
      render();
      showToast("已依本週紀錄產生調整提案，請確認");
    });
  }

  // Garden Watering
  const btnWaterDaily = document.getElementById("btnWaterDaily");
  if (btnWaterDaily) {
    btnWaterDaily.addEventListener("click", async () => {
      const todayEventId = `daily_review_${snapshot.reviews?.date || "today"}`;
      const res = await api("/rewards/claim", "POST", { event_id: todayEventId });
      snapshot = res.snapshot;
      render();
      if (res.duplicate) showToast("今日回顧已經澆過水囉（防重複發放）");
      else if (res.unlocked_plant) showToast(`🎉 解鎖新植物：${res.unlocked_plant}！`);
      else showToast("完成今日回顧，植物成長 +1！");
    });
  }

  const btnWaterDemo = document.getElementById("btnWaterDemo");
  if (btnWaterDemo) {
    btnWaterDemo.addEventListener("click", async () => {
      const res = await api("/rewards/claim", "POST", { event_id: `demo_${Date.now()}` });
      snapshot = res.snapshot;
      render();
      if (res.unlocked_plant) showToast(`🎉 集滿 7 次！解鎖新植物：${res.unlocked_plant}`);
      else showToast("模擬新事件澆水成功 (+1)");
    });
  }

  // Extras: Knowledge, Bank, Share Card
  const btnKnow = document.getElementById("btnCompleteKnowledge");
  if (btnKnow) {
    btnKnow.addEventListener("click", async () => {
      const res = await api("/knowledge", "POST", { topic: "什麼是「逐日現金流檢查」？", understanding: "high" });
      await api("/rewards/claim", "POST", { event_id: `know_${Date.now()}` });
      snapshot = await api("/state");
      render();
      showToast("已完成金融知識學習並獲得植物成長回饋！");
    });
  }

  document.querySelectorAll("[data-mock-bank]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openModal(`
        <h3>模擬銀行服務入口說明</h3>
        <p class="muted"><strong>${escapeHtml(btn.dataset.mockBank)}</strong></p>
        <p>此功能為 Future Pal 與華南銀行未來對接的模擬情境展示。只有在您明確授權並確認後，才會導向正式金融服務或傳遞必要摘要，不會自動交易或讀取未授權資料。</p>
        <div style="text-align:right;"><button class="btn btn-primary" id="closeModalBtn">了解</button></div>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
    });
  });

  const btnCopyShare = document.getElementById("btnCopyShareCard");
  if (btnCopyShare) {
    btnCopyShare.addEventListener("click", async () => {
      const text = `我在 Future Pal 的本月生活節奏：穩定記帳 ${snapshot.reviews?.monthly?.count || 0} 筆，理財花園培育「${snapshot.rewards?.current_plant}」中！`;
      try {
        await navigator.clipboard.writeText(text);
        showToast("已複製不含個資的分享文案");
      } catch {
        showToast(text);
      }
    });
  }

  // Privacy & Reminders
  const chkMem = document.getElementById("chkAiMemoryEnabled");
  if (chkMem) {
    chkMem.addEventListener("change", async () => {
      snapshot = await api("/agent/memory", "PATCH", { data_source_policy: { ai_memory_enabled: chkMem.checked } });
      showToast(chkMem.checked ? "已開啟 AI 個人記憶" : "已暫停 AI 記憶寫入");
    });
  }

  const btnAddMem = document.getElementById("btnAddMemory");
  if (btnAddMem) {
    btnAddMem.addEventListener("click", () => {
      openModal(`
        <h3>新增個人記憶</h3>
        <form id="memForm" class="stack">
          <input id="mKey" placeholder="項目（例如：飲食習慣）" required />
          <input id="mVal" placeholder="內容（例如：平日盡量控制在每日 350 元內）" required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">儲存</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("memForm").onsubmit = async (e) => {
        e.preventDefault();
        snapshot = await api("/agent/memory", "PATCH", {
          action: "add",
          key: document.getElementById("mKey").value.trim(),
          value: document.getElementById("mVal").value.trim(),
        });
        closeModal();
        render();
        showToast("已新增個人記憶");
      };
    });
  }

  document.querySelectorAll("[data-edit-mem]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = (snapshot.agent_memory?.confirmed_preferences || []).find((x) => x.id === btn.dataset.editMem);
      if (!m) return;
      openModal(`
        <h3>修改記憶：${escapeHtml(m.key)}</h3>
        <form id="editMemForm" class="stack">
          <input id="editMVal" value="${escapeHtml(m.value)}" required />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn" id="closeModalBtn">取消</button>
            <button type="submit" class="btn btn-primary">更新</button>
          </div>
        </form>
      `);
      document.getElementById("closeModalBtn").onclick = closeModal;
      document.getElementById("editMemForm").onsubmit = async (e) => {
        e.preventDefault();
        snapshot = await api("/agent/memory", "PATCH", {
          action: "update",
          id: m.id,
          value: document.getElementById("editMVal").value.trim(),
        });
        closeModal();
        render();
        showToast("已更新 AI 記憶");
      };
    });
  });

  document.querySelectorAll("[data-del-mem]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      snapshot = await api("/agent/memory", "PATCH", { action: "delete", id: btn.dataset.delMem });
      render();
      showToast("已刪除該筆 AI 記憶");
    });
  });

  const remForm = document.getElementById("reminderForm");
  if (remForm) {
    remForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(remForm);
      snapshot = await api("/profile", "PATCH", {
        reminder_preferences: {
          notification_enabled: fd.get("notification_enabled") === "on",
          reminder_frequency: fd.get("reminder_frequency"),
          morning_reminder_time: fd.get("morning_reminder_time"),
          evening_reminder_time: fd.get("evening_reminder_time"),
          weekly_review_enabled: fd.get("weekly_review_enabled") === "on",
          monthly_review_enabled: fd.get("monthly_review_enabled") === "on",
        },
      });
      render();
      showToast("已更新早晚提醒設定");
    });
  }
}

/* 5-Step Onboarding Wizard (F01) */
function startOnboardingWizard() {
  let step = 1;
  const formState = {
    life_stage: "student",
    finance_experience: "excel_simple",
    top_question: "今天還能花多少",
    reminder_frequency: "twice_daily",
    available_balance: 18500,
    expected_income: 12000,
    next_income_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    budget_period: "monthly",
    goal_name: "",
    goal_target: "",
  };

  const renderStep = () => {
    if (step === 1) {
      openModal(`
        <div class="badge">步驟 1 / 5 · 認識 Future Pal</div>
        <h2 style="margin:8px 0 2px;">Future Pal</h2>
        <div style="font-weight:700;color:var(--primary);">Know today. Own tomorrow.</div>
        <div class="muted" style="margin-bottom:8px;">Your AI Financial Companion.</div>
        <p class="muted">生活在變，銀行也應該跟著你變。我們提供四種共用同一份帳本的模式：</p>
        <div class="stack" style="margin:12px 0;font-size:0.86rem;">
          <div>🏠 <strong>日常模式</strong>：每天告訴你今天還能花多少</div>
          <div>✈️ <strong>旅行模式</strong>：旅費與剩餘天數獨立計算</div>
          <div>🎯 <strong>目標模式</strong>：拆解生活計畫的資金缺口</div>
          <div>✨ <strong>AI 專屬模式</strong>：隨生活變化動態調整你的儀表板</div>
        </div>
        <div class="row-between">
          <button class="btn" id="obSkip">跳過直接體驗</button>
          <button class="btn btn-primary" id="obNext">開始設定（約 4 分鐘）</button>
        </div>
      `);
    } else if (step === 2) {
      openModal(`
        <div class="badge">步驟 2 / 5 · 認識你（4 題快速探索）</div>
        <div class="stack" style="margin:12px 0;">
          <label><span class="muted">1. 目前人生階段（必填）</span>
            <select id="obStage">
              <option value="student">大學生 / 研究生</option>
              <option value="fresh_grad">社會新鮮人</option>
              <option value="freelancer">自由工作者</option>
            </select>
          </label>
          <label><span class="muted">2. 平常怎麼管理錢？</span>
            <select id="obExp">
              <option value="excel_simple">Excel 或簡單記帳</option>
              <option value="none">很少記帳，常不知錢花去哪</option>
              <option value="app_user">用過記帳 App 但覺得太繁瑣</option>
            </select>
          </label>
          <label><span class="muted">3. 最想知道財務的哪一件事？</span>
            <select id="obTopQ">
              <option value="今天還能花多少">今天還能花多少</option>
              <option value="月底會不會透支">月底會不會透支</option>
              <option value="目標何時能達成">目標何時能達成</option>
            </select>
          </label>
          <label><span class="muted">4. 希望銀行多主動提醒你？</span>
            <select id="obFreq">
              <option value="twice_daily">早晚各一次溫和提醒</option>
              <option value="once_daily">每日一次</option>
              <option value="weekly">每週一次就好</option>
            </select>
          </label>
        </div>
        <div class="row-between">
          <button class="btn" id="obPrev">上一步</button>
          <button class="btn btn-primary" id="obNext">下一步</button>
        </div>
      `);
    } else if (step === 3) {
      openModal(`
        <div class="badge">步驟 3 / 5 · 建立初始預算</div>
        <div class="stack" style="margin:12px 0;">
          <label><span class="muted">目前可動用資金（NT$，計算預報必填）</span>
            <input id="obBal" type="number" value="${formState.available_balance}" />
          </label>
          <label><span class="muted">預計下次收入金額（選填）</span>
            <input id="obInc" type="number" value="${formState.expected_income}" />
          </label>
          <label><span class="muted">下次入帳日（選填）</span>
            <input id="obIncDate" type="date" value="${formState.next_income_date}" />
          </label>
          <label><span class="muted">預算週期（必填）</span>
            <select id="obPeriod">
              <option value="monthly">每月</option>
              <option value="weekly">每週</option>
              <option value="payday">依發薪日週期</option>
            </select>
          </label>
        </div>
        <div class="row-between">
          <button class="btn" id="obPrev">上一步</button>
          <button class="btn btn-primary" id="obNext">下一步</button>
        </div>
      `);
    } else if (step === 4) {
      openModal(`
        <div class="badge">步驟 4 / 5 · 建立生活目標（選填）</div>
        <p class="muted">有什麼最近想完成的小計畫嗎？之後也可以隨時補充。</p>
        <div class="stack" style="margin:12px 0;">
          <input id="obGoalName" placeholder="例如：購買網球拍、日本畢旅（可留空跳過）" value="${escapeHtml(formState.goal_name)}" />
          <input id="obGoalTarget" type="number" placeholder="需要多少錢（NT$）" value="${escapeHtml(formState.goal_target)}" />
        </div>
        <div class="row-between">
          <button class="btn" id="obPrev">上一步</button>
          <button class="btn btn-primary" id="obNext">下一步</button>
        </div>
      `);
    } else {
      openModal(`
        <div class="badge">步驟 5 / 5 · 提醒設定與生成日常儀表板</div>
        <p class="muted">我們已為你準備好日常模式儀表板，預設早上 08:00 給預報、晚上 21:00 簡單回顧。</p>
        <div style="background:var(--surface-elevated);padding:12px;border-radius:10px;margin:12px 0;">
          <div>可動用資金：<strong>${fmtMoney(formState.available_balance)}</strong></div>
          <div>預計入帳：<strong>${fmtMoney(formState.expected_income)}</strong>（${escapeHtml(formState.next_income_date)}）</div>
          <div>提醒節奏：<strong>${escapeHtml(formState.reminder_frequency)}</strong></div>
        </div>
        <div class="row-between">
          <button class="btn" id="obPrev">上一步</button>
          <button class="btn btn-primary" id="obFinish">完成並進入日常儀表板</button>
        </div>
      `);
    }

    const skip = document.getElementById("obSkip");
    if (skip) skip.onclick = closeModal;
    const prev = document.getElementById("obPrev");
    if (prev) prev.onclick = () => { step -= 1; renderStep(); };
    const next = document.getElementById("obNext");
    if (next) {
      next.onclick = () => {
        if (step === 2) {
          formState.life_stage = document.getElementById("obStage").value;
          formState.finance_experience = document.getElementById("obExp").value;
          formState.top_question = document.getElementById("obTopQ").value;
          formState.reminder_frequency = document.getElementById("obFreq").value;
        } else if (step === 3) {
          formState.available_balance = Number(document.getElementById("obBal").value || 0);
          formState.expected_income = Number(document.getElementById("obInc").value || 0);
          formState.next_income_date = document.getElementById("obIncDate").value;
          formState.budget_period = document.getElementById("obPeriod").value;
        } else if (step === 4) {
          formState.goal_name = document.getElementById("obGoalName").value.trim();
          formState.goal_target = document.getElementById("obGoalTarget").value;
        }
        step += 1;
        renderStep();
      };
    }
    const finish = document.getElementById("obFinish");
    if (finish) {
      finish.onclick = async () => {
        snapshot = await api("/profile", "PATCH", {
          onboarding_completed: true,
          life_stage: formState.life_stage,
          finance_experience: formState.finance_experience,
          available_balance: formState.available_balance,
          expected_income: formState.expected_income,
          next_income_date: formState.next_income_date,
          budget_period: formState.budget_period,
          onboarding_answers: { top_question: formState.top_question },
          reminder_preferences: { reminder_frequency: formState.reminder_frequency },
        });
        if (formState.goal_name && Number(formState.goal_target) > 0) {
          const gRes = await api("/goals", "POST", {
            goal_name: formState.goal_name,
            target_amount: Number(formState.goal_target),
            current_amount: 0,
            duration_months: 3,
          });
          snapshot = gRes.snapshot;
        }
        closeModal();
        currentView = "dashboard";
        render();
        showToast("歡迎來到 Future Pal！你的日常儀表板已就緒");
      };
    }
  };
  renderStep();
}

function showMorningLoopModal() {
  const f = snapshot.forecast || {};
  const tip = (f.proactive_tips || [])[0]?.message || "今天也要安心安排生活！";
  openModal(`
    <div class="badge">☀️ 早晨財務預報 · ${escapeHtml(snapshot.profile?.reminder_preferences?.morning_reminder_time || "08:00")}</div>
    <h3 style="margin:10px 0;">早安！這是你今天的財務預報</h3>
    <div class="stack" style="margin:12px 0;">
      <div class="row-between"><span>本月可動用資金</span><strong>${fmtMoney(f.available_balance || 0, f.currency)}</strong></div>
      <div class="row-between"><span>預報狀態</span><strong>${escapeHtml(f.weather_label || "")}</strong></div>
      <div class="row-between"><span>下次入帳</span><span>${escapeHtml(f.next_income_date || "未設定")}（${fmtMoney(f.expected_income || 0)}）</span></div>
      <div style="background:var(--surface-elevated);padding:10px;border-radius:10px;">${escapeHtml(tip)}</div>
    </div>
    <div style="text-align:right;"><button class="btn btn-primary" id="closeModalBtn">我知道了</button></div>
  `);
  document.getElementById("closeModalBtn").onclick = closeModal;
}

function showEveningLoopModal() {
  const d = snapshot.reviews?.daily || {};
  openModal(`
    <div class="badge">🌙 晚間回顧 · ${escapeHtml(snapshot.profile?.reminder_preferences?.evening_reminder_time || "21:00")}</div>
    <h3 style="margin:10px 0;">今天過得怎麼樣？</h3>
    <div class="stack" style="margin:12px 0;">
      <div class="row-between"><span>今日支出總計</span><strong>${fmtMoney(d.total_expense || 0)}</strong></div>
      <div class="row-between"><span>今日記帳筆數</span><span>${d.count || 0} 筆</span></div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button class="btn" id="closeModalBtn">先這樣</button>
      <button class="btn btn-primary" id="btnEveningWater">確認回顧並去澆水 🌱</button>
    </div>
  `);
  document.getElementById("closeModalBtn").onclick = closeModal;
  document.getElementById("btnEveningWater").onclick = async () => {
    const res = await api("/rewards/claim", "POST", { event_id: `daily_review_${snapshot.reviews?.date || "today"}` });
    snapshot = res.snapshot;
    closeModal();
    currentView = "garden";
    render();
    showToast(res.duplicate ? "今天已經澆過水囉！" : "已完成晚間回顧並獲得植物成長 +1！");
  };
}

async function init() {
  if (isStaticHost()) {
    offlineMode = true;
    ensureOfflineBadge();
  }
  const first = await api("/state", "GET", null, { silent: true });
  if (first._failed) {
    offlineMode = true;
    ensureOfflineBadge();
    snapshot = await localApi("/state", "GET");
  } else {
    snapshot = first;
  }
  if (localStorage.getItem("fp_large_plain") === "1") setLargePlain(true);
  // Topbar Global Controls
  document.getElementById("btnViewportToggle").addEventListener("click", () => {
    document.getElementById("appShell").classList.toggle("mobile-preview");
  });
  document.getElementById("btnMorningLoop").addEventListener("click", showMorningLoopModal);
  document.getElementById("btnEveningLoop").addEventListener("click", showEveningLoopModal);
  document.getElementById("btnStartOnboarding").addEventListener("click", startOnboardingWizard);
  document.getElementById("btnResetDemo").addEventListener("click", async () => {
    snapshot = await api("/demo/reset", "POST", { mode: "seed" });
    pendingGoalDraft = null;
    pendingExpenseDraft = null;
    currentView = "dashboard";
    render();
    showToast("已重置為預設狀態");
  });

  // Mode Tabs (0-Token instant switch)
  document.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.getElementById("modeDropdown")?.removeAttribute("open");
      snapshot = await api("/mode", "POST", { mode: btn.dataset.mode });
      selectedCategory = null;
      currentView = "dashboard";
      render();
    });
  });

  // Section Nav (inside top-right menu) & Direct Dashboard Button
  document.getElementById("btnGoDashboard")?.addEventListener("click", () => {
    currentView = "dashboard";
    closeDemoMenu();
    render();
  });
  document.querySelectorAll(".nav-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeDemoMenu();
      currentView = btn.dataset.view;
      render();
    });
  });

  // Keep only one header/nav dropdown open at a time and close on outside click
  const dropdowns = Array.from(document.querySelectorAll(".nav-dropdown, .demo-menu"));
  dropdowns.forEach((dd) => {
    dd.addEventListener("toggle", () => {
      if (dd.open) {
        dropdowns.forEach((other) => {
          if (other !== dd) other.removeAttribute("open");
        });
      }
    });
  });
  document.addEventListener("click", (e) => {
    dropdowns.forEach((dd) => {
      if (dd.open && !dd.contains(e.target)) dd.removeAttribute("open");
    });
  });

  // Header: large-plain toggle, customer / RM switch, demo tools menu
  document.getElementById("btnLargePlain").addEventListener("click", () => {
    setLargePlain(!document.documentElement.classList.contains("large-plain"));
  });
  document.getElementById("btnViewCustomer").addEventListener("click", () => {
    if (currentView === "journey") currentView = "dashboard";
    render();
  });
  document.getElementById("btnViewRm").addEventListener("click", () => {
    journeyState.screen = "advisor";
    currentView = "journey";
    render();
  });
  document.getElementById("btnJourney").addEventListener("click", () => {
    journeyState.screen = "main";
    journeyState.navTab = "home";
    currentView = "journey";
    closeDemoMenu();
    render();
  });
  document.querySelectorAll(".demo-menu-panel button").forEach((b) => b.addEventListener("click", closeDemoMenu));
  setupDemoConsole();
  // Close modal on backdrop click
  document.getElementById("modalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeModal();
  });

  render();
  window.dispatchEvent(new CustomEvent("fp:snapshot-updated", { detail: snapshot }));
}

window.__fpApp = {
  api,
  getSnapshot: () => snapshot,
  applySnapshot: (nextSnap) => {
    if (nextSnap) {
      snapshot = nextSnap;
      render();
    }
  },
  showToast,
  fmtMoney,
};

init();
