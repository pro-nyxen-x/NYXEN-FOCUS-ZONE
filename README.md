# AL-SHAMAL CODEX

**Code Everything. Build Anything.**

Local-first development environment for Windows Desktop. Works offline and needs no account.

Developed by **NYXEN TEAM** (Team Leader: NYX-SHIHAB), a branch of RUSSIAN-GANGBOYS TECH.

## Supported languages

- **HTML**: opens the file in your default browser.
- **Python**: runs and checks syntax. Uses the `py` launcher, `python`, or `python3`.
- **C++**: compiles with `g++` or `clang++` (C++17), then runs the program. On Windows, install MinGW-w64. MSVC (`cl`) is not supported yet.

## Features

- Monaco code editor (the same engine as VS Code): syntax highlighting, multiple tabs, Ctrl+S save, Ctrl+N new file, Ctrl+O open.
- Folder explorer (one level at a time, expandable).
- Run (F5), build/check, and stop (Shift+F5). Output and error messages appear in the output panel.
- Standard input: type in the input box below the output and press Enter.
- Language manager: detects compilers automatically; set a path manually if detection fails.
- Dark and light themes.
- Program execution only happens when you press Run. Nothing runs when a project opens.

## Not included yet

Terminal, debugger, Git, package manager, extensions, snippets, backup and restore. These are planned.

## Run locally (development)

Requirements: Node.js 20 or newer, Windows 10/11 recommended.

```bash
npm install
npm start
```

## Build the Windows installer

```bash
npm install
npm run dist:win
```

The installer is written to `dist/`. A GitHub Actions workflow (`.github/workflows/build.yml`) builds the installer on `windows-latest` and uploads it as an artifact.

## Project layout

```
src/main/      Main process: file access, runtimes, settings, IPC
src/preload/   Safe API exposed to the UI (window.codex)
src/renderer/  User interface (HTML / CSS / JS, Monaco editor)
docs/          Architecture notes
.github/       CI workflow for the Windows build
```

## Security model

- Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- The UI can only access files and folders the user picked in a system dialog during the session.
- Only whitelisted IPC calls are exposed. Navigation away from the app page is blocked.
- Settings are stored locally in the user's app-data folder.

## Privacy

The app does not collect data and does not contact external servers. It only opens links in your browser when you click them.

## License and copyright

ALL RIGHTS RESERVED © NYXEN TEAM

جميع الحقوق محفوظة لدى طلاب كلية الشمال للعلوم الطبية والتكنولوجيا، قسم تقنية المعلومات، فريق NYXEN.

This project is not an official product of Alshamal College of Medical Science and Technology and is not endorsed by it.
