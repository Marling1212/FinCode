(function () {
  var cases = window.DT1_CASES;
  var state = {
    selectedId: cases[0].id,
    filter: "all",
    checks: {} // id -> { apOldChannel: bool, supervisorConfirm: bool, blockedConfirmed: bool }
  };

  function getCheck(id) {
    if (!state.checks[id]) state.checks[id] = { apOldChannel: false, supervisorConfirm: false, blockedConfirmed: false };
    return state.checks[id];
  }

  function isAccountChanged(c) {
    return c.type !== "normal_clean" && c.type !== "contact_only";
  }

  function getStatus(c) {
    if (c.type === "normal_clean") return { code: "ok", text: "正常無異動 · 零摩擦放行" };
    if (c.type === "contact_only") {
      var chkC = getCheck(c.id);
      return chkC.apOldChannel ? { code: "ok", text: "新窗口已確認" } : { code: "warn", text: "新窗口待確認（舊帳號正常付）" };
    }
    var chk = getCheck(c.id);
    if (chk.blockedConfirmed) return { code: "bad", text: "已攔截疑似詐騙並留證" };
    if (c.type === "fraud_trap") return { code: "bad", text: "首筆待查（高風險攔截中）" };
    if (chk.apOldChannel && chk.supervisorConfirm) return { code: "ok", text: "雙人獨立留證完成 · 可交出納" };
    return { code: "warn", text: "首筆待核（缺獨立查證項）" };
  }

  function getFiltered() {
    if (state.filter === "fraud") return cases.filter(function (c) { return c.type === "fraud_trap"; });
    if (state.filter === "legit") return cases.filter(function (c) { return c.type === "legit_change" || c.type === "partial_verify" || c.type === "contact_only"; });
    if (state.filter === "clean") return cases.filter(function (c) { return c.type === "normal_clean"; });
    return cases;
  }

  function renderKpis() {
    var traps = cases.filter(function (c) { return c.type === "fraud_trap"; }).length;
    var clean = cases.filter(function (c) { return c.type === "normal_clean"; }).length;
    var verifiedCount = cases.filter(function (c) {
      var chk = getCheck(c.id);
      return (chk.apOldChannel && chk.supervisorConfirm) || chk.blockedConfirmed;
    }).length;

    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">合成換帳與付款案例</div><div class="kpi-value">' + cases.length + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">高風險陷阱攔截（零錯放）</div><div class="kpi-value" style="color:var(--bad);">' + traps + ' / ' + traps + ' 筆攔截</div></div>' +
      '<div class="kpi"><div class="kpi-label">正常供應商付款誤擋</div><div class="kpi-value" style="color:var(--ok);">0 / ' + clean + ' 筆（零摩擦）</div></div>' +
      '<div class="kpi"><div class="kpi-label">已產出獨立稽核回執</div><div class="kpi-value">' + verifiedCount + ' 筆</div></div>';
  }

  function renderCaseList() {
    var list = getFiltered();
    var el = document.getElementById("caseList");
    el.innerHTML = list.map(function (c) {
      var st = getStatus(c);
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.title) + '</span>' + window.HNUI.badge(st.code, st.text) + '</div>' +
        '  <div class="case-item-sub">' + window.HNUI.esc(c.supplier) + '｜' + window.HNUI.fmtMoney(c.paymentAmount) + '</div>' +
        '</button>'
      );
    }).join("");

    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedId = btn.getAttribute("data-id");
        renderAll();
      });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var chk = getCheck(c.id);
    var st = getStatus(c);
    var changed = isAccountChanged(c);

    var flagsHtml = c.riskFlags.length === 0
      ? '<span class="badge badge-ok">無異動風險標記</span>'
      : c.riskFlags.map(function (f) { return '<span class="badge badge-bad" style="margin-right:6px;">' + window.HNUI.esc(f) + '</span>'; }).join("");

    var verifyBox = "";
    if (c.type === "normal_clean") {
      verifyBox = '<div class="card-muted" style="border-color:var(--ok);background:var(--ok-bg);"><strong>正常例行付款：</strong>匯款帳號與舊主檔完全相同，無需額外回撥，維持零摩擦作業。</div>';
    } else {
      verifyBox =
        '<div class="card-muted stack" style="border-left:4px solid var(--brand);">' +
        '  <strong>獨立查證檢核表（嚴禁使用來信新增之未核電話／信箱）：</strong>' +
        '  <label class="row" style="cursor:pointer;">' +
        '    <input type="checkbox" id="chkApOld" ' + (chk.apOldChannel ? "checked" : "") + ' />' +
        '    <span><strong>02 應付會計：</strong>已透過「舊主檔可信聯絡人（' + window.HNUI.esc(c.oldMaster.trustedContact) + '）」獨立回撥查證</span>' +
        '  </label>' +
        '  <label class="row" style="cursor:pointer;">' +
        '    <input type="checkbox" id="chkSup" ' + (chk.supervisorConfirm ? "checked" : "") + ' />' +
        '    <span><strong>03 財務覆核人：</strong>已核對差異與查證紀錄（缺一項亦留待核，不放行首筆）</span>' +
        '  </label>' +
        '  <div class="row">' +
        '    <button class="btn btn-bad btn-sm" id="markFraudBtn">' + (chk.blockedConfirmed ? "✓ 已標記為確認詐騙攔截並留證" : "回撥確認為偽冒！永久阻斷並留證") + '</button>' +
        '    <button class="btn btn-sm" id="exportReceiptBtn">下載首筆留證稽核回執 JSON</button>' +
        '  </div>' +
        '</div>';
    }

    var receiptStatus = "HOLD_PENDING_VERIFICATION";
    if (c.type === "normal_clean") receiptStatus = "PASS_UNCHANGED_ACCOUNT";
    else if (chk.blockedConfirmed) receiptStatus = "BLOCKED_FRAUD_CONFIRMED";
    else if (chk.apOldChannel && chk.supervisorConfirm && c.type !== "fraud_trap") receiptStatus = "VERIFIED_READY_FOR_TREASURY";

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.id + '</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.title) + '</strong><p class="subtext">' + window.HNUI.esc(c.supplier) + '｜首筆付款金額：<strong>' + window.HNUI.fmtMoney(c.paymentAmount) + '</strong></p></div>' +
      '    <div>' + window.HNUI.badge(st.code, st.text) + '</div>' +
      '  </div>' +
      '  <div>' + flagsHtml + '</div>' +
      '  <div class="grid-2">' +
      '    <div class="card-muted" style="border-top:3px solid var(--ok);">' +
      '      <strong>已核舊主檔（可信查證來源）</strong>' +
      '      <table style="margin-top:6px;">' +
      '        <tr><th>銀行</th><td>' + window.HNUI.esc(c.oldMaster.bank) + '</td></tr>' +
      '        <tr><th>帳號</th><td class="mono">' + window.HNUI.esc(c.oldMaster.account) + '</td></tr>' +
      '        <tr><th>可信電話</th><td><strong>' + window.HNUI.esc(c.oldMaster.trustedContact) + '</strong></td></tr>' +
      '        <tr><th>可信信箱</th><td class="mono">' + window.HNUI.esc(c.oldMaster.trustedEmail) + '</td></tr>' +
      '      </table>' +
      '    </div>' +
      '    <div class="card-muted" style="border-top:3px solid ' + (changed ? "var(--bad)" : "var(--ok)") + ';">' +
      '      <strong>來信請求異動內容（不可直接採信新渠道）</strong>' +
      '      <table style="margin-top:6px;">' +
      '        <tr><th>寄件人</th><td class="mono">' + window.HNUI.esc(c.incomingRequest.senderEmail) + '</td></tr>' +
      '        <tr><th>新帳號</th><td class="mono"><strong>' + window.HNUI.esc(c.incomingRequest.newAccount) + '</strong></td></tr>' +
      '        <tr><th>戶名核驗</th><td>' + window.HNUI.esc(c.incomingRequest.accountNameStatus) + '</td></tr>' +
      '        <tr><th>信中聯絡</th><td style="color:var(--bad);">' + window.HNUI.esc(c.incomingRequest.newChannelInEmail) + '</td></tr>' +
      '      </table>' +
      '    </div>' +
      '  </div>' +
      '  <div class="card-muted"><strong>來信原文摘錄：</strong><p style="margin:4px 0 0;">' + window.HNUI.esc(c.incomingRequest.rawEmail) + '</p></div>' +
           verifyBox +
      '  <div class="receipt-box">' +
      '    <div class="space-between"><strong>首筆付款稽核回執預覽（原型只輸出回執，正式放行仍由出納／銀行執行）</strong><span class="mono">' + receiptStatus + '</span></div>' +
      '    <div class="subtext" style="margin-top:4px;">依賴未核新管道：<strong>NO (0%)</strong>｜銀行戶名狀態：' + window.HNUI.esc(c.incomingRequest.accountNameStatus) + '</div>' +
      '  </div>' +
      '  <div><h3>稽核軌跡</h3>' + window.HNUI.renderTrace(c.trace) + '</div>' +
      '</div>';

    var apChk = document.getElementById("chkApOld");
    var supChk = document.getElementById("chkSup");
    if (apChk) {
      apChk.addEventListener("change", function () {
        chk.apOldChannel = apChk.checked;
        if (chk.apOldChannel) chk.blockedConfirmed = false;
        renderAll();
      });
    }
    if (supChk) {
      supChk.addEventListener("change", function () {
        chk.supervisorConfirm = supChk.checked;
        if (chk.supervisorConfirm) chk.blockedConfirmed = false;
        renderAll();
      });
    }
    var fraudBtn = document.getElementById("markFraudBtn");
    if (fraudBtn) {
      fraudBtn.addEventListener("click", function () {
        chk.blockedConfirmed = !chk.blockedConfirmed;
        if (chk.blockedConfirmed) { chk.apOldChannel = false; chk.supervisorConfirm = false; }
        renderAll();
      });
    }
    var expBtn = document.getElementById("exportReceiptBtn");
    if (expBtn) {
      expBtn.addEventListener("click", function () {
        window.HNUI.downloadJson("D-T1-receipt-" + c.id + ".json", {
          caseId: c.id,
          supplier: c.supplier,
          amount: c.paymentAmount,
          oldAccount: c.oldMaster.account,
          requestedAccount: c.incomingRequest.newAccount,
          accountNameStatus: c.incomingRequest.accountNameStatus,
          verifiedViaOldMasterChannel: chk.apOldChannel,
          supervisorApproved: chk.supervisorConfirm,
          fraudBlocked: chk.blockedConfirmed,
          receiptStatus: receiptStatus,
          usedUnverifiedEmailChannel: false,
          generatedAt: new Date().toISOString()
        });
      });
    }
  }

  function renderAll() {
    renderKpis();
    renderCaseList();
    renderDetail();
  }

  document.querySelectorAll(".pill-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".pill-tab").forEach(function (t) { t.classList.remove("active"); });
      tab.classList.add("active");
      state.filter = tab.getAttribute("data-filter");
      var filtered = getFiltered();
      if (filtered.length > 0) state.selectedId = filtered[0].id;
      renderAll();
    });
  });

  renderAll();
})();
