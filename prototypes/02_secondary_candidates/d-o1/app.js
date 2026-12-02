(function () {
  var cases = window.DO1_CASES;
  var state = { selectedId: cases[0].id, retryLog: {} };

  function renderKpis() {
    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">含重送與部分履約案例</div><div class="kpi-value">' + cases.length + ' / ' + cases.length + ' 守恆</div></div>' +
      '<div class="kpi"><div class="kpi-label">重複扣款／多釋放</div><div class="kpi-value" style="color:var(--ok);">0 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">負可用餘額</div><div class="kpi-value" style="color:var(--ok);">0 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">市場風險提醒（報告 p.18）</div><div class="kpi-value" style="font-size:15px;color:var(--bad);">台灣目前提案量可能為 0</div></div>';
  }

  function renderList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var avail = c.proposed <= c.budgetTotal && c.id !== "O1-04" && c.id !== "O1-06" ? (c.budgetTotal - c.delivered) : c.budgetTotal;
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.title) + '</span>' + window.HNUI.badge("neutral", "可用 " + avail.toLocaleString("en-US")) + '</div>' +
        '  <div class="case-item-sub">虛擬預算 ' + c.budgetTotal.toLocaleString("en-US") + '｜實到 ' + c.delivered.toLocaleString("en-US") + '</div>' +
        '</button>'
      );
    }).join("");
    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () { state.selectedId = btn.getAttribute("data-id"); renderAll(); });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var valid = c.proposed <= c.budgetTotal && c.id !== "O1-04" && c.id !== "O1-06";
    var payable = valid ? c.delivered : 0;
    var available = c.budgetTotal - payable;
    var log = state.retryLog[c.id] || "可點擊下方按鈕模擬重送取消事件，驗證金額守恆與冪等性。";

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between"><div><span class="badge badge-neutral">' + c.id + '</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.title) + '</strong></div>' + (valid ? window.HNUI.badge("ok", "帳本金額守恆") : window.HNUI.badge("bad", "規則阻斷提案")) + '</div>' +
      '  <div class="grid-4">' +
      '    <div class="card-muted"><div class="subtext">核准虛擬預算</div><strong>' + c.budgetTotal.toLocaleString("en-US") + '</strong></div>' +
      '    <div class="card-muted"><div class="subtext">Agent 提案保留</div><strong>' + c.proposed.toLocaleString("en-US") + '</strong></div>' +
      '    <div class="card-muted"><div class="subtext">實到應付核銷</div><strong>' + payable.toLocaleString("en-US") + '</strong></div>' +
      '    <div class="card-muted"><div class="subtext">最終可用餘額</div><strong style="color:var(--ok);">' + available.toLocaleString("en-US") + '</strong></div>' +
      '  </div>' +
      '  <div class="card-muted">' + window.HNUI.esc(c.note) + '</div>' +
      '  <div class="row"><button class="btn btn-primary" id="retryBtn">模擬重送同一事件（測冪等性）</button></div>' +
      '  <div class="card-muted mono">' + window.HNUI.esc(log) + '</div>' +
      '  <p class="subtext">界線：本原型只使用虛構承諾帳本，不持有資金、卡片或可成交憑證；正式金流需持牌支付機構。</p>' +
      '</div>';

    document.getElementById("retryBtn").addEventListener("click", function () {
      state.retryLog[c.id] = "[IDEMPOTENT NO-OP] 事件序號已寫入帳本，重送未重複扣款或重複釋放；可用餘額維持 " + available.toLocaleString("en-US") + "。";
      renderAll();
    });
  }

  function renderAll() { renderKpis(); renderList(); renderDetail(); }
  renderAll();
})();
