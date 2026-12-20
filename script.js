const SUPABASE_URL = "https://uyiypgbgdkguzgwornha.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_PSqT3Bsr9MBLHcxP8ZkjNQ_qc_78Nyb";

const EDGE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/trading-journal`;

let trades = [];
let currentCalendarDate = new Date();
let selectedCalendarDay = "";
let selectedOutcome = "win";

let journalPassword = sessionStorage.getItem("cryptoJournalPassword") || "";

const $ = (id) => document.getElementById(id);

function setMessage(element, message, type = "") {
  element.textContent = message;
  element.className = `form-message ${type}`.trim();
}

function formatMoney(value) {
  const amount = Number(value || 0);

  return `${amount < 0 ? "-$" : "$"}${Math.abs(amount).toFixed(2)}`;
}

function getPnLClass(value) {
  return Number(value) >= 0 ? "positive" : "negative";
}

function normalizeTrade(row) {
  return {
    id: row.id,
    date: row.trade_date,
    crypto: row.crypto,
    pnl: Number(row.pnl),
    notes: row.notes || "",
    createdAt: row.created_at || "",
  };
}

function getPassword() {
  return (
    sessionStorage.getItem("cryptoJournalPassword") || journalPassword
  ).trim();
}

async function apiRequest(method = "GET", body = null) {
  const password = getPassword();

  if (!password) {
    throw new Error("Please log in again.");
  }

  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    "Content-Type": "application/json",
    "x-journal-password": password,
  };

  const options = {
    method,
    headers,
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(EDGE_FUNCTION_URL, options);

  let result = {};

  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }

  return result;
}

async function loadTrades() {
  setConnection("Syncing...");

  const result = await apiRequest("GET");

  trades = (result.trades || []).map(normalizeTrade);

  setConnection("Synced");

  refreshAll();
}

function setConnection(message, isError = false) {
  $("connectionText").textContent = message;

  document.querySelector(".status-dot").style.background = isError
    ? "var(--red)"
    : "var(--green)";
}

function refreshAll() {
  updateDashboard();
  renderTradeHistory();
  renderCalendar();
}

function showApp() {
  $("loginScreen").classList.add("hidden");
  $("app").classList.remove("hidden");

  $("todayLabel").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  setTodayDate();
  showPage("dashboard");
}

function showLogin() {
  $("app").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const password = $("journalPassword").value.trim();

  if (!password) return;

  journalPassword = password;

  const button = $("loginForm").querySelector("button");

  button.disabled = true;

  setMessage($("loginMessage"), "Checking password...");

  try {
    await loadTrades();

    sessionStorage.setItem("cryptoJournalPassword", password);

    $("journalPassword").value = "";

    showApp();
  } catch (error) {
    journalPassword = "";

    sessionStorage.removeItem("cryptoJournalPassword");

    setMessage($("loginMessage"), error.message, "error");
  } finally {
    button.disabled = false;
  }
});

$("logoutButton").addEventListener("click", () => {
  journalPassword = "";

  sessionStorage.removeItem("cryptoJournalPassword");

  trades = [];

  showLogin();

  setMessage($("loginMessage"), "You have been logged out.");
});

function showPage(pageId) {
  document.querySelectorAll(".page").forEach((page) => {
    page.classList.remove("active");
  });

  document.querySelectorAll(".main-nav [data-page]").forEach((link) => {
    link.classList.toggle("active", link.dataset.page === pageId);
  });

  const page = $(pageId);

  if (page) {
    page.classList.add("active");
  }

  const titles = {
    dashboard: ["OVERVIEW", "Dashboard"],
    journal: ["TRADE RECORDS", "Trade Journal"],
    calendar: ["PERFORMANCE", "Calendar"],
  };

  $("pageEyebrow").textContent = titles[pageId][0];
  $("pageTitle").textContent = titles[pageId][1];

  if (pageId === "dashboard") updateDashboard();
  if (pageId === "journal") renderTradeHistory();
  if (pageId === "calendar") renderCalendar();
}

function setTodayDate() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  $("tradeDate").value = `${year}-${month}-${day}`;
}

$("winButton").addEventListener("click", () => {
  setOutcome("win");
});

$("lossButton").addEventListener("click", () => {
  setOutcome("loss");
});

function setOutcome(outcome) {
  selectedOutcome = outcome;

  $("winButton").classList.toggle("selected", outcome === "win");

  $("lossButton").classList.toggle("selected", outcome === "loss");

  $("winButton").setAttribute("aria-pressed", String(outcome === "win"));

  $("lossButton").setAttribute("aria-pressed", String(outcome === "loss"));
}

$("tradeForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const date = $("tradeDate").value;
  const crypto = $("crypto").value.trim();
  const amount = Number($("pnl").value);
  const notes = $("notes").value.trim();

  if (!date || !crypto || !Number.isFinite(amount) || amount <= 0) {
    setMessage(
      $("tradeMessage"),
      "Enter a date, market, and amount greater than zero.",
      "error",
    );

    return;
  }

  const signedPnl = selectedOutcome === "win" ? amount : -amount;

  const button = $("saveTradeButton");

  button.disabled = true;

  setMessage($("tradeMessage"), "Saving trade...");

  try {
    const result = await apiRequest("POST", {
      trade_date: date,
      crypto,
      pnl: signedPnl,
      notes,
    });

    trades.unshift(normalizeTrade(result.trade));

    $("tradeForm").reset();

    $("crypto").value = "SOL/USDT";

    setOutcome("win");

    setTodayDate();

    $("pnl").value = "";
    $("notes").value = "";

    refreshAll();

    setMessage($("tradeMessage"), "Trade saved and synced.", "success");

    setConnection("Synced");
  } catch (error) {
    setMessage($("tradeMessage"), error.message, "error");

    setConnection("Sync error", true);
  } finally {
    button.disabled = false;
  }
});

async function deleteTrade(id) {
  if (!confirm("Delete this trade permanently?")) {
    return;
  }

  try {
    await apiRequest("DELETE", { id });

    trades = trades.filter((trade) => trade.id !== id);

    refreshAll();

    setConnection("Synced");
  } catch (error) {
    setConnection(error.message, true);

    alert(error.message);
  }
}

function updateDashboard() {
  const totalPnL = trades.reduce(
    (sum, trade) => sum + Number(trade.pnl || 0),
    0,
  );

  const wins = trades.filter((trade) => trade.pnl > 0).length;

  const losses = trades.filter((trade) => trade.pnl < 0).length;

  const total = trades.length;

  const winRate = total ? ((wins / total) * 100).toFixed(1) : "0.0";

  $("totalPnL").textContent = formatMoney(totalPnL);

  $("totalPnL").className = `stat-value ${getPnLClass(totalPnL)}`;

  $("totalTrades").textContent = total;

  $("winRate").textContent = `${winRate}%`;

  $("winsLosses").textContent = `${wins} / ${losses}`;

  const recent = [...trades]
    .sort((a, b) => {
      const dateCompare = b.date.localeCompare(a.date);

      return (
        dateCompare || String(b.createdAt).localeCompare(String(a.createdAt))
      );
    })
    .slice(0, 5);

  $("recentTrades").innerHTML = recent.length
    ? recent.map((trade) => tradeRowHTML(trade, false)).join("")
    : '<p class="empty-state">No trades yet. Add your first trade to get started.</p>';
}

function tradeRowHTML(trade, allowDelete = true) {
  const positive = trade.pnl >= 0;

  const symbol = escapeHTML(
    (trade.crypto || "CRYPTO").slice(0, 3).toUpperCase(),
  );

  const notes = trade.notes
    ? `<div class="trade-notes">${escapeHTML(trade.notes)}</div>`
    : "";

  const deleteControl = allowDelete
    ? `<button class="delete-button" type="button" title="Delete trade" aria-label="Delete trade" onclick="deleteTrade('${String(trade.id)}')">×</button>`
    : "";

  return `
    <article class="trade-row">
      <div class="trade-main">
        <div class="trade-symbol">${symbol}</div>
        <div>
          <div class="trade-name">${escapeHTML(trade.crypto)}</div>
          <div class="trade-meta">${formatDate(trade.date)} · ${positive ? "Win" : "Loss"}</div>
          ${notes}
        </div>
      </div>
      <div class="trade-side">
        <strong class="trade-amount ${positive ? "positive" : "negative"}">${positive ? "+" : ""}${formatMoney(trade.pnl)}</strong>
        ${deleteControl}
      </div>
    </article>`;
}

function renderTradeHistory() {
  const sorted = [...trades].sort((a, b) => {
    const dateCompare = b.date.localeCompare(a.date);

    return (
      dateCompare || String(b.createdAt).localeCompare(String(a.createdAt))
    );
  });

  $("historyCount").textContent =
    `${sorted.length} ${sorted.length === 1 ? "trade" : "trades"}`;

  $("tradeHistory").innerHTML = sorted.length
    ? sorted.map((trade) => tradeRowHTML(trade, true)).join("")
    : '<p class="empty-state">Your saved trades will appear here.</p>';
}

function formatDate(dateString) {
  if (!dateString) return "";

  const [year, month, day] = dateString.split("-").map(Number);

  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function escapeHTML(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character],
  );
}

function changeMonth(direction) {
  currentCalendarDate = new Date(
    currentCalendarDate.getFullYear(),
    currentCalendarDate.getMonth() + direction,
    1,
  );

  renderCalendar();
}

function renderCalendar() {
  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth();

  $("calendarMonth").textContent = currentCalendarDate.toLocaleString(
    undefined,
    {
      month: "long",
      year: "numeric",
    },
  );

  const firstDay = new Date(year, month, 1).getDay();

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let html = "";

  for (let i = 0; i < firstDay; i++) {
    html += '<div class="calendar-day blank"></div>';
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateString = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    const dayTrades = trades.filter((trade) => trade.date === dateString);

    const pnl = dayTrades.reduce((sum, trade) => sum + trade.pnl, 0);

    const selected = selectedCalendarDay === dateString ? "selected" : "";

    let result = "";

    if (dayTrades.length) {
      const className = pnl >= 0 ? "positive" : "negative";

      result = `
        <div class="day-pnl ${className}">${formatMoney(pnl)}</div>
        <div class="day-trades">${dayTrades.length} trade${dayTrades.length === 1 ? "" : "s"}</div>
      `;
    }

    html += `
      <button type="button" class="calendar-day ${selected}" onclick="showDayTrades('${dateString}')">
        <div class="calendar-day-number">${day}</div>
        ${result}
      </button>
    `;
  }

  $("calendarDays").innerHTML = html;

  updateMonthlyStats(year, month);
}

function updateMonthlyStats(year, month) {
  const monthTrades = trades.filter((trade) => {
    const [tradeYear, tradeMonth] = trade.date.split("-").map(Number);

    return tradeYear === year && tradeMonth - 1 === month;
  });

  const pnl = monthTrades.reduce((sum, trade) => sum + trade.pnl, 0);

  $("monthlyPnL").textContent = formatMoney(pnl);

  $("monthlyPnL").className = `stat-value ${getPnLClass(pnl)}`;

  $("monthlyTrades").textContent = monthTrades.length;

  $("monthlyWins").textContent = monthTrades.filter(
    (trade) => trade.pnl > 0,
  ).length;

  $("monthlyLosses").textContent = monthTrades.filter(
    (trade) => trade.pnl < 0,
  ).length;
}

function showDayTrades(dateString) {
  selectedCalendarDay = dateString;

  const dayTrades = trades.filter((trade) => trade.date === dateString);

  const pnl = dayTrades.reduce((sum, trade) => sum + trade.pnl, 0);

  $("selectedDayTitle").textContent = formatDate(dateString);

  $("selectedDayTrades").innerHTML = dayTrades.length
    ? `<div class="selected-day-total ${getPnLClass(pnl)}">Daily P&amp;L: ${formatMoney(pnl)}</div>${dayTrades.map((trade) => tradeRowHTML(trade, true)).join("")}`
    : '<p class="empty-state">No trades recorded for this day.</p>';

  renderCalendar();
}

async function initialize() {
  if (!journalPassword) {
    showLogin();
    return;
  }

  try {
    await loadTrades();

    showApp();
  } catch {
    journalPassword = "";

    sessionStorage.removeItem("cryptoJournalPassword");

    showLogin();

    setMessage(
      $("loginMessage"),
      "Please enter your password again to reconnect.",
      "error",
    );
  }
}

initialize();
