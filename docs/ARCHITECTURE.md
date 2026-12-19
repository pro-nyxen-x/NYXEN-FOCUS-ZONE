# AL-SHAMAL CODEX - Architecture & Roadmap

## Stack (initial)

- Electron (Windows desktop shell)
- HTML / CSS / JavaScript for the UI (TypeScript planned once modules grow)
- Monaco Editor for the code editor (Phase 2)
- Node.js in the main process for local work (files, processes, runtimes)
- SQLite for structured data (Phase 3+)
- Language Server Protocol and Debug Adapter Protocol where tools are installed

## Process model

| Layer | Responsibility |
|---|---|
| Main process (`src/main`) | File system, processes, runtimes, Git, storage. Validates every IPC request. |
| Preload (`src/preload`) | Exposes a small, explicit API through `contextBridge`. |
| Renderer (`src/renderer`) | UI only. No Node access. |
| Core modules (`src/core`, planned) | language-engine, runtime-manager, compiler-manager, project-manager, package-manager, git-manager, extension-system, backup-manager |

## Roadmap

- **Phase 1 - Foundation (current):** Electron shell, secure IPC, theme, About page, local storage skeleton.
- **Phase 2 - Code Editor:** Monaco, tabs, multi-file, syntax highlighting, autocomplete.
- **Phase 3 - Language Engine:** language registry, compiler/runtime discovery (PATH, known install paths, manual paths), version checks, test runs.
- **Phase 4 - Terminal & Debugger:** real shell via node-pty (PowerShell, cmd), run sessions, debug adapters.
- **Phase 5 - Project Manager:** projects, templates, file operations, dependencies, Git.
- **Phase 6 - Extensions & Tools:** extension system, package managers, snippets library.
- **Phase 7 - Finalization:** tests, error handling, performance, installer, documentation.

A phase is only considered done after its features are tested.

## Local storage design (planned)

- `%APPDATA%/AL-SHAMAL CODEX/` holds settings, the project index, and logs.
- Projects live in the folder the user chose. The app never moves or deletes them without confirmation.
- Backups are created as metadata archives. Original project files are not touched.

## Risks

| Risk | Mitigation |
|---|---|
| Electron package size | Language toolchains are optional and installed on demand, never bundled. |
| Executing untrusted code | Nothing runs automatically on project open. A warning is shown for untrusted projects. |
| Native dependencies (node-pty, SQLite) | Pin versions; build on Windows; test installer on Windows 10 and 11. |
| Breadth of language support | Each language is enabled only after its run path is tested. |
| Unsigned installer triggers SmartScreen | Document this; code-signing can be added later. |
