/* ==========================================================================
   ZEN — Widget Renderer Logic
   ========================================================================== */

(function () {
  const { icon } = window.ZenIcons;
  const {
    getTodayStr,
    formatInspectorDate,
    getCategoryMeta,
    categoryClass,
    categoryStyleAttr,
    setCategories,
    escapeHtml,
    calculateStreak,
    sortTasksForDisplay,
    captureTaskPositions,
    playTaskReorder,
    showBridgeMissingNotice
  } = window.ZenUtils;

  let appState = { tasks: [], settings: {} };

  const elDate = document.getElementById('widget-date');
  const elStreakBadge = document.getElementById('widget-streak-badge');
  const elProgressBadge = document.getElementById('widget-progress-badge');
  const elProgressFill = document.getElementById('widget-progress-fill');
  const elTaskList = document.getElementById('widget-task-list');
  const elOpenMain = document.getElementById('widget-open-main');
  const elHideBtn = document.getElementById('widget-hide-btn');
  const elQuickForm = document.getElementById('widget-quick-form');
  const elAddInput = document.getElementById('widget-add-input');
  const elAddBtn = document.getElementById('widget-add-btn');

  elOpenMain.innerHTML = icon('maximize', 13);
  elHideBtn.innerHTML = icon('x', 13);
  elAddBtn.innerHTML = icon('plus', 15);

  elOpenMain.addEventListener('click', () => window.zenApi.openMainWindow());
  elHideBtn.addEventListener('click', () => window.zenApi.hideWidget());

  elQuickForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = elAddInput.value.trim();
    if (!title) return;
    elAddInput.value = '';
    await window.zenApi.addTask({
      title,
      date: getTodayStr(),
      time: '10:00',
      category: 'College Work'
    });
  });

  function applyTheme() {
    document.documentElement.setAttribute(
      'data-theme',
      appState.settings.darkMode ? 'dark' : 'light'
    );
  }

  function render() {
    applyTheme();
    const dark = Boolean(appState.settings.darkMode);
    // Captured before the list is rewritten so cards can slide to their new spot
    const previousPositions = captureTaskPositions(elTaskList);
    const todayStr = getTodayStr();
    elDate.textContent = formatInspectorDate(todayStr);

    const streak = calculateStreak(appState.tasks, todayStr);
    elStreakBadge.innerHTML = `${icon('flame', 12)} <span>${streak} ${streak === 1 ? 'Day' : 'Days'}</span>`;

    const todayTasks = sortTasksForDisplay(
      appState.tasks.filter((t) => t.date === todayStr)
    );
    const doneCount = todayTasks.filter((t) => t.done).length;
    const totalCount = todayTasks.length;

    elProgressBadge.textContent = `${doneCount}/${totalCount} done`;
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    elProgressFill.style.width = `${pct}%`;

    if (todayTasks.length === 0) {
      elTaskList.innerHTML = '<div class="widget-empty">No tasks scheduled for today.</div>';
      return;
    }

    elTaskList.innerHTML = todayTasks
      .map((t) => {
        const meta = getCategoryMeta(t.category, dark);
        return `
          <div class="widget-task-card ${t.done ? 'is-done' : ''}" data-id="${escapeHtml(t.id)}">
            <button type="button" class="widget-checkbox ${t.done ? 'checked' : ''}" data-action="toggle" aria-label="Toggle task">
              ${t.done ? icon('check', 11) : ''}
            </button>
            <div class="widget-task-info">
              <div class="widget-task-title">${escapeHtml(t.title)}</div>
              <div class="widget-task-meta">
                <span class="cat-tag ${categoryClass(meta, 'cat-tag')}"${categoryStyleAttr(meta)}>${escapeHtml(t.category)}</span>
                ${t.time ? `<span class="widget-time">${icon('clock', 11)} ${escapeHtml(t.time)}</span>` : ''}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    playTaskReorder(elTaskList, previousPositions);

    elTaskList.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = btn.closest('.widget-task-card');
        const id = card.getAttribute('data-id');
        const task = appState.tasks.find((item) => item.id === id);
        if (!task) return;
        await window.zenApi.updateTask(id, { done: !task.done });
      });
    });
  }

  async function init() {
    if (!window.zenApi) {
      showBridgeMissingNotice();
      return;
    }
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

