(function () {
  "use strict";

  const state = {
    lens: "boss", // "boss" | "audit"
    activeTab: "payee", // "payee" | "cashflow"
    useCloudAi: false,
    staticMode: false,
    bootstrap: null,
    payeeItems: [],
    selectedPayeeId: null,
    verifications: {},
    releasedIds: {}, // tracks payments marked as dispatched in UI
    cashflowScenarios: [],
    activeScenarioId: "DELAY_ACTUAL",
    fxRate: 32.0,
    focusOverride: {
      total_order_amt: 120000,
      already_paid_amt: 40000,
      new_week: 4,
      orig_week: 2,
      email_snippet: "",
      ai_meta: null,
      confirmed: false,
    },
    cashflowEval: null,
    selectedBankOptions: ["HN_WORKING_CAPITAL_BRIDGE", "HN_FX_ADVISORY"],
    handoffReceipt: null,
    // Imported messy-data state (overrides default mock dataset when applied)
    customLedger: null,
    customProfile: null,
    customOutflows: null,
    customOrders: null,
    onboardDraft: null,
    uploadedXlsx: { vendors: null, payments: null, cashflow: null },
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTwd(n) {
    const val = Math.round(Number(n || 0));
    return (val < 0 ? "-" : "") + "NT$ " + Math.abs(val).toLocaleString("en-US");
  }

  function fmtWan(n) {
    const rounded = Math.round((Number(n || 0) / 10000) * 10) / 10;
    return (rounded > 0 ? "+" : "") + rounded + " 萬";
  }

  function downloadJson(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function postJson(url, body) {
    if (state.staticMode) {
      const eng = window.BizGuardOfflineEngine;
      if (url === "./api/payee/evaluate") return eng.evaluatePayee(body);
      if (url === "./api/payee/verify") return eng.verifyPayee(body);
      if (url === "./api/cashflow/extract") return eng.extractCashflow(body);
      if (url === "./api/cashflow/recalculate") return eng.recalculateCashflow(body);
      if (url === "./api/bank/handoff") return eng.bankHandoff(body);
      if (url === "./api/onboard/parse") return eng.onboardParse(body);
      throw new Error("Unknown route: " + url);
    }
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!resp.ok) throw new Error("API error: " + resp.status);
    return resp.json();
  }

  function getVer(id) {
    if (!state.verifications[id]) {
      state.verifications[id] = {
        callback_verified_via_old_master: false,
        callback_result: "pending",
        supervisor_approved: false,
        callback_note: "",
        attempted_untrusted_channel: false,
      };
    }
    return state.verifications[id];
  }

  function renderDiffHtml(segments, mode) {
    return (segments || [])
      .map((s) => {
        if (s.type === "equal") return esc(mode === "old" ? s.old : s.new);
        if (mode === "old") return s.old ? `<span class="diff-old">${esc(s.old)}</span>` : "";
        return s.new ? `<span class="diff-changed">${esc(s.new)}</span>` : "";
      })
      .join("");
  }

  function statusBadge(item) {
    const g = item.gate;
    if (state.releasedIds[item.case.id]) return { cls: "pill-green", text: "✔ 已交出納" };
    if (g.state_code === "PASS_UNCHANGED_ACCOUNT") return { cls: "pill-green", text: "🟢 可直接付" };
    if (g.state_code === "VERIFIED_READY_FOR_TREASURY") return { cls: "pill-green", text: "🟢 雙簽可付" };
    if (g.state_code === "BLOCKED_FRAUD_CONFIRMED") return { cls: "pill-red", text: "🔴 已擋下詐騙" };
    if (g.state_code === "BLOCKED_DUPLICATE_OR_ERROR") return { cls: "pill-red", text: "🔴 已退回作廢" };
    if (g.state_code === "HOLD_DUPLICATE_INVOICE") return { cls: "pill-red", text: "🔴 重複發票" };
    if (g.state_code === "HOLD_AMOUNT_SPIKE") return { cls: "pill-red", text: "🔴 金額暴衝" };
    if (g.state_code === "HOLD_MISSING_ACCEPTANCE") return { cls: "pill-yellow", text: "🟡 未驗收" };
    if (g.gate_color === "red") return { cls: "pill-red", text: "🔴 攔截待查" };
    return { cls: "pill-yellow", text: "🟡 待打舊電話" };
  }

  function updateHeaderAndTabs() {
    const p = state.bootstrap.company_profile;
    $("companyBanner").textContent = `${p.short_name}｜華南活存 ${fmtWan(p.starting_cash_twd).replace("+", "")}`;

    const bs = state.bootstrap.bedrock_status;
    $("aiStatusText").textContent = state.staticMode
      ? "前端確定性引擎運作中"
      : bs.cloud_configured
      ? `Amazon Bedrock (${bs.auth_mode})`
      : "本機確定性引擎運作中";
    $("useCloudAiToggle").checked = state.useCloudAi;
    $("useCloudAiToggle").disabled = state.staticMode;

    $("btnLensBoss").classList.toggle("active", state.lens === "boss");
    $("btnLensAudit").classList.toggle("active", state.lens === "audit");

    const pendingCount = state.payeeItems.filter(
      (it) =>
        !it.gate.can_release_payment &&
        it.gate.state_code !== "BLOCKED_FRAUD_CONFIRMED" &&
        it.gate.state_code !== "BLOCKED_DUPLICATE_OR_ERROR"
    ).length;
    const pBadge = $("tabPayeeBadge");
    if (pendingCount > 0) {
      pBadge.className = "nav-pill pill-red";
      pBadge.textContent = `${pendingCount} 筆待查`;
    } else {
      pBadge.className = "nav-pill pill-green";
      pBadge.textContent = "全數已處理";
    }

    if (state.cashflowEval) {
      const gap = state.cashflowEval.max_shortfall_twd;
      const cfBadge = $("tabCashflowBadge");
      if (gap > 0) {
        cfBadge.className = "nav-pill pill-red";
        cfBadge.textContent = `缺口 ${Math.round(gap / 10000)} 萬`;
      } else {
        cfBadge.className = "nav-pill pill-green";
        cfBadge.textContent = "發薪無虞";
      }
    }
  }

  /* ==================== TAB 1: PAYEE GATE ==================== */
  function renderPayeeSidebar() {
    const listEl = $("payeeCaseList");
    listEl.innerHTML = state.payeeItems
      .map((item) => {
        const c = item.case;
        const b = statusBadge(item);
        const active = c.id === state.selectedPayeeId ? "active" : "";
        return (
          `<button type="button" class="case-item ${active}" data-id="${esc(c.id)}">` +
          `  <div class="case-top"><span class="case-vendor">${esc(c.supplier_name)}</span><span class="nav-pill ${b.cls}">${esc(b.text)}</span></div>` +
          `  <div class="case-amt">${fmtTwd(c.payment_amount_twd)}</div>` +
          `  <div class="case-tag">${esc(c.preset_tag || c.title)}</div>` +
          `</button>`
        );
      })
      .join("");

    listEl.querySelectorAll(".case-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPayeeId = btn.getAttribute("data-id");
        renderPayee();
      });
    });
  }

  function renderPayeeDetail() {
    const item = state.payeeItems.find((x) => x.case.id === state.selectedPayeeId) || state.payeeItems[0];
    if (!item) return;

    const c = item.case;
    const g = item.gate;
    const ai = item.ai_extraction;
    const ext = ai.extracted || {};
    const ver = getVer(c.id);
    const isAudit = state.lens === "audit";
    const isReleased = Boolean(state.releasedIds[c.id]);

    const verdictCls = g.gate_color === "green" ? "verdict-green" : g.gate_color === "yellow" ? "verdict-yellow" : "verdict-red";
    const badge = statusBadge(item);
    const riskType = g.primary_risk_type || "account_change";
    const isStopped = g.state_code === "BLOCKED_FRAUD_CONFIRMED" || g.state_code === "BLOCKED_DUPLICATE_OR_ERROR";

    const forbiddenHtml = g.forbidden_channels.length
      ? g.forbidden_channels.map((ch) => `<span class="phone-block">${esc(ch)}</span>`).join("") +
        `<div class="subtext" style="color:var(--red);font-weight:700;margin-top:4px;">禁止改打信裡留的電話或 LINE</div>`
      : `<span class="subtext">無可疑新聯絡方式</span>`;

    // Primary hero CTA tailored to risk type
    let heroActionsHtml = "";
    if (g.state_code === "PASS_UNCHANGED_ACCOUNT") {
      heroActionsHtml = isReleased
        ? `<span class="nav-pill pill-green" style="font-size:15px;padding:8px 14px;">✔ 已交由出納安排匯款</span>`
        : `<button type="button" class="btn btn-green" id="quickReleaseBtn">✔ 直接放行匯款（${fmtTwd(c.payment_amount_twd)}）</button>`;
    } else if (g.state_code === "VERIFIED_READY_FOR_TREASURY") {
      heroActionsHtml = isReleased
        ? `<span class="nav-pill pill-green" style="font-size:15px;padding:8px 14px;">✔ 已雙簽並交由出納匯款</span>`
        : `<button type="button" class="btn btn-green" id="quickReleaseBtn">✔ 已完成雙簽，立即放行匯款</button>`;
    } else if (!isStopped) {
      if (riskType === "account_change") {
        heroActionsHtml =
          `<a class="btn btn-primary" href="tel:${esc(c.old_master.trusted_phone)}">📞 撥打舊電話 ${esc(c.old_master.trusted_phone)}</a>` +
          `<button type="button" class="btn btn-outline" id="jumpActionBtn">填寫查證與簽核 ↓</button>`;
      } else {
        heroActionsHtml = `<button type="button" class="btn btn-primary" id="jumpActionBtn">前往異常確認與處置 ↓</button>`;
      }
    }

    // Adaptive Comparison Cards (Account Diff vs Duplicate Invoice vs Amount Spike vs Acceptance)
    let comparisonGridHtml = "";
    if (riskType === "duplicate_invoice") {
      const dup = g.duplicate_invoice_record || {};
      comparisonGridHtml =
        `<div class="diff-grid">` +
        `  <div class="diff-box diff-box-old">` +
        `    <h3>✅ 帳本已付款紀錄</h3>` +
        `    <div class="field-row"><span class="field-label">已付發票號碼</span><div class="field-val mono">${esc(dup.invoice_no || c.invoice_no)}</div></div>` +
        `    <div class="field-row"><span class="field-label">先前已匯日期與金額</span><div class="field-val">${esc(dup.paid_date)} · <span class="diff-old">${fmtTwd(dup.paid_amount_twd)}</span></div></div>` +
        `    <div class="field-row"><span class="field-label">銀行交易序號</span><div class="field-val mono">${esc(dup.tx_ref)}</div></div>` +
        `  </div>` +
        `  <div class="diff-box diff-box-new">` +
        `    <h3>⚠️ 本次又收到相同請款</h3>` +
        `    <div class="field-row"><span class="field-label">重複請款發票</span><div class="field-val mono"><span class="diff-changed">${esc(c.invoice_no)}（與 7 天前相同）</span></div></div>` +
        `    <div class="field-row"><span class="field-label">本次請求金額</span><div class="field-val text-red">${fmtTwd(c.payment_amount_twd)}</div></div>` +
        `    <div class="field-row"><span class="field-label">收款帳號狀態</span><div class="field-val subtext">帳號與寄件人皆正常（傳統系統不會擋）</div></div>` +
        `  </div>` +
        `</div>`;
    } else if (riskType === "amount_spike") {
      const sp = g.amount_spike_info || {};
      comparisonGridHtml =
        `<div class="diff-grid">` +
        `  <div class="diff-box diff-box-old">` +
        `    <h3>✅ 過去往來基準（近 ${c.past_payment_count} 次）</h3>` +
        `    <div class="field-row"><span class="field-label">平日平均每次金額</span><div class="field-val"><span class="diff-old">${fmtTwd(sp.avg_historical_amount_twd)}</span></div></div>` +
        `    <div class="field-row"><span class="field-label">正常帳號與窗口</span><div class="field-val mono">${esc(c.old_master.account)}<br/><span class="subtext">${esc(c.old_master.trusted_contact)} (${esc(c.old_master.trusted_phone)})</span></div></div>` +
        `  </div>` +
        `  <div class="diff-box diff-box-new">` +
        `    <h3>⚠️ 本次請款金額異常</h3>` +
        `    <div class="field-row"><span class="field-label">本次請款金額</span><div class="field-val"><span class="diff-changed">${fmtTwd(sp.current_amount_twd)}（暴衝 ${sp.spike_ratio} 倍！）</span></div></div>` +
        `    <div class="field-row"><span class="field-label">風險提醒</span><div class="field-val subtext" style="color:var(--red);font-weight:700;">極可能是請款單多打一個 0 或數量誤植</div></div>` +
        `  </div>` +
        `</div>`;
    } else if (riskType === "missing_acceptance") {
      const acc = g.acceptance_info || {};
      comparisonGridHtml =
        `<div class="diff-grid">` +
        `  <div class="diff-box diff-box-old">` +
        `    <h3>✅ 合約付款條件</h3>` +
        `    <div class="field-row"><span class="field-label">應付尾款金額</span><div class="field-val">${fmtTwd(c.payment_amount_twd)}</div></div>` +
        `    <div class="field-row"><span class="field-label">必要前置條件</span><div class="field-val">${esc(acc.milestone || "現場完工驗收簽收")}</div></div>` +
        `  </div>` +
        `  <div class="diff-box diff-box-new">` +
        `    <h3>⚠️ 目前驗收進度</h3>` +
        `    <div class="field-row"><span class="field-label">倉管／現場簽核狀態</span><div class="field-val"><span class="diff-changed">尚未簽收完工（缺驗收紀錄）</span></div></div>` +
        `    <div class="field-row"><span class="field-label">廠商狀態</span><div class="field-val subtext">已提前寄信催付全額尾款</div></div>` +
        `  </div>` +
        `</div>`;
    } else {
      comparisonGridHtml =
        `<div class="diff-grid">` +
        `  <div class="diff-box diff-box-old">` +
        `    <h3>✅ 原本通訊錄記的（可信）</h3>` +
        `    <div class="field-row"><span class="field-label">銀行與帳號（已匯 ${c.past_payment_count} 次）</span><div class="field-val mono">${esc(c.old_master.bank)}<br/>${renderDiffHtml(g.account_diff_segments, "old")}</div></div>` +
        `    <div class="field-row"><span class="field-label">可信電話與窗口</span><div class="field-val"><span class="phone-allow">📞 ${esc(c.old_master.trusted_phone)}（${esc(c.old_master.trusted_contact)}）</span></div></div>` +
        `  </div>` +
        `  <div class="diff-box ${g.account_changed || !g.domain_match ? "diff-box-new" : "diff-box-ok"}">` +
        `    <h3>${g.account_changed || !g.domain_match ? "⚠️ 這封信要求的變更（未確認）" : "✔ 本次請款資料（完全吻合）"}</h3>` +
        `    <div class="field-row"><span class="field-label">要求匯入帳號</span><div class="field-val mono">${ext.claimed_new_account ? renderDiffHtml(g.account_diff_segments, "new") : '<span class="text-red">未提供帳號或夾帶不明連結</span>'}</div></div>` +
        `    <div class="field-row"><span class="field-label">寄件信箱比對</span><div class="field-val mono" style="font-size:14.5px;">${esc(c.incoming_email.sender_email.split("@")[0])}@${renderDiffHtml(g.domain_diff_segments, "new")}</div></div>` +
        `    <div class="field-row"><span class="field-label">信中附帶聯絡方式</span><div class="field-val">${forbiddenHtml}</div></div>` +
        `  </div>` +
        `</div>`;
    }

    // Tailored Verification Console
    let actionConsoleHtml = "";
    if (g.state_code !== "PASS_UNCHANGED_ACCOUNT") {
      const cbDisabled = isStopped;
      const supDisabled = !(ver.callback_verified_via_old_master && ver.callback_result === "confirmed_legit");

      const step1Title =
        riskType === "duplicate_invoice"
          ? "1. 查核是否為不同分期，或直接退回重複請款"
          : riskType === "amount_spike"
          ? "1. 向倉管／採購核對進貨單價與數量"
          : riskType === "missing_acceptance"
          ? "1. 確認現場／倉管是否已補齊完工驗收"
          : "1. 打原本通訊錄電話確認";
      const step1Sub =
        riskType === "account_change"
          ? `只能打 <span class="phone-allow">${esc(c.old_master.trusted_phone)}</span>`
          : `對外聯繫窗口：<span class="phone-allow">${esc(c.old_master.trusted_phone)}（${esc(c.old_master.trusted_contact)}）</span>`;
      const btnLegitLabel =
        riskType === "duplicate_invoice"
          ? "✔ 確為不同分期款"
          : riskType === "amount_spike"
          ? "✔ 核對磅單數量無誤"
          : riskType === "missing_acceptance"
          ? "✔ 現場已補齊驗收簽收"
          : "✔ 對方說真有換帳";
      const btnFraudLabel =
        riskType === "duplicate_invoice"
          ? "🚫 重複請款！作廢退回"
          : riskType === "amount_spike"
          ? "🚫 金額打錯！退回重開"
          : riskType === "missing_acceptance"
          ? "⏸ 暫緩付款！退回待補驗收"
          : "🚨 沒這回事！確認詐騙";

      const lockText =
        !ver.callback_verified_via_old_master || ver.callback_result === "pending"
          ? "還沒完成第 1 步異常查核前，出款鎖定中"
          : ver.callback_result === "confirmed_fraud"
          ? "已攔截退回本次請款，永久禁止出款"
          : !ver.supervisor_approved
          ? "請再勾選主管雙簽，缺一項不可放行"
          : ext.prompt_injection_signal
          ? "信件內含異常繞過指令，禁止放行"
          : "查證與雙簽均已完成，可放行匯款";

      actionConsoleHtml =
        `<div class="action-box stack" id="verifyConsoleBox">` +
        `  <div class="space-between"><strong>放行前必做兩步驟</strong><span class="subtext">${esc(c.old_master.trusted_contact)}：${esc(c.old_master.trusted_phone)}</span></div>` +
        `  <div class="step-card">` +
        `    <div class="space-between">` +
        `      <div><strong>${step1Title}</strong><p class="subtext">${step1Sub}</p></div>` +
        `      <div class="row">` +
        `        <button type="button" class="btn btn-sm ${ver.callback_result === "confirmed_legit" ? "btn-green" : "btn-outline"}" id="btnCbLegit" ${cbDisabled ? "disabled" : ""}>${btnLegitLabel}</button>` +
        `        <button type="button" class="btn btn-sm ${ver.callback_result === "confirmed_fraud" ? "btn-red" : "btn-outline"}" id="btnCbFraud">${btnFraudLabel}</button>` +
        `      </div>` +
        `    </div>` +
        `    <input type="text" class="note-input" id="cbNoteInput" placeholder="紀錄查證備註（例：已核對發票／磅單／通話紀錄）" value="${esc(ver.callback_note || "")}" />` +
        `  </div>` +
        `  <div class="step-card ${supDisabled ? "locked" : ""}">` +
        `    <label class="row" style="cursor:${supDisabled ? "not-allowed" : "pointer"};font-weight:800;">` +
        `      <input type="checkbox" id="chkSupervisorSign" style="width:20px;height:20px;" ${ver.supervisor_approved ? "checked" : ""} ${supDisabled ? "disabled" : ""} />` +
        `      <span>2. 主管雙簽核准（須先完成第 1 步異常查核）</span>` +
        `    </label>` +
        `  </div>` +
        `  <div class="space-between">` +
        `    <span class="subtext" style="font-weight:700;">${g.can_release_payment ? "✅ " : "🔒 "}${esc(lockText)}</span>` +
        `    <div class="row">` +
        `      ${isAudit ? '<button type="button" class="btn btn-outline btn-sm" id="btnDownloadPayeeReceipt">匯出留證 JSON</button>' : ""}` +
        `      <button type="button" class="btn ${g.can_release_payment ? "btn-green" : ""}" id="releasePayBtn" ${g.can_release_payment ? "" : "disabled"}>${isReleased ? "✔ 已交由出納匯款" : g.can_release_payment ? "✔ 核准放行這筆款項" : "🔒 尚不能按出款"}</button>` +
        `    </div>` +
        `  </div>` +
        `</div>`;
    }

    const auditBlock = isAudit
      ? `<div class="audit-panel stack">` +
        `  <div class="space-between"><h4>稽核與安全邊界紀錄</h4><button type="button" class="btn btn-outline btn-sm" id="btnDownloadPayeeReceiptAudit">下載 JSON 稽核回執</button></div>` +
        `  <div class="audit-grid">` +
        `    <div class="audit-cell"><span>狀態碼</span><strong class="mono">${esc(g.state_code)}</strong></div>` +
        `    <div class="audit-cell"><span>外部信件隔離</span><strong>UNTRUSTED_EXTERNAL_INPUT</strong></div>` +
        `    <div class="audit-cell"><span>依賴信中新聯絡管道</span><strong>0%（強制禁用）</strong></div>` +
        `    <div class="audit-cell"><span>SHA-256 防竄改雜湊</span><strong class="mono">${esc(g.audit_receipt.sha256_digest.slice(0, 20))}...</strong></div>` +
        `  </div>` +
        `  <pre class="json-preview">${esc(JSON.stringify(g.audit_receipt, null, 2))}</pre>` +
        `</div>`
      : "";

    $("payeeDetailPane").innerHTML =
      `<div class="verdict-card ${verdictCls}">` +
      `  <div class="verdict-meta">` +
      `    <span class="verdict-amount">${esc(c.supplier_name)} · ${fmtTwd(c.payment_amount_twd)}</span>` +
      `    <span class="nav-pill ${badge.cls}">${esc(badge.text)}</span>` +
      `  </div>` +
      `  <p class="verdict-headline">${esc(g.boss_headline)}</p>` +
      `  <p class="verdict-sub">${esc(g.boss_steps[0] || "")}</p>` +
      (heroActionsHtml ? `  <div class="verdict-actions">${heroActionsHtml}</div>` : "") +
      `</div>` +
      `<div class="card stack">` +
      comparisonGridHtml +
      actionConsoleHtml +
      `  <details class="clean-details" ${isAudit ? "open" : ""}>` +
      `    <summary>查看來信原文（發票 ${esc(c.invoice_no)} · 到期 ${esc(c.due_date)}）</summary>` +
      `    <div class="email-quote">${esc(c.incoming_email.raw_body)}</div>` +
      `  </details>` +
      auditBlock +
      `</div>`;

    bindPayeeEvents(item);
  }

  function bindPayeeEvents(item) {
    const c = item.case;
    const ver = getVer(c.id);

    const refreshGate = async () => {
      const noteEl = $("cbNoteInput");
      if (noteEl) ver.callback_note = noteEl.value;
      const res = await postJson("./api/payee/verify", {
        case: item.case,
        ai_extraction: item.ai_extraction,
        verification: ver,
        paid_invoices_ledger: state.customLedger || undefined,
      });
      item.gate = res.gate;
      renderPayee();
      updateHeaderAndTabs();
    };

    const btnLegit = $("btnCbLegit");
    if (btnLegit) {
      btnLegit.addEventListener("click", () => {
        ver.callback_verified_via_old_master = true;
        ver.callback_result = "confirmed_legit";
        refreshGate();
      });
    }

    const btnFraud = $("btnCbFraud");
    if (btnFraud) {
      btnFraud.addEventListener("click", () => {
        ver.callback_verified_via_old_master = true;
        ver.callback_result = "confirmed_fraud";
        ver.supervisor_approved = false;
        refreshGate();
      });
    }

    const chkSup = $("chkSupervisorSign");
    if (chkSup) {
      chkSup.addEventListener("change", () => {
        ver.supervisor_approved = chkSup.checked;
        refreshGate();
      });
    }

    const jumpBtn = $("jumpActionBtn");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", () => {
        const box = $("verifyConsoleBox");
        if (box) box.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }

    const doRelease = () => {
      state.releasedIds[c.id] = true;
      renderPayee();
      updateHeaderAndTabs();
    };

    const quickRel = $("quickReleaseBtn");
    if (quickRel) quickRel.addEventListener("click", doRelease);

    const relBtn = $("releasePayBtn");
    if (relBtn) relBtn.addEventListener("click", doRelease);

    const dl1 = $("btnDownloadPayeeReceipt");
    if (dl1) dl1.addEventListener("click", () => downloadJson(`HuaNan-Receipt-${c.id}.json`, item.gate.audit_receipt));
    const dl2 = $("btnDownloadPayeeReceiptAudit");
    if (dl2) dl2.addEventListener("click", () => downloadJson(`HuaNan-Receipt-${c.id}.json`, item.gate.audit_receipt));
  }

  function renderPayee() {
    renderPayeeSidebar();
    renderPayeeDetail();
  }

  /* ==================== TAB 2: 30-DAY CASHFLOW ==================== */
  function buildCashflowSvg(beforeSeries, afterSeries) {
    const w = 640;
    const h = 220;
    const padL = 52;
    const padR = 16;
    const padT = 24;
    const padB = 38;
    const allVals = [...beforeSeries, ...afterSeries].map((r) => r.closing_cash_twd).concat([0, 3800000, -1600000]);
    const maxV = Math.max(...allVals);
    const minV = Math.min(...allVals);
    const range = maxV - minV || 1;
    const toY = (val) => padT + ((maxV - val) / range) * (h - padT - padB);
    const zeroY = toY(0);
    const slotW = (w - padL - padR) / afterSeries.length;

    const grid = [maxV, 0, minV]
      .map((val) => {
        const y = toY(val);
        return (
          `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="${val === 0 ? "#334155" : "#e2e8f0"}" stroke-width="${val === 0 ? "1.6" : "1"}" />` +
          `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="#64748b">${Math.round(val / 10000)}萬</text>`
        );
      })
      .join("");

    const bars = afterSeries
      .map((a, idx) => {
        const b = beforeSeries[idx];
        const cx = padL + idx * slotW + slotW / 2;
        const barW = 28;
        const bY = b.closing_cash_twd >= 0 ? toY(b.closing_cash_twd) : zeroY;
        const bH = Math.max(4, Math.abs(toY(b.closing_cash_twd) - zeroY));
        const aY = a.closing_cash_twd >= 0 ? toY(a.closing_cash_twd) : zeroY;
        const aH = Math.max(4, Math.abs(toY(a.closing_cash_twd) - zeroY));
        const aCol = a.closing_cash_twd < 0 ? "#dc2626" : "#0d9488";
        const lblY = a.closing_cash_twd >= 0 ? aY - 6 : aY + aH + 15;
        return (
          `<rect x="${(cx - barW - 3).toFixed(1)}" y="${bY.toFixed(1)}" width="${barW}" height="${bH.toFixed(1)}" rx="5" fill="#94a3b8" opacity="0.65" />` +
          `<rect x="${(cx + 3).toFixed(1)}" y="${aY.toFixed(1)}" width="${barW}" height="${aH.toFixed(1)}" rx="5" fill="${aCol}" />` +
          `<text x="${(cx + 3 + barW / 2).toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="${aCol}">${Math.round(a.closing_cash_twd / 10000)}萬</text>` +
          `<text x="${cx.toFixed(1)}" y="${h - 16}" text-anchor="middle" font-size="13" font-weight="800" fill="${a.is_critical_payroll ? "#b91c1c" : "#0f2428"}">W${a.week}${a.is_critical_payroll ? " 發薪" : ""}</text>`
        );
      })
      .join("");

    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;background:#fbfdfd;border:1px solid var(--border);border-radius:12px;">${grid}${bars}</svg>`;
  }

  function renderCashflow() {
    const cf = state.cashflowEval;
    if (!cf) return;
    const isAudit = state.lens === "audit";

    // Hero Card
    const isBad = cf.max_shortfall_twd > 0;
    const heroCls = isBad ? "verdict-red" : "verdict-green";
    $("cashflowHeroPane").innerHTML =
      `<div class="verdict-card ${heroCls}">` +
      `  <div class="verdict-meta">` +
      `    <span class="verdict-amount">${isBad ? `12/20 發薪日資金缺口：-${Math.round(cf.max_shortfall_twd / 10000)} 萬元` : "未來 30 天發薪現金充裕"}</span>` +
      `    <span class="nav-pill ${isBad ? "pill-red" : "pill-green"}">${isBad ? "🔴 需短期調度" : "🟢 不用借款"}</span>` +
      `  </div>` +
      `  <p class="verdict-headline">${esc(cf.boss_headline)}</p>` +
      `  <p class="verdict-sub">${esc(cf.comparison_text)}</p>` +
      (isBad
        ? `<div class="verdict-actions"><button type="button" class="btn btn-primary" id="jumpBankBtn">🏦 查看華南短期週轉金試算 ↓</button></div>`
        : "") +
      `</div>`;

    const jumpBank = $("jumpBankBtn");
    if (jumpBank) {
      jumpBank.addEventListener("click", () => {
        $("cashflowBankCard").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    // Toolbar pills
    $("cashflowScenarioPills").innerHTML = state.cashflowScenarios
      .map((sc) => `<button type="button" class="pill-btn ${sc.id === state.activeScenarioId ? "active" : ""}" data-sc="${esc(sc.id)}">${esc(sc.label)}</button>`)
      .join("");
    $("cashflowScenarioPills")
      .querySelectorAll(".pill-btn")
      .forEach((btn) => {
        btn.addEventListener("click", async () => {
          const scId = btn.getAttribute("data-sc");
          const sc = state.cashflowScenarios.find((s) => s.id === scId);
          state.activeScenarioId = scId;
          if (sc) {
            state.fxRate = sc.fx_rate;
            $("fxSlider").value = sc.fx_rate;
            $("fxDisplay").textContent = sc.fx_rate.toFixed(1);
          }
          state.handoffReceipt = null;
          await recalcCashflow();
        });
      });

    // Left Card: Chart + Clean 3-column table
    $("cashflowChartCard").innerHTML =
      `<div class="space-between"><h3 style="margin:0;font-size:17px;">未來 30 天帳上餘額</h3>` +
      `<div class="row subtext"><span style="color:#94a3b8;">■ 原本</span><span style="color:#0d9488;">■ 安全</span><span style="color:#dc2626;">■ 缺口</span></div></div>` +
      buildCashflowSvg(cf.before_series, cf.after_series) +
      `<table class="data-table">` +
      `  <thead><tr><th>週別與大事</th><th>預估支出</th><th>帳上餘額</th></tr></thead>` +
      `  <tbody>` +
      cf.after_series
        .map((row) => {
          const bad = row.closing_cash_twd < 0;
          return (
            `<tr class="${bad ? "row-danger" : ""}">` +
            `  <td><strong>W${row.week}</strong> ${esc(row.date_range)}<div class="subtext">${esc(row.plain_desc)}</div></td>` +
            `  <td class="mono">-${fmtWan(row.outflow_twd).replace("+", "")}</td>` +
            `  <td class="mono ${bad ? "text-red" : "text-green"}">${fmtWan(row.closing_cash_twd)}${bad ? " 缺口" : ""}</td>` +
            `</tr>`
          );
        })
        .join("") +
      `  </tbody>` +
      `</table>`;

    // Right Card: Interactive Order Adjustment
    const fo = state.focusOverride;
    const ordersSrc = state.customOrders || state.bootstrap.export_orders;
    const focusOrder = ordersSrc[0] || {};
    const emailTxt = fo.email_snippet || focusOrder.email_snippet || "";
    const remUsd = Math.max(0, Number(fo.total_order_amt) - Number(fo.already_paid_amt));

    $("cashflowOrderCard").innerHTML =
      `<div class="space-between">` +
      `  <h3 style="margin:0;font-size:17px;">客戶改期計算明細</h3>` +
      `  <button type="button" class="btn btn-outline btn-sm" id="openCustomExportBtn">✏️ 貼上新客戶來信</button>` +
      `</div>` +
      `<div class="edit-grid">` +
      `  <label>訂單總額 (USD)<input type="number" id="inpTotalUsd" value="${esc(fo.total_order_amt)}" /></label>` +
      `  <label>已收訂金（自動扣除）<input type="number" id="inpPaidUsd" value="${esc(fo.already_paid_amt)}" /></label>` +
      `  <label>預計入帳週別` +
      `    <select id="inpNewWeek">` +
      `      <option value="1" ${fo.new_week === 1 ? "selected" : ""}>W1 (12/04–12/10)</option>` +
      `      <option value="2" ${fo.new_week === 2 ? "selected" : ""}>W2 (12/11–12/17)</option>` +
      `      <option value="3" ${fo.new_week === 3 ? "selected" : ""}>W3 (12/18–12/24)</option>` +
      `      <option value="4" ${fo.new_week === 4 ? "selected" : ""}>W4 (12/25–01/01)</option>` +
      `    </select>` +
      `  </label>` +
      `  <label>尚未入帳餘額<input type="text" readonly value="USD ${remUsd.toLocaleString("en-US")}" style="background:#eef7f6;font-weight:800;" /></label>` +
      `</div>` +
      `<button type="button" class="btn btn-primary" id="btnConfirmRecalc">✔ 套用數字並重算現金流</button>` +
      `<details class="clean-details" ${isAudit ? "open" : ""}>` +
      `  <summary>查看買方改期來信原文</summary>` +
      `  <div class="email-quote">${esc(emailTxt)}</div>` +
      `</details>` +
      (isAudit
        ? `<div class="audit-panel"><h4>確定性防重算公式</h4><div>未收餘額 = max(0, ${fo.total_order_amt.toLocaleString()} - ${fo.already_paid_amt.toLocaleString()}) = USD ${remUsd.toLocaleString()}（不會把已收訂金重複算入）</div></div>`
        : "");

    $("openCustomExportBtn").addEventListener("click", () => {
      $("custExportBody").value = emailTxt;
      $("customExportModal").classList.remove("hidden");
    });

    $("btnConfirmRecalc").addEventListener("click", async () => {
      state.focusOverride.total_order_amt = Number($("inpTotalUsd").value || 0);
      state.focusOverride.already_paid_amt = Number($("inpPaidUsd").value || 0);
      state.focusOverride.new_week = Number($("inpNewWeek").value || 4);
      state.focusOverride.confirmed = true;
      await recalcCashflow();
    });

    // Bank Handoff Card
    const pkg = cf.minimal_disclosure_package;
    const ticket = state.handoffReceipt;

    $("cashflowBankCard").innerHTML =
      `<div class="space-between"><h3 style="margin:0;font-size:17px;">華南銀行資金調度與避險建議</h3>` +
      (isAudit ? `<button type="button" class="btn btn-outline btn-sm" id="btnDownloadFxPkg">下載授權摘要 JSON</button>` : "") +
      `</div>` +
      `<div class="diff-grid">` +
      cf.bank_options
        .map((opt) => {
          const checked = state.selectedBankOptions.includes(opt.option_id) ? "checked" : "";
          const amtText = opt.recommended_amount_twd
            ? `建議額度：${fmtTwd(opt.recommended_amount_twd)}（${opt.tenor_days} 天）`
            : `涵蓋部位：USD ${Number(opt.recommended_amount_usd).toLocaleString("en-US")}`;
          return (
            `<label class="bank-opt-card">` +
            `  <div class="bank-opt-title"><input type="checkbox" class="bank-opt-chk" value="${esc(opt.option_id)}" ${checked} /> ${esc(opt.title)}</div>` +
            `  <div class="bank-opt-amt">${esc(amtText)}</div>` +
            `  <p class="subtext">${esc(opt.plain_reason)}</p>` +
            `</label>`
          );
        })
        .join("") +
      `</div>` +
      `<details class="clean-details" ${isAudit ? "open" : ""}>` +
      `  <summary>查看傳送給華南銀行的資料範圍（商業機密已自動遮蔽）</summary>` +
      `  <div class="diff-grid" style="margin-top:12px;">` +
      `    <div class="disc-box disc-shared"><h4>🟢 只提供這些必要欄位</h4><ul>` +
      `      <li>預估資金缺口：${fmtTwd(pkg.shared_fields.peak_shortfall_twd)}（${esc(pkg.shared_fields.peak_shortfall_window)}）</li>` +
      `      <li>建議週轉緩衝：${fmtTwd(pkg.shared_fields.recommended_bridge_twd)}</li>` +
      `      <li>改期訂單佐證：${pkg.shared_fields.delayed_orders_summary.length} 筆</li>` +
      `    </ul></div>` +
      `    <div class="disc-box disc-withheld"><h4>🔒 絕不外傳的公司機密</h4><ul>${pkg.strictly_withheld_secrets.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>` +
      `  </div>` +
      `</details>` +
      `<div class="space-between">` +
      `  <span class="subtext">只預約華南專員人工評估，系統不會自動借錢或換匯。</span>` +
      `  <button type="button" class="btn btn-primary" id="btnSubmitRmHandoff">🏦 一鍵預約華南專員諮詢</button>` +
      `</div>` +
      (ticket
        ? `<div class="rm-ticket"><strong>✅ 已建立預約單號：${esc(ticket.handoff_ticket_id)}</strong><p class="subtext" style="margin-top:4px;color:#065f46;">將由華南企金／外匯專員人工聯繫核對（未自動動撥、未自動換匯）。</p></div>`
        : "") +
      (isAudit
        ? `<div class="audit-panel"><h4>最小授權摘要封包 (SHA-256: ${esc(pkg.sha256_digest.slice(0, 20))}...)</h4><pre class="json-preview">${esc(JSON.stringify(pkg, null, 2))}</pre></div>`
        : "");

    $("cashflowBankCard")
      .querySelectorAll(".bank-opt-chk")
      .forEach((chk) => {
        chk.addEventListener("change", () => {
          state.selectedBankOptions = Array.from($("cashflowBankCard").querySelectorAll(".bank-opt-chk:checked")).map((el) => el.value);
        });
      });

    const dlBtn = $("btnDownloadFxPkg");
    if (dlBtn) dlBtn.addEventListener("click", () => downloadJson("HuaNan-Minimal-RM-Handoff.json", pkg));

    $("btnSubmitRmHandoff").addEventListener("click", async () => {
      const res = await postJson("./api/bank/handoff", {
        minimal_disclosure_package: pkg,
        selected_options: state.selectedBankOptions,
      });
      state.handoffReceipt = res.handoff_receipt;
      renderCashflow();
    });
  }

  async function recalcCashflow() {
    const sc = state.cashflowScenarios.find((s) => s.id === state.activeScenarioId) || state.cashflowScenarios[0];
    const res = await postJson("./api/cashflow/recalculate", {
      scenario_id: sc.id,
      fx_rate: state.fxRate,
      apply_delays: sc.apply_delays,
      extra_delay_weeks: sc.extra_delay_weeks,
      focus_order_override: state.focusOverride,
      ai_extraction_meta: state.focusOverride.ai_meta,
      company_profile: state.customProfile || undefined,
      weekly_outflows: state.customOutflows || undefined,
      export_orders: state.customOrders || undefined,
    });
    state.cashflowEval = res.cashflow;
    renderCashflow();
    updateHeaderAndTabs();
  }

  function switchTab(tab) {
    state.activeTab = tab;
    $("tabPayee").classList.toggle("active", tab === "payee");
    $("tabCashflow").classList.toggle("active", tab === "cashflow");
    $("tabOnboard").classList.toggle("active", tab === "onboard");
    $("panelPayee").classList.toggle("active", tab === "payee");
    $("panelCashflow").classList.toggle("active", tab === "cashflow");
    $("panelOnboard").classList.toggle("active", tab === "onboard");
  }

  function renderOnboardResult() {
    const pane = $("onboardResultPane");
    const draft = state.onboardDraft;
    if (!draft) {
      pane.innerHTML = "";
      return;
    }
    const rep = draft.cleaning_report;
    const isAudit = state.lens === "audit";

    const mapRows = [
      ["供應商通訊錄", rep.mapped_columns.vendors],
      ["已付與請款表", rep.mapped_columns.payments],
      ["現金流與訂單", rep.mapped_columns.cashflow],
    ]
      .map(
        ([title, obj]) =>
          `<tr><td><strong>${esc(title)}</strong></td><td>${Object.entries(obj || {})
            .map(([k, v]) => `<span class="nav-pill pill-green" style="margin:2px;display:inline-block;">${esc(v)} → ${esc(k)}</span>`)
            .join(" ")}</td></tr>`
      )
      .join("");

    const previewItems = draft.payee_cases
      .map((it) => {
        const b = statusBadge(it);
        return `<li><strong>${esc(it.case.supplier_name)}</strong>（${fmtTwd(it.case.payment_amount_twd)}）— <span class="nav-pill ${b.cls}">${esc(b.text)}</span></li>`;
      })
      .join("");

    pane.innerHTML =
      `<div class="verdict-card verdict-green stack">` +
      `  <div class="verdict-meta">` +
      `    <span class="verdict-amount">✅ AI 整理完成：${esc(draft.company_profile.company_name)}</span>` +
      `    <span class="nav-pill pill-green">${esc(rep.ai_mapper_provider)}</span>` +
      `  </div>` +
      `  <p class="verdict-headline">${esc(rep.plain_summary)}</p>` +
      `  <ul style="margin:0;padding-left:20px;">${previewItems}</ul>` +
      `  <div class="verdict-actions">` +
      `    <button type="button" class="btn btn-green" id="btnApplyOnboardedData">✨ 套用到網站，重新生成整個儀表板</button>` +
      `    <button type="button" class="btn btn-outline" id="btnDownloadCleanedJson">下載整理後乾淨 JSON</button>` +
      `  </div>` +
      `  <details class="clean-details" ${isAudit ? "open" : ""}>` +
      `    <summary>查看 AI 自動辨識的欄位對應關係</summary>` +
      `    <table class="data-table" style="margin-top:10px;"><thead><tr><th>資料來源</th><th>自動對應欄位</th></tr></thead><tbody>${mapRows}</tbody></table>` +
      `  </details>` +
      `</div>`;

    $("btnDownloadCleanedJson").addEventListener("click", () => {
      downloadJson("HuaNan-Cleaned-Company-Data.json", draft);
    });

    $("btnApplyOnboardedData").addEventListener("click", () => {
      state.customProfile = draft.company_profile;
      state.customLedger = draft.paid_invoices_ledger;
      state.customOutflows = draft.weekly_outflows;
      state.customOrders = draft.export_orders;
      state.bootstrap.company_profile = draft.company_profile;
      state.bootstrap.export_orders = draft.export_orders;
      state.payeeItems = draft.payee_cases;
      state.selectedPayeeId = draft.payee_cases[0] ? draft.payee_cases[0].case.id : null;
      state.verifications = {};
      state.releasedIds = {};
      state.handoffReceipt = null;
      state.cashflowEval = draft.cashflow_eval;
      if (draft.export_orders[0]) {
        state.focusOverride = {
          total_order_amt: draft.export_orders[0].total_order_amt,
          already_paid_amt: draft.export_orders[0].already_paid_amt,
          new_week: draft.export_orders[0].new_week,
          orig_week: draft.export_orders[0].orig_week,
          email_snippet: draft.export_orders[0].email_snippet,
          ai_meta: draft.focus_order_ai,
          confirmed: true,
        };
      }
      $("onboardSourceBadge").textContent = `目前：${draft.company_profile.short_name}（已套用匯入資料）`;
      $("tabOnboardBadge").textContent = "已套用自訂";
      updateHeaderAndTabs();
      renderPayee();
      renderCashflow();
      switchTab("payee");
    });
  }

  function bindFileUpload(inputId, textareaId, statusId, slotKey) {
    $(inputId).addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const isXlsx = file.name.toLowerCase().endsWith(".xlsx");
      const reader = new FileReader();
      if (isXlsx) {
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          const b64 = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
          state.uploadedXlsx[slotKey] = { filename: file.name, xlsx_base64: b64 };
          $(statusId).textContent = `✅ 已選擇 Excel 檔：${file.name}（點下方「交給 AI 整理」即自動解析）`;
          $(textareaId).value = `[已載入 Excel 檔案：${file.name}]`;
        };
        reader.readAsDataURL(file);
      } else {
        reader.onload = () => {
          state.uploadedXlsx[slotKey] = null;
          $(textareaId).value = String(reader.result || "");
          $(statusId).textContent = `✅ 已讀入文字檔：${file.name}`;
        };
        reader.readAsText(file, "utf-8");
      }
    });
  }

  /* ==================== GLOBAL & MODAL BINDINGS ==================== */
  function bindGlobalEvents() {
    $("btnLensBoss").addEventListener("click", () => {
      state.lens = "boss";
      updateHeaderAndTabs();
      renderPayee();
      renderCashflow();
      renderOnboardResult();
    });

    $("btnLensAudit").addEventListener("click", () => {
      state.lens = "audit";
      updateHeaderAndTabs();
      renderPayee();
      renderCashflow();
      renderOnboardResult();
    });

    $("useCloudAiToggle").addEventListener("change", () => {
      state.useCloudAi = $("useCloudAiToggle").checked;
    });

    document.querySelectorAll(".nav-tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        switchTab(tabBtn.getAttribute("data-tab"));
      });
    });

    bindFileUpload("fileVendors", "txtVendors", "statusVendors", "vendors");
    bindFileUpload("filePayments", "txtPayments", "statusPayments", "payments");
    bindFileUpload("fileCashflow", "txtCashflow", "statusCashflow", "cashflow");

    $("btnLoadMessySample").addEventListener("click", async () => {
      let sample = null;
      if (state.staticMode) {
        sample = await window.BizGuardOfflineEngine.getOnboardSample();
      } else {
        const resp = await fetch("./api/onboard/sample");
        sample = await resp.json();
      }
      state.uploadedXlsx = { vendors: null, payments: null, cashflow: null };
      $("onboardCompanyName").value = sample.company_name;
      $("txtVendors").value = sample.vendors_text;
      $("txtPayments").value = sample.payments_text;
      $("txtCashflow").value = sample.cashflow_text;
      $("statusVendors").textContent = "✅ 已填入雜亂供應商通訊錄範例（含電話混雜與「萬」字單位）";
      $("statusPayments").textContent = "✅ 已填入雜亂請款紀錄範例（含民國年 115/11/25 與重複發票）";
      $("statusCashflow").textContent = "✅ 已填入雜亂活存、發薪支出與改期外銷訂單";
    });

    $("btnRunAiOrganize").addEventListener("click", async () => {
      const btn = $("btnRunAiOrganize");
      btn.disabled = true;
      btn.textContent = "🤖 AI 正在整理欄位與換算格式...";
      try {
        const makeSlot = (slotKey, textId) => {
          if (state.uploadedXlsx[slotKey]) return { xlsx_base64: state.uploadedXlsx[slotKey].xlsx_base64 };
          return { text: $(textId).value };
        };
        const res = await postJson("./api/onboard/parse", {
          company_name: $("onboardCompanyName").value,
          vendors: makeSlot("vendors", "txtVendors"),
          payments: makeSlot("payments", "txtPayments"),
          cashflow: makeSlot("cashflow", "txtCashflow"),
          use_cloud_ai: state.useCloudAi,
        });
        state.onboardDraft = res;
        renderOnboardResult();
      } catch (err) {
        alert("整理失敗：" + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "🤖 交給 AI 整理這些雜亂資料";
      }
    });

    $("btnResetDefaultCompany").addEventListener("click", async () => {
      state.customProfile = null;
      state.customLedger = null;
      state.customOutflows = null;
      state.customOrders = null;
      state.onboardDraft = null;
      state.verifications = {};
      state.releasedIds = {};
      state.handoffReceipt = null;
      $("onboardSourceBadge").textContent = "目前：山海食品（預設）";
      $("tabOnboardBadge").textContent = "整理 Excel";
      renderOnboardResult();
      await loadBootstrapData();
      switchTab("payee");
    });

    $("openCustomPayeeBtn").addEventListener("click", () => $("customPayeeModal").classList.remove("hidden"));
    $("closeCustomPayeeBtn").addEventListener("click", () => $("customPayeeModal").classList.add("hidden"));

    $("fillDupExampleBtn").addEventListener("click", () => {
      $("custSupplier").value = "順發紙器包材";
      $("custAmount").value = "198000";
      $("custInvoiceNo").value = "INV-2026-1120";
      $("custAvgAmount").value = "195000";
      $("custOldAcct").value = "008-441122334455";
      $("custOldPhone").value = "02-5555-0711";
      $("custOldEmail").value = "ar@shunfa-box.example";
      $("custSenderEmail").value = "ar@shunfa-box.example";
      $("custRawBody").value = "附上 11 月紙箱請款單（發票 INV-2026-1120）198,000 元，匯款帳號同前 008-441122334455。";
    });

    $("fillSpikeExampleBtn").addEventListener("click", () => {
      $("custSupplier").value = "鮮美冷凍海鮮";
      $("custAmount").value = "1280000";
      $("custInvoiceNo").value = "INV-2026-1203Z";
      $("custAvgAmount").value = "125000";
      $("custOldAcct").value = "008-667788990011";
      $("custOldPhone").value = "07-5555-0822";
      $("custOldEmail").value = "sales@xianmei-sea.example";
      $("custSenderEmail").value = "sales@xianmei-sea.example";
      $("custRawBody").value = "附上本月白蝦貨款請款明細 1,280,000 元，匯款帳號同前 008-667788990011。";
    });

    $("fillSafeExampleBtn").addEventListener("click", () => {
      $("custSupplier").value = "永盛冷鏈肉品";
      $("custAmount").value = "185000";
      $("custInvoiceNo").value = "INV-2026-1203OK";
      $("custAvgAmount").value = "180000";
      $("custOldAcct").value = "008-118800223344";
      $("custOldPhone").value = "02-5555-0188";
      $("custOldEmail").value = "ar@yungsheng-food.example";
      $("custSenderEmail").value = "ar@yungsheng-food.example";
      $("custRawBody").value = "附上本月肉品請款單共 185,000 元，匯款銀行與帳號同前（008-118800223344），無任何異動。";
    });

    $("runCustomPayeeBtn").addEventListener("click", async () => {
      const btn = $("runCustomPayeeBtn");
      btn.disabled = true;
      btn.textContent = "比對中...";
      try {
        const customId = "S1-CUSTOM-" + (state.payeeItems.filter((x) => x.case.id.startsWith("S1-CUSTOM")).length + 1);
        const res = await postJson("./api/payee/evaluate", {
          custom_id: customId,
          supplier_name: $("custSupplier").value,
          payment_amount_twd: Number($("custAmount").value || 350000),
          invoice_no: $("custInvoiceNo").value,
          avg_historical_amount_twd: Number($("custAvgAmount").value || 0),
          old_account: $("custOldAcct").value,
          old_phone: $("custOldPhone").value,
          old_contact: "通訊錄原窗口",
          old_email: $("custOldEmail").value,
          sender_email: $("custSenderEmail").value,
          raw_body: $("custRawBody").value,
          use_cloud_ai: state.useCloudAi,
          paid_invoices_ledger: state.customLedger || undefined,
        });
        state.payeeItems.unshift(res);
        state.selectedPayeeId = res.case.id;
        $("customPayeeModal").classList.add("hidden");
        renderPayee();
        updateHeaderAndTabs();
      } finally {
        btn.disabled = false;
        btn.textContent = "開始比對把關";
      }
    });

    $("closeCustomExportBtn").addEventListener("click", () => $("customExportModal").classList.add("hidden"));
    $("fillPartialPayBtn").addEventListener("click", () => {
      $("custExportBody").value =
        "買方採購來信：『12萬美元訂單我們已經先付訂金 70,000 美元了，剩餘 50,000 美元因為報關補件延至第 4 週入帳。』";
    });

    $("runCustomExportBtn").addEventListener("click", async () => {
      const btn = $("runCustomExportBtn");
      btn.disabled = true;
      btn.textContent = "計算中...";
      try {
        const bodyTxt = $("custExportBody").value;
        const res = await postJson("./api/cashflow/extract", {
          raw_body: bodyTxt,
          total_order_amt: 120000,
          already_paid_amt: 40000,
          orig_week: 2,
          use_cloud_ai: state.useCloudAi,
        });
        const ext = res.ai_extraction.extracted;
        state.focusOverride = {
          total_order_amt: Number(ext.total_order_amt || 120000),
          already_paid_amt: Number(ext.already_paid_amt || 0),
          new_week: Number(ext.new_payment_week || 4),
          orig_week: 2,
          email_snippet: bodyTxt,
          ai_meta: res.ai_extraction,
          confirmed: true,
        };
        $("customExportModal").classList.add("hidden");
        await recalcCashflow();
      } finally {
        btn.disabled = false;
        btn.textContent = "擷取金額並重算";
      }
    });

    $("fxSlider").addEventListener("input", () => {
      state.fxRate = Number($("fxSlider").value);
      $("fxDisplay").textContent = state.fxRate.toFixed(1);
    });
    $("fxSlider").addEventListener("change", () => {
      recalcCashflow();
    });
  }

  async function loadBootstrapData() {
    let data = null;
    try {
      const resp = await fetch("./api/bootstrap");
      const contentType = resp.headers.get("content-type") || "";
      if (!resp.ok || !contentType.includes("application/json")) {
        throw new Error("Static host");
      }
      data = await resp.json();
    } catch (_err) {
      state.staticMode = true;
      data = await window.BizGuardOfflineEngine.bootstrap();
    }
    const preferredOrder = ["S1-01", "S1-06", "S1-07", "S1-02", "S1-08", "S1-03", "S1-04", "S1-05"];
    state.bootstrap = data;
    state.payeeItems = [...data.payee_cases].sort((a, b) => {
      const ia = preferredOrder.indexOf(a.case.id);
      const ib = preferredOrder.indexOf(b.case.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    state.selectedPayeeId = state.payeeItems[0].case.id;
    state.cashflowScenarios = data.cashflow_scenarios;
    state.cashflowEval = data.default_cashflow_eval;
    state.focusOverride = {
      total_order_amt: data.export_orders[0].total_order_amt,
      already_paid_amt: data.export_orders[0].already_paid_amt,
      new_week: data.export_orders[0].new_week,
      orig_week: data.export_orders[0].orig_week,
      email_snippet: data.export_orders[0].email_snippet,
      ai_meta: data.focus_order_ai,
      confirmed: false,
    };
    state.useCloudAi = Boolean(data.bedrock_status.cloud_configured);
    updateHeaderAndTabs();
    renderPayee();
    renderCashflow();
  }

  async function init() {
    bindGlobalEvents();
    await loadBootstrapData();
  }

  init().catch((err) => {
    $("companyBanner").textContent = "系統啟動失敗：" + err.message;
  });
})();
