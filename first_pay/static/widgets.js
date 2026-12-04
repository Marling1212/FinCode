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

function weatherIconSvg(weather) {
  if (weather === "sunny") {
    return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="9" fill="#f2c96d"/><g stroke="#f2c96d" stroke-width="2.2" stroke-linecap="round"><line x1="20" y1="3" x2="20" y2="7"/><line x1="20" y1="33" x2="20" y2="37"/><line x1="3" y1="20" x2="7" y2="20"/><line x1="33" y1="20" x2="37" y2="20"/><line x1="8" y1="8" x2="11" y2="11"/><line x1="29" y1="29" x2="32" y2="32"/><line x1="32" y1="8" x2="29" y2="11"/><line x1="11" y1="29" x2="8" y2="32"/></g></svg>`;
  }
  if (weather === "rainy") {
    return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><path d="M10 24h20a6 6 0 0 0 1-11.9A8 8 0 0 0 15 10a7 7 0 0 0-5 14z" fill="#7c98b3"/><g stroke="#6b9bd2" stroke-width="2.4" stroke-linecap="round"><line x1="14" y1="28" x2="12" y2="34"/><line x1="21" y1="28" x2="19" y2="34"/><line x1="28" y1="28" x2="26" y2="34"/></g></svg>`;
  }
  return `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="25" cy="14" r="6" fill="#f2c96d"/><path d="M10 26h19a5.5 5.5 0 0 0 .8-10.9A7.5 7.5 0 0 0 15 13a6.5 6.5 0 0 0-5 13z" fill="#9bb1c2"/></svg>`;
}

export function renderWidget(widgetId, snapshot, actions) {
  const forecast = snapshot.forecast || {};
  const profile = snapshot.profile || {};
  const categories =
    (snapshot.dashboard?.mode_configs?.[snapshot.active_mode]?.categories) ||
    profile.category_preferences || ["吃的", "穿的", "其他"];

  switch (widgetId) {
    case "daily_budget": {
      const currency = forecast.currency || "TWD";
      const remaining = forecast.today_remaining_budget ?? 0;
      const recentTx = (snapshot.transactions || []).slice(0, 4);
      const selectedCat = actions.getSelectedCategory(categories[0]);
      return `
        <section class="card card-wide" data-widget="daily_budget">
          <div class="card-header">
            <span class="card-title">極簡記帳 · 今日剩餘預算</span>
            <span class="badge">3 次操作內完成</span>
          </div>
          <div class="big-number" style="color:${remaining < 0 ? "var(--danger)" : "var(--text)"}">
            ${fmtMoney(remaining, currency)}
          </div>
          <div class="muted">今日已花 ${fmtMoney(forecast.today_spent || 0, currency)} ／ 每日可用額度 ${fmtMoney(forecast.daily_available_budget || 0, currency)}</div>
          <form id="quickExpenseForm" class="stack" style="margin-top:12px;">
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="quickAmountInput" type="number" min="1" step="1" placeholder="剛剛花了多少？（例如 120）" required style="flex:1;" />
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
      const f = forecast.formula || {};
      const weather = forecast.weather || "sunny";
      const midGap = forecast.cashflow_check?.has_mid_period_gap;
      return `
        <section class="card" data-widget="cashflow_forecast">
          <div class="card-header">
            <span class="card-title">財務預報</span>
            <span class="card-sub">剩餘 ${forecast.remaining_days ?? 0} 天</span>
          </div>
          <div class="weather-banner ${weather}">
            ${weatherIconSvg(weather)}
            <div>
              <strong>${escapeHtml(forecast.weather_label || "晴天｜目前充裕")}</strong>
              <div class="muted">${escapeHtml(forecast.weather_summary || "")}</div>
            </div>
          </div>
          <div class="stack" style="margin-top:12px;font-size:0.82rem;">
            <div class="row-between"><span class="muted">目前可用資金 (A)</span><span>${fmtMoney(f.A_available_balance)}</span></div>
            <div class="row-between"><span class="muted">預計入帳 (I)</span><span>+${fmtMoney(f.I_confirmed_income)}</span></div>
            <div class="row-between"><span class="muted">未付必要支出 (E)</span><span>-${fmtMoney(f.E_unpaid_essentials)}</span></div>
            <div class="row-between"><span class="muted">目標預留 (G)</span><span>-${fmtMoney(f.G_goal_reserve)}</span></div>
            <div class="row-between" style="border-top:1px solid var(--border);padding-top:6px;font-weight:700;">
              <span>可自由使用預算 (B)</span>
              <span>${fmtMoney(f.B_free_budget, forecast.currency)}</span>
            </div>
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
      return `
        <section class="card" data-widget="expense_categories">
          <div class="card-header">
            <span class="card-title">消費分類</span>
            <button class="btn btn-ghost btn-sm" id="btnAddCategory">+ 自訂分類</button>
          </div>
          <div class="stack">
            ${categories
              .map((cat) => {
                const spent = totals[cat] || 0;
                const pct = Math.min(100, Math.round((spent / maxVal) * 100));
                return `
                  <div>
                    <div class="row-between" style="font-size:0.84rem;margin-bottom:4px;">
                      <span>${escapeHtml(cat)}</span>
                      <span>${fmtMoney(spent)}</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                  </div>
                `;
              })
              .join("")}
          </div>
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
      return `
        <section class="card" data-widget="goal_progress">
          <div class="card-header">
            <span class="card-title">生活目標進度</span>
            <button class="btn btn-ghost btn-sm" id="btnAddGoal">+ 新增目標</button>
          </div>
          ${
            goals.length === 0
              ? `<div class="muted">尚未建立生活目標，可以直接點「+ 新增目標」或在右側對話框對吉祥物說！</div>`
              : `<div class="stack">
                  ${goals
                    .map(
                      (g) => `
                    <div style="background:var(--surface-elevated);padding:10px;border-radius:10px;">
                      <div class="row-between">
                        <strong>${escapeHtml(g.goal_name)}</strong>
                        <span class="badge">${g.progress_pct}%</span>
                      </div>
                      <div class="progress-track" style="margin:8px 0;">
                        <div class="progress-fill" style="width:${g.progress_pct}%"></div>
                      </div>
                      <div class="row-between muted">
                        <span>已存 ${fmtMoney(g.current_amount)} / ${fmtMoney(g.target_amount)}</span>
                        <span>缺口 ${fmtMoney(g.remaining_gap)}（約 ${fmtMoney(g.monthly_required)}/月）</span>
                      </div>
                      <div style="margin-top:8px;display:flex;gap:6px;">
                        <button class="btn btn-sm" data-deposit-goal="${escapeHtml(g.id)}">+ 存入 NT$ 1,000</button>
                      </div>
                    </div>`
                    )
                    .join("")}
                </div>`
          }
        </section>
      `;
    }

    case "travel_budget": {
      const travel = snapshot.budgets?.travel || {};
      const curr = travel.currency || "JPY";
      const total = travel.budget_amount || 0;
      const spent = forecast.travel_spent || 0;
      const rem = total - spent;
      return `
        <section class="card" data-widget="travel_budget">
          <div class="card-header">
            <span class="card-title">旅行預算 · ${escapeHtml(travel.destination || "旅行模式")}</span>
            <button class="btn btn-ghost btn-sm" id="btnEditTravel">設定旅費</button>
          </div>
          <div class="big-number" style="font-size:1.65rem;">${fmtMoney(rem, curr)}</div>
          <div class="muted">
            剩餘 ${forecast.remaining_days ?? 0} 天 ｜ 每日可用額度 <strong>${fmtMoney(forecast.daily_available_budget || 0, curr)}</strong>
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
            <span class="card-sub">僅為預算管理紀錄</span>
          </div>
          <div class="big-number" style="font-size:1.6rem;">${fmtMoney(piggy)}</div>
          <div class="muted" style="margin-bottom:10px;">把沒花完的每日剩餘預算撥入虛擬金庫，累積成就感（不會自動轉移銀行真實資金）。</div>
          <button class="btn btn-sm btn-primary" id="btnAllocatePiggy">撥入今日剩餘 NT$ 200 到金庫</button>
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
      const hasPrev = Boolean(snapshot.dashboard?.previous_custom_config);
      return `
        <section class="card" data-widget="agent_insight">
          <div class="card-header">
            <div class="mascot-header">
              <img src="/mascot.png" alt="吉祥物" class="mascot-avatar" style="width:32px;height:32px;" />
              <span class="card-title">吉祥物主動回饋</span>
            </div>
            ${hasPrev ? `<button class="btn btn-sm" id="btnRollbackDashboard">↺ 復原上一版配置</button>` : ""}
          </div>
          ${
            activeTrial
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

    default:
      return "";
  }
}
