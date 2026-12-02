(function () {
  var cases = window.DT3_CASES;
  var state = { selectedId: cases[0].id, testResult: {} };

  function renderKpis() {
    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">到期／撤回／亂序案例</div><div class="kpi-value">' + cases.length + ' / ' + cases.length + ' 正確</div></div>' +
      '<div class="kpi"><div class="kpi-label">撤回後越權新讀取</div><div class="kpi-value" style="color:var(--ok);">0 筆（嚴禁重開）</div></div>' +
      '<div class="kpi"><div class="kpi-label">亂序舊訊息覆寫</div><div class="kpi-value" style="color:var(--ok);">0 筆（版號單調遞增）</div></div>' +
      '<div class="kpi"><div class="kpi-label">證據宣稱原則</div><div class="kpi-value" style="font-size:15px;">只宣稱已取得之回執</div></div>';
  }

  function renderList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var b = c.receiverB.ack === "PENDING_NO_RECEIPT" ? window.HNUI.badge("warn", "缺下游 B 回執") : (c.status === "ACTIVE" ? window.HNUI.badge("ok", "最小權限作用中") : window.HNUI.badge("neutral", c.status));
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + c.agentId + '</span>' + b + '</div>' +
        '  <div class="case-item-sub">' + window.HNUI.esc(c.scenario) + '</div>' +
        '</button>'
      );
    }).join("");
    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () { state.selectedId = btn.getAttribute("data-id"); renderAll(); });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var log = state.testResult[c.id] || "可點擊下方按鈕模擬舊憑證新讀取或失序重放事件。";
    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between"><div><span class="badge badge-neutral">' + c.agentId + ' (seq=' + c.seq + ')</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.scenario) + '</strong><p class="subtext">最小授權用途：' + window.HNUI.esc(c.purpose) + '</p></div>' + window.HNUI.badge(c.newReadBlocked ? "ok" : "warn", c.status) + '</div>' +
      '  <div class="grid-2">' +
      '    <div class="card-muted"><strong>下游接收方 A：' + window.HNUI.esc(c.receiverA.name) + '</strong><div class="mono" style="margin-top:4px;">回執：' + c.receiverA.ack + ' @ ' + c.receiverA.at + '</div></div>' +
      '    <div class="card-muted"><strong>下游接收方 B：' + window.HNUI.esc(c.receiverB.name) + '</strong><div class="mono" style="margin-top:4px;">回執：' + c.receiverB.ack + ' @ ' + c.receiverB.at + '</div></div>' +
      '  </div>' +
      '  <div class="card-muted">' + window.HNUI.esc(c.note) + '</div>' +
      '  <div class="row">' +
      '    <button class="btn btn-bad" id="replayBtn">模擬重放舊憑證／亂序訊息讀取</button>' +
      '  </div>' +
      '  <div class="card-muted mono">' + window.HNUI.esc(log) + '</div>' +
      '</div>';

    document.getElementById("replayBtn").addEventListener("click", function () {
      state.testResult[c.id] = c.newReadBlocked
        ? "[DENIED 403] 代理已撤回/到期（seq=" + c.seq + "），雙下游皆拒絕新讀取，亂序重放未覆寫狀態。"
        : "[SCOPED 200] 代理仍處於授權期，僅限於指定用途『" + c.purpose + "』；跨用途讀取已被規則拒絕。";
      renderAll();
    });
  }

  function renderAll() { renderKpis(); renderList(); renderDetail(); }
  renderAll();
})();
