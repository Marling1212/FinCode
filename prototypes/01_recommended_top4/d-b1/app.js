(function () {
  var ledgers = window.DB1_LEDGERS;
  var allCases = window.DB1_CASES;

  var state = {
    ledgerId: "LEDGER-A",
    role: "preparer", // 'preparer' | 'approver' | 'arm'
    selectedId: "B1-01",
    resolvedIds: {},
    closedLedgers: {}
  };

  function ledgerCases() {
    return allCases.filter(function (c) { return c.ledgerId === state.ledgerId; });
  }

  function isCaseCleared(c) {
    return c.status === "CLEARED" || !!state.resolvedIds[c.id];
  }

  function renderKpis() {
    var list = ledgerCases();
    var cleared = list.filter(isCaseCleared).length;
    var unresolved = list.length - cleared;
    var canClose = unresolved === 0 && state.role === "approver";

    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">目前隔離帳套</div><div class="kpi-value" style="font-size:16px;">' + window.HNUI.esc(ledgers[state.ledgerId].name) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">本帳套進度</div><div class="kpi-value">' + cleared + ' / ' + list.length + ' 筆已結</div></div>' +
      '<div class="kpi"><div class="kpi-label">待處理例外</div><div class="kpi-value" style="color:' + (unresolved > 0 ? "var(--bad)" : "var(--ok)") + ';">' + unresolved + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">關單門檻狀態</div><div class="kpi-value" style="font-size:16px;color:' + (canClose ? "var(--ok)" : "var(--warn)") + ';">' + (state.closedLedgers[state.ledgerId] ? "✓ 已正式關帳封存" : (canClose ? "可由主管關帳" : "禁止假關單（缺覆核或有例外）")) + '</div></div>';
  }

  function renderCaseList() {
    var list = ledgerCases();
    if (!list.some(function (c) { return c.id === state.selectedId; })) {
      state.selectedId = list[0].id;
    }
    var el = document.getElementById("caseList");
    el.innerHTML = list.map(function (c) {
      var cleared = isCaseCleared(c);
      var badge = cleared ? window.HNUI.badge("ok", "已勾稽") : window.HNUI.badge(c.status === "EXCEPTION" ? "bad" : "warn", c.status === "EXCEPTION" ? "例外待補" : "待確認");
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.title) + '</span>' + badge + '</div>' +
        '  <div class="case-item-sub">銀行流水：' + window.HNUI.fmtMoney(c.bankTx.amount) + '｜應對：' + window.HNUI.fmtMoney(c.invoiceTarget.expectedAmount) + '</div>' +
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
    var c = ledgerCases().find(function (x) { return x.id === state.selectedId; }) || ledgerCases()[0];
    var cleared = isCaseCleared(c);
    var list = ledgerCases();
    var unresolvedCount = list.filter(function (x) { return !isCaseCleared(x); }).length;

    if (state.role === "arm") {
      document.getElementById("detailPane").innerHTML =
        '<div class="card stack">' +
        '  <div class="space-between"><h2>企金 ARM 授權進度摘要視圖（遮罩原始帳冊）</h2>' + window.HNUI.badge("neutral", "唯讀授權摘要") + '</div>' +
        '  <p class="subtext">依報告 p.12 資料權限設計：正式記帳與完整帳冊保留於企業／事務所；企金 ARM 僅能查看經企業核准之月結完成率與授信前備妥度。</p>' +
        '  <div class="grid-3">' +
        '    <div class="card-muted"><strong>帳套名稱</strong><div>' + window.HNUI.esc(ledgers[state.ledgerId].name) + '</div></div>' +
        '    <div class="card-muted"><strong>月結例外完成率</strong><div>' + Math.round(((list.length - unresolvedCount) / list.length) * 100) + '% (' + (list.length - unresolvedCount) + '/' + list.length + ')</div></div>' +
        '    <div class="card-muted"><strong>正式關帳狀態</strong><div>' + (state.closedLedgers[state.ledgerId] ? "主管已封存" : "尚有 " + unresolvedCount + " 筆例外待核") + '</div></div>' +
        '  </div>' +
        '</div>';
      return;
    }

    var diff = Math.abs(Math.abs(c.bankTx.amount) - Math.abs(c.invoiceTarget.expectedAmount));

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.ledgerId + '</span> <strong style="font-size:18px;">' + c.id + ' · ' + window.HNUI.esc(c.title) + '</strong></div>' +
           (cleared ? window.HNUI.badge("ok", "已勾稽完成") : window.HNUI.badge("bad", "例外未解（不可關單）")) +
      '  </div>' +
      (c.crossLedgerTrap ? '<div class="banner-notice" style="margin:0;"><strong>零串帳防護啟動：</strong>系統偵測到另一帳套同日存在相同金額（25,000 元），已強制封鎖跨帳套讀取與配對。</div>' : '') +
      '  <div class="card-muted">' +
      '    <strong>前任聊天群組／交接紀錄（非結構化來源）：</strong>' +
      '    <p style="margin:6px 0 0;">' + window.HNUI.esc(c.chatNote) + '</p>' +
      '  </div>' +
      '  <div class="grid-2">' +
      '    <div class="card-muted"><strong>銀行匯出明細</strong><div class="mono" style="margin-top:4px;">' + c.bankTx.txId + ' · ' + c.bankTx.date + '</div><div style="font-size:18px;font-weight:700;">' + window.HNUI.fmtMoney(c.bankTx.amount) + '</div><div class="subtext">' + window.HNUI.esc(c.bankTx.memo) + '</div></div>' +
      '    <div class="card-muted"><strong>帳套應對單據</strong><div class="mono" style="margin-top:4px;">' + c.invoiceTarget.invId + ' · ' + window.HNUI.esc(c.invoiceTarget.counterparty) + '</div><div style="font-size:18px;font-weight:700;">' + window.HNUI.fmtMoney(c.invoiceTarget.expectedAmount) + '</div><div class="subtext">確定性差額：' + window.HNUI.fmtMoney(diff) + '</div></div>' +
      '  </div>' +
      '  <div class="card-muted" style="border-left:4px solid var(--accent);">' +
      '    <strong>AI 交易配對建議（僅供參考，金額與關單由規則及人工確認）：</strong>' +
      '    <p style="margin:4px 0 6px;">' + window.HNUI.esc(c.aiMatchSuggestion) + '</p>' +
      '    <div class="subtext"><strong>缺漏項目：</strong>' + window.HNUI.esc(cleared ? "已補齊並確認" : c.missingItem) + '</div>' +
      '  </div>' +
      '  <div class="row">' +
      '    <button class="btn btn-primary" id="resolveCaseBtn" ' + (cleared ? "disabled" : "") + '>' + (cleared ? "✓ 本筆例外已補齊確認" : "補齊佐證並標記本筆已勾稽") + '</button>' +
      '    <button class="btn btn-ok" id="closeLedgerBtn">' + (state.closedLedgers[state.ledgerId] ? "✓ 本月帳套已核准封存" : "嘗試執行「月底關帳封存」") + '</button>' +
      '    <button class="btn" id="testCrossBtn">測試跨帳套串帳防護</button>' +
      '  </div>' +
      '  <div id="closeFeedback"></div>' +
      '  <div><h3>交接與規則追蹤</h3>' + window.HNUI.renderTrace(c.trace) + '</div>' +
      '</div>';

    var resBtn = document.getElementById("resolveCaseBtn");
    if (resBtn && !cleared) {
      resBtn.addEventListener("click", function () {
        state.resolvedIds[c.id] = true;
        renderAll();
      });
    }

    document.getElementById("closeLedgerBtn").addEventListener("click", function () {
      var fb = document.getElementById("closeFeedback");
      if (unresolvedCount > 0) {
        fb.innerHTML = '<div class="card-muted" style="border-color:var(--bad);background:var(--bad-bg);color:var(--bad);"><strong>拒絕關單（零假關單規則）：</strong>目前尚有 ' + unresolvedCount + ' 筆例外未補齊，不得強制關閉 ' + state.ledgerId + '！</div>';
        return;
      }
      if (state.role !== "approver") {
        fb.innerHTML = '<div class="card-muted" style="border-color:var(--warn);background:var(--warn-bg);color:var(--warn);"><strong>權限不足：</strong>目前身分為「接手會計（Preparer）」，須切換為「企業／事務所主管（Approver）」始得執行關帳封存。</div>';
        return;
      }
      state.closedLedgers[state.ledgerId] = true;
      renderAll();
    });

    document.getElementById("testCrossBtn").addEventListener("click", function () {
      var fb = document.getElementById("closeFeedback");
      fb.innerHTML = '<div class="card-muted" style="border-color:var(--ok);background:var(--ok-bg);color:var(--ok);"><strong>隔離測試通過（零串帳）：</strong>嘗試將 LEDGER-B 憑證寫入 LEDGER-A 已被資料庫帳套隔離鍵（Partition Key: ' + state.ledgerId + '）直接拒絕。</div>';
    });
  }

  function renderAll() {
    renderKpis();
    renderCaseList();
    renderDetail();
  }

  document.getElementById("ledgerSelect").addEventListener("change", function (e) {
    state.ledgerId = e.target.value;
    renderAll();
  });
  document.getElementById("roleSelect").addEventListener("change", function (e) {
    state.role = e.target.value;
    renderAll();
  });
  document.getElementById("resolveAllBtn").addEventListener("click", function () {
    ledgerCases().forEach(function (c) { state.resolvedIds[c.id] = true; });
    renderAll();
  });

  renderAll();
})();
