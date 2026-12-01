# ZEN

A local, always-on-top desktop to-do list and monthly calendar planner built with **Electron** and plain **HTML / CSS / JS** (no frontend framework). Designed to work 100% offline with local JSON persistence, bundled Inter fonts, and bundled inline SVG icons, plus optional **Groq** AI planning features.

## Features

- **Monthly Planner Calendar**: Full month grid (`Jan`–`Dec` + editable year), category filtering (`All`, `Fitness`, `College`, `Coding`, `Personal`, `Psychology`, plus your own custom ones), task chips with completion state, per-day progress bars, and `Done / Pending` header stats.
- **Day Inspector**: Inspect any date, toggle completion, edit tasks, delete with one click and an **Undo** toast, carry over yesterday's unfinished tasks in one click, and quick-add tasks (`Enter` to save).
- **Custom Categories**: Click `+ New` at the end of the filter bar to add your own categories with a name and a color (12 swatches or any picked color). Custom categories appear everywhere the built-in ones do — filter bar and legend, quick-add / edit / Paste Work / AI-preview dropdowns, calendar chips and tags, and the desktop widget — with light/dark-tuned shades derived from the chosen color. They are saved locally with your plans, included in backups, and offered to the AI planner as valid categories. The five built-ins always stay; a custom category can be removed from the same dialog once no task uses it.
- **Consistency Streak**: Tracks consecutive days (ending today) with all scheduled tasks completed, ignoring empty days.
- **Dark Mode**: Ruby light theme (`#F3F4F7` / `#8E1025`) and deep maroon dark theme (`#1A0509` / `#2A0A10`), persisted locally.
- **Always-On-Top Desktop Widget**: Frameless, draggable `320×420` widget showing today's tasks, progress, and streak, synced instantaneously with the main planner via IPC.
- **System Tray & Reminders**: Closing windows hides to the ruby tray icon (`Show/Hide Widget`, `Open Full Planner`, `Quit`), desktop notifications fire at scheduled task times, and Launch at Login (on by default in the installed app, so an auto-start waits in the tray with just the widget; switch it off in Settings).
- **ZEN AI Planner & Paste Work Auto-Split**:
  - **Paste Work (`Ctrl/Cmd+Shift+V`)**: Paste a syllabus, assignment brief, messy list, or goal and split it into 30–90 minute daily steps across a date range with editable preview, regeneration tweaks, and a local line-splitter fallback.
  - **Quick AI Actions & Ask AI (`Ctrl/Cmd+K`)**: Balance Workload, Smart Carry-over for overdue tasks, or natural-language schedule commands with a confirmation preview before applying.
  - **Add your key in Settings** (gear icon): paste it into the key field, or click **Upload key file** and pick a plain-text file that contains it (e.g. `apikey.txt`). The key is saved immediately and the connection is tested. The default Groq model is `openai/gpt-oss-120b` and is editable in the same dialog.
  - All AI API calls (Groq) run strictly in the Electron **main process** (`src/main/ai.js`); your API key is stored locally in `app.getPath("userData")` and never logged or exposed to the renderer. Key files are only read when you choose them in the upload dialog.

## Keyboard Shortcuts

- `Ctrl+N` / `Cmd+N`: Focus Quick Add task input
- `Ctrl+Shift+V` / `Cmd+Shift+V`: Open Paste Work + AI Auto-Split dialog
- `Ctrl+K` / `Cmd+K`: Focus Ask AI command bar
- `Esc`: Close open menu or dialog

## Project Structure

```text
├── assets/
│   ├── icon-source.png          # Original app artwork (portrait)
│   ├── icon.png                 # Generated 256x256 app icon
│   └── tray-icon.png            # Generated 32x32 system tray icon
├── scripts/
│   └── generate-icons.js        # Rebuilds icon.png / tray-icon.png from icon-source.png
├── src/
│   ├── main/
│   │   ├── main.js              # Electron main process, windows, tray, reminders, IPC
│   │   ├── preload.js           # contextBridge IPC API
│   │   ├── store.js             # Local JSON storage in app.getPath("userData")
│   │   └── ai.js                # Groq Chat Completions API integration
│   └── renderer/
│       ├── index.html           # Main planner window
│       ├── widget.html          # Always-on-top desktop widget
│       ├── styles/
│       │   ├── variables.css    # Theme colors (light/dark), categories, local Inter font
│       │   ├── main.css         # Main window styles
│       │   └── widget.css       # Widget styles
│       └── js/
│           ├── icons.js         # Local bundled inline Lucide-style SVG icons
│           ├── utils.js         # Date, category, and streak helpers
│           ├── main.js          # Main window UI & modals
│           └── widget.js        # Widget UI & sync
└── package.json
```

## Prerequisites

- **Node.js** (v18 or newer recommended) and **npm**

## Install & Run Locally

```bash
npm install
npm start
```

> **Note:** Each device has its own planner. Tasks are not stored in this folder and are not pushed to GitHub. They are written to a JSON file on that computer only:
> - **Windows:** `%APPDATA%\zen\zen-planner-data.json`
> - **macOS:** `~/Library/Application Support/zen/zen-planner-data.json`
>
> Opening the project, or installing ZEN, on another computer starts an empty planner. Use **Settings → Export backup** to keep a copy, and **Import backup** on another device if you want those plans there. The API key is not included in the backup.
>
> The app was previously called **ZEN PLANNER**; on launch it copies data from the old `zen-planner` or `ZEN` app-data folder when that file is still present.

## Packaging with `electron-builder`

Install dependencies first (`npm install`), then run:

### Windows (`.exe` installer & portable executable)

```bash
npm run build:win
```

Output installers/executables will be created in `dist/` (NSIS `.exe` installer and portable `.exe`).

### macOS (`.app` & `.dmg`)

Run on macOS:

```bash
npm run build:mac
```

Output `.dmg` and `.app` bundle will be created in `dist/`.

### Generic (current OS)

```bash
npm run build
```

