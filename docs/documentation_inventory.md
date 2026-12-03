# PRO390 Documentation Inventory (Sprint Task: Docs and Comments Rewrite)

Prepared 2026-11-17. This file lists every README and similar documentation file in the active project at
`/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390`, what each one should contain, and a link that opens it in your IDE.

**About the links.** They use the `vscode://file/<absolute path>` scheme, which opens the file in VS Code when you click it.
If you use Cursor, replace `vscode://` with `cursor://`. For JetBrains IDEs there is no universal link scheme, so use the path text.

**Scope notes.**
- The root `docs/` folder (14 entries) was deliberately **not** read or inventoried, following `AGENTS.md`. Tell me if you want it added.
- `PRO390-archive/` is out of scope for the rewrite. Its own `README.md` is already accurate.
- The folder `PRO390-archive/docs/` did not exist, so this file created it. Move the file if you meant another location.

Status key: **Rewrite** = exists but should be redone, **Create** = missing, **Review** = probably fine, check accuracy.

---

## 1. README and guide files

### 1.1 Root README: **Rewrite**
[Open README.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/README.md)

Currently 250 lines, organized around sprint history ("Standard Docker stack (Sprint 6)"). It should become the front door for a new reader:
- One-paragraph pitch: self-hosted, multi-tenant customer support AI with a fine-tuned local Llama-3.2-3B, no cloud token cost, no data leaving the business.
- Architecture diagram: widget -> gateway (`POST /api/chat`) -> chat service -> Ollama, with MongoDB `$vectorSearch` pre-filtered by `tenant_id`.
- Component map linking to the gateway, dashboard, widget, `src/` and `deployment/` docs.
- Quick start: `python scripts/setup_stack.py`, then `docker compose up`, using the `.env.compose.example` values and the model import step (`scripts/import_model.sh`, SHA-256 check).
- Prerequisites (Docker, NVIDIA toolkit for GPU Ollama, external GGUF directory).
- Databases: `capstone_dev` vs `rag_knowledge_base` and how `MONGODB_DB_NAME` selects them.
- Document ingestion, running tests, and the demo-tenant example.
- A short research section pointing to the archive.
- Drop sprint numbering and keep operational notes timeless. Move the NVIDIA setup into its own section or file.

### 1.2 Gateway README: **Rewrite**
[Open gateway/README.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/README.md)

215 lines with numbered sections (1, 1B, 2, 3, 3B...) that read as an append-only changelog. It should cover:
- Role of the Express gateway: auth, tenants, documents, tickets, widget and chat proxying. Link to `gateway/src/server.js`.
- Server modes (`standard` vs `preset_training`) and database isolation.
- Configuration table of every env var: `PORT`, `CHAT_BACKEND_URL`, `CHAT_BACKEND_TOKEN`, `CHAT_FOLLOW_UP_SECRET`, `WIDGET_DEFAULT_ALLOWED_ORIGINS`, session cookie, upload staging.
- Route table (`routes/auth|chat|documents|tenants|tickets|widget.js`) with auth requirements and rate limits.
- Per-tenant allowed origins and CORS behavior.
- Human escalation and the async follow-up contract.
- How to run it and its tests (`gateway/tests`).
- Security notes: tenant isolation, rate limiting, no secrets sent to the browser.

### 1.3 Dashboard README: **Rewrite**
[Open dashboard/README.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/README.md)

173 lines. It should describe the Next.js admin dashboard:
- Features: document upload and management, chunk and embedding explorer, runtime config sliders (tone, system prompt, similarity threshold), tickets, profile and allowed origins.
- Page and component map (`src/app/*`, `src/components/*`, `src/context/*`, `src/lib/*`).
- How it talks to the gateway only (`src/lib/api.js`) and never to MongoDB.
- Env config (gateway URL), dev server, production build, test command.
- Auth and tenant isolation model. Fix any "Optional Docker Sandbox" text that duplicates the root README.

### 1.4 Widget README: **Rewrite**
[Open widget/README.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/README.md)

100 lines, written for npm (`selfhost-support-widget`). It should cover:
- Install via script tag and via the React component, with copy-paste snippets and every option (`data-*` attributes or props).
- The gateway requirement: tenant allowed origins.
- Theming and customization, session persistence, email follow-up and "start again".
- Local development (`vite`, mock server), tests, and the publish checklist (the latest commit is "npm publish prep").
- A link to `API_CONTRACT.md`, plus the license.

### 1.5 Widget API contract: **Review**
[Open widget/API_CONTRACT.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/API_CONTRACT.md)

193 lines. It is the formal spec for `POST /api/chat`:
- Request body, streaming SSE events, non-streaming fallback, error codes before streaming starts.
- What visitors never receive (no chunk text, no internal scores) and the human-escalation payload.
- Follow-up and contact submission metadata.
- Check it against `gateway/src/routes/chat.js` and `widget/src/lib/sse.js`, and remove "Notes for whoever wires up the real gateway", which is stale now that the gateway exists.

### 1.6 Client-training demo README: **Review**
[Open examples/client-training/README.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/examples/client-training/README.md)

85 lines. The optional self-contained Docker sandbox with synthetic tenants:
- What runs, how to start it (host Ollama vs bundled Ollama), configuration, and dependencies on the rest of the repo.
- How to verify without databases or models.
- Make it the single home for this topic, and shrink the duplicated sections in the root, gateway and dashboard READMEs to links.

---

## 2. Documentation that does not exist yet (**Create**)

| Proposed file | Link (created later) | What it should contain |
|---|---|---|
| `src/README.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/README.md) | Package map: `rag/` (ingest, retrieve, vector index), `chat/` (orchestrator, server, answer stream), `inference/` (Ollama client, grammar and policy, schema), `documents/` (parser, integration), `deployment/` (config), `demo_setup/` (seeder). Data flow for one chat turn, and where tenant filtering is enforced. |
| `scripts/README.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/README.md) | One entry per runner: `setup_stack.py`, `import_model.sh`, `run_chat_service.py`, `ingest_rag_docs.py`, `ingest_uploaded_document.py`. Each needs purpose, arguments, required env vars, and an example command. |
| `deployment/README.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/deployment/README.md) | The Ollama `Modelfile`, the hashed CPU dependency lock, `compose.yaml` and `compose.atlas.yaml` (what each does, which to choose), `.env.compose.example` variables, GGUF import and checksum verification, and the GPU prerequisites moved out of the root README. |
| `data/README.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/data/README.md) | The five mock tenants and their document folders, the shared document schema, and how to add a new business with no tenant-specific code. Notes on the frozen benchmark file (do not modify). |
| `tests/README.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/tests/README.md) | How to run the Python tests (`pytest`), the gateway tests (`node --test`), the dashboard and widget tests, and which need a database or model. |
| `CONTRIBUTING.md` | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/CONTRIBUTING.md) | Environment setup, "logic in `src/`, runners in `scripts/`" rule, 4-space JSON, no credentials, and how to run all checks. |
| `SECURITY.md` / `docs` on privacy | [path](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/SECURITY.md) | Tenant isolation, secrets handling, what the widget can and cannot see, and the threat model. Useful for the capstone review. |

(Stretch candidates: `CHANGELOG.md`, a short troubleshooting guide for Docker/GPU/Atlas index problems, an architecture diagram image.)

---

## 3. Other documentation-like files

### 3.1 Licenses: **Review**
- [LICENSE](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/LICENSE) (root)
- [widget/LICENSE](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/LICENSE) (npm package)

Confirm the year and holder match, and that the two licenses agree.

### 3.2 Environment templates (documentation by comment): **Rewrite**
- [.env.example](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.example): still leads with the Gemini teacher key. Group by component (database, gateway, chat service, optional research keys), mark each variable required or optional, and say what a safe value looks like.
- [.env.compose.example](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.compose.example): comment each variable, including the ones that `setup_stack.py` generates.
- [examples/client-training/.env.example](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/examples/client-training/.env.example): same treatment.

### 3.3 Compose files and Modelfile (explanatory comments): **Rewrite comments**
- [compose.yaml](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/compose.yaml): comment each service (mongo, ollama, chat, gateway, dashboard), its ports, volumes and health checks.
- [compose.atlas.yaml](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/compose.atlas.yaml): currently untracked. Say how it differs (Atlas instead of local Mongo) and when to use it.
- [examples/client-training/compose.yaml](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/examples/client-training/compose.yaml)
- [deployment/ollama/Modelfile](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/deployment/ollama/Modelfile): explain the template, stop tokens and parameters.
- [pyproject.toml](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/pyproject.toml): check the project description and the extras.

### 3.4 `AGENTS.md`: **Review**
[Open AGENTS.md](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/AGENTS.md)

Agent and architecture context, not user documentation. Keep it current with the final layout, but it should not be the public README.

### 3.5 Sample business documents: **Leave as is**
20 Markdown policy documents are the RAG corpus, not project documentation:
`data/cinder_and_salt/`, `data/harbor_view/`, `data/iron_and_oak/`, `data/kettle_and_loom/`, `data/northstar_auto/` (4 each).
Do not reword them. They are training and evaluation data.

---

## 4. Code comments and docstrings

Goal: every module has a header docstring or comment (purpose, inputs, outputs, who calls it). Every public function or class has a short docstring. Comments explain *why*, not *what*.

### 4.1 Python: `src/`
[Open src/](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src)

| File | Describe |
|---|---|
| [src/rag/retriever.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/retriever.py) | `$vectorSearch` pre-filter by tenant, thresholds, reranking, and why `numCandidates` is set as it is. |
| [src/rag/ingestor.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/ingestor.py) | Chunking strategy, embedding model, document schema written to `doc_vectors`. |
| [src/rag/vector_index.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/vector_index.py) | Index definition (384-dim cosine, filter fields) and readiness checks. |
| [src/rag/db_config.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/db_config.py) | How the DB name and URI resolve from the environment. |
| [src/rag/table_parser.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/table_parser.py) | Why tables get special handling, and the output format. |
| [src/chat/orchestrator.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/chat/orchestrator.py) | Prompt assembly, retrieval, generation and escalation flow for one turn. |
| [src/chat/server.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/chat/server.py) | The internal chat HTTP service, auth token, endpoints. |
| [src/chat/answer_stream.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/chat/answer_stream.py) | How streamed tokens become SSE events and what is stripped before the visitor sees it. |
| [src/inference/client.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/client.py), [policy.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/policy.py), [schema.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/schema.py), [serving_metadata.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/serving_metadata.py), [system_policy.json](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/system_policy.json) | Ollama calls, the structured-output grammar, the policy text, and serving metadata. |
| [src/documents/parser.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/documents/parser.py), [integration.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/documents/integration.py) | Supported formats, the parse-to-chunk handoff, and how the gateway invokes it. |
| [src/deployment/config.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/deployment/config.py) | Compose and env validation used by `setup_stack.py`. |
| [src/demo_setup/seeder.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/demo_setup/seeder.py) | What gets seeded and where. |

The `__init__.py` files should have a one-line package docstring.

### 4.2 Python runners: `scripts/` and `examples/client-training/scripts/`
- [scripts/setup_stack.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/setup_stack.py)
- [scripts/import_model.sh](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/import_model.sh)
- [scripts/run_chat_service.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/run_chat_service.py)
- [scripts/ingest_rag_docs.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/ingest_rag_docs.py)
- [scripts/ingest_uploaded_document.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/ingest_uploaded_document.py)
- [examples/client-training/scripts/seed.py](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/examples/client-training/scripts/seed.py)
- [examples/client-training/scripts/setup.sh](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/examples/client-training/scripts/setup.sh)

Each needs a header comment with usage, arguments, env vars and side effects, plus a `--help` text that matches.

### 4.3 Gateway (JavaScript): `gateway/src/`
[Open gateway/src/](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src)

- [server.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/server.js): startup order and middleware stack.
- `config/`: [env.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/config/env.js), [mode.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/config/mode.js), [presets.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/config/presets.js).
- `db/`: [mongo.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/db/mongo.js), [vectorIndex.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/db/vectorIndex.js).
- `middleware/`: [auth.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/middleware/auth.js), [rateLimit.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/middleware/rateLimit.js). These are security-relevant, so explain the reasoning.
- `routes/`: [auth.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/auth.js), [chat.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/chat.js), [documents.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/documents.js), [tenants.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/tenants.js), [tickets.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/tickets.js), [widget.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/widget.js). Comment each route with its method, path, auth and response.
- `chat/`: [backend.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/backend.js), [config.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/config.js), [escalation.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/escalation.js), [followUp.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/followUp.js), [origins.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/origins.js), [sessionHistory.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/chat/sessionHistory.js).

Heads-up: you run the gateway under `node --watch`, so comment-only edits reload it. Harmless, but expect a restart.

### 4.4 Widget: `widget/src/`
[ChatWidget.jsx](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/components/ChatWidget.jsx), [embed.jsx](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/embed.jsx), [index.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/index.js), [styles.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/styles.js), and `lib/`: [chatClient.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/lib/chatClient.js), [followUp.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/lib/followUp.js), [messages.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/lib/messages.js), [session.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/lib/session.js), [sse.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/src/lib/sse.js).
Since this is published to npm, add JSDoc to the exported API and keep `widget/types/` in sync.

### 4.5 Dashboard: `dashboard/src/`
- Pages: [layout.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/layout.js), [page.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/page.js), [login](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/login/page.jsx), [signup](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/signup/page.jsx), [profile](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/profile/page.jsx), [tickets](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/app/tickets/page.jsx).
- Context: [AuthContext.jsx](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/context/AuthContext.jsx), [TenantContext.jsx](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/context/TenantContext.jsx).
- Lib: [api.js](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/api.js), [contactValidation.mjs](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/contactValidation.mjs), [health.mjs](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/health.mjs), [origins.mjs](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/origins.mjs), [profile.mjs](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/profile.mjs).
- Components (one-line description of props and purpose each): [src/components/](vscode://file/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/components) (AppShell, BusinessPhoneInput, ChunkExplorer, ConfigSlider, DocumentTable, DocumentViewerModal, FileDropzone, MetricCard, Sidebar, TicketDetailModal, TicketTable).

### 4.6 Tests (brief): `tests/`, `gateway/tests/`, `dashboard/tests/`, `widget/tests/`
Each test file needs a header sentence saying what behavior it protects. Keep this light.

---

## 5. Suggested order of work

1. Root `README.md`, since everything else links from it.
2. `deployment/README.md`, `.env*.example` and the compose comments, because they decide whether a new user can start the stack.
3. Gateway, dashboard and widget READMEs plus `API_CONTRACT.md` accuracy pass.
4. `src/README.md` and `scripts/README.md`, then Python docstrings (`rag/` and `chat/` first).
5. Gateway, widget and dashboard code comments.
6. Stretch: `CONTRIBUTING.md`, `SECURITY.md`, `data/README.md`, `tests/README.md`, `CHANGELOG.md`, troubleshooting guide, architecture diagram.

## 6. Verification checklist after the rewrite

- Every command in every README was run (or marked untested) and every relative link resolves.
- Env var names in the docs match `.env.example`, `.env.compose.example` and the code.
- Ports, route paths and response fields in `API_CONTRACT.md` match the gateway and widget code.
- No credentials, tokens or personal email addresses appear in any doc.
- Python tests and gateway/dashboard/widget tests still pass after comment edits.
