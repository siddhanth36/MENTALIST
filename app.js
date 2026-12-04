/* Dumbathon OTP verification: Team Mentalist (No. 16).
 * Frontend only: no network requests, no eval, no backend. */
(function () {
  'use strict';

  const { randomInt, generateOtp, evaluateKannada, createDeck } = window.DumbCore;

  /* ---------- The 23 sarcastic comments (used verbatim, nothing else) ---------- */
  const COMMENTS = [
    "OTP is also like our attendance… always expected, rarely present!",
    "OTP is playing hide-and-seek, and unfortunately, it's winning!",
    "Even students don't make professors wait this long, sir!",
    "Sweetie, even my Wi-Fi has a better connection than your brain.",
    "If stupidity was attractive, you'd be dangerously handsome.",
    "Don't worry, sweetheart. Even disappointment deserves a second chance.",
    "You look like someone who says 'I'm good at maths' before opening a calculator.",
    "Stop flirting with the Submit button. It clearly doesn't want you.",
    "If I were your OTP, I'd also refuse to reach you.",
    "You could've stolen my heart, but you couldn't even steal the correct answer.",
    "You have the processing power of a calculator without batteries.",
    "Even your birth certificate says 'results may vary'.",
    "Your brain has two tabs open and both are not responding.",
    "I would roast you harder, but life seems to be doing a better job.",
    "Your ancestors survived everything just for you to lose to an OTP.",
    "Even your reflection looks disappointed.",
    "Your talent is making easy things unnecessarily difficult.",
    "Your brain is running on a free trial.",
    "You don't need an OTP. You need a factory reset.",
    "Your confidence is on premium. Your intelligence is on the free plan.",
    "Even a participation certificate would reject you.",
    "If common sense was currency, you'd be bankrupt.",
    "Congratulations. You've achieved something nobody thought possible: disappointing a website."
  ];

  const HELP_TARGET = 10;
  const HELP_IDLE_MS = 3500;          // 3–4 s of inactivity resets Help + OTP boxes
  const MAX_TOASTS = 3;

  let sessionStore = null;
  try { sessionStore = window.sessionStorage; } catch (_) { /* blocked storage: deck lives in memory */ }
  const deck = createDeck(COMMENTS, sessionStore, 'dumbathon-comment-deck');

  /* ---------- DOM ---------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    card: $('card'),
    otp: $('otp'),
    boxes: Array.from(document.querySelectorAll('.otp-box')),
    eqRows: Array.from(document.querySelectorAll('.eq-row')),
    eqInputs: Array.from(document.querySelectorAll('.eq-input')),
    eqProgressText: $('eqProgressText'),
    eqProgressBar: $('eqProgressBar'),
    eqStatus: $('eqStatus'),
    generate: $('generate'),
    help: $('help'),
    helpCount: $('helpCount'),
    helpRing: $('helpRing'),
    helpMeta: $('helpMeta'),
    submit: $('submit'),
    submitDock: $('submitDock'),
    scare: $('scare'),
    scareContent: $('scareContent'),
    sms: $('sms'),
    smsCode: $('smsCode'),
    smsClose: $('smsClose'),
    inbox: $('inbox'),
    toasts: $('toasts'),
    commentPop: $('commentPop'),
    checklist: $('checklist'),
    statWarnings: $('statWarnings'),
    statComments: $('statComments'),
    statDodges: $('statDodges'),
    success: $('success'),
    successStats: $('successStats'),
    restart: $('restart'),
    confetti: $('confetti')
  };

  /* ---------- State ---------- */
  const state = {
    otp: null,            // generated OTP string, e.g. "4821"
    generating: false,
    computed: null,       // the four solved digits joined, e.g. "5356"; null until all four are solved
    digits: [null, null, null, null],      // one digit per box, each from its own equation
    evaluatedTexts: ['', '', '', ''],      // the equation text that produced each digit
    helpCount: 0,
    unlocked: false,
    dodges: 0,
    dodgesAfterUnlock: 0,
    attempts: 0,
    warnings: 0,
    comments: 0,
    done: false
  };

  /* ---------- Toasts / comments / warnings ---------- */

  function toast({ kind, label, meta, text, ttl = 4200 }) {
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    const metaRow = document.createElement('div');
    metaRow.className = 'toast-meta';
    const k = document.createElement('span');
    k.className = 'toast-kind';
    k.textContent = label;
    const m = document.createElement('span');
    m.textContent = meta || '';
    metaRow.append(k, m);
    const p = document.createElement('p');
    p.className = 'toast-text';
    p.textContent = text;
    node.append(metaRow, p);
    el.toasts.prepend(node);

    while (el.toasts.children.length > MAX_TOASTS) el.toasts.lastElementChild.remove();
    setTimeout(() => {
      node.classList.add('out');
      node.addEventListener('animationend', () => node.remove(), { once: true });
    }, ttl);
    return node;
  }

  function comment(label = 'SYSTEM SAYS') {
    const c = deck.next();
    state.comments += 1;
    el.statComments.textContent = state.comments;
    showCommentPopup({
      label,
      meta: `${String(c.dealt).padStart(2, '0')}/${c.total} · round ${c.cycle}`,
      text: c.text
    });
    return c;
  }

  // Centre-screen popup for sarcastic comments. One at a time: a newer comment
  // replaces the current one and restarts its 7 s timer.
  const COMMENT_POPUP_MS = 7000;
  let popupHideTimer = null;
  let popupRemoveTimer = null;
  function showCommentPopup({ label, meta, text, variant = '' }) {
    const pop = el.commentPop;
    clearTimeout(popupHideTimer);
    clearTimeout(popupRemoveTimer);
    pop.querySelector('.comment-kind').textContent = label;
    pop.querySelector('.comment-count').textContent = meta || '';
    pop.querySelector('.comment-text').textContent = text;
    pop.className = `comment-pop${variant ? ` ${variant}` : ''}`;
    pop.style.setProperty('--comment-ms', `${COMMENT_POPUP_MS}ms`);
    pop.hidden = false;
    void pop.offsetWidth; // restart the pop-in + timer animations
    pop.classList.add('in');
    popupHideTimer = setTimeout(hideCommentPopup, COMMENT_POPUP_MS);
  }
  function hideCommentPopup() {
    const pop = el.commentPop;
    clearTimeout(popupHideTimer);
    if (pop.hidden) return;
    pop.classList.remove('in');
    pop.classList.add('out');
    popupRemoveTimer = setTimeout(() => { pop.hidden = true; pop.classList.remove('out'); }, 400);
  }

  /* ---------- Jumpscare warning ----------
   * Full-screen "SCAMMER ALERT" that appears at random, unpredictable moments.
   * - Random scheduler with wide, irregular gaps (plus the occasional quick double-scare).
   * - Events (errors, OTP sending, dodges…) only have a small chance to trigger one.
   * - Never overlaps, has a cooldown, and never fires mid Help-streak or after success.
   * - Ignores clicks and never takes focus, so equation input, OTP values,
   *   Help progress and Submit all keep working underneath it. */
  const SCARE_VISIBLE_MS = 2600;
  const SCARE_FADE_MS = 450;
  const SCARE_COOLDOWN_MS = 12000;
  const SCARE_EVENT_CHANCE = 0.2;
  const SCARE_LAYOUTS = ['center', 'tilt', 'stamp', 'split', 'slam'];
  let scareActive = false;
  let lastScareAt = 0;
  let lastLayout = null;
  let scareTimer = null;
  let scareHideTimer = null;
  let scareEndTimer = null;

  function canScare() {
    return !state.done
      && !scareActive
      && document.visibilityState === 'visible'
      && Date.now() - lastScareAt >= SCARE_COOLDOWN_MS
      && !(state.helpCount > 0 && !state.unlocked); // a 2–3 s scare could cost the Help streak
  }

  function jumpscare() {
    if (!canScare()) return false;
    scareActive = true;
    lastScareAt = Date.now();
    state.warnings += 1;
    el.statWarnings.textContent = state.warnings;

    const scare = el.scare;
    const box = el.scareContent;
    const choices = SCARE_LAYOUTS.filter((l) => l !== lastLayout);
    const layout = choices[randomInt(0, choices.length - 1)];
    lastLayout = layout;

    const small = window.innerWidth < 600;
    const spreadX = small ? 3 : 14;
    const spreadY = small ? 10 : 18;
    const rot = layout === 'tilt' ? randomInt(-11, 11) : layout === 'stamp' ? randomInt(-16, -6) : randomInt(-2, 2);
    box.style.setProperty('--x', `${50 + randomInt(-spreadX, spreadX)}%`);
    box.style.setProperty('--y', `${50 + randomInt(-spreadY, spreadY)}%`);
    box.style.setProperty('--rot', `${rot}deg`);
    box.style.setProperty('--dx', '0px');
    box.style.setProperty('--dy', '0px');
    scare.className = `scare layout-${layout}`;
    scare.hidden = false;

    // Shrink to fit if the (rotated) content is bigger than the screen,
    // then nudge it back inside the viewport if the random position pushed it out.
    const m = 8;
    box.style.setProperty('--s', '1');
    const full = box.getBoundingClientRect();
    const fit = Math.min(1, (window.innerWidth - 2 * m) / full.width, (window.innerHeight - 2 * m) / full.height);
    box.style.setProperty('--s', fit.toFixed(3));
    const r = box.getBoundingClientRect();
    let dx = 0, dy = 0;
    if (r.left < m) dx = m - r.left; else if (r.right > window.innerWidth - m) dx = window.innerWidth - m - r.right;
    if (r.top < m) dy = m - r.top; else if (r.bottom > window.innerHeight - m) dy = window.innerHeight - m - r.bottom;
    box.style.setProperty('--dx', `${Math.round(dx)}px`);
    box.style.setProperty('--dy', `${Math.round(dy)}px`);

    void scare.offsetWidth; // restart animations
    scare.classList.add('on');
    playFahhh();

    clearTimeout(scareHideTimer);
    clearTimeout(scareEndTimer);
    scareHideTimer = setTimeout(() => {
      scare.classList.add('out');
      scareEndTimer = setTimeout(() => {
        scare.hidden = true;
        scare.className = 'scare';
        scareActive = false;
      }, SCARE_FADE_MS);
    }, SCARE_VISIBLE_MS);
    return true;
  }

  // Random scheduler: irregular gaps, occasionally a quick follow-up to catch people off guard.
  function scheduleScare(delay) {
    clearTimeout(scareTimer);
    if (state.done) return;
    scareTimer = setTimeout(() => {
      if (!canScare()) { scheduleScare(randomInt(3000, 9000)); return; }
      jumpscare();
      const doubleTap = randomInt(1, 100) <= 15;
      scheduleScare(doubleTap ? SCARE_COOLDOWN_MS + randomInt(500, 4000) : randomInt(15000, 50000));
    }, delay);
  }

  // Existing event hooks (OTP sending, errors, dodges, …) keep calling warn(),
  // which now only *sometimes* sets off a jumpscare.
  function warn() {
    if (Math.random() < SCARE_EVENT_CHANCE) jumpscare();
  }

  const info = (text, label = 'NOTICE', kind = 'info') => toast({ kind, label, text, ttl: 3600 });

  /* ---------- Checklist ---------- */
  function refreshChecklist() {
    const checks = {
      otp: !!state.otp,
      equation: state.computed !== null,
      match: !!state.otp && state.computed === state.otp,
      help: state.unlocked
    };
    for (const li of el.checklist.children) {
      const on = checks[li.dataset.check];
      if (on && !li.classList.contains('done')) {
        li.classList.add('done', 'pulse');
        li.addEventListener('animationend', () => li.classList.remove('pulse'), { once: true });
      } else if (!on) {
        li.classList.remove('done');
      }
    }
    el.otp.classList.toggle('match', checks.match);
  }

  /* ---------- OTP boxes ---------- */
  // Fills exactly one box with one digit.
  function fillBox(i, digit) {
    const box = el.boxes[i];
    box.value = digit;
    box.classList.add('filled');
    box.classList.remove('stale', 'pop');
    void box.offsetWidth;
    box.classList.add('pop');
  }

  function syncComputed() {
    state.computed = state.digits.every((d) => d !== null) ? state.digits.join('') : null;
  }

  function renderProgress() {
    const solved = state.digits.filter((d) => d !== null).length;
    el.eqProgressText.textContent = `${solved}/4 solved`;
    el.eqProgressBar.style.transform = `scaleX(${solved / 4})`;
    el.eqRows.forEach((row, i) => row.classList.toggle('solved', state.digits[i] !== null));
  }

  function clearBoxes() {
    state.digits = [null, null, null, null];
    state.evaluatedTexts = ['', '', '', ''];
    state.computed = null;
    el.eqRows.forEach((row) => { row.querySelector('.eq-result').textContent = ''; });
    el.boxes.forEach((box, i) => {
      box.classList.remove('pop', 'wipe', 'stale');
      void box.offsetWidth;
      box.classList.add('wipe');
      setTimeout(() => { box.value = ''; box.classList.remove('filled'); }, 120 + i * 40);
    });
    renderProgress();
    refreshChecklist();
  }

  /* ---------- Generate OTP ---------- */
  function setGenerateLabel(html) { el.generate.querySelector('.btn-label').innerHTML = html; }

  el.generate.addEventListener('click', () => {
    if (state.generating) return;
    state.generating = true;
    el.generate.disabled = true;
    setGenerateLabel('<span class="spinner" aria-hidden="true"></span> Sending…');
    el.sms.hidden = true;
    el.inbox.hidden = true;
    warn();

    // Simulated delivery delay, the "waiting period".
    const delay = randomInt(1800, 3200);
    const midWarn = setTimeout(warn, Math.floor(delay / 2));
    setTimeout(() => {
      clearTimeout(midWarn);
      state.otp = generateOtp();
      state.generating = false;
      el.generate.disabled = false;
      setGenerateLabel('Generate another OTP');
      showSms();
      if (state.digits.some((d) => d !== null)) {
        el.eqStatus.className = 'eq-status';
        el.eqStatus.textContent = 'New OTP generated. Your equation results may no longer match.';
      }
      refreshChecklist();
    }, delay);
  });

  let smsTimer = null;
  function showSms() {
    el.smsCode.textContent = state.otp;
    el.inbox.hidden = true;
    el.sms.hidden = false;
    el.sms.style.animation = 'none';
    void el.sms.offsetWidth;
    el.sms.style.animation = '';
    clearTimeout(smsTimer);
    smsTimer = setTimeout(hideSms, 12000);
  }
  function hideSms() {
    clearTimeout(smsTimer);
    el.sms.hidden = true;
    if (state.otp && !state.done) el.inbox.hidden = false;
  }
  el.smsClose.addEventListener('click', hideSms);
  el.inbox.addEventListener('click', () => { if (state.otp) showSms(); });

  /* ---------- Equation ---------- */
  // Each box has its own equation. Enter evaluates it, fills only that box,
  // then moves focus to the next unsolved box.
  function rejectEquation(i, message) {
    const wrap = el.eqRows[i].querySelector('.eq-wrap');
    wrap.classList.remove('error');
    void wrap.offsetWidth;
    wrap.classList.add('error');
    el.eqStatus.className = 'eq-status error';
    el.eqStatus.textContent = `Box ${i + 1}: ${message}`;
    el.eqRows[i].querySelector('.eq-result').textContent = '';
    state.attempts += 1;
    warn();
    if (state.attempts % 2 === 1) comment();
  }

  function nextUnsolved(from) {
    for (let k = 1; k <= 4; k++) {
      const j = (from + k) % 4;
      if (state.digits[j] === null) return j;
    }
    return -1;
  }

  el.eqInputs.forEach((input, i) => {
    const row = el.eqRows[i];
    const wrap = row.querySelector('.eq-wrap');

    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const text = input.value;
      const r = evaluateKannada(text);
      wrap.classList.remove('error');

      if (!r.ok) { rejectEquation(i, r.error); return; }
      if (r.value > 9) {
        rejectEquation(i, `The result is ${r.value}. Each box holds a single digit (sonne to ombattu, 0–9).`);
        return;
      }

      const digit = String(r.value);
      state.digits[i] = digit;
      state.evaluatedTexts[i] = text;
      row.querySelector('.eq-result').textContent = `= ${digit}`;
      fillBox(i, digit);
      syncComputed();
      renderProgress();

      if (state.computed !== null) {
        const matches = state.otp && state.computed === state.otp;
        el.eqStatus.className = `eq-status ${state.otp && !matches ? 'error' : 'ok'}`;
        el.eqStatus.textContent = state.otp
          ? (matches ? `All four solved: ${state.computed} matches the OTP.` : `All four solved: ${state.computed} does not match the OTP.`)
          : `All four solved: ${state.computed}. You have not generated an OTP yet.`;
      } else {
        el.eqStatus.className = 'eq-status ok';
        el.eqStatus.textContent = `Box ${i + 1} = ${digit}.`;
      }

      const next = nextUnsolved(i);
      if (next !== -1) el.eqInputs[next].focus();
      if (Math.random() < 0.35) warn();
      refreshChecklist();
    });

    input.addEventListener('input', () => {
      wrap.classList.remove('error');
      if (state.digits[i] !== null && input.value !== state.evaluatedTexts[i]) {
        // Edited after solving: that digit no longer counts until Enter is pressed again.
        state.digits[i] = null;
        el.boxes[i].classList.add('stale');
        row.querySelector('.eq-result').textContent = '';
        syncComputed();
        renderProgress();
        refreshChecklist();
        el.eqStatus.className = 'eq-status';
        el.eqStatus.textContent = `Box ${i + 1} changed. Press Enter to evaluate it again.`;
      }
    });

    input.addEventListener('focus', () => {
      el.boxes.forEach((box, j) => box.classList.toggle('active', j === i));
      el.eqRows.forEach((r, j) => r.classList.toggle('active', j === i));
    });
    input.addEventListener('blur', () => {
      el.boxes[i].classList.remove('active');
      row.classList.remove('active');
    });
  });

  /* ---------- Help challenge ---------- */
  let helpIdleTimer = null;
  const RING_LEN = 94.25;

  function renderHelp() {
    el.helpCount.textContent = `${state.helpCount}/${HELP_TARGET}`;
    el.helpRing.style.strokeDashoffset = String(RING_LEN * (1 - state.helpCount / HELP_TARGET));
  }

  function startDrain() {
    el.helpMeta.classList.remove('draining');
    void el.helpMeta.offsetWidth;
    el.helpMeta.style.setProperty('--drain', `${HELP_IDLE_MS}ms`);
    el.helpMeta.classList.add('draining');
  }

  el.help.addEventListener('click', () => {
    if (state.unlocked) return;
    state.helpCount += 1;
    renderHelp();
    el.help.classList.remove('bump');
    void el.help.offsetWidth;
    el.help.classList.add('bump');
    clearTimeout(helpIdleTimer);

    if (state.helpCount >= HELP_TARGET) {
      state.unlocked = true;
      el.help.disabled = true;
      el.help.classList.add('unlocked');
      el.help.querySelector('.btn-label').textContent = 'Unlocked';
      el.helpMeta.classList.remove('draining');
      el.helpMeta.textContent = 'Submission unlocked. Now catch the button.';
      el.submit.classList.add('unlocked');
      const c = deck.next();
      state.comments += 1;
      el.statComments.textContent = state.comments;
      showCommentPopup({
        label: 'SUBMISSION UNLOCKED',
        meta: `${String(c.dealt).padStart(2, '0')}/${c.total} · round ${c.cycle}`,
        text: c.text,
        variant: 'success-note'
      });
      warn();
      refreshChecklist();
      return;
    }

    comment();
    warn();
    startDrain();
    helpIdleTimer = setTimeout(() => {
      if (state.unlocked || state.helpCount === 0) return;
      state.helpCount = 0;
      renderHelp();
      el.helpMeta.classList.remove('draining');
      clearBoxes();
      el.eqStatus.className = 'eq-status error';
      el.eqStatus.textContent = 'You stopped clicking Help. The OTP boxes were cleared.';
      info('You stopped clicking Help. Counter reset to 0 and the OTP boxes were cleared.', 'RESET', 'error');
      warn();
    }, HELP_IDLE_MS);
  });

  /* ---------- Runaway Submit ---------- */
  let suppressClick = false;

  function shouldDodge() {
    if (!state.unlocked) return Math.random() < 0.85;        // occasionally lets you click so it can reject you
    if (state.dodgesAfterUnlock >= 3) return false;          // eventually gives up
    return Math.random() < 0.7;
  }

  function dodge(pointer) {
    const btn = el.submit;
    const r = btn.getBoundingClientRect();
    if (!btn.classList.contains('loose')) {
      btn.classList.add('loose', 'instant');
      btn.style.left = `${r.left}px`;
      btn.style.top = `${r.top}px`;
      btn.style.width = `${Math.min(r.width, 220)}px`;
      el.submitDock.classList.add('vacated');
      void btn.offsetWidth;
      btn.classList.remove('instant');
    }
    const b = btn.getBoundingClientRect();
    const m = 16;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const maxX = Math.max(m, vw - b.width - m);
    const maxY = Math.max(m, vh - b.height - m);
    const px = pointer ? pointer.x : b.left + b.width / 2;
    const py = pointer ? pointer.y : b.top + b.height / 2;
    const minDist = Math.min(240, Math.max(vw, vh) * 0.35);
    let x = m, y = m;
    for (let i = 0; i < 30; i++) {
      x = randomInt(m, Math.floor(maxX));
      y = randomInt(m, Math.floor(maxY));
      if (Math.hypot(x + b.width / 2 - px, y + b.height / 2 - py) >= minDist) break;
    }
    btn.style.transitionDuration = `${randomInt(280, 650)}ms`;
    btn.style.setProperty('--rot', `${randomInt(-9, 9)}deg`);
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;

    state.dodges += 1;
    if (state.unlocked) state.dodgesAfterUnlock += 1;
    el.statDodges.textContent = state.dodges;
    if (Math.random() < 0.3) comment();
    if (Math.random() < 0.5) warn();
  }

  // Keep a loose button inside the viewport on resize/rotation.
  window.addEventListener('resize', () => {
    const btn = el.submit;
    if (!btn.classList.contains('loose')) return;
    const b = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    btn.style.left = `${Math.max(16, Math.min(b.left, vw - b.width - 16))}px`;
    btn.style.top = `${Math.max(16, Math.min(b.top, window.innerHeight - b.height - 16))}px`;
  });

  // Submit sound: one shared element, so a new press restarts it instead of overlapping.
  const fahhh = new Audio('fahhh.mp3');
  fahhh.preload = 'auto';
  fahhh.volume = 1;
  function playFahhh() {
    fahhh.pause();
    fahhh.currentTime = 0;
    fahhh.volume = 1;
    const p = fahhh.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* autoplay blocked or file missing: stay silent */ });
  }
  // Mouse, touch and pen presses: plays on press, even when the button then runs away.
  el.submit.addEventListener('pointerdown', () => playFahhh());
  // Keyboard activation (Enter/Space) produces a click with detail 0 and no pointerdown.
  el.submit.addEventListener('click', (e) => { if (e.detail === 0) playFahhh(); });

  el.submit.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || state.done) return;
    if (shouldDodge()) dodge({ x: e.clientX, y: e.clientY });
  });
  el.submit.addEventListener('pointerdown', (e) => {
    if (state.done || e.pointerType === 'mouse') return; // mouse decided on hover
    if (shouldDodge()) {
      e.preventDefault();
      suppressClick = true;
      dodge({ x: e.clientX, y: e.clientY });
    }
  });
  el.submit.addEventListener('click', () => {
    if (suppressClick) { suppressClick = false; return; }
    verify();
  });

  /* ---------- Verification ---------- */
  function verify() {
    if (state.done) return;
    let problem = null;
    if (!state.otp) problem = 'Generate an OTP first.';
    else if (state.computed === null) problem = 'Solve all four equations, pressing Enter on each.';
    else if (state.computed !== state.otp) problem = `Your equations give ${state.computed}, but the OTP is not that.`;
    else if (!state.unlocked) problem = `Click Help ${HELP_TARGET} times in a row to unlock submission.`;

    if (problem) {
      state.attempts += 1;
      info(problem, 'VERIFICATION FAILED', 'error');
      comment();
      warn();
      el.card.classList.remove('shake');
      void el.card.offsetWidth;
      el.card.classList.add('shake');
      if (state.unlocked) dodge(null); // and it runs away again
      return;
    }
    succeed();
  }

  function succeed() {
    state.done = true;
    clearTimeout(scareTimer);
    clearTimeout(helpIdleTimer);
    hideSms();
    el.inbox.hidden = true;
    el.toasts.innerHTML = '';
    clearTimeout(popupHideTimer);
    clearTimeout(popupRemoveTimer);
    el.commentPop.hidden = true;
    const stats = [
      ['OTP', state.otp],
      ['Warnings survived', state.warnings],
      ['Comments absorbed', state.comments],
      ['Submit escapes', state.dodges],
      ['Failed attempts', state.attempts]
    ];
    el.successStats.replaceChildren(...stats.map(([k, v]) => {
      const d = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      d.append(dt, dd);
      return d;
    }));
    el.success.hidden = false;
    el.restart.focus();
    confetti();
  }

  el.restart.addEventListener('click', () => window.location.reload());

  function confetti() {
    const cv = el.confetti;
    const ctx = cv.getContext('2d');
    if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    resize();
    const colors = ['#15130f', '#e8381f', '#fffdf7', '#1f8a4c'];
    const parts = Array.from({ length: 160 }, () => ({
      x: Math.random() * cv.width,
      y: -Math.random() * cv.height,
      w: (6 + Math.random() * 8) * dpr,
      h: (8 + Math.random() * 12) * dpr,
      vy: (2 + Math.random() * 4) * dpr,
      vx: (Math.random() - 0.5) * 2 * dpr,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.2,
      c: colors[Math.floor(Math.random() * colors.length)]
    }));
    const start = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y > cv.height && t - start < 4000) { p.y = -p.h; p.x = Math.random() * cv.width; }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (t - start < 7000) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, cv.width, cv.height);
    })(start);
  }

  /* ---------- Random interactions ---------- */
  el.boxes.forEach((box, i) => box.addEventListener('pointerdown', () => {
    if (Math.random() < 0.5) warn();
    el.eqInputs[i].focus();
  }));

  /* ---------- Init ---------- */
  renderHelp();
  renderProgress();
  refreshChecklist();
  scheduleScare(randomInt(9000, 22000)); // first scare: some time after arrival, never at a fixed moment

  // Test hook for automated checks (read-only snapshot).
  window.__dumbathon = { state, deck, COMMENTS, jumpscare };
})();
