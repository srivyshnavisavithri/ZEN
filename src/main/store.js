const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VALID_CATEGORIES = ['Fitness', 'College Work', 'Coding', 'Personal', 'Psychology'];
// Custom categories are saved as { name, color } next to the built-in ones
const MAX_CATEGORY_NAME_LENGTH = 32;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_CATEGORY_COLOR = '#6b7280';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
// Anthropic support was removed; this only migrates profiles that used it
const LEGACY_ANTHROPIC_MODEL = 'claude-sonnet-5-5';
const DEFAULT_MODEL = DEFAULT_GROQ_MODEL;
// Groq shut these down for free and developer tiers on 2026-08-16
const RETIRED_GROQ_MODELS = ['llama-3.3-70b-versatile'];
const MAX_KEY_FILE_BYTES = 64 * 1024;

function findCategoryName(validNames, name) {
  if (!Array.isArray(validNames)) return '';
  const lower = name.toLowerCase();
  return validNames.find((valid) => valid.toLowerCase() === lower) || '';
}

function normalizeCategory(cat, validNames) {
  if (!cat || typeof cat !== 'string') return 'College Work';
  const trimmed = cat.trim();
  if (VALID_CATEGORIES.includes(trimmed)) return trimmed;
  // Custom categories match by name, so their tasks are never relabelled to a built-in one
  const custom = findCategoryName(validNames, trimmed);
  if (custom) return custom;
  const lower = trimmed.toLowerCase();
  if (/\b(code|coding|dev|developer|development|programming)\b/.test(lower)) {
    return 'Coding';
  }
  if (lower.includes('fit') || lower.includes('gym') || lower.includes('workout')) {
    return 'Fitness';
  }
  if (lower.includes('psych')) {
    return 'Psychology';
  }
  if (lower.includes('personal') || lower.includes('life')) {
    return 'Personal';
  }
  if (lower === 'college' || lower.includes('college') || lower.includes('study') || /\bwork\b/.test(lower)) {
    return 'College Work';
  }
  return 'College Work';
}

function getPreviousDateStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isValidDateStr(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function normalizeTimeStr(str) {
  if (typeof str !== 'string') return '';
  const trimmed = str.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{1}:\d{2}$/.test(trimmed)) return `0${trimmed}`;
  return '';
}

/**
 * Finds a Groq (gsk_...) key inside a key file, so surrounding notes,
 * "GROQ_API_KEY=" prefixes and quotes are all tolerated.
 */
function extractApiKey(text) {
  const match = String(text || '').match(/(gsk_[A-Za-z0-9_-]{16,})/);
  return match ? match[1] : '';
}

class PlannerStore {
  constructor(userDataPath) {
    this.filePath = path.join(userDataPath, 'zen-planner-data.json');
    this.data = this._load();
  }

  _defaultData() {
    return {
      tasks: [],
      categories: [],
      settings: {
        aiProvider: 'groq',
        apiKey: '',
        model: DEFAULT_GROQ_MODEL,
        darkMode: false,
        widgetBounds: null,
        widgetVisible: false,
        // On by default for a fresh install; the Settings toggle turns it off
        launchAtLogin: true
      }
    };
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        const initial = this._defaultData();
        this._saveData(initial);
        return initial;
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      const defaults = this._defaultData();
      const settings = {
        ...defaults.settings,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {})
      };
      if (RETIRED_GROQ_MODELS.includes(settings.model)) {
        settings.model = DEFAULT_GROQ_MODEL;
      }
      // Profiles saved while Anthropic was offered fall back to Groq
      settings.aiProvider = 'groq';
      if (settings.model === LEGACY_ANTHROPIC_MODEL) {
        settings.model = DEFAULT_GROQ_MODEL;
      }
      // Categories are read first so tasks pointing at a custom one keep it
      const categories = this._sanitizeCategories(parsed.categories);
      const categoryNames = categories.map((c) => c.name);
      return {
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks.map((t) => this._sanitizeTask(t, categoryNames)).filter(Boolean) : [],
        categories,
        settings
      };
    } catch (err) {
      // Keep the unreadable file so a bad parse cannot silently wipe plans.
      try {
        if (fs.existsSync(this.filePath)) {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.copyFileSync(this.filePath, `${this.filePath}.broken-${stamp}`);
        }
      } catch (_) {
        // Best-effort backup
      }
      return this._defaultData();
    }
  }

  _sanitizeTask(t, validNames) {
    if (!t || typeof t !== 'object' || !isValidDateStr(t.date)) {
      return null;
    }
    const title = String(t.title || '').trim();
    if (!title) return null;
    return {
      id: typeof t.id === 'string' && t.id ? t.id : crypto.randomUUID(),
      title,
      date: t.date,
      time: normalizeTimeStr(t.time || ''),
      category: normalizeCategory(t.category, validNames),
      done: Boolean(t.done),
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString()
    };
  }

  _sanitizeCategories(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set(VALID_CATEGORIES.map((name) => name.toLowerCase()));
    const categories = [];
    for (const item of list) {
      const name = typeof (item && item.name) === 'string' ? item.name.replace(/\s+/g, ' ').trim() : '';
      const color = typeof (item && item.color) === 'string' ? item.color.trim() : '';
      if (!name || name.length > MAX_CATEGORY_NAME_LENGTH || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      // A bad color keeps the category (in grey) rather than relabelling its tasks
      categories.push({ name, color: HEX_COLOR_RE.test(color) ? color.toLowerCase() : FALLBACK_CATEGORY_COLOR });
    }
    return categories;
  }

  _saveData(dataObj = this.data) {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    const payload = JSON.stringify(dataObj, null, 2);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    try {
      fs.renameSync(tmpPath, this.filePath);
    } catch (_) {
      // Windows can refuse to rename over a file that is momentarily locked.
      fs.copyFileSync(tmpPath, this.filePath);
      try {
        fs.unlinkSync(tmpPath);
      } catch (__) {
        // The real file was already replaced.
      }
    }
  }

  getPublicSettings() {
    const s = this.data.settings;
    const key = typeof s.apiKey === 'string' ? s.apiKey : '';
    return {
      model: s.model || DEFAULT_GROQ_MODEL,
      darkMode: Boolean(s.darkMode),
      widgetBounds: s.widgetBounds || null,
      widgetVisible: Boolean(s.widgetVisible),
      launchAtLogin: Boolean(s.launchAtLogin),
      hasApiKey: key.length > 0,
      apiKeyLast4: key.length > 0 ? key.slice(-4) : '',
      dataFile: this.filePath
    };
  }

  exportBackup() {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      categories: this.data.categories,
      tasks: this.data.tasks
    };
  }

  importBackup(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ''));
    } catch (_) {
      throw new Error('That file is not valid JSON.');
    }

    const incoming = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.tasks)
        ? parsed.tasks
        : null;
    if (!incoming) {
      throw new Error('That file is not a ZEN plan backup.');
    }

    // Keep the backup's custom categories so its tasks keep their labels here too
    this.data.categories = this._sanitizeCategories(
      Array.isArray(parsed) ? this.data.categories : this.data.categories.concat(parsed.categories || [])
    );
    const categoryNames = this.data.categories.map((c) => c.name);

    const seen = new Set();
    const tasks = [];
    for (const item of incoming) {
      const task = this._sanitizeTask(item, categoryNames);
      if (!task || seen.has(task.id)) continue;
      seen.add(task.id);
      tasks.push(task);
    }

    this.data.tasks = tasks;
    this._saveData();
    return { importedCount: tasks.length };
  }

  getApiKey() {
    return typeof this.data.settings.apiKey === 'string' ? this.data.settings.apiKey.trim() : '';
  }

  getModel() {
    const model = this.data.settings.model;
    return (typeof model === 'string' && model.trim()) || DEFAULT_GROQ_MODEL;
  }

  importApiKey(rawKey) {
    const key = String(rawKey || '').trim();
    this.data.settings.apiKey = key;
    this._saveData();
    return { provider: 'groq', model: this.getModel(), last4: key.slice(-4) };
  }

  importApiKeyFile(filePath) {
    if (typeof filePath !== 'string' || !filePath) {
      throw new Error('No file was selected.');
    }

    let raw = '';
    try {
      if (fs.statSync(filePath).size > MAX_KEY_FILE_BYTES) {
        throw new Error('file too large');
      }
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (_) {
      throw new Error(`Could not read "${path.basename(filePath)}". Choose a small plain-text file.`);
    }

    const key = extractApiKey(raw);
    if (!key) {
      throw new Error(
        `No API key found in "${path.basename(filePath)}". Expected a Groq key (starts with gsk_).`
      );
    }
    return this.importApiKey(key);
  }

  getCategoryNames() {
    return VALID_CATEGORIES.concat(this.data.categories.map((c) => c.name));
  }

  getState() {
    return {
      tasks: this.data.tasks,
      categories: this.data.categories,
      settings: this.getPublicSettings()
    };
  }

  addCategory(input) {
    const name = input && typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
    if (!name) {
      throw new Error('Enter a name for the category.');
    }
    if (name.length > MAX_CATEGORY_NAME_LENGTH) {
      throw new Error(`Category names are limited to ${MAX_CATEGORY_NAME_LENGTH} characters.`);
    }
    if (findCategoryName(this.getCategoryNames(), name)) {
      throw new Error(`"${name}" is already a category.`);
    }
    const color = input && typeof input.color === 'string' ? input.color.trim() : '';
    if (!HEX_COLOR_RE.test(color)) {
      throw new Error('Choose a color for the category.');
    }

    const category = { name, color: color.toLowerCase() };
    this.data.categories.push(category);
    this._saveData();
    return category;
  }

  // Built-in categories cannot be removed, and a custom one only once no task uses it
  deleteCategory(name) {
    const category = this.data.categories.find((c) => c.name === name);
    if (!category) return false;
    const inUseCount = this.data.tasks.filter((t) => t.category === name).length;
    if (inUseCount > 0) {
      const taskWord = inUseCount === 1 ? 'task' : 'tasks';
      throw new Error(
        `"${name}" is still used by ${inUseCount} ${taskWord}. Move ${inUseCount === 1 ? 'it' : 'them'} to another category (or delete ${inUseCount === 1 ? 'it' : 'them'}) first.`
      );
    }
    this.data.categories = this.data.categories.filter((c) => c !== category);
    this._saveData();
    return true;
  }

  addTask(input) {
    const title = input && input.title != null ? String(input.title).trim() : '';
    if (!title || !input || !isValidDateStr(input.date)) {
      throw new Error('Task requires a valid title and YYYY-MM-DD date.');
    }
    const task = {
      id: crypto.randomUUID(),
      title,
      date: input.date,
      time: normalizeTimeStr(input.time || ''),
      category: normalizeCategory(input.category, this.getCategoryNames()),
      done: Boolean(input.done),
      createdAt: new Date().toISOString()
    };
    this.data.tasks.push(task);
    this._saveData();
    return task;
  }

  addTasksBulk(items) {
    if (!Array.isArray(items)) return [];
    const categoryNames = this.getCategoryNames();
    const created = [];
    for (const item of items) {
      const title = item && item.title != null ? String(item.title).trim() : '';
      if (!title || !isValidDateStr(item && item.date)) continue;
      const task = {
        id: crypto.randomUUID(),
        title,
        date: item.date,
        time: normalizeTimeStr(item.time || ''),
        category: normalizeCategory(item.category, categoryNames),
        done: Boolean(item.done),
        createdAt: new Date().toISOString()
      };
      this.data.tasks.push(task);
      created.push(task);
    }
    if (created.length > 0) {
      this._saveData();
    }
    return created;
  }

  updateTask(id, patch) {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) {
      throw new Error('Task not found.');
    }
    const existing = this.data.tasks[idx];
    const updated = { ...existing };

    if (typeof patch.title === 'string' && patch.title.trim()) {
      updated.title = patch.title.trim();
    }
    if (isValidDateStr(patch.date)) {
      updated.date = patch.date;
    }
    if (patch.time !== undefined) {
      updated.time = normalizeTimeStr(patch.time);
    }
    if (patch.category !== undefined) {
      updated.category = normalizeCategory(patch.category, this.getCategoryNames());
    }
    if (patch.done !== undefined) {
      updated.done = Boolean(patch.done);
    }

    this.data.tasks[idx] = updated;
    this._saveData();
    return updated;
  }

  deleteTask(id) {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    if (this.data.tasks.length !== before) {
      this._saveData();
      return true;
    }
    return false;
  }

  // Puts back a task deleted a moment ago, keeping its id, done state and creation time
  restoreTask(snapshot) {
    const task = this._sanitizeTask(snapshot, this.getCategoryNames());
    if (!task) {
      throw new Error('That task could not be restored.');
    }
    if (!this.data.tasks.some((t) => t.id === task.id)) {
      this.data.tasks.push(task);
      this._saveData();
    }
    return task;
  }

  carryOverYesterday(targetDateStr) {
    if (!isValidDateStr(targetDateStr)) {
      throw new Error('Invalid target date.');
    }
    const yesterdayStr = getPreviousDateStr(targetDateStr);
    let movedCount = 0;
    for (const task of this.data.tasks) {
      if (task.date === yesterdayStr && !task.done) {
        task.date = targetDateStr;
        movedCount += 1;
      }
    }
    if (movedCount > 0) {
      this._saveData();
    }
    return { movedCount, fromDate: yesterdayStr, toDate: targetDateStr };
  }

  applyOperations(ops) {
    if (!Array.isArray(ops)) return { appliedCount: 0 };
    let appliedCount = 0;
    const categoryNames = this.getCategoryNames();

    for (const op of ops) {
      if (!op || typeof op !== 'object') continue;
      const action = String(op.op || '').toLowerCase();

      if (action === 'add') {
        const title = op.title != null ? String(op.title).trim() : '';
        if (title && isValidDateStr(op.date)) {
          this.data.tasks.push({
            id: crypto.randomUUID(),
            title,
            date: op.date,
            time: normalizeTimeStr(op.time || '10:00'),
            category: normalizeCategory(op.category, categoryNames),
            done: false,
            createdAt: new Date().toISOString()
          });
          appliedCount += 1;
        }
      } else if (action === 'move') {
        const target = this.data.tasks.find((t) => t.id === op.id);
        if (target && isValidDateStr(op.date)) {
          target.date = op.date;
          if (op.time !== undefined) target.time = normalizeTimeStr(op.time);
          if (typeof op.title === 'string' && op.title.trim()) target.title = op.title.trim();
          if (op.category) target.category = normalizeCategory(op.category, categoryNames);
          appliedCount += 1;
        }
      } else if (action === 'delete') {
        const lenBefore = this.data.tasks.length;
        this.data.tasks = this.data.tasks.filter((t) => t.id !== op.id);
        if (this.data.tasks.length !== lenBefore) {
          appliedCount += 1;
        }
      } else if (action === 'complete') {
        const target = this.data.tasks.find((t) => t.id === op.id);
        if (target) {
          target.done = true;
          appliedCount += 1;
        }
      }
    }

    if (appliedCount > 0) {
      this._saveData();
    }
    return { appliedCount };
  }

  updateSettings(patch) {
    if (!patch || typeof patch !== 'object') return this.getPublicSettings();
    const s = this.data.settings;

    if (typeof patch.apiKey === 'string') {
      s.apiKey = patch.apiKey.trim();
    }
    if (patch.clearApiKey === true) {
      s.apiKey = '';
    }
    if (typeof patch.model === 'string') {
      s.model = patch.model.trim() || DEFAULT_GROQ_MODEL;
    }
    if (typeof patch.darkMode === 'boolean') {
      s.darkMode = patch.darkMode;
    }
    if (patch.widgetBounds && typeof patch.widgetBounds === 'object') {
      s.widgetBounds = {
        x: Math.round(Number(patch.widgetBounds.x) || 0),
        y: Math.round(Number(patch.widgetBounds.y) || 0),
        width: Math.round(Number(patch.widgetBounds.width) || 320),
        height: Math.round(Number(patch.widgetBounds.height) || 420)
      };
    }
    if (typeof patch.widgetVisible === 'boolean') {
      s.widgetVisible = patch.widgetVisible;
    }
    if (typeof patch.launchAtLogin === 'boolean') {
      s.launchAtLogin = patch.launchAtLogin;
    }

    this._saveData();
    return this.getPublicSettings();
  }
}

module.exports = {
  PlannerStore,
  VALID_CATEGORIES,
  DEFAULT_MODEL,
  DEFAULT_GROQ_MODEL,
  extractApiKey,
  normalizeCategory,
  isValidDateStr,
  normalizeTimeStr
};

