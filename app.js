(() => {
  "use strict";

  const STORAGE_KEY = "times-table-quest-v1";
  const QUIZ_SECONDS = 60;
  const app = document.getElementById("app");
  const ones = [
    "zero", "one", "two", "three", "four", "five", "six", "seven",
    "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen",
    "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"
  ];
  const tens = [
    "", "", "twenty", "thirty", "forty", "fifty", "sixty",
    "seventy", "eighty", "ninety"
  ];

  const freshState = () => ({
    player: "",
    level1Table: 2,
    level1Multiplier: 1,
    level2Unlocked: false,
    level2Table: 2,
    level2Index: 0,
    level2Order: [],
    level3Unlocked: false,
    leaderboard: [],
    resetWeek: ""
  });

  let state = readState();
  let quiz = null;
  let toastTimer = null;
  checkWeeklyReset();
  renderHome();
  window.setInterval(() => {
    if (checkWeeklyReset()) {
      renderHome("New week! Progress and scores have been reset.");
    }
  }, 30_000);

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {
        // The game remains playable if offline installation is unavailable.
      });
    });
  }

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return Object.assign(freshState(), saved);
    } catch {
      return freshState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("Could not save progress on this device.");
    }
  }

  function numberWord(number) {
    if (number >= 0 && number < ones.length) return ones[number];
    if (number >= 20 && number <= 100) {
      const ten = Math.floor(number / 10);
      const one = number % 10;
      return one === 0 ? tens[ten] : `${tens[ten]}-${ones[one]}`;
    }
    return String(number);
  }

  function latestMondayNoonKey(now = new Date()) {
    const monday = new Date(now);
    monday.setHours(12, 0, 0, 0);
    const daysSinceMonday = (now.getDay() + 6) % 7;
    monday.setDate(now.getDate() - daysSinceMonday);
    if (now < monday) monday.setDate(monday.getDate() - 7);
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  }

  function checkWeeklyReset() {
    const week = latestMondayNoonKey();
    if (state.resetWeek === week) return false;

    const player = state.player;
    state = freshState();
    state.player = player;
    state.resetWeek = week;
    saveState();
    return true;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function renderHome(message = "") {
    stopQuizTimer();
    checkWeeklyReset();
    quiz = null;

    const level1Detail = state.level1Table > 10
      ? "Complete!"
      : `Continue from ${numberWord(state.level1Table)} × ${numberWord(state.level1Multiplier)}`;
    const level2Detail = !state.level2Unlocked
      ? "Complete Level One to unlock"
      : state.level2Table > 10
        ? "Complete!"
        : `Mixed table of ${numberWord(state.level2Table)}`;
    const level3Detail = state.level3Unlocked
      ? "20 mixed questions • 60 seconds"
      : "Complete Level Two to unlock";

    app.innerHTML = `
      <section class="welcome">
        <h2>Ready to learn${state.player ? `, ${escapeHtml(state.player)}` : ""}?</h2>
        <p>Practice multiplication and become a number-word star.</p>
      </section>
      <form class="name-row" id="name-form">
        <input id="player-name" maxlength="24" autocomplete="nickname"
          aria-label="Player name" placeholder="Enter player name"
          value="${escapeHtml(state.player)}">
        <button class="button button-small button-green" type="submit">Save name</button>
      </form>
      <section class="level-list" aria-label="Game levels">
        <button class="level-card" data-level="1">
          <span class="level-number">1</span>
          <span class="level-copy">
            <span class="level-title">Level One · In order</span>
            <span class="level-detail">${level1Detail}</span>
          </span>
          <span class="level-lock" aria-hidden="true">›</span>
        </button>
        <button class="level-card" data-level="2" ${state.level2Unlocked ? "" : "aria-disabled=\"true\""}>
          <span class="level-number">2</span>
          <span class="level-copy">
            <span class="level-title">Level Two · Mixed tables</span>
            <span class="level-detail">${level2Detail}</span>
          </span>
          <span class="level-lock" aria-hidden="true">${state.level2Unlocked ? "›" : "🔒"}</span>
        </button>
        <button class="level-card" data-level="3" ${state.level3Unlocked ? "" : "aria-disabled=\"true\""}>
          <span class="level-number">3</span>
          <span class="level-copy">
            <span class="level-title">Level Three · Speed round</span>
            <span class="level-detail">${level3Detail}</span>
          </span>
          <span class="level-lock" aria-hidden="true">${state.level3Unlocked ? "›" : "🔒"}</span>
        </button>
      </section>
      <section class="leaderboard">
        <div class="section-title">
          <h2>🏆 Top players</h2>
          <span class="week-note">Resets Monday at noon</span>
        </div>
        ${renderScores()}
      </section>
      ${message ? `<p class="feedback good" role="status">${escapeHtml(message)}</p>` : ""}
    `;

    document.getElementById("name-form").addEventListener("submit", event => {
      event.preventDefault();
      state.player = document.getElementById("player-name").value.trim().slice(0, 24) || "Player";
      saveState();
      renderHome("Name saved!");
    });

    app.querySelectorAll("[data-level]").forEach(button => {
      button.addEventListener("click", () => {
        const level = Number(button.dataset.level);
        if ((level === 2 && !state.level2Unlocked) ||
            (level === 3 && !state.level3Unlocked)) {
          showToast(level === 2 ? "Complete Level One first." : "Complete Level Two first.");
          return;
        }
        startLevel(level);
      });
    });
  }

  function renderScores() {
    const scores = state.leaderboard.slice(0, 15);
    if (!scores.length) {
      return '<p class="empty-state">No successful scores yet. Your best results will appear here.</p>';
    }
    return `<div class="score-list">${scores.map((score, index) => `
      <div class="score-row">
        <span class="score-rank">${index + 1}.</span>
        <span class="score-name">${escapeHtml(score.name || "Player")}</span>
        <span class="score-result">${score.correct}/20 · ${score.seconds}s</span>
      </div>`).join("")}</div>`;
  }

  function startLevel(level) {
    checkWeeklyReset();
    if (level === 1 && state.level1Table > 10) {
      state.level2Unlocked = true;
      saveState();
      renderHome("Level One is complete!");
      return;
    }
    if (level === 2 && state.level2Table > 10) {
      state.level3Unlocked = true;
      saveState();
      renderHome("Level Two is complete!");
      return;
    }

    quiz = {
      level,
      a: 0,
      b: 0,
      correct: 0,
      answered: 0,
      deadline: level === 3 ? Date.now() + 60_000 : 0,
      timer: null,
      locked: false
    };
    nextQuestion();
    renderQuestion();
    if (level === 3) {
      quiz.timer = window.setInterval(updateTimer, 200);
    }
  }

  function ensureMixedOrder() {
    if (!Array.isArray(state.level2Order) ||
        state.level2Order.length !== 10 ||
        [...state.level2Order].sort((a, b) => a - b).some((number, index) => number !== index + 1)) {
      state.level2Order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      shuffle(state.level2Order);
      state.level2Index = 0;
      saveState();
    }
  }

  function nextQuestion() {
    if (quiz.level === 1) {
      quiz.a = state.level1Table;
      quiz.b = state.level1Multiplier;
    } else if (quiz.level === 2) {
      ensureMixedOrder();
      quiz.a = state.level2Table;
      quiz.b = state.level2Order[state.level2Index];
    } else {
      quiz.a = randomInt(2, 10);
      quiz.b = randomInt(1, 10);
    }
    quiz.locked = false;
  }

  function renderQuestion(feedback = "", result = null) {
    if (result) {
      renderResult(result);
      return;
    }
    if (!quiz) return;

    app.innerHTML = `
      <div class="quiz-top">
        <button class="back-button" id="back-button" type="button">‹ Back</button>
        ${quiz.level === 3 ? `<span class="timer" id="timer">⏱ ${remainingSeconds()} sec</span>` : ""}
      </div>
      <section class="question-card">
        <p class="question-kicker">${quiz.level === 3 ? "SPEED ROUND" : `LEVEL ${quiz.level}`}</p>
        <h2 class="question">${numberWord(quiz.a)} × ${numberWord(quiz.b)}</h2>
        <p class="question-hint">Choose the answer</p>
      </section>
      <p class="feedback ${feedback ? (feedback.correct ? "good" : "bad") : ""}" id="feedback" role="status">${feedback ? escapeHtml(feedback.text) : ""}</p>
      <section class="answer-list" aria-label="Answer choices">
        ${answerChoices(quiz.a * quiz.b).map(answer => `
          <button class="answer-button" type="button" data-answer="${answer}">
            ${numberWord(answer)}
          </button>`).join("")}
      </section>
    `;

    document.getElementById("back-button").addEventListener("click", () => renderHome());
    app.querySelectorAll("[data-answer]").forEach(button => {
      button.addEventListener("click", () => submitAnswer(Number(button.dataset.answer)));
    });
  }

  function submitAnswer(answer) {
    if (!quiz || quiz.locked) return;
    quiz.locked = true;
    const correctAnswer = quiz.a * quiz.b;

    if (quiz.level === 3) {
      quiz.answered += 1;
      if (answer === correctAnswer) quiz.correct += 1;
      if (quiz.answered >= 20) {
        finishSpeedRound();
      } else if (remainingSeconds() <= 0) {
        finishSpeedRound();
      } else {
        nextQuestion();
        renderQuestion();
      }
      return;
    }

    if (answer !== correctAnswer) {
      if (quiz.level === 1) {
        state.level1Multiplier = 1;
        saveState();
        showToast(`Start this table again from ${numberWord(state.level1Table)} × one.`);
      } else {
        state.level2Index = 0;
        saveState();
        showToast("This mixed table starts again.");
      }
      if (quiz.level === 2) ensureMixedOrder();
      nextQuestion();
      renderQuestion({ text: "Try again!", correct: false });
      return;
    }

    if (quiz.level === 1) {
      if (state.level1Multiplier >= 10) {
        state.level1Table += 1;
        state.level1Multiplier = 1;
        if (state.level1Table > 10) {
          state.level2Unlocked = true;
          saveState();
          renderHome("Wonderful! Level One complete — Level Two unlocked.");
          return;
        }
      } else {
        state.level1Multiplier += 1;
      }
    } else {
      state.level2Index += 1;
      if (state.level2Index >= 10) {
        state.level2Table += 1;
        state.level2Index = 0;
        state.level2Order = [];
        if (state.level2Table > 10) {
          state.level3Unlocked = true;
          saveState();
          renderHome("Amazing! Level Two complete — Level Three unlocked.");
          return;
        }
      }
    }

    saveState();
    nextQuestion();
    renderQuestion({ text: "Correct! Well done.", correct: true });
  }

  function finishSpeedRound() {
    if (!quiz || quiz.level !== 3) return;
    stopQuizTimer();
    const score = quiz.correct;
    const seconds = Math.max(1, Math.min(QUIZ_SECONDS, Math.ceil((Date.now() - (quiz.deadline - QUIZ_SECONDS * 1000)) / 1000)));

    if (score >= 17) {
      state.leaderboard.push({
        name: state.player || "Player",
        correct: score,
        seconds
      });
      state.leaderboard.sort((left, right) =>
        right.correct - left.correct || left.seconds - right.seconds
      );
      state.leaderboard = state.leaderboard.slice(0, 15);
      saveState();
      renderQuestion("", {
        success: true,
        title: "Well done!",
        detail: `You got ${score} out of 20 in ${seconds} seconds.`
      });
    } else {
      renderQuestion("", {
        success: false,
        title: "Keep practicing!",
        detail: `You got ${score} out of 20. You need at least 17 correct answers.`
      });
    }
  }

  function renderResult(result) {
    app.innerHTML = `
      <section class="result-panel">
        <div class="result-emoji" aria-hidden="true">${result.success ? "🎉" : "💪"}</div>
        <h2>${escapeHtml(result.title)}</h2>
        <p>${escapeHtml(result.detail)}</p>
        ${result.success ? '<p>Great job — your score is on this device’s weekly Top 15.</p>' : ""}
        <div class="result-actions">
          ${result.success ? "" : '<button class="button" id="retry-button" type="button">Try again</button>'}
          <button class="button ${result.success ? "" : "button-outline"}" id="home-button" type="button">Back to levels</button>
        </div>
      </section>
    `;
    const retry = document.getElementById("retry-button");
    if (retry) retry.addEventListener("click", () => startLevel(3));
    document.getElementById("home-button").addEventListener("click", () => renderHome());
  }

  function updateTimer() {
    if (!quiz || quiz.level !== 3) return;
    const remaining = remainingSeconds();
    const timer = document.getElementById("timer");
    if (timer) {
      timer.textContent = `⏱ ${remaining} sec`;
      timer.classList.toggle("urgent", remaining <= 10);
    }
    if (remaining <= 0) finishSpeedRound();
  }

  function remainingSeconds() {
    return Math.max(0, Math.ceil((quiz.deadline - Date.now()) / 1000));
  }

  function stopQuizTimer() {
    if (quiz && quiz.timer) {
      window.clearInterval(quiz.timer);
      quiz.timer = null;
    }
  }

  function answerChoices(correct) {
    const choices = new Set([correct]);
    while (choices.size < 4) {
      const candidate = correct + randomInt(-12, 12);
      if (candidate >= 0 && candidate <= 100) choices.add(candidate);
    }
    return shuffle([...choices]);
  }

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function showToast(message) {
    const existing = document.querySelector(".toast");
    if (existing) existing.remove();
    window.clearTimeout(toastTimer);
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.textContent = message;
    document.body.appendChild(toast);
    toastTimer = window.setTimeout(() => toast.remove(), 2600);
  }

  window.addEventListener("focus", () => {
    if (checkWeeklyReset()) {
      renderHome("New week! Progress and scores have been reset.");
    }
  });
})();
