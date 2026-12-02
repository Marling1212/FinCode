(function () {
  var cases = window.DB3_CASES;
  var state = { selectedId: cases[0].id, owners: {}, approved: {}, rolledBack: {} };

  function renderKpis() {
    var effectiveCount = cases.filter(function (c) { return c.status === "EFFECTIVE"; }).length;
    var blockedCount = cases.filter(function (c) { return c.status !== "EFFECTIVE"; }).length;
    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">法規變更測例</div><div class="kpi-value">' + cases.length + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">已生效綁定正確版</div><div class="kpi-value" style="color:var(--ok);">' + effectiveCount + ' / ' + effectiveCount + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">未生效／錯來源攔截</div><div class="kpi-value" style="color:var(--bad);">' + blockedCount + ' 筆（零錯版發布）</div></div>' +
      '<div class="kpi"><div class="kpi-label">核准人限制</div><div class="kpi-value" style="font-size:16px;">僅限人類主管（禁 AI 自動發版）</div></div>';
  }

  function renderList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var b = c.status === "EFFECTIVE" ? window.HNUI.badge("ok", c.ruleVersion) : window.HNUI.badge("bad", c.status === "QUARANTINED" ? "隔離錯來源" : "未生效阻擋");
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.title) + '</span>' + b + '</div>' +
        '  <div class="case-item-sub">' + window.HNUI.esc(c.docNo) + '｜生效日：' + c.effectiveDate + '</div>' +
        '</button>'
      );
    }).join("");
    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () { state.selectedId = btn.getAttribute("data-id"); renderAll(); });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var canPublish = c.status === "EFFECTIVE";
    var hasOwner = !!state.owners[c.id];
    var isApproved = !!state.approved[c.id];
    var isRolledBack = !!state.rolledBack[c.id];

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.id + '</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.title) + '</strong><p class="subtext">文號：' + window.HNUI.esc(c.docNo) + '｜發布日：' + c.announceDate + '｜生效日：<strong>' + c.effectiveDate + '</strong></p></div>' +
           (canPublish ? window.HNUI.badge("ok", "來源可信且已生效") : window.HNUI.badge("bad", c.status === "QUARANTINED" ? "外部未核來源隔離" : "未達生效日禁止發布")) +
      '  </div>' +
      '  <div class="card-muted"><strong>受影響作業與規則版號：</strong>' + window.HNUI.esc(c.affectedFlow) + '（<span class="mono">' + (isRolledBack ? "已回滾至前版" : c.ruleVersion) + '</span>）</div>' +
      '  <div class="card-muted" style="border-left:4px solid var(--accent);"><strong>AI 引用與測例候選（機器不能當規則批准人）：</strong><p style="margin:4px 0 0;">' + window.HNUI.esc(c.aiDiffSummary) + '</p></div>' +
      '  <div class="card-muted"><strong>回歸測例驗證：</strong><ul style="margin:6px 0 0 18px;">' + c.regressionCases.map(function (r) { return "<li>" + window.HNUI.esc(r) + "</li>"; }).join("") + '</ul></div>' +
      '  <div class="row">' +
      '    <button class="btn" id="claimOwnerBtn" ' + (!canPublish ? "disabled" : "") + '>' + (hasOwner ? "✓ 02 業務主管已認領流程範圍" : "02 業務主管認領受影響流程") + '</button>' +
      '    <button class="btn btn-primary" id="approveRuleBtn" ' + (!canPublish || !hasOwner ? "disabled" : "") + '>' + (isApproved ? "✓ 04 核准人已批准正式發布" : "04 核准人／內稽批准發布") + '</button>' +
      '    <button class="btn btn-bad" id="rollbackBtn" ' + (!isApproved ? "disabled" : "") + '>' + (isRolledBack ? "✓ 已回滾至上一版快照" : "緊急回滾上一版") + '</button>' +
      '  </div>' +
      '  <div><h3>版本變更稽核軌跡</h3>' + window.HNUI.renderTrace(c.trace) + '</div>' +
      '</div>';

    var claimBtn = document.getElementById("claimOwnerBtn");
    if (claimBtn && canPublish) claimBtn.addEventListener("click", function () { state.owners[c.id] = true; renderAll(); });
    var appBtn = document.getElementById("approveRuleBtn");
    if (appBtn && canPublish && hasOwner) appBtn.addEventListener("click", function () { state.approved[c.id] = true; state.rolledBack[c.id] = false; renderAll(); });
    var rbBtn = document.getElementById("rollbackBtn");
    if (rbBtn && isApproved) rbBtn.addEventListener("click", function () { state.rolledBack[c.id] = true; renderAll(); });
  }

  function renderAll() { renderKpis(); renderList(); renderDetail(); }
  renderAll();
})();
