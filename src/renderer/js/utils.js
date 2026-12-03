/* ==========================================================================
   ZEN — Shared Date, Category, and Formatting Utilities
   ========================================================================== */

(function (global) {
  const MONTHS_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const MONTHS_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  // Built-in categories keep their hand-tuned colors in variables.css
  const DEFAULT_CATEGORIES = [
    { id: 'Fitness', shortLabel: 'Fitness', slug: 'fitness' },
    { id: 'College Work', shortLabel: 'College', slug: 'college' },
    { id: 'Coding', shortLabel: 'Coding', slug: 'coding' },
    { id: 'Personal', shortLabel: 'Personal', slug: 'personal' },
    { id: 'Psychology', shortLabel: 'Psychology', slug: 'psychology' }
  ];

  // Colors offered when adding a category, kept apart from the built-in category colors
  const CATEGORY_PALETTE = [
    '#0d9488', '#0891b2', '#4f46e5', '#9333ea', '#c026d3', '#e11d48',
    '#ea580c', '#65a30d', '#059669', '#92400e', '#64748b', '#78716c'
  ];
  const FALLBACK_CATEGORY_COLOR = '#6b7280';

  // The user's own categories ({ name, color }), refreshed with every state update
  let customCategories = [];

  function setCategories(list) {
    customCategories = (Array.isArray(list) ? list : [])
      .map((c) => ({
        name: String(c && c.name ? c.name : '').trim(),
        color: c && /^#[0-9a-fA-F]{6}$/.test(String(c.color)) ? String(c.color).toLowerCase() : FALLBACK_CATEGORY_COLOR
      }))
      .filter((c) => c.name);
  }

  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
    return { h, s, l };
  }

  function hslToHex(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const hp = (((h % 360) + 360) % 360) / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    const [r1, g1, b1] = hp < 1 ? [c, x, 0]
      : hp < 2 ? [x, c, 0]
      : hp < 3 ? [0, c, x]
      : hp < 4 ? [0, x, c]
      : hp < 5 ? [x, 0, c]
      : [c, 0, x];
    const m = l - c / 2;
    const channel = (v) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
    return `#${channel(r1)}${channel(g1)}${channel(b1)}`;
  }

  function relativeLuminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(hexA, hexB) {
    const lumA = relativeLuminance(hexA);
    const lumB = relativeLuminance(hexB);
    return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
  }

  // Darkens a color step by step until isReadable(color) holds, stopping before it turns black
  function darkenUntil(h, s, l, isReadable) {
    let hex = hslToHex(h, s, l);
    while (l > 0.08 && !isReadable(hex)) {
      l -= 0.03;
      hex = hslToHex(h, s, l);
    }
    return hex;
  }

  const colorVarsCache = new Map();

  /**
   * The six --catc-* tokens a custom category needs, derived from its base color
   * for the light or dark theme so chips, tags and text on it stay readable.
   */
  function categoryColorVars(color, dark = false) {
    const cacheKey = `${color}|${dark}`;
    if (colorVarsCache.has(cacheKey)) return colorVarsCache.get(cacheKey);

    const { h, s } = hexToHsl(color);
    const whiteOn = (c) => contrastRatio(c, '#ffffff') >= 4.5;
    let tokens;

    if (dark) {
      const bg = hslToHex(h, s * 0.55, 0.13);
      tokens = [
        ['dot', hslToHex(h, s, 0.64)],
        ['bg', bg],
        ['border', hslToHex(h, s * 0.55, 0.25)],
        ['text', hslToHex(h, s, 0.76)],
        ['active-bg', darkenUntil(h, s, 0.42, whiteOn)],
        ['active-text', '#ffffff']
      ];
    } else {
      // Light: the dot is the picked color, only nudged if it would vanish on white
      const dotL = Math.min(0.52, Math.max(0.3, hexToHsl(color).l));
      const bg = hslToHex(h, s, 0.96);
      tokens = [
        ['dot', hslToHex(h, s, dotL)],
        ['bg', bg],
        ['border', hslToHex(h, s, 0.78)],
        ['text', darkenUntil(h, s, 0.32, (c) => contrastRatio(c, bg) >= 4.5)],
        ['active-bg', darkenUntil(h, s, 0.36, whiteOn)],
        ['active-text', '#ffffff']
      ];
    }

    const vars = tokens.map(([name, value]) => `--catc-${name}:${value}`).join(';') + ';';
    colorVarsCache.set(cacheKey, vars);
    return vars;
  }

  function buildCategoryMeta(entry, dark) {
    if (entry.slug) {
      return { id: entry.id, shortLabel: entry.shortLabel, slug: entry.slug, custom: false, vars: '' };
    }
    return {
      id: entry.name,
      shortLabel: entry.name,
      slug: 'custom',
      custom: true,
      color: entry.color,
      vars: categoryColorVars(entry.color, dark)
    };
  }

  /** Built-in categories first, then the user's own. */
  function getCategories(dark = false) {
    return DEFAULT_CATEGORIES.concat(customCategories).map((entry) => buildCategoryMeta(entry, dark));
  }

  function getCategoryMeta(categoryId, dark = false) {
    const found = getCategories(dark).find((c) => c.id === categoryId);
    if (found) return found;
    // A task can point at a category that is no longer defined: keep its label, in a neutral grey
    const name = typeof categoryId === 'string' && categoryId.trim() ? categoryId.trim() : 'College Work';
    return {
      id: name,
      shortLabel: name,
      slug: 'custom',
      custom: true,
      color: FALLBACK_CATEGORY_COLOR,
      vars: categoryColorVars(FALLBACK_CATEGORY_COLOR, dark)
    };
  }

  /** e.g. categoryClass(meta, 'cat-tag') -> 'cat-tag-college' (built-in) or 'cat-tag-custom' (custom) */
  function categoryClass(meta, kind) {
    return meta.custom ? `${kind}-custom` : `${kind}-${meta.slug}`;
  }

  /** Inline style attribute carrying a custom category's colors; empty for built-in ones */
  function categoryStyleAttr(meta) {
    return meta.custom ? ` style="${meta.vars}"` : '';
  }

  function toDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayStr() {
    return toDateStr(new Date());
  }

  function parseDateStr(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatInspectorDate(dateStr) {
    const dt = parseDateStr(dateStr);
    const mon = MONTHS_SHORT[dt.getMonth()].toUpperCase();
    return `${mon} ${dt.getDate()}, ${dt.getFullYear()}`;
  }

  function getDaysInMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0).getDate();
  }

  function getFirstDayOfWeek(year, monthIndex) {
    return new Date(year, monthIndex, 1).getDay();
  }

  function getMonthPrefix(year, monthIndex) {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Streak = consecutive days (ending today) where every task for that day
   * is completed, ignoring days with no tasks.
   */
  function calculateStreak(tasks, todayStr = getTodayStr()) {
    const byDate = new Map();
    for (const task of tasks) {
      if (!byDate.has(task.date)) byDate.set(task.date, []);
      byDate.get(task.date).push(task);
    }
    if (byDate.size === 0) return 0;

    let streak = 0;
    const cursor = parseDateStr(todayStr);

    // Check up to 730 days backwards
    for (let i = 0; i < 730; i += 1) {
      const ds = toDateStr(cursor);
      const dayTasks = byDate.get(ds);
      if (dayTasks && dayTasks.length > 0) {
        const allDone = dayTasks.every((t) => t.done);
        if (allDone) {
          streak += 1;
        } else {
          break;
        }
      }
      cursor.setDate(cursor.getDate() - 1);
    }

    return streak;
  }

  function sortTasksByTime(tasks) {
    return [...tasks].sort((a, b) => {
      const ta = a.time || '99:99';
      const tb = b.time || '99:99';
      if (ta !== tb) return ta.localeCompare(tb);
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  }

  // Shared display order for the Day Inspector in the main window and widget:
  // unfinished tasks first, finished ones sink to the bottom. Each group keeps
  // the existing time/createdAt order, so nothing reshuffles inside a group.
  function sortTasksForDisplay(tasks) {
    const ordered = sortTasksByTime(tasks);
    return [
      ...ordered.filter((t) => !t.done),
      ...ordered.filter((t) => t.done)
    ];
  }

  // FLIP helpers: remember where each card was, then slide it to its new spot
  // after the list is re-rendered, so ticking a task animates instead of jumping.
  const TASK_REORDER_MS = 220;

  function captureTaskPositions(container) {
    const positions = new Map();
    if (!container) return positions;
    container.querySelectorAll('[data-id]').forEach((el) => {
      positions.set(el.dataset.id, el.getBoundingClientRect().top);
    });
    return positions;
  }

  function playTaskReorder(container, previousPositions) {
    if (!container || !previousPositions || previousPositions.size === 0) return;
    container.querySelectorAll('[data-id]').forEach((el) => {
      const previousTop = previousPositions.get(el.dataset.id);
      if (previousTop === undefined) return; // freshly added card: no slide
      const delta = previousTop - el.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) return;
      el.style.transition = 'none';
      el.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        el.style.transition = `transform ${TASK_REORDER_MS}ms ease`;
        el.style.transform = '';
        el.addEventListener('transitionend', () => {
          el.style.transition = '';
        }, { once: true });
      });
    });
  }

  // The renderer can only run inside Electron: zenApi comes from the preload
  // bridge. If it is missing, this page was opened directly in a browser, where
  // there is no main process to load or sync state with.
  function showBridgeMissingNotice() {
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;background:#F3F4F7;color:#1F2937;">
        <div style="max-width:440px;padding:28px 32px;border:1px solid #E4E4EB;border-radius:14px;background:#FFFFFF;box-shadow:0 10px 30px rgba(0,0,0,0.08);">
          <div style="font-size:15px;font-weight:700;color:#8E1025;margin-bottom:8px;">ZEN can't run here</div>
          <div style="font-size:13px;line-height:1.6;">
            This window was opened directly in a browser, so it has no connection to the ZEN app process — no tasks can load, save, or sync with the other window.
          </div>
          <div style="font-size:13px;line-height:1.6;margin-top:10px;">
            Run ZEN instead with <code style="padding:1px 5px;border-radius:4px;background:#F3F4F7;">npm install</code> then <code style="padding:1px 5px;border-radius:4px;background:#F3F4F7;">npm start</code> from the project folder, or install the built ZEN app and open it normally.
          </div>
        </div>
      </div>`;
  }

  global.ZenUtils = {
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
  };
})(window);

