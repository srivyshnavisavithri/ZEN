/* ==========================================================================
   ZEN — Main Window Application Logic
   ========================================================================== */

(function () {
  const { icon } = window.ZenIcons;
  const {
    MONTHS_FULL,
    MONTHS_SHORT,
    WEEKDAYS,
    CATEGORY_PALETTE,
    setCategories,
    getCategories,
    getCategoryMeta,
    categoryClass,
    categoryStyleAttr,
    categoryColorVars,
    toDateStr,
    getTodayStr,
    parseDateStr,
    formatInspectorDate,
    getDaysInMonth,
    getFirstDayOfWeek,
    getMonthPrefix,
    escapeHtml,
    calculateStreak,
    sortTasksByTime,
    sortTasksForDisplay,
    captureTaskPositions,
    playTaskReorder,
    showBridgeMissingNotice
  } = window.ZenUtils;

  const isMac = navigator.platform.toUpperCase().includes('MAC');

  // Application State
  const now = new Date();
  let appState = { tasks: [], settings: {} };
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth();
  let selectedDate = getTodayStr();
  let activeCategory = 'All';
  let openMenuTaskId = null;
  let isAiBusy = false;

  // DOM References
  const elPrevMonth = document.getElementById('btn-prev-month');
  const elNextMonth = document.getElementById('btn-next-month');
  const elMonthTabs = document.getElementById('month-tabs');
  const elYearInput = document.getElementById('year-input');
  const elStatDone = document.getElementById('stat-done');
  const elStatPending = document.getElementById('stat-pending');
  const elBtnPasteWork = document.getElementById('btn-paste-work');
  const elPasteWorkIcon = document.getElementById('paste-work-icon');
  const elBtnDarkMode = document.getElementById('btn-dark-mode');
  const elBtnToggleWidget = document.getElementById('btn-toggle-widget');
  const elBtnSettings = document.getElementById('btn-settings');

  const elDaysBadge = document.getElementById('days-in-month-badge');
  const elMonthYearTitle = document.getElementById('planner-month-year');
  const elFilterChips = document.getElementById('filter-chips');
  const elWeekdayBand = document.getElementById('weekday-band');
  const elCalendarGrid = document.getElementById('calendar-grid');
  const elLegendRow = document.getElementById('legend-row');
  const elFooterHint = document.getElementById('footer-hint');

  const elInspectorDate = document.getElementById('inspector-date');
  const elInspectorDoneBadge = document.getElementById('inspector-done-badge');
  const elBtnCarryOver = document.getElementById('btn-carry-over');
  const elInspectorTaskList = document.getElementById('inspector-task-list');
  const elQuickTitle = document.getElementById('quick-add-title');
  const elQuickCategory = document.getElementById('quick-add-category');
  const elQuickTime = document.getElementById('quick-add-time');
  const elBtnAddDay = document.getElementById('btn-add-day');

  const elStreakIconBox = document.getElementById('streak-icon-box');
  const elStreakSub = document.getElementById('streak-sub');
  const elStreakBadge = document.getElementById('streak-badge');

  const elAiIconBox = document.getElementById('ai-icon-box');
  const elAiStatusLine = document.getElementById('ai-status-line');
  const elAiActiveBadge = document.getElementById('ai-active-badge');
  const elBtnAiAutosplit = document.getElementById('btn-ai-autosplit');
  const elBtnAiBalance = document.getElementById('btn-ai-balance');
  const elBtnAiCarryover = document.getElementById('btn-ai-carryover');
  const elAiCommandInput = document.getElementById('ai-command-input');
  const elAiKbdHint = document.getElementById('ai-kbd-hint');
  const elBtnAiSend = document.getElementById('btn-ai-send');

  const elToastContainer = document.getElementById('toast-container');
  const elModalBackdrop = document.getElementById('modal-backdrop');
  const elModalDialog = document.getElementById('modal-dialog');
  const elModalEyebrow = document.getElementById('modal-eyebrow');
  const elModalTitle = document.getElementById('modal-title');
  const elModalCloseBtn = document.getElementById('modal-close-btn');
  const elModalBody = document.getElementById('modal-body');
  const elModalFooter = document.getElementById('modal-footer');

  // ========================================================================
  // Static Icon & Chrome Initialization
  // ========================================================================
  function initStaticChrome() {
    elPrevMonth.innerHTML = icon('chevronLeft', 15);
    elNextMonth.innerHTML = icon('chevronRight', 15);
    elPasteWorkIcon.innerHTML = icon('sparkles', 14);
    elBtnToggleWidget.innerHTML = icon('widget', 15);
    elBtnSettings.innerHTML = icon('settings', 15);

    elWeekdayBand.innerHTML = WEEKDAYS.map(
      (d) => `<div class="weekday-label">${d}</div>`
    ).join('');

    elFooterHint.innerHTML = `${icon('info', 13)} <span>Click any cell to inspect and add detailed tasks</span>`;

    elBtnCarryOver.innerHTML = `${icon('carryOver', 14)} <span>Carry over yesterday's unfinished tasks</span>`;
    elBtnAddDay.innerHTML = `${icon('plus', 15)} <span>Add to Day</span>`;
    elStreakIconBox.innerHTML = icon('award', 18);
    elAiIconBox.innerHTML = icon('bot', 17);

    elBtnAiAutosplit.innerHTML = `${icon('wand', 13)} <span>Auto-Split Syllabus</span>`;
    elBtnAiBalance.innerHTML = `${icon('scale', 13)} <span>Balance Workload</span>`;
    elBtnAiCarryover.innerHTML = `${icon('carryOver', 13)} <span>Smart Carry-over</span>`;

    elAiKbdHint.textContent = isMac ? '⌘K' : 'Ctrl+K';
    elBtnAiSend.innerHTML = icon('send', 15);
    elModalCloseBtn.innerHTML = icon('x', 16);
  }

  // ========================================================================
  // Toast Notifications
  // ========================================================================
  function showToast(message, isError = false, action = null) {
    const toast = document.createElement('div');
    toast.className = `toast ${isError ? 'is-error' : ''}`;
    toast.textContent = message;
    if (action && action.label) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'toast-action';
      actionBtn.textContent = action.label;
      actionBtn.addEventListener('click', () => {
        toast.remove();
        action.onClick();
      });
      toast.appendChild(actionBtn);
    }
    elToastContainer.appendChild(toast);
    // An undoable action needs a longer window than a plain notice
    setTimeout(() => {
      toast.remove();
    }, action && action.label ? 8000 : 3400);
  }

  // ========================================================================
  // Theme & Helpers
  // ========================================================================
  function applyTheme() {
    const dark = Boolean(appState.settings.darkMode);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    elBtnDarkMode.innerHTML = dark ? icon('sun', 15) : icon('moon', 15);
    elBtnDarkMode.title = dark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    elBtnToggleWidget.classList.toggle('active', Boolean(appState.settings.widgetVisible));
  }

  // Built-ins first, then the user's custom categories, colored for the active theme
  function currentCategories() {
    return getCategories(Boolean(appState.settings.darkMode));
  }

  /** <option> list for the category dropdowns, with `selectedId` preselected */
  function categoryOptions(selectedId) {
    return currentCategories().map((c) => `
      <option value="${escapeHtml(c.id)}" ${c.id === selectedId ? 'selected' : ''}>${escapeHtml(c.id)}</option>
    `).join('');
  }

  // Rebuilt on every render so new or removed categories appear immediately;
  // keeps the current choice when it still exists
  function refreshQuickAddCategories() {
    const previous = elQuickCategory.value || 'College Work';
    elQuickCategory.innerHTML = categoryOptions(previous);
    if (elQuickCategory.value !== previous) {
      elQuickCategory.value = 'College Work';
    }
  }

  function setMonthYear(year, monthIndex) {
    let y = Number(year);
    let m = Number(monthIndex);
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    while (m > 11) {
      m -= 12;
      y += 1;
    }
    y = Math.max(1970, Math.min(2100, y));
    viewYear = y;
    viewMonth = m;

    // Keep selected day clamped inside the new month
    const currentSel = parseDateStr(selectedDate);
    const maxDay = getDaysInMonth(viewYear, viewMonth);
    const clampedDay = Math.min(currentSel.getDate(), maxDay);
    selectedDate = toDateStr(new Date(viewYear, viewMonth, clampedDay));
    render();
  }

  // ========================================================================
  // Render Top Bar
  // ========================================================================
  function renderTopBar() {
    elMonthTabs.innerHTML = MONTHS_SHORT.map(
      (label, idx) => `
        <button type="button" class="month-tab ${idx === viewMonth ? 'active' : ''}" data-month="${idx}">
          ${label}
        </button>
      `
    ).join('');

    elMonthTabs.querySelectorAll('.month-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        setMonthYear(viewYear, Number(btn.dataset.month));
      });
    });

    elYearInput.value = String(viewYear);

    const monthPrefix = getMonthPrefix(viewYear, viewMonth);
    const monthTasks = appState.tasks.filter((t) => {
      if (!t.date.startsWith(monthPrefix)) return false;
      return activeCategory === 'All' || t.category === activeCategory;
    });
    const doneCount = monthTasks.filter((t) => t.done).length;
    const pendingCount = monthTasks.length - doneCount;

    elStatDone.innerHTML = `${icon('checkCircle', 14)} <span>Done:</span> <span class="stat-num">${doneCount}</span>`;
    elStatPending.innerHTML = `${icon('clock', 14)} <span>Pending:</span> <span class="stat-num">${pendingCount}</span>`;
  }

  // ========================================================================
  // Render Monthly Planner Calendar
  // ========================================================================
  function renderPlanner() {
    const dark = Boolean(appState.settings.darkMode);
    const daysCount = getDaysInMonth(viewYear, viewMonth);
    elDaysBadge.textContent = `${daysCount} Days`;
    elMonthYearTitle.textContent = `- ${MONTHS_FULL[viewMonth]} ${viewYear}`;

    // Filter Chips
    const cats = currentCategories();
    const allChipHtml = `
      <button type="button" class="filter-chip filter-chip-all ${activeCategory === 'All' ? 'active' : ''}" data-cat="All">
        All
      </button>
    `;
    const catChipsHtml = cats.map((c) => {
      const isActive = activeCategory === c.id;
      return `
        <button type="button" class="filter-chip ${categoryClass(c, 'filter-chip')} ${isActive ? 'active' : ''}" data-cat="${escapeHtml(c.id)}"${categoryStyleAttr(c)}>
          <span class="cat-square ${categoryClass(c, 'cat')}-sq"></span>
          <span>${escapeHtml(c.shortLabel)}</span>
        </button>
      `;
    }).join('');
    const newCategoryChipHtml = `
      <button type="button" class="filter-chip filter-chip-new" data-action="new-category" title="Add your own category">
        ${icon('plus', 11)} <span>New</span>
      </button>
    `;

    elFilterChips.innerHTML = allChipHtml + catChipsHtml + newCategoryChipHtml;
    elFilterChips.querySelectorAll('.filter-chip[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        renderTopBar();
        renderPlanner();
      });
    });
    elFilterChips.querySelector('[data-action="new-category"]').addEventListener('click', openManageCategoriesModal);

    // Legend under the calendar mirrors the filter chips
    elLegendRow.innerHTML = cats.map(
      (c) => `
        <span class="legend-item"${categoryStyleAttr(c)}>
          <span class="cat-square ${categoryClass(c, 'cat')}-sq"></span>
          <span>${escapeHtml(c.shortLabel)}</span>
        </span>
      `
    ).join('');

    // Calendar Grid
    const firstWeekday = getFirstDayOfWeek(viewYear, viewMonth);
    const todayStr = getTodayStr();
    const monthPrefix = getMonthPrefix(viewYear, viewMonth);

    const tasksByDate = new Map();
    for (const task of appState.tasks) {
      if (!task.date.startsWith(monthPrefix)) continue;
      if (activeCategory !== 'All' && task.category !== activeCategory) continue;
      if (!tasksByDate.has(task.date)) tasksByDate.set(task.date, []);
      tasksByDate.get(task.date).push(task);
    }

    const cellsHtml = [];

    // Leading faded empty cells
    for (let i = 0; i < firstWeekday; i += 1) {
      cellsHtml.push('<div class="day-cell-empty" aria-hidden="true"></div>');
    }

    // Actual day cells
    for (let day = 1; day <= daysCount; day += 1) {
      const dd = String(day).padStart(2, '0');
      const dateStr = `${monthPrefix}-${dd}`;
      const dayTasks = sortTasksByTime(tasksByDate.get(dateStr) || []);
      const total = dayTasks.length;
      const done = dayTasks.filter((t) => t.done).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;

      const isToday = dateStr === todayStr;
      const isSelected = dateStr === selectedDate;
      const classes = ['day-cell'];
      if (isToday) classes.push('is-today');
      if (isSelected) classes.push('is-selected');

      const visibleLimit = total > 2 ? 2 : 2;
      const shownTasks = dayTasks.slice(0, visibleLimit);
      const overflowCount = total - shownTasks.length;

      const chipsHtml = shownTasks
        .map((t) => {
          const meta = getCategoryMeta(t.category, dark);
          return `
            <div class="cell-chip ${categoryClass(meta, 'cell-chip')} ${t.done ? 'is-done' : ''}" title="${escapeHtml(t.title)}"${categoryStyleAttr(meta)}>
              <span class="cat-square ${categoryClass(meta, 'cat')}-sq"></span>
              <span class="cell-chip-text">${escapeHtml(t.title)}</span>
            </div>
          `;
        })
        .join('');

      const moreHtml = overflowCount > 0 ? `<div class="day-more">+${overflowCount} more</div>` : '';

      cellsHtml.push(`
        <div class="${classes.join(' ')}" data-date="${dateStr}">
          <div class="day-cell-top">
            <span class="day-num">${day}</span>
            ${total > 0 ? `<span class="day-count">${done}/${total}</span>` : ''}
          </div>
          <div class="day-chips">
            ${chipsHtml}
            ${moreHtml}
          </div>
          <div class="day-progress-track">
            <div class="day-progress-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `);
    }

    // Trailing empty cells to complete final week row
    const totalCellsSoFar = firstWeekday + daysCount;
    const trailing = (7 - (totalCellsSoFar % 7)) % 7;
    for (let i = 0; i < trailing; i += 1) {
      cellsHtml.push('<div class="day-cell-empty" aria-hidden="true"></div>');
    }

    elCalendarGrid.innerHTML = cellsHtml.join('');
    elCalendarGrid.querySelectorAll('.day-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedDate = cell.dataset.date;
        openMenuTaskId = null;
        renderPlanner();
        renderInspector();
      });
    });
  }

  // ========================================================================
  // Render Day Inspector
  // ========================================================================
  function renderInspector() {
    const dark = Boolean(appState.settings.darkMode);
    // Captured before the list is rewritten so cards can slide to their new spot
    const previousPositions = captureTaskPositions(elInspectorTaskList);
    elInspectorDate.textContent = formatInspectorDate(selectedDate);
    const dayTasks = sortTasksForDisplay(
      appState.tasks.filter((t) => t.date === selectedDate)
    );
    const done = dayTasks.filter((t) => t.done).length;
    const total = dayTasks.length;
    elInspectorDoneBadge.textContent = `${done}/${total} Done`;

    if (dayTasks.length === 0) {
      elInspectorTaskList.innerHTML = '<div class="empty-tasks-note">No tasks scheduled for this day</div>';
      return;
    }

    elInspectorTaskList.innerHTML = dayTasks
      .map((t) => {
        const meta = getCategoryMeta(t.category, dark);
        const menuOpen = openMenuTaskId === t.id;
        return `
          <div class="task-item-card ${t.done ? 'is-done' : ''}" data-id="${escapeHtml(t.id)}">
            <button type="button" class="task-checkbox ${t.done ? 'checked' : ''}" data-action="toggle" aria-label="Toggle completed">
              ${t.done ? icon('check', 11) : ''}
            </button>
             <div class="task-item-main">
               <div class="task-item-title">${escapeHtml(t.title)}</div>
               <div class="task-item-meta">
                 <span class="cat-tag ${categoryClass(meta, 'cat-tag')}"${categoryStyleAttr(meta)}>${escapeHtml(t.category)}</span>
                 ${t.time ? `<span class="task-time-label">${icon('clock', 11)} ${escapeHtml(t.time)}</span>` : ''}
               </div>
             </div>
             <button type="button" class="task-menu-btn" data-action="delete" aria-label="Delete task" title="Delete">
               ${icon('trash', 14)}
             </button>
              <button type="button" class="task-menu-btn" data-action="menu" aria-label="Task options">
                ${icon('moreVertical', 14)}
              </button>
              ${menuOpen ? `
                <div class="task-dropdown">
                  <button type="button" class="task-dropdown-item" data-action="edit">
                    ${icon('edit', 12)} <span>Edit</span>
                  </button>
                  <button type="button" class="task-dropdown-item danger" data-action="delete">
                    ${icon('trash', 12)} <span>Delete</span>
                  </button>
                </div>
              ` : ''}
          </div>
        `;
      })
      .join('');

    playTaskReorder(elInspectorTaskList, previousPositions);

    elInspectorTaskList.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.closest('.task-item-card').dataset.id;
        const task = appState.tasks.find((item) => item.id === id);
        if (!task) return;
        await window.zenApi.updateTask(id, { done: !task.done });
      });
    });

    elInspectorTaskList.querySelectorAll('[data-action="menu"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.closest('.task-item-card').dataset.id;
        openMenuTaskId = openMenuTaskId === id ? null : id;
        renderInspector();
      });
    });

    elInspectorTaskList.querySelectorAll('[data-action="edit"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.closest('.task-item-card').dataset.id;
        openMenuTaskId = null;
        const task = appState.tasks.find((item) => item.id === id);
        if (task) openEditTaskModal(task);
      });
    });

    elInspectorTaskList.querySelectorAll('[data-action="delete"]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.closest('.task-item-card').dataset.id;
        openMenuTaskId = null;
        const task = appState.tasks.find((item) => item.id === id);
        if (!task) return;
        await window.zenApi.deleteTask(id);
        // The snapshot restores the task exactly (id, done state, time, category)
        showToast(`Deleted "${task.title}"`, false, {
          label: 'Undo',
          onClick: async () => {
            try {
              await window.zenApi.restoreTask(task);
              showToast('Task restored');
            } catch (err) {
              showToast(ipcErrorMessage(err, 'Could not restore the task.'), true);
            }
          }
        });
      });
    });
  }

  // ========================================================================
  // Render Streak & ZEN AI Card
  // ========================================================================
  function renderStreakAndAi() {
    const todayStr = getTodayStr();
    const streak = calculateStreak(appState.tasks, todayStr);

    elStreakSub.textContent = `${streak} ${streak === 1 ? 'day' : 'days'} streak active`;
    elStreakBadge.innerHTML = `${icon('flame', 13)} <span>${streak} ${streak === 1 ? 'Day' : 'Days'}</span>`;

    const hasKey = Boolean(appState.settings.hasApiKey);
    const modelName = appState.settings.model || 'openai/gpt-oss-120b';

    if (hasKey) {
      elAiStatusLine.textContent = isAiBusy
        ? `Groq • ${modelName} • Thinking...`
        : `Groq • ${modelName} • Ready`;
      elAiStatusLine.classList.remove('is-error');
      elAiActiveBadge.innerHTML = `${icon('checkCircle', 11)} <span>Active</span>`;
      elAiActiveBadge.classList.remove('is-missing');
    } else {
      elAiStatusLine.textContent = 'No API key';
      elAiStatusLine.classList.add('is-error');
      elAiActiveBadge.textContent = 'No API Key';
      elAiActiveBadge.classList.add('is-missing');
    }

    elBtnAiBalance.disabled = isAiBusy;
    elBtnAiCarryover.disabled = isAiBusy;
    elBtnAiSend.disabled = isAiBusy;
    elBtnAiSend.innerHTML = isAiBusy ? '<span class="spinner"></span>' : icon('send', 15);
  }

  function render() {
    applyTheme();
    // A category removed elsewhere (e.g. while a filter was active) must not leave an empty grid
    if (activeCategory !== 'All' && !currentCategories().some((c) => c.id === activeCategory)) {
      activeCategory = 'All';
    }
    refreshQuickAddCategories();
    renderTopBar();
    renderPlanner();
    renderInspector();
    renderStreakAndAi();
  }

  // ========================================================================
  // Modal Helpers
  // ========================================================================
  function openModal({ eyebrow, title, bodyHtml, footerHtml, wide = false, onMount }) {
    elModalEyebrow.textContent = eyebrow;
    elModalTitle.textContent = title;
    elModalDialog.classList.toggle('modal-wide', wide);
    elModalBody.innerHTML = bodyHtml;

    if (footerHtml) {
      elModalFooter.innerHTML = footerHtml;
      elModalFooter.classList.remove('hidden');
    } else {
      elModalFooter.innerHTML = '';
      elModalFooter.classList.add('hidden');
    }

    elModalBackdrop.classList.remove('hidden');
    if (typeof onMount === 'function') onMount();
  }

  function closeModal() {
    elModalBackdrop.classList.add('hidden');
    elModalBody.innerHTML = '';
    elModalFooter.innerHTML = '';
  }

  elModalCloseBtn.addEventListener('click', closeModal);
  elModalBackdrop.addEventListener('click', (e) => {
    if (e.target === elModalBackdrop) closeModal();
  });

  // ========================================================================
  // Edit Task Modal
  // ========================================================================
  function openEditTaskModal(task) {
    openModal({
      eyebrow: 'EDIT TASK',
      title: 'Update Task Details',
      bodyHtml: `
        <div class="field-group">
          <label class="field-label" for="edit-task-title">Title</label>
          <input type="text" id="edit-task-title" class="text-input" value="${escapeHtml(task.title)}" />
        </div>
        <div class="form-grid-3">
          <div class="field-group">
            <label class="field-label" for="edit-task-category">Category</label>
            <select id="edit-task-category" class="select-input">
              ${categoryOptions(task.category)}
            </select>
          </div>
          <div class="field-group">
            <label class="field-label" for="edit-task-date">Date</label>
            <input type="date" id="edit-task-date" class="text-input" value="${escapeHtml(task.date)}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="edit-task-time">Time</label>
            <input type="time" id="edit-task-time" class="time-input" value="${escapeHtml(task.time || '')}" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-outline" id="edit-cancel">Cancel</button>
        <button type="button" class="btn-ruby" id="edit-save">Save Changes</button>
      `,
      onMount: () => {
        const titleEl = document.getElementById('edit-task-title');
        titleEl.focus();
        document.getElementById('edit-cancel').addEventListener('click', closeModal);
        document.getElementById('edit-save').addEventListener('click', async () => {
          const title = titleEl.value.trim();
          const category = document.getElementById('edit-task-category').value;
          const date = document.getElementById('edit-task-date').value;
          const time = document.getElementById('edit-task-time').value;
          if (!title || !date) {
            showToast('Title and date are required', true);
            return;
          }
          await window.zenApi.updateTask(task.id, { title, category, date, time });
          closeModal();
          showToast('Task updated');
        });
      }
    });
  }

  // ========================================================================
  // Settings Modal
  // ========================================================================
  function ipcErrorMessage(err, fallback) {
    // Electron wraps handler errors as "Error invoking remote method 'channel': Error: <message>"
    const message = (err && err.message) || fallback || 'Something went wrong.';
    return message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }

  function openSettingsModal() {
    const s = appState.settings;
    const defaultGroqModel = 'openai/gpt-oss-120b';
    const currentModel = s.model || defaultGroqModel;
    const keyPlaceholderPrefix = 'gsk_...';

    const keyStatusText = s.hasApiKey
      ? `Saved key ending in ••••${escapeHtml(s.apiKeyLast4)} (leave blank to keep existing key)`
      : 'No API key saved yet. Paste it above, or upload the text file that contains it (e.g. apikey.txt).';

    openModal({
      eyebrow: 'PREFERENCES & AI',
      title: 'ZEN Settings',
      bodyHtml: `
        <div class="field-group">
          <label class="field-label" for="set-model">Model Name</label>
          <input type="text" id="set-model" class="text-input" value="${escapeHtml(currentModel)}" />
        </div>

        <div class="field-group">
          <label class="field-label" for="set-api-key">Groq API Key</label>
          <div class="api-key-row">
            <input type="password" id="set-api-key" class="text-input" placeholder="${s.hasApiKey ? '••••••••' + escapeHtml(s.apiKeyLast4) : keyPlaceholderPrefix}" autocomplete="off" />
            <button type="button" class="btn-outline" id="btn-upload-key" title="Load the key from a text file such as apikey.txt">${icon('upload', 13)} Upload key file</button>
            <button type="button" class="btn-outline" id="btn-test-ai">Test connection</button>
          </div>
          <div class="field-help" id="set-key-help">${keyStatusText}</div>
        </div>

        <div id="settings-test-result" class="hidden"></div>

        <div class="field-group" style="border-top: 1px solid var(--border-color); padding-top: 12px;">
          <label class="field-label">Plans on this device</label>
          <div class="field-help">Saved only on this computer, in ${escapeHtml(s.dataFile || 'the app data folder')}. GitHub and other devices do not see these plans. Export a backup file if you want your own copy.</div>
          <div class="api-key-row">
            <button type="button" class="btn-outline" id="btn-export-plans">Export backup</button>
            <button type="button" class="btn-outline" id="btn-import-plans">Import backup</button>
          </div>
        </div>

        <div style="border-top: 1px solid var(--border-color); padding-top: 12px; display: flex; flex-direction: column; gap: 10px;">
          <label class="checkbox-row">
            <input type="checkbox" id="set-dark-mode" ${s.darkMode ? 'checked' : ''} />
            <span>Dark Mode (deep maroon theme)</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="set-widget-visible" ${s.widgetVisible ? 'checked' : ''} />
            <span>Show Always-On-Top Desktop Widget</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="set-launch-login" ${s.launchAtLogin ? 'checked' : ''} />
            <span>Launch ZEN automatically at login</span>
          </label>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-outline hidden" id="btn-clear-key" style="margin-right:auto; color:var(--status-red-text);">Clear API Key</button>
        <button type="button" class="btn-outline" id="settings-cancel">Cancel</button>
        <button type="button" class="btn-ruby" id="settings-save">Save Settings</button>
      `,
      onMount: () => {
        const elKey = document.getElementById('set-api-key');
        const elKeyHelp = document.getElementById('set-key-help');
        const elModel = document.getElementById('set-model');
        const elUploadBtn = document.getElementById('btn-upload-key');
        const elTestBtn = document.getElementById('btn-test-ai');
        const elTestRes = document.getElementById('settings-test-result');
        const elClearBtn = document.getElementById('btn-clear-key');
        let savedKeyLast4 = s.hasApiKey ? s.apiKeyLast4 : '';

        elClearBtn.classList.toggle('hidden', !s.hasApiKey);

        document.getElementById('settings-cancel').addEventListener('click', closeModal);

        document.getElementById('btn-export-plans').addEventListener('click', async () => {
          try {
            const res = await window.zenApi.exportPlans();
            if (!res || res.canceled) return;
            showToast(`Exported ${res.count} ${res.count === 1 ? 'task' : 'tasks'}`);
          } catch (err) {
            showToast(ipcErrorMessage(err, 'Could not export plans.'), true);
          }
        });

        document.getElementById('btn-import-plans').addEventListener('click', async () => {
          try {
            const res = await window.zenApi.importPlans();
            if (!res || res.canceled) return;
            if (!res.ok) {
              showToast(res.error || 'Could not import that backup.', true);
              return;
            }
            showToast(`Imported ${res.importedCount} ${res.importedCount === 1 ? 'task' : 'tasks'} onto this device`);
          } catch (err) {
            showToast(ipcErrorMessage(err, 'Could not import plans.'), true);
          }
        });

        elClearBtn.addEventListener('click', async () => {
          await window.zenApi.updateSettings({ clearApiKey: true });
          closeModal();
          showToast('API key removed');
        });

        async function runConnectionTest(contextLabel = '') {
          elTestBtn.disabled = true;
          elTestBtn.innerHTML = '<span class="spinner spinner-ruby"></span> <span>Testing...</span>';
          elTestRes.className = 'hidden';

          try {
            const res = await window.zenApi.testAiConnection({
              apiKey: elKey.value.trim(),
              model: elModel.value.trim() || defaultGroqModel
            });
            elTestRes.className = 'alert-box alert-success';
            elTestRes.textContent = `${contextLabel}Connected to Groq successfully (${res.model})`;
          } catch (err) {
            elTestRes.className = 'alert-box alert-error';
            elTestRes.textContent = `${contextLabel}${ipcErrorMessage(err, 'Connection failed.')}`;
          } finally {
            elTestBtn.disabled = false;
            elTestBtn.textContent = 'Test connection';
          }
        }

        elTestBtn.addEventListener('click', () => runConnectionTest());

        elUploadBtn.addEventListener('click', async () => {
          elUploadBtn.disabled = true;

          try {
            const res = await window.zenApi.uploadKeyFile();
            if (!res || res.canceled) return;

            if (!res.ok) {
              elTestRes.className = 'alert-box alert-error';
              elTestRes.textContent = res.error || 'Could not read the selected file.';
              return;
            }

            // The key is already saved by the main process, so mirror that in the form
            elModel.value = res.model;
            elKey.value = '';
            savedKeyLast4 = res.last4;
            elKey.placeholder = `••••••••${res.last4}`;
            elKeyHelp.textContent = `Saved key ending in ••••${res.last4} (leave blank to keep existing key)`;
            elClearBtn.classList.remove('hidden');

            await runConnectionTest(
              `Groq key uploaded from "${res.fileName}" (••••${res.last4}) and saved. `
            );
          } catch (err) {
            elTestRes.className = 'alert-box alert-error';
            elTestRes.textContent = ipcErrorMessage(err, 'Could not upload the key file.');
          } finally {
            elUploadBtn.disabled = false;
          }
        });

        document.getElementById('settings-save').addEventListener('click', async () => {
          const patch = {
            model: elModel.value.trim() || defaultGroqModel,
            darkMode: document.getElementById('set-dark-mode').checked,
            launchAtLogin: document.getElementById('set-launch-login').checked
          };
          if (elKey.value.trim()) {
            patch.apiKey = elKey.value.trim();
          }

          const wantWidget = document.getElementById('set-widget-visible').checked;
          await window.zenApi.updateSettings(patch);
          if (wantWidget !== Boolean(appState.settings.widgetVisible)) {
            await window.zenApi.toggleWidget();
          }
          closeModal();
          showToast('Settings saved');
        });
      }
    });
  }

  // ========================================================================
  // Manage Custom Categories Modal
  // ========================================================================
  function openManageCategoriesModal() {
    let pickedColor = CATEGORY_PALETTE[0];

    openModal({
      eyebrow: 'CATEGORIES',
      title: 'Custom Categories',
      bodyHtml: `
        <div class="field-help">Custom categories show up next to the built-in ones in the filter bar, dropdowns, calendar chips, and widget, and are saved on this device with your plans.</div>

        <div class="field-group">
          <label class="field-label" for="new-cat-name">New category</label>
          <div class="api-key-row">
            <input type="text" id="new-cat-name" class="text-input" placeholder="e.g. Music, Errands, Internship..." maxlength="32" autocomplete="off" />
            <button type="button" class="btn-ruby" id="btn-add-category">${icon('plus', 13)} Add</button>
          </div>
          <div class="cat-color-row" id="cat-color-row">
            ${CATEGORY_PALETTE.map((color, idx) => `
              <button type="button" class="cat-color-swatch ${idx === 0 ? 'selected' : ''}" data-color="${color}" style="background:${color};" title="${color}" aria-label="Use color ${color}"></button>
            `).join('')}
            <label class="cat-color-custom" title="Pick any color">
              <input type="color" id="new-cat-color" value="${CATEGORY_PALETTE[0]}" />
              <span>Custom…</span>
            </label>
          </div>
        </div>

        <div class="field-group" style="border-top: 1px solid var(--border-color); padding-top: 12px;">
          <label class="field-label">Your categories</label>
          <div id="custom-cat-list" style="display:flex; flex-direction:column; gap:6px;"></div>
        </div>

        <div id="cat-modal-status" class="hidden"></div>
      `,
      footerHtml: `
        <button type="button" class="btn-outline" id="cat-close">Done</button>
      `,
      onMount: () => {
        const elName = document.getElementById('new-cat-name');
        const elColor = document.getElementById('new-cat-color');
        const elStatus = document.getElementById('cat-modal-status');
        const elList = document.getElementById('custom-cat-list');
        // Local copy so the list refreshes at once; broadcastState updates the calendar behind the modal
        let localCats = (appState.categories || []).slice();

        function showStatus(message, isError = false) {
          elStatus.className = `alert-box ${isError ? 'alert-error' : 'alert-success'}`;
          elStatus.textContent = message;
        }

        function renderCustomList() {
          elList.innerHTML = localCats.length === 0
            ? '<div class="field-help">No custom categories yet. Fitness, College Work, Coding, Personal, and Psychology are always available.</div>'
            : localCats.map((c) => `
                <div class="custom-cat-row">
                  <span class="cat-square cat-custom-sq" style="${categoryColorVars(c.color, Boolean(appState.settings.darkMode))}"></span>
                  <span class="custom-cat-name">${escapeHtml(c.name)}</span>
                  <button type="button" class="task-menu-btn custom-cat-delete" data-name="${escapeHtml(c.name)}" title="Remove category">${icon('trash', 13)}</button>
                </div>
              `).join('');

          elList.querySelectorAll('.custom-cat-delete').forEach((btn) => {
            btn.addEventListener('click', async () => {
              btn.disabled = true;
              try {
                await window.zenApi.deleteCategory(btn.dataset.name);
                localCats = localCats.filter((c) => c.name !== btn.dataset.name);
                showStatus(`Removed "${btn.dataset.name}".`);
                renderCustomList();
              } catch (err) {
                showStatus(ipcErrorMessage(err, 'Could not remove that category.'), true);
                btn.disabled = false;
              }
            });
          });
        }

        document.getElementById('cat-color-row').querySelectorAll('.cat-color-swatch').forEach((swatch) => {
          swatch.addEventListener('click', () => {
            pickedColor = swatch.dataset.color;
            elColor.value = pickedColor;
            elColor.dispatchEvent(new Event('input'));
            document.getElementById('cat-color-row').querySelectorAll('.cat-color-swatch').forEach((s) => {
              s.classList.toggle('selected', s === swatch);
            });
          });
        });

        elColor.addEventListener('input', () => {
          pickedColor = elColor.value;
          document.getElementById('cat-color-row').querySelectorAll('.cat-color-swatch').forEach((s) => {
            s.classList.remove('selected');
          });
        });

        async function submitCategory() {
          const name = elName.value.trim();
          if (!name) {
            elName.focus();
            return;
          }
          const addBtn = document.getElementById('btn-add-category');
          addBtn.disabled = true;
          try {
            const created = await window.zenApi.addCategory({ name, color: pickedColor });
            localCats.push(created);
            elName.value = '';
            elName.focus();
            showStatus(`Added "${created.name}".`);
            renderCustomList();
          } catch (err) {
            showStatus(ipcErrorMessage(err, 'Could not add that category.'), true);
          } finally {
            addBtn.disabled = false;
          }
        }

        document.getElementById('btn-add-category').addEventListener('click', submitCategory);
        elName.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submitCategory();
          }
        });

        document.getElementById('cat-close').addEventListener('click', closeModal);
        renderCustomList();
        elName.focus();
      }
    });
  }

  // ========================================================================
  // Paste Work + AI Auto-Split Modal
  // ========================================================================
  function addDaysToStr(dateStr, deltaDays) {
    const d = parseDateStr(dateStr);
    d.setDate(d.getDate() + deltaDays);
    return toDateStr(d);
  }

  function diffDaysInclusive(startStr, endStr) {
    const a = parseDateStr(startStr);
    const b = parseDateStr(endStr);
    const diff = Math.round((b - a) / 86400000) + 1;
    return Math.max(1, diff);
  }

  function localFallbackSplit({ text, category, startDate, endDate, skipWeekends, maxPerDay, timePreference }) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);

    if (lines.length === 0) return [];

    // Build candidate dates
    const candidateDates = [];
    const totalSpan = Math.min(180, diffDaysInclusive(startDate, endDate));
    for (let i = 0; i < totalSpan; i += 1) {
      const ds = addDaysToStr(startDate, i);
      const dayOfWeek = parseDateStr(ds).getDay();
      if (skipWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) continue;
      candidateDates.push(ds);
    }
    if (candidateDates.length === 0) candidateDates.push(startDate);

    const timeSlotsByPref = {
      'Any': ['09:30', '11:30', '14:30', '17:00'],
      'Morning (08:00-11:30)': ['08:30', '09:30', '10:30', '11:15'],
      'Afternoon (13:00-17:00)': ['13:00', '14:15', '15:30', '16:30'],
      'Evening (18:00-21:00)': ['18:00', '19:00', '20:00', '20:45']
    };
    const slots = timeSlotsByPref[timePreference] || timeSlotsByPref['Any'];
    const cap = Math.max(1, Number(maxPerDay) || 4);

    const dayCounts = new Map();
    const results = [];

    lines.forEach((line, idx) => {
      // Spread evenly across candidate dates
      let targetIdx = Math.floor((idx * candidateDates.length) / lines.length);
      let chosenDate = candidateDates[targetIdx];

      // Respect maxPerDay if capacity remains
      let attempts = 0;
      while ((dayCounts.get(chosenDate) || 0) >= cap && attempts < candidateDates.length) {
        targetIdx = (targetIdx + 1) % candidateDates.length;
        chosenDate = candidateDates[targetIdx];
        attempts += 1;
      }

      const slotIndex = dayCounts.get(chosenDate) || 0;
      dayCounts.set(chosenDate, slotIndex + 1);

      results.push({
        date: chosenDate,
        title: line,
        category,
        time: slots[slotIndex % slots.length]
      });
    });

    return results;
  }

  function openPasteWorkModal() {
    const defaultStart = selectedDate;
    const defaultEnd = addDaysToStr(defaultStart, 6);
    let previewItems = [];

    openModal({
      eyebrow: 'PASTE WORK & AUTO-SPLIT',
      title: 'Turn Syllabus, Briefs, or Tasks into a Daily Plan',
      wide: true,
      bodyHtml: `
        <div class="field-group">
          <label class="field-label" for="pw-text">Paste syllabus, assignment brief, to-do list, or goal</label>
          <textarea id="pw-text" class="textarea-input" placeholder="e.g. Prepare for DBMS exam in 10 days covering ER diagrams, normalization, SQL joins, indexing, transactions, and mock tests..."></textarea>
        </div>

        <div class="form-grid-3">
          <div class="field-group">
            <label class="field-label" for="pw-category">Category</label>
            <select id="pw-category" class="select-input">
              ${categoryOptions('College Work')}
            </select>
          </div>
          <div class="field-group">
            <label class="field-label" for="pw-start">Start Date</label>
            <input type="date" id="pw-start" class="text-input" value="${defaultStart}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="pw-end">End Date</label>
            <input type="date" id="pw-end" class="text-input" value="${defaultEnd}" />
          </div>
        </div>

        <div class="form-grid-3">
          <div class="field-group">
            <label class="field-label" for="pw-days">Number of Days</label>
            <input type="number" id="pw-days" class="text-input" min="1" max="120" value="7" />
          </div>
          <div class="field-group">
            <label class="field-label" for="pw-max">Max Tasks / Day</label>
            <input type="number" id="pw-max" class="text-input" min="1" max="12" value="4" />
          </div>
          <div class="field-group">
            <label class="field-label" for="pw-time-pref">Time Preference</label>
            <select id="pw-time-pref" class="select-input">
              <option value="Any">Any / Spread</option>
              <option value="Morning (08:00-11:30)">Morning (08:00-11:30)</option>
              <option value="Afternoon (13:00-17:00)">Afternoon (13:00-17:00)</option>
              <option value="Evening (18:00-21:00)">Evening (18:00-21:00)</option>
            </select>
          </div>
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
          <label class="checkbox-row">
            <input type="checkbox" id="pw-skip-weekends" />
            <span>Skip weekends (Sat &amp; Sun)</span>
          </label>
          <button type="button" class="btn-ruby" id="pw-generate-btn">
            ${icon('sparkles', 14)} <span>Generate plan</span>
          </button>
        </div>

        <div id="pw-status" class="hidden"></div>

        <div id="pw-preview-section" class="hidden" style="display:flex; flex-direction:column; gap:10px; border-top:1px solid var(--border-color); padding-top:12px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <span class="field-label" id="pw-preview-heading">Generated Plan Preview</span>
            <div style="display:flex; align-items:center; gap:6px; flex:1; max-width:420px;">
              <input type="text" id="pw-regen-note" class="text-input" placeholder="Optional tweak (e.g. lighter on weekends, more revision)" style="padding:5px 8px; font-size:11.5px;" />
              <button type="button" class="btn-outline" id="pw-regen-btn" style="padding:5px 10px; white-space:nowrap;">Regenerate</button>
            </div>
          </div>
          <div id="pw-preview-list" style="display:flex; flex-direction:column; gap:8px; max-height:260px; overflow-y:auto;"></div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-outline" id="pw-cancel-btn">Cancel</button>
        <button type="button" class="btn-ruby hidden" id="pw-confirm-btn">Add Tasks to Calendar</button>
      `,
      onMount: () => {
        const elText = document.getElementById('pw-text');
        const elCat = document.getElementById('pw-category');
        const elStart = document.getElementById('pw-start');
        const elEnd = document.getElementById('pw-end');
        const elDays = document.getElementById('pw-days');
        const elMax = document.getElementById('pw-max');
        const elPref = document.getElementById('pw-time-pref');
        const elSkip = document.getElementById('pw-skip-weekends');
        const elGenBtn = document.getElementById('pw-generate-btn');
        const elRegenBtn = document.getElementById('pw-regen-btn');
        const elRegenNote = document.getElementById('pw-regen-note');
        const elStatus = document.getElementById('pw-status');
        const elPreviewSec = document.getElementById('pw-preview-section');
        const elPreviewHeading = document.getElementById('pw-preview-heading');
        const elPreviewList = document.getElementById('pw-preview-list');
        const elConfirmBtn = document.getElementById('pw-confirm-btn');

        elText.focus();
        document.getElementById('pw-cancel-btn').addEventListener('click', closeModal);

        // Sync start/end/days
        elDays.addEventListener('change', () => {
          const days = Math.max(1, Number(elDays.value) || 1);
          elEnd.value = addDaysToStr(elStart.value, days - 1);
        });
        elStart.addEventListener('change', () => {
          const days = Math.max(1, Number(elDays.value) || 1);
          elEnd.value = addDaysToStr(elStart.value, days - 1);
        });
        elEnd.addEventListener('change', () => {
          elDays.value = String(diffDaysInclusive(elStart.value, elEnd.value));
        });

        function renderPreviewTable() {
          if (previewItems.length === 0) {
            elPreviewSec.classList.add('hidden');
            elConfirmBtn.classList.add('hidden');
            return;
          }

          elPreviewSec.classList.remove('hidden');
          elConfirmBtn.classList.remove('hidden');
          elPreviewHeading.textContent = `Generated Plan Preview (${previewItems.length} tasks)`;
          elConfirmBtn.textContent = `Confirm & Add ${previewItems.length} Tasks`;

          // Group by date
          const grouped = new Map();
          previewItems.forEach((item, index) => {
            if (!grouped.has(item.date)) grouped.set(item.date, []);
            grouped.get(item.date).push({ item, index });
          });

          const sortedDates = [...grouped.keys()].sort();
          elPreviewList.innerHTML = sortedDates
            .map((dateStr) => {
              const rows = grouped.get(dateStr)
                .map(({ item, index }) => `
                  <div class="preview-row" data-idx="${index}">
                    <input type="text" class="text-input pw-row-title" value="${escapeHtml(item.title)}" />
                    <input type="date" class="text-input pw-row-date" value="${escapeHtml(item.date)}" />
                    <input type="time" class="time-input pw-row-time" value="${escapeHtml(item.time || '10:00')}" />
                    <select class="select-input pw-row-cat">
                      ${categoryOptions(item.category)}
                    </select>
                    <button type="button" class="task-menu-btn pw-row-del" title="Remove item">${icon('trash', 13)}</button>
                  </div>
                `)
                .join('');

              return `
                <div class="preview-day-group">
                  <div class="preview-day-header">${formatInspectorDate(dateStr)}</div>
                  ${rows}
                </div>
              `;
            })
            .join('');

          elPreviewList.querySelectorAll('.preview-row').forEach((row) => {
            const idx = Number(row.dataset.idx);
            row.querySelector('.pw-row-title').addEventListener('input', (e) => {
              previewItems[idx].title = e.target.value;
            });
            row.querySelector('.pw-row-date').addEventListener('change', (e) => {
              if (e.target.value) {
                previewItems[idx].date = e.target.value;
                renderPreviewTable();
              }
            });
            row.querySelector('.pw-row-time').addEventListener('change', (e) => {
              previewItems[idx].time = e.target.value;
            });
            row.querySelector('.pw-row-cat').addEventListener('change', (e) => {
              previewItems[idx].category = e.target.value;
            });
            row.querySelector('.pw-row-del').addEventListener('click', () => {
              previewItems.splice(idx, 1);
              renderPreviewTable();
            });
          });
        }

        async function runGeneration(extraInstruction = '') {
          const text = elText.value.trim();
          if (!text) {
            elStatus.className = 'alert-box alert-error';
            elStatus.textContent = 'Please paste your syllabus, assignment brief, or task list first.';
            return;
          }
          if (!elStart.value || !elEnd.value || elEnd.value < elStart.value) {
            elStatus.className = 'alert-box alert-error';
            elStatus.textContent = 'Choose a start date and an end date on or after it.';
            return;
          }

          const payload = {
            text,
            category: elCat.value,
            startDate: elStart.value,
            endDate: elEnd.value,
            skipWeekends: elSkip.checked,
            maxPerDay: Number(elMax.value) || 4,
            timePreference: elPref.value,
            extraInstruction
          };

          elGenBtn.disabled = true;
          elRegenBtn.disabled = true;
          elGenBtn.innerHTML = '<span class="spinner"></span> <span>Generating...</span>';
          elStatus.className = 'hidden';

          try {
            previewItems = await window.zenApi.aiAutoSplit(payload);
            elStatus.className = 'alert-box alert-success';
            elStatus.textContent = `AI generated ${previewItems.length} scheduled tasks. Review or edit below before saving.`;
            renderPreviewTable();
          } catch (err) {
            elStatus.className = 'alert-box alert-error';
            elStatus.innerHTML = `
              <span>${escapeHtml(ipcErrorMessage(err, 'AI Auto-Split failed.'))}</span>
              <button type="button" class="btn-outline" id="pw-local-fallback" style="white-space:nowrap;">Split lines locally</button>
            `;
            document.getElementById('pw-local-fallback').addEventListener('click', () => {
              previewItems = localFallbackSplit(payload);
              if (previewItems.length === 0) {
                showToast('No non-empty lines found to split', true);
                return;
              }
              elStatus.className = 'alert-box alert-success';
              elStatus.textContent = `Split ${previewItems.length} lines evenly across the date range locally.`;
              renderPreviewTable();
            });
          } finally {
            elGenBtn.disabled = false;
            elRegenBtn.disabled = false;
            elGenBtn.innerHTML = `${icon('sparkles', 14)} <span>Generate plan</span>`;
          }
        }

        elGenBtn.addEventListener('click', () => runGeneration(''));
        elRegenBtn.addEventListener('click', () => runGeneration(elRegenNote.value.trim()));

        elConfirmBtn.addEventListener('click', async () => {
          const valid = previewItems.filter((item) => item.title && item.title.trim() && item.date);
          if (valid.length === 0) {
            showToast('No valid tasks to add', true);
            return;
          }
          const created = await window.zenApi.addTasksBulk(valid);
          if (created.length > 0) {
            const earliest = created.reduce((best, task) => (task.date < best.date ? task : best));
            const firstDt = parseDateStr(earliest.date);
            viewYear = firstDt.getFullYear();
            viewMonth = firstDt.getMonth();
            selectedDate = earliest.date;
          }
          closeModal();
          showToast(`Added ${created.length} tasks to your calendar`);
        });
      }
    });
  }

  // ========================================================================
  // AI Operations Confirmation Preview Modal (Ask AI / Balance / Smart Carry-over)
  // ========================================================================
  function describeOperation(op, taskById) {
    if (op.op === 'add') {
      return {
        badgeClass: 'op-add',
        label: 'ADD',
        text: `"${op.title}" on ${op.date}${op.time ? ' at ' + op.time : ''}`,
        needsCategory: true
      };
    }
    const existing = taskById.get(op.id);
    const title = existing ? existing.title : op.id;
    if (op.op === 'move') {
      const fromStr = existing ? `${existing.date}${existing.time ? ' ' + existing.time : ''}` : 'current date';
      const toStr = `${op.date}${op.time ? ' ' + op.time : ''}`;
      return {
        badgeClass: 'op-move',
        label: 'MOVE',
        text: `"${title}" from ${fromStr} → ${toStr}`
      };
    }
    if (op.op === 'complete') {
      return {
        badgeClass: 'op-complete',
        label: 'DONE',
        text: `Mark "${title}" as completed`
      };
    }
    if (op.op === 'delete') {
      return {
        badgeClass: 'op-delete',
        label: 'DELETE',
        text: `Delete "${title}" (${existing ? existing.date : ''})`
      };
    }
    return { badgeClass: 'op-move', label: op.op, text: title };
  }

  async function runAiOperations({ command, tasksSubset, modalTitle }) {
    if (isAiBusy) return;
    isAiBusy = true;
    renderStreakAndAi();

    try {
      const monthPrefix = getMonthPrefix(viewYear, viewMonth);
      const ops = await window.zenApi.aiPlanOperations({
        command,
        tasks: tasksSubset,
        contextInfo: {
          today: getTodayStr(),
          visibleMonth: `${MONTHS_FULL[viewMonth]} ${viewYear} (${monthPrefix})`,
          selectedDate
        }
      });

      if (!ops || ops.length === 0) {
        showToast('AI proposed no changes for your schedule.');
        return;
      }

      const taskById = new Map(appState.tasks.map((t) => [t.id, t]));
      const rowsHtml = ops
        .map((op, i) => {
          const desc = describeOperation(op, taskById);
          const catSelect = desc.needsCategory ? `
            <select class="select-input op-cat-select" data-idx="${i}" title="Category">
              ${categoryOptions(op.category)}
            </select>
          ` : '';
          return `
            <div class="op-preview-row">
              <input type="checkbox" class="op-check" data-idx="${i}" checked style="accent-color:var(--ruby);" />
              <span class="op-badge ${desc.badgeClass}">${escapeHtml(desc.label)}</span>
              <span style="flex:1;">${escapeHtml(desc.text)}</span>
              ${catSelect}
            </div>
          `;
        })
        .join('');

      openModal({
        eyebrow: 'ZEN AI PREVIEW',
        title: modalTitle || 'Confirm Proposed Schedule Changes',
        bodyHtml: `
          <div class="field-help">Review the changes proposed by ZEN AI Planner before applying them.</div>
          <div class="op-preview-list">${rowsHtml}</div>
        `,
        footerHtml: `
          <button type="button" class="btn-outline" id="op-cancel">Cancel</button>
          <button type="button" class="btn-ruby" id="op-apply">Apply Selected Changes</button>
        `,
        onMount: () => {
          elModalBody.querySelectorAll('.op-cat-select').forEach((sel) => {
            sel.addEventListener('change', () => {
              const op = ops[Number(sel.dataset.idx)];
              if (op) op.category = sel.value;
            });
          });

          document.getElementById('op-cancel').addEventListener('click', closeModal);
          document.getElementById('op-apply').addEventListener('click', async () => {
            const selectedOps = [];
            elModalBody.querySelectorAll('.op-check').forEach((cb) => {
              if (cb.checked) selectedOps.push(ops[Number(cb.dataset.idx)]);
            });
            if (selectedOps.length === 0) {
              closeModal();
              return;
            }
            const res = await window.zenApi.applyOperations(selectedOps);
            closeModal();
            showToast(`Applied ${res.appliedCount} schedule ${res.appliedCount === 1 ? 'change' : 'changes'}`);
          });
        }
      });
    } catch (err) {
      showToast(ipcErrorMessage(err, 'AI request failed'), true);
    } finally {
      isAiBusy = false;
      renderStreakAndAi();
    }
  }

  // ========================================================================
  // Event Listeners
  // ========================================================================
  elPrevMonth.addEventListener('click', () => setMonthYear(viewYear, viewMonth - 1));
  elNextMonth.addEventListener('click', () => setMonthYear(viewYear, viewMonth + 1));

  elYearInput.addEventListener('change', () => {
    const val = parseInt(elYearInput.value, 10);
    if (Number.isFinite(val)) {
      setMonthYear(val, viewMonth);
    } else {
      elYearInput.value = String(viewYear);
    }
  });

  elBtnPasteWork.addEventListener('click', openPasteWorkModal);
  elBtnAiAutosplit.addEventListener('click', openPasteWorkModal);

  elBtnDarkMode.addEventListener('click', async () => {
    await window.zenApi.updateSettings({ darkMode: !appState.settings.darkMode });
  });

  elBtnToggleWidget.addEventListener('click', async () => {
    await window.zenApi.toggleWidget();
  });

  elBtnSettings.addEventListener('click', openSettingsModal);

  elBtnCarryOver.addEventListener('click', async () => {
    const res = await window.zenApi.carryOverYesterday(selectedDate);
    if (res.movedCount === 0) {
      showToast('No unfinished tasks from yesterday to carry over.');
    } else {
      showToast(`Carried over ${res.movedCount} unfinished ${res.movedCount === 1 ? 'task' : 'tasks'}.`);
    }
  });

  let quickAddBusy = false;
  async function handleQuickAdd() {
    const title = elQuickTitle.value.trim();
    if (!title || quickAddBusy) {
      elQuickTitle.focus();
      return;
    }
    const category = elQuickCategory.value;
    const time = elQuickTime.value || '10:00';
    quickAddBusy = true;
    elQuickTitle.value = '';
    try {
      await window.zenApi.addTask({
        title,
        date: selectedDate,
        time,
        category
      });
    } catch (err) {
      elQuickTitle.value = title;
      showToast(ipcErrorMessage(err, 'Could not add that task.'), true);
    } finally {
      quickAddBusy = false;
      elQuickTitle.focus();
    }
  }

  elBtnAddDay.addEventListener('click', handleQuickAdd);
  elQuickTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleQuickAdd();
    }
  });

  // Balance Workload AI Action
  elBtnAiBalance.addEventListener('click', () => {
    const monthPrefix = getMonthPrefix(viewYear, viewMonth);
    const monthTasks = appState.tasks.filter((t) => t.date.startsWith(monthPrefix));
    const pendingInMonth = monthTasks.filter((t) => !t.done);
    if (pendingInMonth.length === 0) {
      showToast('No pending tasks in the visible month to balance.');
      return;
    }
    runAiOperations({
      command: `Balance the workload across ${MONTHS_FULL[viewMonth]} ${viewYear} by moving pending tasks from overloaded days to lighter days in the same month (never move tasks that are already done). Keep tasks on sensible dates >= ${getTodayStr()} if possible.`,
      tasksSubset: monthTasks,
      modalTitle: 'Balance Workload Preview'
    });
  });

  // Smart Carry-over AI Action
  elBtnAiCarryover.addEventListener('click', () => {
    const todayStr = getTodayStr();
    const monthPrefix = getMonthPrefix(viewYear, viewMonth);
    const overdue = appState.tasks.filter((t) => !t.done && t.date < todayStr);
    if (overdue.length === 0) {
      showToast('Great job — there are no overdue unfinished tasks!');
      return;
    }
    const contextTasks = appState.tasks.filter(
      (t) => (!t.done && t.date < todayStr) || t.date.startsWith(monthPrefix) || t.date >= todayStr
    );
    runAiOperations({
      command: `Smart Carry-over: Reschedule all overdue unfinished tasks (tasks with date < ${todayStr} and done=false) sensibly onto today (${todayStr}) and the upcoming few days without overloading any single day.`,
      tasksSubset: contextTasks,
      modalTitle: 'Smart Carry-over Preview'
    });
  });

  // Ask-AI Command Bar
  function handleAskAi() {
    const cmd = elAiCommandInput.value.trim();
    if (!cmd) return;
    const monthPrefix = getMonthPrefix(viewYear, viewMonth);
    const todayStr = getTodayStr();
    const relevantTasks = appState.tasks.filter(
      (t) => t.date.startsWith(monthPrefix) || (!t.done && t.date < todayStr)
    );
    elAiCommandInput.value = '';
    runAiOperations({
      command: cmd,
      tasksSubset: relevantTasks,
      modalTitle: 'Ask AI — Confirm Changes'
    });
  }

  elBtnAiSend.addEventListener('click', handleAskAi);
  elAiCommandInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAskAi();
    }
  });

  // Close task dropdown on outside click
  document.addEventListener('click', () => {
    if (openMenuTaskId !== null) {
      openMenuTaskId = null;
      renderInspector();
    }
  });

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
      if (!elModalBackdrop.classList.contains('hidden')) {
        closeModal();
      } else if (openMenuTaskId !== null) {
        openMenuTaskId = null;
        renderInspector();
      }
      return;
    }

    if (mod && e.shiftKey && key === 'v') {
      e.preventDefault();
      openPasteWorkModal();
      return;
    }

    if (mod && !e.shiftKey && key === 'n') {
      e.preventDefault();
      elQuickTitle.focus();
      return;
    }

    if (mod && !e.shiftKey && key === 'k') {
      e.preventDefault();
      elAiCommandInput.focus();
    }
  });

  // ========================================================================
  // Bootstrap
  // ========================================================================
  async function init() {
    if (!window.zenApi) {
      showBridgeMissingNotice();
      return;
    }
    initStaticChrome();
    appState = await window.zenApi.getState();
    setCategories(appState.categories);
    render();

    window.zenApi.onStateUpdated((newState) => {
      appState = newState;
      setCategories(appState.categories);
      render();
    });
  }

  init();
})();

