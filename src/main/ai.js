/* ==========================================================================
   ZEN — AI API Client: Groq (Runs strictly in Main Process)
   ========================================================================== */

const {
  VALID_CATEGORIES,
  normalizeCategory,
  isValidDateStr,
  normalizeTimeStr,
  DEFAULT_GROQ_MODEL
} = require('./store');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

function stripMarkdownFences(text) {
  // Reasoning models may prefix their answer with a <think> block
  let s = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    s = fenceMatch[1].trim();
  }
  return s;
}

function parseJsonStrict(rawText) {
  const cleaned = stripMarkdownFences(rawText);
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
      } catch (_) {}
    }
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1));
      } catch (_) {}
    }
    throw new Error('AI returned an invalid JSON response. Please try again.');
  }
}

function handleApiError(providerLabel, status, model, payload) {
  const apiMsg = payload && payload.error && payload.error.message ? payload.error.message : '';
  if (status === 401) {
    return new Error(`Invalid ${providerLabel} API key (401 Unauthorized). Please check your key in Settings.`);
  }
  if (status === 403) {
    return new Error(`${providerLabel} API key does not have permission (403 Forbidden).`);
  }
  if (status === 404) {
    return new Error(`Model "${model}" was not found (404). Update the model name in Settings.`);
  }
  if (status === 429) {
    return new Error(`${providerLabel} API rate limit exceeded (429). Please wait a moment and retry.`);
  }
  return new Error(
    apiMsg
      ? `${providerLabel} API error (${status}): ${apiMsg}`
      : `${providerLabel} API error (${status}).`
  );
}

async function callAi({ apiKey, model, systemPrompt, userPrompt, maxTokens = 2048 }) {
  const trimmedKey = String(apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('No API key configured. Open Settings to add your Groq key.');
  }

  const providerLabel = 'Groq';
  const resolvedModel = model || DEFAULT_GROQ_MODEL;

  const headers = {
    Authorization: `Bearer ${trimmedKey}`,
    'Content-Type': 'application/json'
  };

  const body = {
    model: resolvedModel,
    max_tokens: maxTokens,
    temperature: 0.2,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  let response;
  try {
    response = await fetch(GROQ_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
  } catch (_) {
    throw new Error(`Network error: could not reach ${providerLabel} API. Check your internet connection.`);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch (_) {
    // non-json error body
  }

  if (!response.ok) {
    throw handleApiError(providerLabel, response.status, resolvedModel, payload);
  }

  const message = payload?.choices?.[0]?.message || {};
  const fullText = String(message.content || message.reasoning || '').trim();

  if (!fullText) {
    throw new Error('AI returned an empty response.');
  }
  return { text: fullText, provider: 'groq', model: resolvedModel };
}

async function testConnection({ apiKey, model }) {
  const result = await callAi({
    apiKey,
    model,
    systemPrompt: 'Reply ONLY with valid JSON: {"ok":true}',
    userPrompt: 'Ping',
    maxTokens: 512
  });
  const parsed = parseJsonStrict(result.text);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Connection reached API, but response was not valid JSON.');
  }
  return { ok: true, provider: result.provider, model: result.model };
}

async function autoSplitWork({ apiKey, model, payload, categories }) {
  const {
    text,
    category,
    startDate,
    endDate,
    skipWeekends,
    maxPerDay,
    timePreference,
    extraInstruction
  } = payload;

  if (!text || !text.trim()) {
    throw new Error('Please paste some work, syllabus, or goals first.');
  }

  // The user's own categories are allowed wherever a built-in one is
  const validCategories = Array.isArray(categories) && categories.length > 0 ? categories : VALID_CATEGORIES;

  const systemPrompt = [
    'You are ZEN AI Planner, an expert academic and productivity scheduler.',
    'Break the user\'s pasted syllabus, assignment brief, to-do list, or goal into actionable 30-90 minute task steps.',
    'Scheduling rules:',
    '- Spread tasks thoughtfully across the given date range.',
    '- Schedule harder or foundational material earlier, and reserve revision, practice, and buffer slots near the end.',
    '- Respect any explicit dates, deadlines, or weekdays mentioned in the user\'s text.',
    `- Respect skipWeekends=${Boolean(skipWeekends)} (if true, do NOT schedule tasks on Saturday or Sunday unless an explicit weekend date was mandated).`,
    `- Do not exceed maxPerDay=${Number(maxPerDay) || 4} tasks per date unless strictly necessary to fit all explicit deadlines.`,
    `- Default category is "${category || 'College Work'}", and every task's category MUST be exactly one of: ${validCategories.join(', ')}.`,
    `- Time preference: "${timePreference || 'Any'}". Output time in 24-hour "HH:MM" format.`,
    'CRITICAL OUTPUT FORMAT:',
    'Return ONLY a valid JSON array of objects (no markdown fences, no commentary, no extra keys).',
    'Each object must have exactly: {"date":"YYYY-MM-DD","title":"...","category":"College Work","time":"HH:MM"}'
  ].join('\n');

  const userPrompt = [
    `Date Range: ${startDate} to ${endDate}`,
    `Default Category: ${category}`,
    `Skip Weekends: ${Boolean(skipWeekends)}`,
    `Max Tasks Per Day: ${Number(maxPerDay) || 4}`,
    `Time Preference: ${timePreference || 'Any'}`,
    extraInstruction ? `Additional Refinement Instruction: ${extraInstruction}` : '',
    '',
    'Pasted Work / Input:',
    text.trim()
  ].filter(Boolean).join('\n');

  const result = await callAi({
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    maxTokens: 4096
  });

  const parsed = parseJsonStrict(result.text);
  if (!Array.isArray(parsed)) {
    throw new Error('AI response was not a JSON array of scheduled tasks.');
  }

  const validated = [];
  let outsideRange = 0;
  const hasRange = isValidDateStr(startDate) && isValidDateStr(endDate) && startDate <= endDate;
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (!title || !isValidDateStr(date)) continue;
    if (hasRange && (date < startDate || date > endDate)) {
      outsideRange += 1;
      continue;
    }
    validated.push({
      date,
      title,
      category: normalizeCategory(item.category || category, validCategories),
      time: normalizeTimeStr(item.time || '') || '10:00'
    });
  }

  if (validated.length === 0) {
    throw new Error(
      outsideRange > 0
        ? 'AI scheduled tasks outside the chosen date range. Try again, or split the lines locally.'
        : 'AI did not return any valid scheduled tasks.'
    );
  }

  return validated;
}

async function planOperations({ apiKey, model, command, tasks, contextInfo, categories }) {
  const validCategories = Array.isArray(categories) && categories.length > 0 ? categories : VALID_CATEGORIES;

  const systemPrompt = [
    'You are ZEN AI Planner, an intelligent calendar and task assistant.',
    'The user wants to modify, balance, reschedule, carry over, add, complete, or delete tasks.',
    `Valid categories are ONLY: ${validCategories.join(', ')}.`,
    'CRITICAL OUTPUT FORMAT:',
    'Return ONLY a valid JSON array of operation objects (no markdown fences, no prose).',
    'Each operation must use one of these exact shapes:',
    '- Add: {"op":"add","date":"YYYY-MM-DD","title":"...","category":"College Work","time":"HH:MM"}',
    '- Move/Reschedule: {"op":"move","id":"existing-task-id","date":"YYYY-MM-DD","time":"HH:MM"}',
    '- Delete: {"op":"delete","id":"existing-task-id"}',
    '- Complete: {"op":"complete","id":"existing-task-id"}',
    'Only reference existing task IDs from the provided JSON task list for move/delete/complete.',
    'If no changes are needed, return [].'
  ].join('\n');

  const compactTasks = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    date: t.date,
    time: t.time || '',
    category: t.category,
    done: Boolean(t.done)
  }));

  const userPrompt = [
    `Today's Date: ${contextInfo.today}`,
    `Visible Month: ${contextInfo.visibleMonth}`,
    `Selected Date: ${contextInfo.selectedDate}`,
    '',
    `Instruction: ${command}`,
    '',
    'Relevant Tasks (JSON):',
    JSON.stringify(compactTasks)
  ].join('\n');

  const result = await callAi({
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    maxTokens: 4096
  });

  const parsed = parseJsonStrict(result.text);
  if (!Array.isArray(parsed)) {
    throw new Error('AI response was not a JSON array of operations.');
  }

  const validOps = [];
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  for (const op of parsed) {
    if (!op || typeof op !== 'object') continue;
    const kind = String(op.op || '').toLowerCase();
    if (kind === 'add') {
      const title = typeof op.title === 'string' ? op.title.trim() : '';
      const date = typeof op.date === 'string' ? op.date.trim() : '';
      if (!title || !isValidDateStr(date)) continue;
      validOps.push({
        op: 'add',
        title,
        date,
        category: normalizeCategory(op.category, validCategories),
        time: normalizeTimeStr(op.time || '') || '10:00'
      });
    } else if (kind === 'move') {
      if (!op.id || !taskMap.has(op.id) || !isValidDateStr(op.date)) continue;
      validOps.push({
        op: 'move',
        id: op.id,
        date: op.date,
        time: op.time !== undefined ? normalizeTimeStr(op.time) : taskMap.get(op.id).time,
        title: typeof op.title === 'string' && op.title.trim() ? op.title.trim() : undefined,
        category: op.category ? normalizeCategory(op.category, validCategories) : undefined
      });
    } else if (kind === 'delete' || kind === 'complete') {
      if (!op.id || !taskMap.has(op.id)) continue;
      validOps.push({ op: kind, id: op.id });
    }
  }

  return validOps;
}

module.exports = {
  testConnection,
  autoSplitWork,
  planOperations
};
