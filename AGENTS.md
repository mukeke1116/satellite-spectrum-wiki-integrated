# Project Principles

## Product and Scope

- Build a local demo for satellite spectrum regulations. Keep the complete workflow usable: import sources, build a Wiki, and ask questions.
- Connect working backend capabilities to real operations. Do not substitute fabricated answers or simulated success states.
- Only RAG may display a backend-not-implemented state. Do not expose unplanned features, such as OCR, as unfinished functionality.
- Keep the demo free of login, account, permission-management, and production SaaS flows. Preserve service authentication behind the local entry point.

## Interface and Copy

- Use a minimalist, light interface with Chinese user-facing text. Make chat the main screen; keep sources and Wiki accessible through simple navigation.
- Use only the text needed to understand an action or its result. Apply the same brevity to documentation.
- Avoid redundant warnings, disclaimers, preventive explanations, and confirmation dialogs. Keep necessary validation and operational errors concise.
- Prefer a short, direct workflow over additional settings, review stages, or explanatory screens.
- Keep implementation details out of the interface unless they help the user complete a task.

## Workflow

- Support text input, TXT, Markdown, single-document JSON, text-based PDF, DOCX, and public single-page URLs, including supported document links.
- Parse imports into an editable preview. Save a source only when the user chooses to import it, and retain its source URL.
- Keep Wiki construction to source selection, generation, reading, and editing. Generated drafts must be available to Wiki chat without an approval or publishing step.
- Answer Wiki questions from constructed Wiki content. Show traceable Wiki and original-source citations. Chat must not create or modify Wiki pages.
- Support continuous conversation. Choose Wiki or RAG when starting a conversation and keep that mode fixed; changing modes requires a new conversation.
- Store conversation history in the browser, with restoration, continuation, and deletion.

## Structure and Documentation

- Keep the three application directories: `llm-wiki/`, `rag/`, and `frontend/`. Reuse the independent Wiki service and keep the new interface separate from the old UI and hosting template.
- Keep project Markdown documentation in root-level `docs/`. Root `README.md` and this `AGENTS.md` are the exceptions.
- Keep the README short: installation, configuration, development, build, testing, and unfinished work. Consolidate duplicate documentation and preserve license text verbatim.
- Use the existing Node.js 24.13+, npm workspaces, React, TypeScript, Vite, and plain CSS setup. Maintain the root development, build, start, and test commands.

## Models and Verification

- Use server-side DeepSeek configuration from `.env.local` or the environment: `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, and `DEEPSEEK_MODEL`.
- Share model configuration across connection tests, Wiki generation, and chat. The interface shows connection status and a test action.
- Keep credentials, runtime databases, dependencies, build artifacts, and original ZIP bundles out of Git.
- Verify affected behavior with meaningful checks. Check desktop and narrow-screen layouts for interface changes.
- For model integration changes, test real DeepSeek connectivity, Wiki generation, continuous follow-up, and citation correctness when a key is configured. Keep test data separate from the user's sources and distinguish simulated checks from real model calls.

## Library Documentation

- Use Context7 for library, framework, SDK, API, CLI, and cloud-service questions or integration details, including familiar tools.
- Resolve the official library name first, then query the matching documentation. Use a separate query for each distinct concept and prefer version-specific documentation when a version is specified.
- General programming concepts and refactors that do not depend on a library or platform API do not require Context7.
