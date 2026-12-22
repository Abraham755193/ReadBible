(() => {
  'use strict';

  const STORAGE_KEY = 'readbible_odb_v1';
  const SCHEDULE = window.READING_SCHEDULE || [];
  const BOOKS = window.BIBLE_BOOKS || [];
  const SCHEDULE_BY_ID = new Map(SCHEDULE.map(item => [item.id, item]));

  // State
  let state = loadState();
  const todayInfo = getTodayInfo();
  let focusedDayId = todayInfo.id;
  let activeMonth = SCHEDULE_BY_ID.get(focusedDayId)?.month || 1;
  let activeFilter = 'all';
  let searchQuery = '';
  let currentView = 'daily';

  // DOM Elements
  const els = {
    tabDaily: document.getElementById('tab-daily'),
    tabBooks: document.getElementById('tab-books'),
    viewDaily: document.getElementById('view-daily'),
    viewBooks: document.getElementById('view-books'),
    btnTheme: document.getElementById('btn-theme'),
    iconMoon: document.getElementById('icon-moon'),
    iconSun: document.getElementById('icon-sun'),
    btnSettings: document.getElementById('btn-settings'),

    focusBadge: document.getElementById('focus-badge'),
    focusDateHeading: document.getElementById('focus-date-heading'),
    focusDayCount: document.getElementById('focus-day-count'),
    leapNotice: document.getElementById('leap-day-notice'),
    btnPrevDay: document.getElementById('btn-prev-day'),
    btnJumpToday: document.getElementById('btn-jump-today'),
    btnNextDay: document.getElementById('btn-next-day'),

    focusOtBox: document.getElementById('focus-ot-box'),
    focusOtCheck: document.getElementById('focus-ot-check'),
    focusOtRef: document.getElementById('focus-ot-ref'),
    focusOtLink: document.getElementById('focus-ot-link'),

    focusNtBox: document.getElementById('focus-nt-box'),
    focusNtCheck: document.getElementById('focus-nt-check'),
    focusNtRef: document.getElementById('focus-nt-ref'),
    focusNtLink: document.getElementById('focus-nt-link'),

    focusNoteInput: document.getElementById('focus-note-input'),
    btnCompleteDay: document.getElementById('btn-complete-day'),
    btnCompleteText: document.getElementById('btn-complete-text'),

    statTotal: document.getElementById('stat-total'),
    statPercent: document.getElementById('stat-percent'),
    statStreak: document.getElementById('stat-streak'),
    statTestaments: document.getElementById('stat-testaments'),
    mainProgressTrack: document.getElementById('main-progress-track'),
    mainProgressFill: document.getElementById('main-progress-fill'),
    yearHeatmap: document.getElementById('year-heatmap'),

    monthTabs: document.getElementById('month-tabs'),
    searchInput: document.getElementById('search-input'),
    filterPills: document.querySelectorAll('.filter-pill'),
    listHeading: document.getElementById('list-heading'),
    btnMarkMonth: document.getElementById('btn-mark-month'),
    scheduleList: document.getElementById('schedule-list'),

    booksGridOt: document.getElementById('books-grid-ot'),
    booksGridNt: document.getElementById('books-grid-nt'),

    btnCloudSync: document.getElementById('btn-cloud-sync'),
    headerSyncText: document.getElementById('header-sync-text'),
    modalSyncBadge: document.getElementById('modal-sync-badge'),
    modalSyncTime: document.getElementById('modal-sync-time'),
    btnDriveConnect: document.getElementById('btn-drive-connect'),
    btnDriveSyncNow: document.getElementById('btn-drive-sync-now'),
    btnDriveDisconnect: document.getElementById('btn-drive-disconnect'),
    clientIdDetails: document.getElementById('client-id-details'),
    inputGoogleClientId: document.getElementById('input-google-client-id'),
    btnSaveClientId: document.getElementById('btn-save-client-id'),

    settingsModal: document.getElementById('settings-modal'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    catchupDateInput: document.getElementById('catchup-date-input'),
    btnCatchup: document.getElementById('btn-catchup'),
    btnExport: document.getElementById('btn-export'),
    inputImport: document.getElementById('input-import'),
    btnReset: document.getElementById('btn-reset'),
    toast: document.getElementById('toast'),
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          progress: parsed.progress || {},
          notes: parsed.notes || {},
          progressMeta: parsed.progressMeta || {},
          notesMeta: parsed.notesMeta || {},
          theme: parsed.theme || 'light',
        };
      }
    } catch (e) {
      console.warn('Failed to load state:', e);
    }
    return { progress: {}, notes: {}, progressMeta: {}, notesMeta: {}, theme: 'light' };
  }

  function saveState({ sync = false } = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Failed to save state:', e);
    }
    if (sync) {
      scheduleCloudUpload();
    }
  }

  function getTodayInfo() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const isLeapDay = (m === 2 && d === 29);
    const id = isLeapDay ? '02-28' : `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const yyyy = now.getFullYear();
    const isoDate = `${yyyy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { id, month: m, day: d, isLeapDay, isoDate };
  }

  function getDayStatus(dayId) {
    const entry = state.progress[dayId];
    const ot = Boolean(entry && entry.ot);
    const nt = Boolean(entry && entry.nt);
    return { ot, nt, done: ot && nt, partial: (ot || nt) && !(ot && nt) };
  }

  function setDayPart(dayId, part, value) {
    const current = state.progress[dayId] || { ot: false, nt: false };
    const updated = { ...current, [part]: value };
    if (!updated.ot && !updated.nt) {
      delete state.progress[dayId];
    } else {
      state.progress[dayId] = updated;
    }
    state.progressMeta[dayId] = Date.now();
    saveState({ sync: true });
  }

  function setDayComplete(dayId, value) {
    if (value) {
      state.progress[dayId] = { ot: true, nt: true };
    } else {
      delete state.progress[dayId];
    }
    state.progressMeta[dayId] = Date.now();
    saveState({ sync: true });
  }

  function buildBibleUrl(osis, chap) {
    return `https://www.bible.com/zh-TW/bible/46/${osis}.${chap}.CUNP`;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      els.iconMoon.classList.add('hidden');
      els.iconSun.classList.remove('hidden');
    } else {
      els.iconMoon.classList.remove('hidden');
      els.iconSun.classList.add('hidden');
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 2400);
  }

  function calculateStats() {
    let completedDays = 0;
    let otDone = 0;
    let ntDone = 0;

    for (const day of SCHEDULE) {
      const st = getDayStatus(day.id);
      if (st.done) completedDays++;
      if (st.ot) otDone++;
      if (st.nt) ntDone++;
    }

    // Calculate streak ending at today (or yesterday if today not yet done)
    const todayIndex = SCHEDULE.findIndex(d => d.id === todayInfo.id);
    let streak = 0;
    if (todayIndex !== -1) {
      let idx = todayIndex;
      if (!getDayStatus(SCHEDULE[idx].id).done && idx > 0 && getDayStatus(SCHEDULE[idx - 1].id).done) {
        idx -= 1;
      }
      while (idx >= 0 && getDayStatus(SCHEDULE[idx].id).done) {
        streak++;
        idx--;
      }
    }

    const rawPct = (completedDays / SCHEDULE.length) * 100;
    const percent = completedDays === 0 ? '0' : (completedDays === SCHEDULE.length ? '100' : rawPct.toFixed(1).replace(/\.0$/, ''));
    return { completedDays, otDone, ntDone, streak, percent };
  }

  function renderFocusedDay() {
    const item = SCHEDULE_BY_ID.get(focusedDayId);
    if (!item) return;

    const st = getDayStatus(item.id);
    const isToday = item.id === todayInfo.id;

    els.focusDateHeading.textContent = `${item.month}月${item.day}日`;
    els.focusDayCount.textContent = `第 ${item.dayOfYear} / 365 天`;

    if (todayInfo.isLeapDay && isToday) {
      els.leapNotice.classList.remove('hidden');
    } else {
      els.leapNotice.classList.add('hidden');
    }

    if (st.done) {
      els.focusBadge.textContent = isToday ? '今日已完成' : '已完成';
      els.focusBadge.classList.add('is-done');
    } else {
      els.focusBadge.textContent = isToday ? '今日進度' : '選定日期';
      els.focusBadge.classList.remove('is-done');
    }

    els.focusOtRef.textContent = item.ot;
    els.focusOtCheck.checked = st.ot;
    els.focusOtBox.classList.toggle('completed', st.ot);
    els.focusOtLink.href = buildBibleUrl(item.otOsis, item.otStartChap);

    els.focusNtRef.textContent = item.nt;
    els.focusNtCheck.checked = st.nt;
    els.focusNtBox.classList.toggle('completed', st.nt);
    els.focusNtLink.href = buildBibleUrl(item.ntOsis, item.ntStartChap);

    els.focusNoteInput.value = state.notes[item.id] || '';

    els.btnCompleteDay.classList.toggle('is-done', st.done);
    els.btnCompleteText.textContent = st.done ? '已完成本日讀經' : (isToday ? '標記今日完成' : '標記本日完成');
  }

  function renderStatsAndHeatmap() {
    const stats = calculateStats();
    els.statTotal.textContent = `${stats.completedDays} / 365 天`;
    els.statPercent.textContent = `${stats.percent}%`;
    els.statStreak.textContent = `${stats.streak} 天`;
    els.statTestaments.textContent = `${stats.otDone} / ${stats.ntDone}`;
    els.mainProgressTrack.setAttribute('aria-valuenow', String(stats.completedDays));
    els.mainProgressFill.style.width = `${stats.percent}%`;

    // Render 365-day heatmap grouped by 12 months
    const frag = document.createDocumentFragment();
    for (let m = 1; m <= 12; m++) {
      const monthWrap = document.createElement('div');
      monthWrap.className = 'heatmap-month';

      const label = document.createElement('span');
      label.className = 'heatmap-month-label';
      label.textContent = `${m}月`;
      monthWrap.appendChild(label);

      const cells = document.createElement('div');
      cells.className = 'heatmap-cells';

      const monthDays = SCHEDULE.filter(d => d.month === m);
      for (const day of monthDays) {
        const st = getDayStatus(day.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hm-cell';
        if (st.done) btn.classList.add('done');
        else if (st.partial) btn.classList.add('partial');
        if (day.id === todayInfo.id) btn.classList.add('is-today');

        btn.title = `${day.month}月${day.day}日｜${day.ot}；${day.nt}`;
        btn.setAttribute('aria-label', btn.title);
        btn.addEventListener('click', () => {
          focusedDayId = day.id;
          activeMonth = day.month;
          searchQuery = '';
          els.searchInput.value = '';
          renderAll();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        cells.appendChild(btn);
      }

      monthWrap.appendChild(cells);
      frag.appendChild(monthWrap);
    }
    els.yearHeatmap.replaceChildren(frag);
  }

  function renderMonthTabs() {
    const frag = document.createDocumentFragment();
    for (let m = 1; m <= 12; m++) {
      const monthDays = SCHEDULE.filter(d => d.month === m);
      const doneCount = monthDays.filter(d => getDayStatus(d.id).done).length;
      const isComplete = doneCount === monthDays.length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'month-tab';
      if (m === activeMonth && !searchQuery) btn.classList.add('active');
      if (isComplete) btn.classList.add('month-complete');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(m === activeMonth && !searchQuery));

      btn.innerHTML = `<span class="month-tab-name">${m}月</span><span class="month-tab-count">${doneCount}/${monthDays.length}</span>`;
      btn.addEventListener('click', () => {
        activeMonth = m;
        searchQuery = '';
        els.searchInput.value = '';
        renderMonthTabs();
        renderScheduleList();
      });
      frag.appendChild(btn);
    }
    els.monthTabs.replaceChildren(frag);
  }

  function renderScheduleList() {
    const q = searchQuery.trim();
    let items = q
      ? SCHEDULE.filter(d => d.ot.includes(q) || d.nt.includes(q) || `${d.month}月${d.day}日`.includes(q))
      : SCHEDULE.filter(d => d.month === activeMonth);

    if (activeFilter === 'unread') {
      items = items.filter(d => !getDayStatus(d.id).done);
    } else if (activeFilter === 'done') {
      items = items.filter(d => getDayStatus(d.id).done);
    } else if (activeFilter === 'notes') {
      items = items.filter(d => Boolean(state.notes[d.id] && state.notes[d.id].trim()));
    }

    if (q) {
      els.listHeading.textContent = `搜尋「${q}」結果（共 ${items.length} 天）`;
      els.btnMarkMonth.classList.add('hidden');
    } else {
      els.listHeading.textContent = `${activeMonth} 月讀經表`;
      els.btnMarkMonth.classList.remove('hidden');
      const monthDays = SCHEDULE.filter(d => d.month === activeMonth);
      const allDone = monthDays.every(d => getDayStatus(d.id).done);
      els.btnMarkMonth.textContent = allDone ? '取消本月全部標記' : '將本月全部標記為已完成';
    }

    if (items.length === 0) {
      els.scheduleList.innerHTML = `<div class="empty-state">目前篩選條件下沒有符合的讀經紀錄。</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const st = getDayStatus(item.id);
      const hasNote = Boolean(state.notes[item.id] && state.notes[item.id].trim());
      const isToday = item.id === todayInfo.id;

      const row = document.createElement('div');
      row.className = 'day-row';
      if (isToday) row.classList.add('is-today');
      if (st.done) row.classList.add('is-done');

      // Date button
      const dateBtn = document.createElement('button');
      dateBtn.type = 'button';
      dateBtn.className = 'row-date-btn';
      dateBtn.title = '在上方檢視此日詳情';
      dateBtn.innerHTML = `<span class="row-date-main">${item.month}/${item.day}</span><span class="row-date-sub">Day ${item.dayOfYear}</span>`;
      dateBtn.addEventListener('click', () => {
        focusedDayId = item.id;
        renderFocusedDay();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      // OT passage
      const otWrap = createRowPassage(item, 'ot', st.ot);
      // NT passage
      const ntWrap = createRowPassage(item, 'nt', st.nt);

      // Actions
      const actions = document.createElement('div');
      actions.className = 'row-actions';

      const noteBtn = document.createElement('button');
      noteBtn.type = 'button';
      noteBtn.className = `row-note-btn${hasNote ? ' has-note' : ''}`;
      noteBtn.textContent = hasNote ? '有筆記' : '筆記';
      noteBtn.addEventListener('click', () => {
        focusedDayId = item.id;
        renderFocusedDay();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => els.focusNoteInput.focus(), 250);
      });

      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = `row-done-btn${st.done ? ' is-done' : ''}`;
      doneBtn.textContent = st.done ? '已完成' : '完成';
      doneBtn.addEventListener('click', () => {
        setDayComplete(item.id, !st.done);
        renderAll();
      });

      actions.append(noteBtn, doneBtn);
      row.append(dateBtn, otWrap, ntWrap, actions);
      frag.appendChild(row);
    }

    els.scheduleList.replaceChildren(frag);
  }

  function createRowPassage(item, part, isChecked) {
    const wrap = document.createElement('div');
    wrap.className = 'row-passage';

    const label = document.createElement('label');
    label.className = `row-passage-label${isChecked ? ' checked' : ''}`;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'sr-only';
    input.checked = isChecked;
    input.addEventListener('change', () => {
      setDayPart(item.id, part, input.checked);
      renderAll();
    });

    const box = document.createElement('span');
    box.className = 'custom-check';
    box.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.className = 'row-passage-text';
    text.textContent = part === 'ot' ? item.ot : item.nt;

    label.append(input, box, text);

    const link = document.createElement('a');
    link.className = 'row-ext-link';
    link.href = part === 'ot'
      ? buildBibleUrl(item.otOsis, item.otStartChap)
      : buildBibleUrl(item.ntOsis, item.ntStartChap);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = `線上閱讀 ${text.textContent}`;
    link.textContent = '↗';

    wrap.append(label, link);
    return wrap;
  }

  function renderBooksView() {
    const otFrag = document.createDocumentFragment();
    const ntFrag = document.createDocumentFragment();

    for (const book of BOOKS) {
      const isOt = book.testament === 'OT';
      const matchingDays = SCHEDULE.filter(d => (isOt ? d.otBook : d.ntBook) === book.name);
      const doneDays = matchingDays.filter(d => {
        const st = getDayStatus(d.id);
        return isOt ? st.ot : st.nt;
      }).length;
      const totalDays = matchingDays.length;
      const pct = totalDays > 0 ? Math.round((doneDays / totalDays) * 100) : 0;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `book-card${doneDays === totalDays && totalDays > 0 ? ' book-done' : ''}`;
      card.innerHTML = `
        <div class="book-card-top">
          <span class="book-name">${book.name}</span>
          <span class="book-stat">${doneDays}/${totalDays} 次</span>
        </div>
        <div class="book-bar">
          <div class="book-bar-fill" style="width: ${pct}%"></div>
        </div>
      `;
      card.addEventListener('click', () => {
        switchView('daily');
        searchQuery = book.name;
        els.searchInput.value = book.name;
        activeFilter = 'all';
        els.filterPills.forEach(p => p.classList.toggle('active', p.dataset.filter === 'all'));
        renderMonthTabs();
        renderScheduleList();
        document.getElementById('schedule-list-header').scrollIntoView({ behavior: 'smooth' });
      });

      if (isOt) otFrag.appendChild(card);
      else ntFrag.appendChild(card);
    }

    els.booksGridOt.replaceChildren(otFrag);
    els.booksGridNt.replaceChildren(ntFrag);
  }

  function switchView(view) {
    currentView = view;
    const isDaily = view === 'daily';
    els.viewDaily.classList.toggle('hidden', !isDaily);
    els.viewBooks.classList.toggle('hidden', isDaily);
    els.tabDaily.classList.toggle('active', isDaily);
    els.tabBooks.classList.toggle('active', !isDaily);
    els.tabDaily.setAttribute('aria-selected', String(isDaily));
    els.tabBooks.setAttribute('aria-selected', String(!isDaily));
    if (!isDaily) renderBooksView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAll() {
    renderFocusedDay();
    renderStatsAndHeatmap();
    renderMonthTabs();
    renderScheduleList();
    if (currentView === 'books') renderBooksView();
  }

  // Event Listeners
  els.tabDaily.addEventListener('click', () => switchView('daily'));
  els.tabBooks.addEventListener('click', () => switchView('books'));

  els.btnTheme.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    saveState();
  });

  els.btnPrevDay.addEventListener('click', () => {
    const idx = SCHEDULE.findIndex(d => d.id === focusedDayId);
    const prevIdx = idx > 0 ? idx - 1 : SCHEDULE.length - 1;
    focusedDayId = SCHEDULE[prevIdx].id;
    renderFocusedDay();
  });

  els.btnNextDay.addEventListener('click', () => {
    const idx = SCHEDULE.findIndex(d => d.id === focusedDayId);
    const nextIdx = idx < SCHEDULE.length - 1 ? idx + 1 : 0;
    focusedDayId = SCHEDULE[nextIdx].id;
    renderFocusedDay();
  });

  els.btnJumpToday.addEventListener('click', () => {
    focusedDayId = todayInfo.id;
    activeMonth = SCHEDULE_BY_ID.get(focusedDayId)?.month || 1;
    searchQuery = '';
    els.searchInput.value = '';
    renderAll();
  });

  els.focusOtCheck.addEventListener('change', () => {
    setDayPart(focusedDayId, 'ot', els.focusOtCheck.checked);
    renderAll();
  });

  els.focusNtCheck.addEventListener('change', () => {
    setDayPart(focusedDayId, 'nt', els.focusNtCheck.checked);
    renderAll();
  });

  els.btnCompleteDay.addEventListener('click', () => {
    const st = getDayStatus(focusedDayId);
    setDayComplete(focusedDayId, !st.done);
    renderAll();
    showToast(!st.done ? '太棒了！已標記本日讀經完成' : '已取消本日完成標記');
  });

  let noteSaveTimer = null;
  els.focusNoteInput.addEventListener('input', () => {
    const val = els.focusNoteInput.value;
    if (val.trim()) {
      state.notes[focusedDayId] = val;
    } else {
      delete state.notes[focusedDayId];
    }
    state.notesMeta[focusedDayId] = Date.now();
    saveState({ sync: true });
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => {
      renderScheduleList();
    }, 300);
  });

  els.searchInput.addEventListener('input', () => {
    searchQuery = els.searchInput.value;
    renderMonthTabs();
    renderScheduleList();
  });

  els.filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      activeFilter = pill.dataset.filter;
      els.filterPills.forEach(p => p.classList.toggle('active', p === pill));
      renderScheduleList();
    });
  });

  els.btnMarkMonth.addEventListener('click', () => {
    const monthDays = SCHEDULE.filter(d => d.month === activeMonth);
    const allDone = monthDays.every(d => getDayStatus(d.id).done);
    for (const day of monthDays) {
      setDayComplete(day.id, !allDone);
    }
    renderAll();
    showToast(!allDone ? `已將 ${activeMonth} 月全部標記為完成` : `已取消 ${activeMonth} 月完成標記`);
  });

  // Google Drive Sync UI & Orchestration
  let cloudSyncTimer = null;
  let isSyncing = false;

  function formatSyncTime(isoStr) {
    if (!isoStr) return '';
    try {
      return new Date(isoStr).toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoStr;
    }
  }

  function renderSyncUI(statusOverride = null) {
    if (!window.DriveSync) return;
    const meta = window.DriveSync.getSyncMeta();
    const hasClientId = Boolean(window.DriveSync.getClientId());
    const tokenOk = window.DriveSync.isTokenValid();

    els.btnCloudSync.classList.remove('is-synced', 'is-syncing');
    els.modalSyncBadge.classList.remove('is-connected', 'is-warn');

    if (statusOverride === 'syncing' || isSyncing) {
      els.headerSyncText.textContent = '同步中...';
      els.btnCloudSync.classList.add('is-syncing');
      els.modalSyncBadge.textContent = '同步中...';
    } else if (meta.enabled && tokenOk) {
      els.headerSyncText.textContent = '已同步';
      els.btnCloudSync.classList.add('is-synced');
      els.modalSyncBadge.textContent = '已連結';
      els.modalSyncBadge.classList.add('is-connected');
    } else if (meta.enabled && !tokenOk) {
      els.headerSyncText.textContent = '重新授權同步';
      els.modalSyncBadge.textContent = '需重新授權';
      els.modalSyncBadge.classList.add('is-warn');
    } else {
      els.headerSyncText.textContent = '雲端同步';
      els.modalSyncBadge.textContent = '未連結';
    }

    if (meta.lastSyncedAt) {
      els.modalSyncTime.textContent = `上次同步：${formatSyncTime(meta.lastSyncedAt)}`;
      els.modalSyncTime.classList.remove('hidden');
    } else {
      els.modalSyncTime.classList.add('hidden');
    }

    els.btnDriveConnect.classList.toggle('hidden', meta.enabled && tokenOk);
    els.btnDriveConnect.textContent = meta.enabled ? '重新授權 Google 雲端硬碟' : '連結 Google 雲端硬碟';
    els.btnDriveSyncNow.classList.toggle('hidden', !(meta.enabled && tokenOk));
    els.btnDriveDisconnect.classList.toggle('hidden', !meta.enabled);

    if (!hasClientId && !els.inputGoogleClientId.value) {
      els.clientIdDetails.open = false;
    }
    els.inputGoogleClientId.value = window.DriveSync.getClientId();
  }

  async function performCloudSync({ interactive = false } = {}) {
    if (!window.DriveSync || isSyncing) return;

    const clientId = window.DriveSync.getClientId();
    if (!clientId) {
      if (interactive) {
        els.settingsModal.showModal();
        els.clientIdDetails.open = true;
        showToast('請先設定 Google OAuth Client ID');
      }
      return;
    }

    isSyncing = true;
    renderSyncUI('syncing');

    try {
      if (!window.DriveSync.isTokenValid()) {
        if (!interactive) {
          isSyncing = false;
          renderSyncUI();
          return;
        }
        window.DriveSync.startRedirectAuth({ prompt: 'select_account' });
        return;
      }

      const cloudState = await window.DriveSync.downloadCloudState();
      const merged = window.DriveSync.mergeStates(state, cloudState);

      state.progress = merged.progress;
      state.notes = merged.notes;
      state.progressMeta = merged.progressMeta;
      state.notesMeta = merged.notesMeta;
      saveState({ sync: false });
      renderAll();

      await window.DriveSync.uploadCloudState({
        app: 'ReadBible-ODB',
        updatedAt: new Date().toISOString(),
        progress: state.progress,
        notes: state.notes,
        progressMeta: state.progressMeta,
        notesMeta: state.notesMeta,
      });

      window.DriveSync.saveSyncMeta({
        enabled: true,
        lastSyncedAt: new Date().toISOString(),
      });

      if (interactive) {
        showToast('已與您的 Google 雲端硬碟完成同步');
      }
    } catch (err) {
      console.warn('Cloud sync error:', err);
      if (err && err.code === 'AUTH_EXPIRED') {
        if (interactive) showToast('Google 授權已過期，請重新連結');
      } else if (interactive) {
        showToast(err?.message || '雲端同步失敗，請稍後再試');
      }
    } finally {
      isSyncing = false;
      renderSyncUI();
    }
  }

  function scheduleCloudUpload() {
    if (!window.DriveSync) return;
    const meta = window.DriveSync.getSyncMeta();
    if (!meta.enabled || !window.DriveSync.isTokenValid()) return;

    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      performCloudSync({ interactive: false });
    }, 1500);
  }

  els.btnCloudSync.addEventListener('click', () => {
    const meta = window.DriveSync ? window.DriveSync.getSyncMeta() : { enabled: false };
    if (window.DriveSync && window.DriveSync.getClientId() && (!meta.enabled || !window.DriveSync.isTokenValid())) {
      performCloudSync({ interactive: true });
    } else {
      els.catchupDateInput.value = todayInfo.isoDate;
      renderSyncUI();
      els.settingsModal.showModal();
    }
  });

  els.btnDriveConnect.addEventListener('click', () => {
    performCloudSync({ interactive: true });
  });

  els.btnDriveSyncNow.addEventListener('click', () => {
    performCloudSync({ interactive: true });
  });

  els.btnDriveDisconnect.addEventListener('click', () => {
    if (!window.DriveSync) return;
    window.DriveSync.disconnect();
    renderSyncUI();
    showToast('已中斷與 Google 雲端硬碟的連結（本機資料已保留）');
  });

  els.btnSaveClientId.addEventListener('click', () => {
    if (!window.DriveSync) return;
    window.DriveSync.setCustomClientId(els.inputGoogleClientId.value);
    renderSyncUI();
    showToast('已儲存 Google OAuth Client ID');
  });

  // Modal Controls
  els.btnSettings.addEventListener('click', () => {
    els.catchupDateInput.value = todayInfo.isoDate;
    renderSyncUI();
    els.settingsModal.showModal();
  });

  els.btnCloseModal.addEventListener('click', () => els.settingsModal.close());
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) els.settingsModal.close();
  });

  els.btnCatchup.addEventListener('click', () => {
    const val = els.catchupDateInput.value;
    if (!val) return;
    const [, mm, dd] = val.split('-').map(Number);
    const targetId = (mm === 2 && dd === 29) ? '02-28' : `${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    const targetIdx = SCHEDULE.findIndex(d => d.id === targetId);
    if (targetIdx === -1) return;

    const now = Date.now();
    for (let i = 0; i <= targetIdx; i++) {
      const id = SCHEDULE[i].id;
      state.progress[id] = { ot: true, nt: true };
      state.progressMeta[id] = now;
    }
    saveState({ sync: true });
    renderAll();
    els.settingsModal.close();
    showToast(`已將 ${mm}月${dd}日 前的進度標記為完成`);
  });

  els.btnExport.addEventListener('click', () => {
    const payload = {
      app: 'ReadBible-ODB',
      exportedAt: new Date().toISOString(),
      progress: state.progress,
      notes: state.notes,
      progressMeta: state.progressMeta,
      notesMeta: state.notesMeta,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `readbible-backup-${todayInfo.isoDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出進度備份檔案');
  });

  els.inputImport.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (parsed && typeof parsed.progress === 'object') {
          const now = Date.now();
          state.progress = parsed.progress || {};
          state.notes = parsed.notes || {};
          state.progressMeta = parsed.progressMeta || Object.fromEntries(Object.keys(state.progress).map(k => [k, now]));
          state.notesMeta = parsed.notesMeta || Object.fromEntries(Object.keys(state.notes).map(k => [k, now]));
          saveState({ sync: true });
          renderAll();
          els.settingsModal.close();
          showToast('已成功還原讀經進度與筆記');
        } else {
          showToast('檔案格式不正確');
        }
      } catch {
        showToast('無法讀取備份檔案');
      }
      els.inputImport.value = '';
    };
    reader.readAsText(file);
  });

  els.btnReset.addEventListener('click', () => {
    if (window.confirm('確定要清除所有已勾選的讀經進度與靈修筆記嗎？此動作無法復原。')) {
      const now = Date.now();
      for (const id of Object.keys(state.progress)) {
        state.progressMeta[id] = now;
      }
      for (const id of Object.keys(state.notes)) {
        state.notesMeta[id] = now;
      }
      state.progress = {};
      state.notes = {};
      saveState({ sync: true });
      renderAll();
      els.settingsModal.close();
      showToast('已清除全部進度紀錄');
    }
  });

  // Init
  applyTheme(state.theme);
  const oauthResult = window.DriveSync ? window.DriveSync.consumeRedirectCallback() : { handled: false };
  renderSyncUI();
  renderAll();
  if (oauthResult.handled) {
    if (oauthResult.ok) {
      performCloudSync({ interactive: true });
    } else {
      showToast(oauthResult.error || 'Google 授權失敗，請重試');
    }
  }
})();
