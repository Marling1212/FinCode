/**
 * 9-Widget Library Renderer for First Pay V1.0 (F02, F04, F05, F07)
 * Renders widgets dynamically from dashboard.mode_configs[active_mode].widgets
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmtMoney(val, currency = "TWD") {
  const num = Number(val || 0);
  const prefix = currency === "TWD" ? "NT$ " : `${currency} `;
  return `${prefix}${num.toLocaleString("zh-TW")}`;
}

function fmtMonthDay(iso) {
  const m = String(iso || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : "";
}

/** Title of the forecast card, e.g. "12 月財務預報", "本週財務預報", "日本旅行預報". */
export function forecastCardTitle(forecast) {
  switch (forecast.period_type) {
    case "weekly":
      return "本週財務預報";
    case "payday":
      return "本期財務預報";
    case "travel": {
      const dest = String(forecast.destination || "").replace(/(旅行|旅遊)$/, "");
      return `${dest}旅行預報`;
    }
    default: {
      const m = String(forecast.period_start || "").match(/^\d{4}-(\d{2})/);
      return m ? `${Number(m[1])} 月財務預報` : "本月財務預報";
    }
  }
}

/** Subtitle of the forecast card, e.g. "12/4 – 12/31・剩 28 天". */
export function forecastCardSubtitle(forecast) {
  const range = `${fmtMonthDay(forecast.period_start)} – ${fmtMonthDay(forecast.period_end)}`;
  return `${range}・剩 ${forecast.remaining_days ?? 0} 天`;
}

/** Labelled rows of the forecast card. `kind`: "plus" | "minus" | "total" | "avg". */
export function forecastCardRows(forecast) {
  const f = forecast.formula || {};
  const cur = forecast.currency || "TWD";
  const isTravel = forecast.period_type === "travel";
  const P = forecast.period_label || "本月";
  const B = Number(f.B_free_budget || 0);
  const days = Number(forecast.remaining_days || 0);
  const avg = forecast.avg_daily_spendable ?? (B > 0 && days > 0 ? Math.round(B / days) : 0);
  const money = (v) => fmtMoney(v, cur);

  const rows = isTravel
    ? [
        { label: "旅行總預算", text: money(f.A_available_balance), kind: "plus" },
        { label: "已花旅費", text: `−${money(f.E_unpaid_essentials)}`, kind: "minus" },
        { label: "旅費目前剩餘", text: money(B), kind: "total" },
      ]
    : [
        { label: "目前帳上可用", text: money(f.A_available_balance), kind: "plus" },
        { label: `${P}預計入帳`, text: `+${money(f.I_confirmed_income)}`, kind: "plus" },
        { label: `${P}必要支出`, text: `−${money(f.E_unpaid_essentials)}`, kind: "minus" },
        { label: `${P}存進目標`, text: `−${money(f.G_goal_reserve)}`, kind: "minus" },
        { label: `${P}目前剩餘`, text: money(B), kind: "total" },
      ];
  const todayRemaining = Number(forecast.today_remaining_budget ?? 0);
  rows.push({
    label: "平均每天可花",
    text: money(avg),
    kind: "avg",
    note: todayRemaining >= 0 ? `今天還能花 ${money(todayRemaining)}` : `今天已超出 ${money(Math.abs(todayRemaining))}`,
  });
  return rows;
}

function weatherIconSvg(weather) {
  if (weather === "sunny") {
    return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="9" fill="#f2c96d"/><g stroke="#f2c96d" stroke-width="2.2" stroke-linecap="round"><line x1="20" y1="3" x2="20" y2="7"/><line x1="20" y1="33" x2="20" y2="37"/><line x1="3" y1="20" x2="7" y2="20"/><line x1="33" y1="20" x2="37" y2="20"/><line x1="8" y1="8" x2="11" y2="11"/><line x1="29" y1="29" x2="32" y2="32"/><line x1="32" y1="8" x2="29" y2="11"/><line x1="11" y1="29" x2="8" y2="32"/></g></svg>`;
  }
  if (weather === "rainy") {
    return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><path d="M10 24h20a6 6 0 0 0 1-11.9A8 8 0 0 0 15 10a7 7 0 0 0-5 14z" fill="#7c98b3"/><g stroke="#6b9bd2" stroke-width="2.4" stroke-linecap="round"><line x1="14" y1="28" x2="12" y2="34"/><line x1="21" y1="28" x2="19" y2="34"/><line x1="28" y1="28" x2="26" y2="34"/></g></svg>`;
  }
  return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="25" cy="14" r="6" fill="#f2c96d"/><path d="M10 26h19a5.5 5.5 0 0 0 .8-10.9A7.5 7.5 0 0 0 15 13a6.5 6.5 0 0 0-5 13z" fill="#9bb1c2"/></svg>`;
}

const DONUT_COLORS = ["#F47C7C", "#F7B277", "#6EC6CA", "#B39DDB"];

function renderForecastAreaChartSvg(forecast) {
  const f = forecast.formula || {};
  const avail = Number(f.A_available_balance ?? 12000);
  const income = Number(f.I_confirmed_income ?? 0);
  const ess = Number(f.E_unpaid_essentials ?? 0);
  const free = Number(f.B_free_budget ?? Math.max(0, avail + income - ess));
  const todaySpent = Number(forecast.today_spent ?? 0);

  // Build 7 smooth trend points linked to current forecast values
  const mid1 = Math.max(0, avail - todaySpent * 1.4);
  const mid2 = Math.max(0, avail * 0.88 + income * 0.25);
  const mid3 = Math.max(0, avail * 0.78 + income * 0.55 - ess * 0.35);
  const mid4 = Math.max(0, avail * 0.72 + income * 0.85 - ess * 0.65);
  const mid5 = Math.max(0, (mid4 + free) * 0.52);
  const pts = [avail, mid1, mid2, mid3, mid4, mid5, Math.max(0, free)];

  const maxV = Math.max(1, ...pts) * 1.12;
  const minV = Math.min(0, ...pts);
  const span = Math.max(1, maxV - minV);
  const W = 320;
  const H = 92;
  const padX = 8;
  const padY = 10;

  const coords = pts.map((v, idx) => {
    const x = padX + (idx / (pts.length - 1)) * (W - padX * 2);
    const y = H - padY - ((v - minV) / span) * (H - padY * 2);
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });

  // Smooth cubic bezier path
  let lineD = `M ${coords[0][0]} ${coords[0][1]}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const [x0, y0] = coords[i];
    const [x1, y1] = coords[i + 1];
    const cx = Number(((x0 + x1) / 2).toFixed(1));
    lineD += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  const areaD = `${lineD} L ${coords[coords.length - 1][0]} ${H} L ${coords[0][0]} ${H} Z`;
  const last = coords[coords.length - 1];

  return `
    <div class="fp-area-chart-wrap" aria-label="預算趨勢漸層曲線圖">
      <svg class="fp-area-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="fpAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#A8182E" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#FDE9E7" stop-opacity="0.06" />
          </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#fpAreaGrad)" />
        <path d="${lineD}" fill="none" stroke="#A8182E" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="${coords[0][0]}" cy="${coords[0][1]}" r="3.4" fill="#ffffff" stroke="#A8182E" stroke-width="2" />
        <circle cx="${last[0]}" cy="${last[1]}" r="4" fill="#A8182E" stroke="#ffffff" stroke-width="1.8" />
      </svg>
      <div class="fp-area-chart-labels">
        <span>目前 ${fmtMoney(avail, forecast.currency)}</span>
        <span>預估結餘 ${fmtMoney(free, forecast.currency)}</span>
      </div>
    </div>
  `;
}

function renderCategoryDonutSvg(categories, totals) {
  const items = categories.slice(0, 4).map((cat, idx) => ({
    cat,
    val: Math.max(0, Number(totals[cat] || 0)),
    color: DONUT_COLORS[idx % DONUT_COLORS.length],
  }));
  const total = items.reduce((s, it) => s + it.val, 0);
  const r = 36;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const segments = total > 0
    ? items
        .map((it) => {
          const len = (it.val / total) * circ;
          const seg = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${it.color}" stroke-width="13" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt" />`;
          offset += len;
          return seg;
        })
        .join("")
    : `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#F4DCD7" stroke-width="13" />`;

  return {
    items,
    total,
    svg: `
      <div class="fp-donut-wrap">
        <svg class="fp-donut-svg" viewBox="0 0 100 100" aria-label="食衣住行消費甜甜圈圖">
          <g transform="rotate(-90 50 50)">
            ${segments}
          </g>
        </svg>
        <div class="fp-donut-center">
          <span class="fp-donut-kicker">總花費</span>
          <strong>${fmtMoney(total)}</strong>
        </div>
      </div>
    `,
  };
}

function renderCornerPeekShark(message) {
  return `
    <div class="fp-corner-peek" aria-hidden="true">
      <div class="fp-corner-peek-bubble">${escapeHtml(message)}</div>
      <img class="fp-corner-peek-avatar" src="mascot.png?v=20261204r" alt="小紅鯊" />
    </div>
  `;
}

export function renderWidget(widgetId, snapshot, actions) {
  const forecast = snapshot.forecast || {};
  const profile = snapshot.profile || {};
  const categories =
    (snapshot.dashboard?.mode_configs?.[snapshot.active_mode]?.categories) ||
    profile.category_preferences || ["食", "衣", "住", "行"];

  switch (widgetId) {
    case "daily_budget": {
      const currency = forecast.currency || "TWD";
      const todaySpent = forecast.today_spent ?? 0;
      const dailyLimit = forecast.daily_available_budget ?? 0;
      const spentPct = dailyLimit > 0 ? Math.round((todaySpent / dailyLimit) * 100) : 0;
      const recentTx = (snapshot.transactions || []).slice(0, 4);
      const noteCounts = {};
      for (const t of snapshot.transactions || []) {
        const n = String(t.note || "").trim();
        if (t.type === "expense" && t.mode !== "travel" && n && n !== "快速記帳" && n.length <= 8) noteCounts[n] = (noteCounts[n] || 0) + 1;
      }
      const frequentNotes = [
        ...new Set([...Object.keys(noteCounts).sort((a, b) => noteCounts[b] - noteCounts[a]), "午餐", "飲料", "捷運"]),
      ].slice(0, 5);
      const selectedCat = actions.getSelectedCategory(categories[0]);
      const popoutQuote =
        dailyLimit > 0 && todaySpent > dailyLimit
          ? "今天花費超過額度囉，我們一起調整節奏！"
          : "這週節奏很棒，點我可以換句話說喔 ✨";
      return `
        <section class="card card-wide fp-popout-card" data-widget="daily_budget">
          <div class="fp-popout-shark-wrap">
            <button type="button" class="fp-popout-shark-btn" id="fpPopoutSharkBtn" title="點我互動一下！">
              <img src="mascot.png?v=20261204r" alt="Future Pal 小紅鯊" />
            </button>
            <div class="fp-popout-quote" id="fpPopoutQuote">${escapeHtml(popoutQuote)}</div>
          </div>
          <div class="card-header">
            <span class="card-title">極簡記帳 · 今日花費</span>
          </div>
          <div class="big-number" style="color:${dailyLimit > 0 && todaySpent > dailyLimit ? "var(--danger)" : "var(--text)"}">
            ${fmtMoney(todaySpent, currency)}
          </div>
          <div style="margin:6px 0 4px;">
            <div class="row-between" style="font-size:0.8rem;margin-bottom:5px;">
              <span class="muted">今日花費 ／ 每日額度</span>
              <strong>${fmtMoney(todaySpent, currency)} / ${fmtMoney(dailyLimit, currency)}（${spentPct}%）</strong>
            </div>
            <div class="progress-track" style="height:10px;">
              <div class="progress-fill" style="width:${Math.min(100, spentPct)}%;background:${dailyLimit > 0 && todaySpent > dailyLimit ? "var(--danger)" : "var(--primary)"};"></div>
            </div>
          </div>
          <form id="quickExpenseForm" class="stack" style="margin-top:12px;">
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="quickAmountInput" type="text" inputmode="decimal" autocomplete="off" placeholder="剛剛花了多少？（例如 120 或 120+85）" required style="flex:1;" />
              <button type="submit" class="btn btn-primary" style="white-space:nowrap;">記下來</button>
            </div>
            <div class="chip-row" id="quickCatChips">
              ${categories
                .map(
                  (c) =>
                    `<button type="button" class="chip ${c === selectedCat ? "selected" : ""}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
                )
                .join("")}
            </div>
            <div class="chip-row" id="quickNoteChips">
              ${frequentNotes.map((n) => `<button type="button" class="chip" data-note="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join("")}
            </div>
          </form>
          ${
            recentTx.length
              ? `<div class="tx-list">
                  ${recentTx
                    .map(
                      (t) => `
                    <div class="tx-item">
                      <span><strong>${escapeHtml(t.category)}</strong> <span class="muted">${escapeHtml(t.note || "")}</span></span>
                      <span>
                        <span style="margin-right:8px;">${t.type === "income" ? "+" : "-"}${fmtMoney(t.amount, t.mode === "travel" ? (snapshot.budgets?.travel?.currency || "JPY") : "TWD")}</span>
                        <button class="btn btn-ghost btn-sm" data-delete-tx="${escapeHtml(t.id)}" title="刪除紀錄">×</button>
                      </span>
                    </div>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </section>
      `;
    }

    case "cashflow_forecast": {
      const weather = forecast.weather || "sunny";
      const midGap = forecast.cashflow_check?.has_mid_period_gap;
      return `
        <section class="card" data-widget="cashflow_forecast">
          <div class="card-header">
            <span class="card-title">${escapeHtml(forecastCardTitle(forecast))}</span>
            <span class="card-sub">${escapeHtml(forecastCardSubtitle(forecast))}</span>
          </div>
          <div class="weather-banner ${weather}">
            ${weatherIconSvg(weather)}
            <div>
              <strong>${escapeHtml(forecast.weather_label || "晴天｜資金寬裕")}</strong>
              <div class="muted">${escapeHtml(forecast.weather_summary || "")}</div>
            </div>
          </div>
          ${renderForecastAreaChartSvg(forecast)}
          <div class="stack" style="margin-top:12px;font-size:0.82rem;">
            ${forecastCardRows(forecast)
              .map((row) => {
                const divider =
                  row.kind === "total"
                    ? ' style="border-top:1px solid var(--border);padding-top:6px;font-weight:700;"'
                    : row.kind === "avg"
                      ? ' style="font-weight:700;"'
                      : "";
                const note = row.note ? `<span class="muted" style="display:block;font-weight:400;text-align:right;">${escapeHtml(row.note)}</span>` : "";
                return `<div class="row-between"${divider} data-forecast-row="${row.kind}"><span class="${row.kind === "plus" || row.kind === "minus" ? "muted" : ""}">${escapeHtml(row.label)}</span><span>${escapeHtml(row.text)}${note}</span></div>`;
              })
              .join("")}
            ${
              midGap
                ? `<div class="muted" style="color:var(--rain);">⚠️ 逐日檢查發現 ${escapeHtml(forecast.cashflow_check.first_shortfall_date)} 可能出現資金缺口</div>`
                : ""
            }
          </div>
        </section>
      `;
    }

    case "expense_categories": {
      const totals = forecast.category_totals || {};
      const maxVal = Math.max(1, ...Object.values(totals));
      const donut = renderCategoryDonutSvg(categories, totals);
      const todaySpent = Number(forecast.today_spent ?? 0);
      const dailyLimit = Number(forecast.daily_available_budget ?? 0);
      const isTight = forecast.weather === "rainy" || (dailyLimit > 0 && todaySpent >= dailyLimit * 0.85);
      const catHint = isTight
        ? "這週餐飲稍微多了一點，我幫你留意著！"
        : "這週節奏很棒，繼續保持！";
      return `
        <section class="card fp-card-with-peek" data-widget="expense_categories">
          <div class="card-header">
            <span class="card-title">消費分類</span>
            <button class="btn btn-ghost btn-sm" id="btnAddCategory">+ 自訂分類</button>
          </div>
          <div class="fp-donut-layout">
            ${donut.svg}
            <div class="stack fp-donut-bars">
              ${categories
                .map((cat, idx) => {
                  const spent = totals[cat] || 0;
                  const pct = Math.min(100, Math.round((spent / maxVal) * 100));
                  const barColor = DONUT_COLORS[idx % DONUT_COLORS.length];
                  return `
                    <div>
                      <div class="row-between" style="font-size:0.84rem;margin-bottom:4px;">
                        <span style="display:inline-flex;align-items:center;gap:6px;">
                          <span class="fp-cat-dot" style="background:${barColor};"></span>
                          ${escapeHtml(cat)}
                        </span>
                        <span>${fmtMoney(spent)}</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
          ${renderCornerPeekShark(catHint)}
        </section>
      `;
    }

    case "income_schedule": {
      return `
        <section class="card" data-widget="income_schedule">
          <div class="card-header">
            <span class="card-title">入帳排程</span>
            <button class="btn btn-ghost btn-sm" id="btnAddIncome">+ 新增收入</button>
          </div>
          <div class="big-number" style="font-size:1.5rem;">${fmtMoney(profile.expected_income || 0)}</div>
          <div class="muted">下次預計入帳日：<strong>${escapeHtml(profile.next_income_date || "尚未設定")}</strong></div>
          <div class="muted" style="margin-top:6px;">預算週期：${profile.budget_period === "weekly" ? "每週" : profile.budget_period === "payday" ? "發薪日週期" : "每月"}</div>
        </section>
      `;
    }

    case "goal_progress": {
      const goals = snapshot.goals || [];
      const expandedSet = actions.getExpandedGoals ? actions.getExpandedGoals() : new Set();
      const maxPct = goals.reduce((m, g) => Math.max(m, Number(g.progress_pct || 0)), 0);
      const goalHint =
        goals.length === 0
          ? "設定第一個小目標，我陪你一起存！"
          : maxPct >= 60
          ? "離目標越來越近了，繼續衝刺！"
          : "這週節奏很棒，繼續保持！";
      return `
        <section class="card fp-card-with-peek" data-widget="goal_progress">
          <div class="card-header">
            <span class="card-title">目前進度</span>
            <button class="btn btn-ghost btn-sm" id="btnAddGoal">+ 新增目標</button>
          </div>
          ${
            goals.length === 0
              ? `<div class="muted">尚未建立生活目標，可以直接點「+ 新增目標」或在右側對話框對吉祥物說！</div>`
              : `<div class="stack">
                  ${goals
                    .map((g) => {
                      const reached = g.current_amount >= g.target_amount || g.progress_pct >= 100;
                      const overAmt = Math.max(0, Math.round(g.current_amount - g.target_amount));
                      const isExpanded = expandedSet.has(g.id);
                      return `
                    <div class="goal-item-card">
                      <div class="row-between">
                        <strong>${escapeHtml(g.goal_name)}</strong>
                        <span style="display:flex;align-items:center;gap:6px;">
                          <span class="badge ${reached ? "badge-green" : "badge-neutral"}">${g.progress_pct}%</span>
                          <details class="goal-more-menu">
                            <summary class="btn btn-ghost btn-sm" aria-label="更多操作">⋯</summary>
                            <div class="goal-more-panel">
                              <button type="button" class="menu-item" data-delete-goal="${escapeHtml(g.id)}">刪除目標</button>
                            </div>
                          </details>
                        </span>
                      </div>
                      <div class="progress-track" style="margin:8px 0;">
                        <div class="progress-fill" style="width:${Math.min(100, g.progress_pct)}%;background:#157a52;"></div>
                      </div>
                      ${
                        reached
                          ? `<div style="font-size:0.9rem;font-weight:700;color:#157a52;margin-bottom:8px;">
                               已達成${overAmt > 0 ? `，超出 ${fmtMoney(overAmt)}` : ""}
                             </div>
                             <div style="display:flex;gap:8px;flex-wrap:wrap;">
                               <button type="button" class="btn btn-sm" data-transfer-piggy="${escapeHtml(g.id)}">轉入金庫</button>
                               <button type="button" class="btn btn-sm" data-archive-goal="${escapeHtml(g.id)}">封存目標</button>
                             </div>`
                          : `<div class="stack" style="gap:4px;font-size:0.82rem;">
                               <div class="row-between">
                                 <span class="muted">已存 / 目標</span>
                                 <strong style="font-variant-numeric:tabular-nums;">${fmtMoney(g.current_amount)} / ${fmtMoney(g.target_amount)}</strong>
                               </div>
                               <div class="row-between">
                                 <span class="muted">距離目標缺口</span>
                                 <span class="muted" style="font-variant-numeric:tabular-nums;">${fmtMoney(g.remaining_gap)}（約 ${fmtMoney(g.monthly_required)}/月）</span>
                               </div>
                             </div>
                             <div style="margin-top:8px;">
                               <button type="button" class="btn btn-sm" data-toggle-goal="${escapeHtml(g.id)}">${isExpanded ? "收起操作" : "＋／− 存入或取出"}</button>
                             </div>
                             ${
                               isExpanded
                                 ? `<div style="margin-top:8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                                      <input type="number" min="1" step="100" value="1000" placeholder="輸入金額" data-deposit-input="${escapeHtml(g.id)}" style="width:110px;padding:4px 8px;" />
                                      <button type="button" class="btn btn-sm" data-deposit-goal="${escapeHtml(g.id)}">存入</button>
                                      <button type="button" class="btn btn-sm" data-withdraw-goal="${escapeHtml(g.id)}">取出</button>
                                    </div>`
                                 : ""
                             }`
                      }
                    </div>`;
                    })
                    .join("")}
                </div>`
          }
          ${renderCornerPeekShark(goalHint)}
        </section>
      `;
    }

    case "travel_budget": {
      const travel = snapshot.budgets?.travel || {};
      const curr = travel.currency || "JPY";
      const TWD_RATES = { JPY: 0.21, USD: 32.2, KRW: 0.0235, EUR: 34.8, THB: 0.92, TWD: 1 };
      const rate = TWD_RATES[curr] ?? 1;
      const total = travel.budget_amount || 0;
      const spent = forecast.travel_spent || 0;
      const rem = total - spent;
      const remTwd = Math.round(rem * rate);
      const dailyForeign = forecast.daily_available_budget || 0;
      const dailyTwd = Math.round(dailyForeign * rate);
      return `
        <section class="card" data-widget="travel_budget">
          <div class="card-header">
            <span class="card-title">旅行預算 · ${escapeHtml(travel.destination || "旅行")}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <select id="travelCurrencySelect" aria-label="選擇旅費幣別" style="width:auto;padding:4px 8px;font-size:0.8rem;">
                ${[
                  ["JPY", "JPY 日圓"],
                  ["USD", "USD 美元"],
                  ["KRW", "KRW 韓元"],
                  ["EUR", "EUR 歐元"],
                  ["THB", "THB 泰銖"],
                  ["TWD", "TWD 台幣"],
                ]
                  .map(([code, label]) => `<option value="${code}" ${curr === code ? "selected" : ""}>${label}</option>`)
                  .join("")}
              </select>
              <button class="btn btn-ghost btn-sm" id="btnEditTravel">設定旅費</button>
            </div>
          </div>
          <div class="big-number" style="font-size:1.65rem;">${fmtMoney(rem, curr)}</div>
          ${curr !== "TWD" ? `<div style="font-size:0.85rem;font-weight:700;color:var(--primary);margin-bottom:4px;">約合新台幣 NT$ ${remTwd.toLocaleString("zh-TW")}（匯率 ${rate}）</div>` : ""}
          <div class="muted">
            剩餘 ${forecast.remaining_days ?? 0} 天 ｜ 每日旅費額度 <strong>${fmtMoney(dailyForeign, curr)}</strong>${curr !== "TWD" ? `（約 NT$ ${dailyTwd.toLocaleString("zh-TW")}）` : ""}
          </div>
          <div class="muted" style="margin-top:6px;">
            期間：${escapeHtml(travel.start_date)} ～ ${escapeHtml(travel.end_date)} ｜ 已花 ${fmtMoney(spent, curr)} / ${fmtMoney(total, curr)}
          </div>
        </section>
      `;
    }

    case "piggy_bank": {
      const piggy = snapshot.budgets?.piggy_bank_balance || 0;
      return `
        <section class="card" data-widget="piggy_bank">
          <div class="card-header">
            <span class="card-title">虛擬預算金庫</span>
            <span class="card-sub" style="display:inline-flex;align-items:center;gap:4px;">
              僅為預算管理紀錄
              <span class="info-tip-icon" title="把沒花完的預算撥入虛擬金庫累積成就感，不會自動轉移銀行真實資金">ⓘ</span>
            </span>
          </div>
          <div class="big-number" style="font-size:1.6rem;margin-bottom:10px;">${fmtMoney(piggy)}</div>
          <button class="btn btn-sm" id="btnAllocatePiggy">撥入今日剩餘 NT$ 200 到金庫</button>
        </section>
      `;
    }

    case "daily_summary": {
      const daily = snapshot.reviews?.daily || {};
      return `
        <section class="card" data-widget="daily_summary">
          <div class="card-header">
            <span class="card-title">今日收支總結</span>
            <span class="card-sub">${escapeHtml(snapshot.reviews?.date || "")}</span>
          </div>
          <div class="stack" style="font-size:0.86rem;">
            <div class="row-between"><span class="muted">今日支出</span><span>${fmtMoney(daily.total_expense || 0)}</span></div>
            <div class="row-between"><span class="muted">今日收入</span><span>${fmtMoney(daily.total_income || 0)}</span></div>
            <div class="row-between"><span class="muted">記帳筆數</span><span>${daily.count || 0} 筆</span></div>
          </div>
        </section>
      `;
    }

    case "agent_insight": {
      const tips = forecast.proactive_tips || [];
      const activeTrial = snapshot.dashboard?.active_trial;
      const hasPrev = Boolean(snapshot.dashboard?.previous_mode_configs?.[snapshot.active_mode]);
      return `
        <section class="card" data-widget="agent_insight">
          <div class="card-header">
            <div class="mascot-header">
              <span class="fp-mascot-avatar" aria-hidden="true" style="width:32px;height:32px;background:#fff4f4;border-color:#f5a3a7;">
                <img src="mascot.png?v=20261204q" alt="小紅鯊" style="width:26px;height:26px;object-fit:contain;" />
              </span>
              <span class="card-title">吉祥物主動回饋</span>
            </div>
            ${hasPrev ? `<button class="btn btn-sm" id="btnRollbackDashboard">↺ 復原上一版配置</button>` : ""}
          </div>
          ${
            activeTrial && activeTrial.mode === snapshot.active_mode
              ? `<div class="muted" style="margin-bottom:8px;color:var(--primary);font-weight:600;">試用中（${activeTrial.trial_days} 天）：${escapeHtml(activeTrial.reason)}</div>`
              : ""
          }
          <div class="stack">
            ${tips
              .slice(0, 3)
              .map(
                (t) =>
                  `<div style="background:var(--surface-elevated);padding:9px 11px;border-radius:10px;font-size:0.85rem;">${escapeHtml(t.message)}</div>`
              )
              .join("")}
          </div>
        </section>
      `;
    }

    case "portfolio_summary": {
      const pf = snapshot.portfolio_summary || {};
      const totals = pf.totals_by_currency || {};
      const entries = Object.entries(totals);
      return `
        <section class="card card-wide" data-widget="portfolio_summary">
          <div class="card-header">
            <span class="card-title">我的投資組合總覽</span>
            <span class="badge">模擬行情 · Demo Data（分幣別計算）</span>
          </div>
          ${
            entries.length === 0
              ? `<div class="muted">目前尚未新增持有標的，可於下方新增台股或美股持倉。</div>`
              : `<div class="widget-grid">
                  ${entries
                    .map(([cur, val]) => {
                      const pnlSign = val.unrealized_pnl >= 0 ? "+" : "";
                      const pnlColor = val.unrealized_pnl >= 0 ? "var(--primary)" : "var(--danger)";
                      return `
                        <div style="background:var(--surface-elevated);padding:12px;border-radius:12px;">
                          <div class="muted">${escapeHtml(cur)} 持倉總值</div>
                          <div class="big-number" style="font-size:1.6rem;margin:4px 0;">${fmtMoney(val.market_value, cur)}</div>
                          <div style="font-size:0.84rem;color:${pnlColor};font-weight:600;">
                            未實現損益 ${pnlSign}${fmtMoney(val.unrealized_pnl, cur)}（${pnlSign}${val.pnl_pct}%）
                          </div>
                        </div>`;
                    })
                    .join("")}
                </div>`
          }
          <div class="muted" style="margin-top:8px;">${escapeHtml(pf.disclaimer || "僅供資訊參考，非即時行情或個別投資推薦。")}</div>
        </section>
      `;
    }

    case "holdings_list": {
      const holdings = snapshot.portfolio_summary?.holdings || [];
      return `
        <section class="card" data-widget="holdings_list">
          <div class="card-header">
            <span class="card-title">持有標的（台股 / 美股）</span>
            <button class="btn btn-ghost btn-sm" id="btnAddHolding">+ 新增持倉</button>
          </div>
          <div class="stack">
            ${
              holdings.length === 0
                ? `<div class="muted">尚無持倉</div>`
                : holdings
                    .map((h) => {
                      const sign = h.unrealized_pnl >= 0 ? "+" : "";
                      return `
                        <div class="tx-item">
                          <div>
                            <strong>${escapeHtml(h.symbol)} ${escapeHtml(h.company_name)}</strong>
                            <div class="muted">${h.quantity} 股 · 均價 ${fmtMoney(h.average_cost, h.currency)} · 現價 ${fmtMoney(h.latest_price, h.currency)}</div>
                          </div>
                          <div style="text-align:right;">
                            <div style="font-weight:600;color:${h.unrealized_pnl >= 0 ? "var(--primary)" : "var(--danger)"};">
                              ${sign}${h.unrealized_pnl_pct}%
                            </div>
                            <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px;">
                              <button class="btn btn-sm" data-chart-symbol="${escapeHtml(h.symbol)}">走勢</button>
                              <button class="btn btn-ghost btn-sm" data-delete-holding="${escapeHtml(h.id)}">×</button>
                            </div>
                          </div>
                        </div>`;
                    })
                    .join("")
            }
          </div>
        </section>
      `;
    }

    case "watchlist": {
      const wl = snapshot.portfolio_summary?.watchlist || [];
      return `
        <section class="card" data-widget="watchlist">
          <div class="card-header">
            <span class="card-title">關注標的 Watchlist</span>
            <button class="btn btn-ghost btn-sm" id="btnAddWatchlist">+ 加入關注</button>
          </div>
          <div class="stack">
            ${wl
              .map(
                (w) => `
                <div class="tx-item">
                  <span><strong>${escapeHtml(w.symbol)}</strong> ${escapeHtml(w.company_name)}</span>
                  <span>
                    <span style="margin-right:8px;">${fmtMoney(w.latest_price, w.currency)} (${w.change_pct >= 0 ? "+" : ""}${w.change_pct}%)</span>
                    <button class="btn btn-sm" data-chart-symbol="${escapeHtml(w.symbol)}">看圖</button>
                    <button class="btn btn-ghost btn-sm" data-remove-watch="${escapeHtml(w.symbol)}">×</button>
                  </span>
                </div>`
              )
              .join("")}
          </div>
        </section>
      `;
    }

    case "market_price_chart": {
      const hist = snapshot.market_history || { symbol: "2330", prices: [100, 101, 102], labels: ["D-2", "D-1", "今日"], currency: "TWD" };
      const prices = hist.prices || [];
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const span = Math.max(1, maxP - minP);
      const w = 280;
      const h = 80;
      const pts = prices
        .map((p, i) => {
          const x = prices.length > 1 ? (i / (prices.length - 1)) * (w - 16) + 8 : w / 2;
          const y = h - 10 - ((p - minP) / span) * (h - 20);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      return `
        <section class="card" data-widget="market_price_chart">
          <div class="card-header">
            <span class="card-title">價格趨勢 · ${escapeHtml(hist.symbol)}</span>
            <span class="badge">Demo 行情</span>
          </div>
          <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:88px;background:var(--surface-elevated);border-radius:10px;">
            <polyline fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
          </svg>
          <div class="row-between muted" style="margin-top:6px;">
            <span>低點 ${fmtMoney(minP, hist.currency)}</span>
            <span>最新 ${fmtMoney(prices[prices.length - 1] || 0, hist.currency)}</span>
          </div>
        </section>
      `;
    }

    case "investment_brief": {
      const brief = snapshot.investment_brief || {};
      const items = brief.items || [];
      const plainOf = (it) => (actions.getBriefPlain && actions.getBriefPlain(it.title)) || it.plain_text || it.summary || "";
      return `
        <section class="card card-wide" data-widget="investment_brief">
          <div class="card-header">
            <span class="card-title">今日 AI 投資預報（白話版）</span>
            <span class="card-header-actions">
              <span class="badge">Demo Data · 非股價預測</span>
              <button class="btn btn-sm" id="btnBriefPlainAi">用 AI 換個說法</button>
            </span>
          </div>
          <div class="stack">
            ${items
              .map(
                (it) => `
                <div style="background:var(--surface-elevated);padding:12px;border-radius:12px;">
                  <div class="row-between">
                    <strong class="plain-headline">${escapeHtml(plainOf(it))}</strong>
                    <span class="badge">${escapeHtml(it.industry)}</span>
                  </div>
                  <div class="muted" style="margin-top:6px;"><strong>為什麼和你有關：</strong>${escapeHtml(it.relevance_reason)}</div>
                  <div class="muted"><strong>不確定的地方：</strong>${escapeHtml(it.uncertainty)}</div>
                  <div class="muted" style="font-size:0.75rem;margin-top:4px;">新聞：${escapeHtml(it.title)}</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                    <button class="btn btn-sm" data-ask-ai="請用簡單白話幫我解釋「${escapeHtml(it.title)}」要注意哪些風險？">問問 AI</button>
                    <button class="btn btn-sm" data-follow-ind="${escapeHtml(it.industry)}">追蹤這個產業</button>
                    <button class="btn btn-ghost btn-sm" data-dismiss-ind="${escapeHtml(it.industry)}">不再顯示類似主題</button>
                  </div>
                </div>`
              )
              .join("")}
          </div>
          <div class="muted" style="margin-top:8px;">${escapeHtml(brief.disclaimer || "")}</div>
        </section>
      `;
    }
    case "industry_discovery": {
      const disc = snapshot.investment_discovery || {};
      const topics = disc.topics || [];
      return `
        <section class="card card-wide" data-widget="industry_discovery">
          <div class="card-header">
            <span class="card-title">從生活認識投資</span>
            <span class="badge">學習探索 · 非投資建議</span>
          </div>
          <div class="widget-grid">
            ${topics
              .map(
                (t) => `
                <div style="background:var(--surface-elevated);padding:12px;border-radius:12px;">
                  <div class="row-between">
                    <strong>${escapeHtml(t.title)}</strong>
                    <span class="muted">約 ${t.estimated_minutes} 分鐘</span>
                  </div>
                  <div class="muted" style="margin:4px 0 8px;">${escapeHtml(t.reason)}</div>
                  <div class="muted" style="margin-bottom:8px;">你會學到：${escapeHtml((t.learning_objectives || []).join("、"))}</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-sm btn-primary" data-learn-topic="${escapeHtml(t.topic_id)}" data-learn-title="${escapeHtml(t.title)}" data-learn-cat="${escapeHtml(t.category)}" data-learn-mins="${t.estimated_minutes}">開始 5 分鐘白話學習</button>
                    <button class="btn btn-sm" data-ask-ai="我想學習「${escapeHtml(t.title)}」，請用白話跟我介紹這個行業怎麼賺錢、有哪些風險">和 AI 聊聊</button>
                  </div>
                </div>`
              )
              .join("")}
          </div>
          <div class="muted" style="margin-top:8px;">${escapeHtml(disc.compliance_note || "")}</div>
        </section>
      `;
    }
    case "learning_progress": {
      const records = snapshot.learning_records || [];
      const totalMins = records.reduce((acc, r) => acc + Number(r.duration_minutes || 0), 0);
      const cats = ["基礎金錢管理", "預算與儲蓄", "股票與 ETF", "投資風險", "產業分析", "企業財務報表"];
      const doneCats = new Set(records.map((r) => r.category));
      return `
        <section class="card" data-widget="learning_progress">
          <div class="card-header">
            <span class="card-title">金融知識學習記憶</span>
            <span class="badge">已累積 ${totalMins} 分鐘</span>
          </div>
          <div class="chip-row">
            ${cats.map((c) => `<span class="chip ${doneCats.has(c) ? "selected" : ""}">${doneCats.has(c) ? "✓ " : ""}${escapeHtml(c)}</span>`).join("")}
          </div>
          <div class="stack" style="margin-top:8px;">
            ${records
              .slice(0, 3)
              .map(
                (r) =>
                  `<div class="tx-item"><span>📘 ${escapeHtml(r.topic_title)}</span><span class="muted">${r.duration_minutes} 分鐘</span></div>`
              )
              .join("")}
          </div>
        </section>
      `;
    }

    default:
      return "";
  }
}
