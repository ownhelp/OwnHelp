# Sprint 6: Docker Compose Deployment Action Plan

Prepared: November 9, 2026. Project root: `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390`.

## Goal and scope

**Finish when a new installation can start the application through Docker Compose, onboard a business, upload a document, and answer a widget question without manually starting Node, Python, or Ollama on the host.** Business records, documents, tickets, and imported model state must survive ordinary container recreation.

This report covers the Docker task only. Keep the current q4 model, prompt, retrieval settings, and response safeguards unchanged while resolving deployment problems. Model tuning, npm/Hugging Face publication, internet-facing hosting, multiple gateway replicas, and support for every GPU platform are separate tasks.

This is an implementation plan, not a completed deployment report. Repository files and official documentation were inspected; no images were built, containers started, models executed, or databases changed while preparing this document.

### Eight-hour working budget

| Step | Work | Estimate |
| --- | --- | ---: |
| 1 | Establish the baseline and deployment target | 30 minutes |
| 2 | Define configuration and the standard Compose stack | 45 minutes |
| 3 | Repair and verify runtime images | 90 minutes |
| 4 | Bring up persistent storage and MongoDB | 45 minutes |
| 5 | Initialize the existing model inside containerized Ollama | 60 minutes |
| 6 | Wire chat, gateway, dashboard, and readiness | 45 minutes |
| 7 | Verify the first complete business workflow | 45 minutes |
| 8 | Verify recreation, isolation, and failure behavior | 90 minutes |
| 9 | Record results and finish the operator instructions | 30 minutes |
| **Total** | | **480 minutes / 8 hours** |

These are estimates, assuming Docker works and the existing GGUF is available. Image downloads, embedding downloads, CPU inference, and GPU-driver problems can exceed them. Preserve testing time and report unfinished work rather than counting a successful image build as a completed deployment.

## Current repository starting point

Do not start from an empty design. The repository already contains most of the necessary pieces.

| Existing file | What is already there | What to adjust or verify |
| --- | --- | --- |
| [docker-compose.demo.yml](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/docker-compose.demo.yml) | Local Atlas, seed job, gateway, chat service, dashboard, optional Ollama, named volumes | Use as a reference for a standard-mode stack. It currently seeds mock tenants, defaults to host Ollama, and makes chat depend on gateway readiness. |
| [gateway/Dockerfile](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/Dockerfile) | Widget build stage, Node gateway, Python runtime, embeddings and chat dependencies | Verify dependency compatibility, CPU Torch installation, permissions, and the complete image build. Separate standard runtime content from optional demo fixtures. |
| [dashboard/Dockerfile](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/Dockerfile) | Next.js build and production server | Install build dependencies deterministically; verify production CSS and browser API URL. |
| [.dockerignore](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.dockerignore) | Excludes secrets, models, caches, research artifacts, and docs | Keep those exclusions. Provide GGUF through a mount/import process instead of copying it into the application image. |
| [.env.example](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.example) | Standard mode, database, Ollama, chat, and follow-up settings | Add a deployment-specific example with container addresses and explicitly passed variables. |
| [.env.demo.example](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.demo.example) | Existing local demo configuration | Reference only; do not reuse demo credentials or preset-training mode for the standard stack. |
| [scripts/setup_demo.sh](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/setup_demo.sh) | Checks, demo startup, seeding, and readiness polling | Reuse useful patterns in a separate standard setup runner. Do not turn the existing demo command into a destructive migration. |
| [gateway/src/config/mode.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/config/mode.js) and [gateway/src/db/mongo.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/db/mongo.js) | Standard/preset database selection and conditional seeding | Standard deployment must use the same standard database in gateway and Python, with no automatic mock-business seeding. |
| [gateway/src/routes/documents.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/documents.js) | Uploads and a spawned Python ingestion process | The gateway container still needs Python, embedding dependencies, scripts, and `PYTHON_EXECUTABLE`. Moving chat to another container does not remove that requirement. |
| [scripts/ingest_uploaded_document.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/ingest_uploaded_document.py) and [src/rag/ingestor.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/ingestor.py) | Uploaded-document ingestion | Verify these execute inside the gateway container against the deployment database. |
| [gateway/src/db/vectorIndex.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/db/vectorIndex.js) and [src/rag/vector_index.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/vector_index.py) | Automatic vector-index setup and readiness states | Confirm index creation and querying on the chosen database image, including a fresh empty deployment. |
| [scripts/run_chat_service.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/run_chat_service.py) and [src/chat/server.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/chat/server.py) | Internal HTTP chat service | Bind to `0.0.0.0` inside the container; keep the port unpublished and require the shared token. Its `/health` currently checks HTTP liveness, not the entire RAG chain. |
| [src/rag/retriever.py](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/rag/retriever.py) | Environment-driven embeddings, database, index, and retrieval | Ensure gateway ingestion and chat retrieval use matching embeddings and the same database/index. |
| [evaluation/hardneg_full01/Modelfile](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/evaluation/hardneg_full01/Modelfile) | Existing q4 template, stop tokens, context length, and temperature | Copy the runtime recipe to a deployment location and change only the GGUF path for the mount. Research files under `evaluation/` are excluded from image builds. |
| [src/inference/system_policy.json](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/src/inference/system_policy.json) | Shared application policy | Retain it in the runtime image. Gateway and Python both need the same version. |
| [dashboard/src/lib/api.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/src/lib/api.js) | Browser API base URL | `NEXT_PUBLIC_GATEWAY_URL` must be browser-reachable and supplied when building the dashboard. |
| [dashboard/postcss.config.mjs](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/dashboard/postcss.config.mjs) | Corrected Tailwind/PostCSS integration | Include it and its build dependencies in the dashboard image; inspect the actual container-served page. |
| [gateway/src/routes/widget.js](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/src/routes/widget.js) | Public `/widget.js` endpoint | Retain the existing Docker widget build stage and verify the bundle is served successfully. |
| [gateway/README.md](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/README.md) and [README.md](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/README.md) | Existing setup and architecture instructions | Add the standard-stack commands and replace outdated claims after verification. |

The existing [pyproject.toml](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/pyproject.toml) declares Python 3.14+, whereas the current gateway image installs Debian's Python through apt. Explicitly choose and test the container runtime/dependency versions. Do not silently assume a host `.venv` or its lockfile applies to a different interpreter.

## Deployment architecture and decisions

Use a Compose application containing separate processes:

```text
Admin browser -> dashboard :3000 -> browser calls gateway :4000
Storefront widget ---------------------------> gateway :4000
                                                  |
                                                  +-> Python ingestion subprocess in gateway
                                                  +-> chat-service :8100 -> Ollama :11434
                                                  |         |
                                                  +---------+-> MongoDB + Vector Search
```

The diagram's dashboard-to-gateway arrow represents the browser's API requests, not an existing Next.js server proxy.

**Recommended first target:** one Linux machine, standard mode, current q4 model, and the existing Atlas Local image as the local database candidate. MongoDB documents Atlas Local as a local-development deployment; verify suitability/support for the eventual client installation before calling it a production database solution. A customer-managed Atlas connection can be a separate documented option, but that is not a fully local database deployment. See [MongoDB's local Docker guide](https://www.mongodb.com/docs/atlas/cli/current/atlas-cli-deploy-docker/).

Keep existing demo support separate initially. Removing demo features across the application is not required to make standard deployment work. Standard images should avoid copying synthetic business documents unless a deliberately separate demo image/target requires them.

### Proposed files to create

These names are proposals; they do not exist merely because this plan names them:

- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/compose.yaml` — standard stack; service names used below: `mongodb`, `ollama`, `model-init`, `chat-service`, `gateway`, `dashboard`.
- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.compose.example` — distributable placeholders and documented defaults.
- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/.env.compose.local` — ignored installation-specific values.
- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/deployment/ollama/Modelfile` — runtime import recipe preserving the existing q4 template/settings.
- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/scripts/setup_stack.sh` — optional small CLI wrapper for repeatable initialization/startup checks.
- `/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/tests/test_compose_config.py` — offline contract checks if adding reusable configuration validation; keep reusable Python logic under `src/`.

The root `.gitignore` currently ignores `.env.*` except two named examples. Add an explicit exception for `.env.compose.example` while leaving `.env.compose.local` ignored. The root `docs/` folder is also ignored: this requested report is local unless you later choose to version it.

## Ordered implementation steps

### Step 1 — Establish the baseline and supported machine (30 minutes)

1. Use a dedicated Sprint 6 working branch. Leave existing running development services alone while testing a separate Compose project and host ports.
2. Record the operating system, CPU, RAM, GPU (if used), free disk space, Docker/Compose versions, current model tag, and GGUF checksum.
3. Keep the existing model and prompt fixed. The selected tag is `llama3.2:3b-qlora-hardneg-full01-q4`; verify the actual file exists before changing Docker configuration.
4. Decide whether the acceptance target requires NVIDIA acceleration. A CPU functional path and a GPU performance claim are different things; do not claim GPU support until tested.

Run from the project root:

```bash
cd /home/jucruz/MySchoolWork/year3/FallQuarter/PRO390
git status --short
docker version
docker compose version
docker info
sha256sum models/hardneg_full01/Llama-3.2-3B-Instruct.Q4_K_M.gguf
```

The model file is ignored, so a clean clone will not contain it. Record the documented download/manual-placement prerequisite; Hugging Face publication itself belongs to a later task.

**Complete when:** the target machine, database choice, model artifact/checksum, free-space requirement, and CPU/GPU scope are written down, and Docker can contact its daemon. These commands are prerequisites, not proof that the application is containerized.

**Resources:** [Docker installation](https://docs.docker.com/engine/install/), [Compose quickstart](https://docs.docker.com/compose/gettingstarted/), [Ollama Docker CPU/GPU guidance](https://docs.ollama.com/docker), [Compose GPU access](https://docs.docker.com/compose/how-tos/gpu-support/).

### Step 2 — Define the standard Compose stack and environment contract (45 minutes)

Create `compose.yaml` using the demo file as a reference. Use `APP_MODE=standard` and the standard database `rag_knowledge_base` in both gateway and chat service. Do not include `demo-seed` in the standard startup path. Use a distinct project name such as `capstone_sprint6` and temporary host ports `3002`/`4002` so the current development stack can keep running.

Create a deployment environment example and a private local copy. Explain which values are passed to which services:

| Setting | Receiver | Planned local value / rule |
| --- | --- | --- |
| `APP_MODE` | Gateway | `standard` |
| `MONGODB_URI` | Gateway and chat | Container-internal URI using service name `mongodb`; generate installation credentials |
| `MONGODB_DB_NAME` | Gateway and chat | `rag_knowledge_base` |
| `MONGODB_COLLECTION_NAME` / `MONGODB_VECTOR_INDEX_NAME` | Gateway and chat | `doc_vectors` / `vector_index` |
| `EMBEDDING_MODEL_NAME` | Gateway and chat | `BAAI/bge-small-en-v1.5` |
| `OLLAMA_HOST` | Chat, gateway health checks, model initializer | `http://ollama:11434` |
| `OLLAMA_MODEL` | Chat and gateway | Exact selected q4 tag |
| `CHAT_BACKEND_URL` | Gateway | `http://chat-service:8100` |
| `CHAT_BACKEND_TOKEN` | Gateway and chat | Same installation-specific secret |
| `CHAT_FOLLOW_UP_SECRET` | Gateway | Stable installation-specific secret so forms survive gateway recreation |
| `PYTHON_EXECUTABLE` | Gateway | Tested interpreter path, currently `/opt/venv/bin/python` in the existing image |
| `HF_HOME` | Gateway and chat | `/cache/huggingface`, backed by a named volume |
| `NEXT_PUBLIC_GATEWAY_URL` | Dashboard build | `http://localhost:4002` for a browser on the Docker host |
| `ALLOWED_ORIGINS` | Gateway | Include exact admin browser origin `http://localhost:3002` |
| Tenant `widget_config.allowed_origins` | Business configuration | Exact storefront origin, for example `http://localhost:8080` |
| `SESSION_COOKIE_NAME` | Gateway | Distinct test-stack cookie, for example `capstone_sprint6_session` |

Important distinctions:

- `localhost` inside a container refers to that container. Use service names for internal traffic. A browser cannot resolve `http://gateway:4000`; it needs the host-published address. See [Compose networking](https://docs.docker.com/compose/how-tos/networking/).
- Compose `--env-file` supplies interpolation values. Pass needed values through `environment:` or `env_file:`; it does not automatically inject every variable into every container. Do not pass teacher/judge API keys into runtime containers. See [Compose interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/).
- Next.js public variables are embedded in the browser bundle at build time. Changing a runtime variable alone does not retarget an already-built dashboard; rebuild it or deliberately implement a different configuration mechanism. See [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables).

Use required interpolation such as `${CHAT_BACKEND_TOKEN:?Set CHAT_BACKEND_TOKEN}` instead of silently accepting missing secrets. Generate secrets locally and do not put real values in examples. Compose file-based secrets are a possible later improvement; the application currently reads environment values, so `_FILE` support would require application changes. See [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/).

After creating the proposed files:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml config --quiet
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml config --services
```

Use `config --quiet` for shareable checks: rendered configuration can contain secret values.

**Complete when:** configuration validation succeeds, all intended services appear, standard-mode databases match, only intended browser ports are published, and missing required values fail with a clear message.

**Resources:** [Compose specification](https://docs.docker.com/reference/compose-file/), [services reference](https://docs.docker.com/reference/compose-file/services/), [YAML specification](https://yaml.org/spec/1.2.2/), [Compose configuration validation](https://docs.docker.com/reference/cli/docker/compose/config/). Use spaces consistently; quote port mappings and ambiguous scalar values. Repository JSON examples should retain four-space indentation.

### Step 3 — Make the application images reproducible (90 minutes)

Adjust the existing Dockerfiles before introducing extra service refactors.

**Gateway/chat image:** retain Node plus Python for now. The gateway starts a Python subprocess for uploaded-document ingestion, so a Node-only gateway image would break uploads. Keep `src/`, required `scripts/`, the canonical policy JSON, and the Docker-built widget bundle in their expected `/app` paths. Remove synthetic-document copies from the standard image or move them behind a separate demo build target; preserve the existing demo workflow deliberately.

The current Torch install uses a CPU wheel source as an extra index. Verify the selected Torch build actually is CPU-only for embeddings instead of assuming the flag guarantees it. Pin a tested runtime dependency set and explicitly reconcile the container interpreter with the project's Python requirement. The deployable runtime should not install training notebooks, notebook tooling, or teacher integrations merely to run chat.

**Dashboard image:** ensure dev/build dependencies such as Tailwind PostCSS are available before `next build`, despite `NODE_ENV=production`. Prefer one deterministic `npm ci --include=dev` build install over the current `npm ci` followed by a second `npm install`. Keep the lockfile authoritative. A builder/runtime split is useful if time allows; functional reproducibility comes first.

Keep `.env`, caches, downloaded weights, and private documents out of build context/image layers. If an authenticated build download becomes necessary, use a build-secret mechanism rather than a token in `ARG`/`ENV`. See [Docker build secrets](https://docs.docker.com/build/building/secrets/).

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml build gateway dashboard
```

Use the built gateway image for `chat-service` as well, matching the existing shared-image approach; ensure it is built before trying to run chat. These proposed service names must match Step 2.

Useful container import smoke check after the build, without starting application dependencies:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml run --rm --no-deps --workdir /app gateway \
    /opt/venv/bin/python -c 'import torch, sentence_transformers, pymongo, ollama, pydantic; from src.chat.server import make_handler; import src.documents.parser; print("runtime imports OK")'
```

Run the smoke check with `--workdir /app` (as shown in the command), since the gateway's normal working directory is `/app/gateway`.

**Complete when:** both images build from checked-in files, runtime imports succeed, widget assets and policy JSON exist at expected paths, no host `.venv`/`node_modules` is needed, and the container-served dashboard has correct production styling.

**Resources:** [Docker build practices](https://docs.docker.com/build/building/best-practices/), [multi-stage builds](https://docs.docker.com/build/building/multi-stage/), [PyTorch installation selector](https://pytorch.org/get-started/locally/).

### Step 4 — Bring up persistent MongoDB and embedding storage (45 minutes)

Reuse the Atlas Local image pattern from the demo as the local Vector Search candidate. Do not replace it with a plain MongoDB image and assume `$vectorSearch` will behave the same way. Confirm the image's supported deployment purpose and select a tested tag/digest.

Create named volumes for database data, Atlas search data where required by the image, Ollama state, and Hugging Face cache. Both gateway ingestion and chat retrieval need access to the embedding cache; first startup may download the public embedding model. Plan initialization so multiple services do not race unnecessary downloads. Do not claim offline-first installation unless all required artifacts have actually been supplied and verified.

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml up -d mongodb ollama
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml ps
```

Use the existing automatic index setup in `gateway/src/db/vectorIndex.js` when the gateway starts in Step 6. Verify an empty standard database can obtain the `vector_index` without depending on the demo seed job. The index must use 384-dimensional embeddings and tenant filtering, matching ingestion and retrieval.

**Complete when:** the database container is healthy with its named volumes, the standard database is isolated from existing Atlas/development data, and no mock business is inserted. Index creation/query readiness is confirmed during Steps 6–7, not inferred from container startup.

**Resources:** [MongoDB Atlas Local Docker](https://www.mongodb.com/docs/atlas/cli/current/atlas-cli-deploy-docker/), [Docker named volumes](https://docs.docker.com/engine/storage/volumes/).

### Step 5 — Import the existing q4 model into containerized Ollama (60 minutes)

The current demo optionally starts Ollama but normally points at the host. Make containerized Ollama the standard stack's inference endpoint.

1. Mount the existing ignored `models/hardneg_full01/` directory read-only at `/model-import/hardneg_full01` for the importer.
2. Create `deployment/ollama/Modelfile` from the existing q4 recipe. Preserve its template, stop tokens, `num_ctx=4096`, and temperature. Change `FROM` to the mounted file path, for example `./hardneg_full01/Llama-3.2-3B-Instruct.Q4_K_M.gguf` when the recipe is mounted at `/model-import/Modelfile`.
3. Mount that recipe at `/model-import/Modelfile`. Keep Ollama's imported blobs/manifests in a named volume at `/root/.ollama`.
4. Initially verify import manually. Then make `model-init` a one-shot service that waits for Ollama, imports only if the expected artifact is not already installed, and exits nonzero when input is missing or import fails. Record/check the source checksum; tag existence alone does not prove it contains the right model.
5. If the initializer uses the Ollama image, explicitly set its entrypoint/command appropriately; that image normally starts through the `ollama` entrypoint. The importing CLI needs access to the mounted files and `OLLAMA_HOST=http://ollama:11434`.

For an initial manual import, mount the recipe/GGUF in the `ollama` service too, then run:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml exec -T ollama \
    ollama create llama3.2:3b-qlora-hardneg-full01-q4 -f /model-import/Modelfile

docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml exec -T ollama ollama list

docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml exec -T ollama \
    ollama show llama3.2:3b-qlora-hardneg-full01-q4 --modelfile
```

Readiness checks must test a command/API that the chosen Ollama image actually contains. Do not assume `curl` is installed. Use a tested CLI check such as `ollama list` or supply a deliberate probe mechanism.

If NVIDIA support is part of the target, configure GPU access for Ollama and verify actual usage during a chat. Embedding Torch can remain CPU-based. Document CPU fallback and its measured latency separately.

**Complete when:** the correct tag exists in containerized Ollama, a real request through the stack can use it, a missing GGUF produces a useful setup error, and routine recreation does not require importing again.

**Resources:** [Ollama Docker](https://docs.ollama.com/docker), [GGUF import](https://docs.ollama.com/import), [Modelfile reference](https://docs.ollama.com/modelfile), [Compose GPU configuration](https://docs.docker.com/compose/how-tos/gpu-support/).

### Step 6 — Wire service startup and distinguish liveness from readiness (45 minutes)

Use an acyclic startup graph. The current demo starts chat after gateway readiness. Do not also make gateway health require healthy chat without changing that dependency, or startup can deadlock.

A practical standard-stack dependency order is:

```text
mongodb healthy -------------------------+-> gateway
                                        +-> chat-service
ollama healthy -> model-init successful ----> chat-service
chat-service healthy ----------------------> gateway, if its probe is independent
 gateway serving --------------------------> dashboard
```

If vector-index setup remains owned by the gateway, do not make chat health depend on an index that cannot be created until the gateway starts. Either keep that health probe as liveness and add a separate final readiness check, or use a separate idempotent database initialization service.

Run the internal service with the existing runner:

```text
/opt/venv/bin/python scripts/run_chat_service.py --host 0.0.0.0 --port 8100
```

Do not publish port 8100, Ollama's API, or the database merely for browser access. Publish dashboard/gateway ports on loopback for this local acceptance target. Runtime secrets must be provided to their intended services; the browser receives no database or internal-service secrets.

After configuring health checks and initialization:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml up -d --wait --wait-timeout 300
curl -fsS http://localhost:4002/api/health
curl -fsS -o /dev/null http://localhost:3002/login
curl -fsS -o /dev/null http://localhost:4002/widget.js
```

A successful `up --wait` still needs application checks. Inspect `/api/health` for `app_mode=standard`, `database_ready=true`, `vector_index_ready=true`, `ollama_reachable=true`, `ollama_ready=true`, and the intended `model_requested`. Its current `status=ok` alone is insufficient. The existing chat `/health` only demonstrates that its HTTP server responds; verify the gateway-to-chat token and a real query separately.

**Complete when:** startup succeeds without circular waits, required flags are ready, the exact model is installed, and dashboard/widget URLs respond. Do not hide a missing model or failed initialization behind an always-successful health check.

**Resources:** [Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/), [service health/dependencies](https://docs.docker.com/reference/compose-file/services/), [Compose up and wait options](https://docs.docker.com/reference/cli/docker/compose/up/).

### Step 7 — Verify one complete business workflow (45 minutes)

Use the actual dashboard served by its production container. Do not substitute a Vite preview or a development server for this check.

1. Open `http://localhost:3002/signup` and create a fictional fresh business outside the preset tenant IDs. Confirm standard mode has no one-click preset login requirement.
2. Add public contact details and permit the exact storefront origin, for example `http://localhost:8080`.
3. Upload a small fictional Markdown document through the dashboard. Confirm the gateway's Python ingestion subprocess succeeds, the vector index becomes queryable, and the document viewer works.
4. Serve a separate temporary storefront page on port 8080, using the script below with the newly created tenant ID. Use a disposable directory rather than serving the repository root, which may contain private files.
5. Ask a clearly supported question, an unsupported question, and a request requiring human intervention. Verify grounded answering and the escalation/contact workflow.
6. Submit fictional name/email data, verify the ticket in the dashboard, and start a New chat.

```html
<script
    src="http://localhost:4002/widget.js"
    data-api-url="http://localhost:4002"
    data-tenant-id="REPLACE_WITH_CREATED_TENANT_ID"
    defer
></script>
```

For the disposable host page, replace the directory with the one you created:

```bash
python3 -m http.server 8080 --bind 127.0.0.1 --directory /tmp/capstone-sprint6-storefront
```

The browser page is `http://localhost:8080`; configure that exact origin. `localhost` and `127.0.0.1` are different origins even if they reach the same machine. Do not loosen the allowlist to work around a mismatch.

**Complete when:** one browser journey covers signup, persisted business configuration, ingestion, retrieval, local generation, contact capture, ticket review, and New chat. Check the actual admin phone control and production styling too. This is a deployment acceptance test, not evidence of improved model accuracy.

**Resources:** [existing widget integration guide](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/README.md), [existing API contract](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/widget/API_CONTRACT.md), [existing gateway instructions](/home/jucruz/MySchoolWork/year3/FallQuarter/PRO390/gateway/README.md).

### Step 8 — Verify recreation, isolation, and service failures (90 minutes)

Record a test tenant, document, ticket, and saved contact before testing persistence. On the isolated Compose project only:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml down
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml up -d --wait --wait-timeout 300
```

Ordinary `down` keeps named volumes; `down --volumes` removes them. Do not use volume deletion or global Docker prune commands as a normal restart procedure. See [Compose down](https://docs.docker.com/reference/cli/docker/compose/down/).

Check the following:

| Test | Required result |
| --- | --- |
| Container recreation | Business, document content/vectors, ticket, contact, and imported model survive. |
| Existing follow-up form after gateway recreation | Still usable within expiry when the stable `CHAT_FOLLOW_UP_SECRET` is unchanged and its ticket exists. |
| Conversation memory | Document current behavior: gateway history/rate limits are in memory and reset on restart; persistent admin tickets are separate. Durable chat history is not silently promised. |
| Stop `chat-service` | Widget reports unavailability and recovers after restart, without showing a false successful reply. |
| Stop `ollama` | Gateway/model readiness reflects the outage; widget has a bounded, understandable failure and recovers. |
| Database outage | No false contact-save success, no fabricated grounded answer, and a bounded error path. |
| Disallowed storefront origin | Browser chat is rejected. |
| Two fresh tenants | Tenant A cannot retrieve Tenant B's documents or inspect its admin records/tickets. |
| First run without a GGUF | Clear setup failure; no unnoticed fallback to `llama3.2:3b`. |
| First run without host caches | Documented downloads happen or a clear offline prerequisite is reported; no hidden dependence on the developer's filesystem. |

Use Compose stop/start against one service at a time. Example:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml stop chat-service
# Send a widget question and record the observed error.
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml start chat-service
# Verify recovery and readiness again.
```

Do not point this test at the development Atlas database. A genuinely clean-install check needs a separate machine/VM or a separate Compose project with fresh, isolated volumes and no inherited model/embedding caches; warmed containers are not a clean-install test. For a second project, also change published ports and cookie name and avoid fixed `container_name`/volume names that defeat project isolation.

If upload source files are only temporary, verify the document viewer/re-index behavior after staging files disappear. Retaining vectors is not automatically proof that original-document recovery works. Decide and document which data must be backed up and which can be rebuilt.

**Complete when:** all required cases have recorded pass/fail evidence, critical failures are fixed, data survives normal recreation, and the clean-install workflow succeeds or its unresolved blocker is explicitly recorded.

**Resources:** [volume lifecycle and backup](https://docs.docker.com/engine/storage/volumes/), [Compose networking](https://docs.docker.com/compose/how-tos/networking/), [Compose lifecycle reference](https://docs.docker.com/reference/compose-file/services/).

### Step 9 — Record results and provide the normal operating commands (30 minutes)

Update the root README and gateway README with the exact tested setup. Include prerequisites, model placement/checksum, private environment setup, first-run initialization, startup, shutdown, logs, restart, CPU/GPU behavior, backup locations, and known limitations.

The normal operator command, after artifacts/configuration exist and initialization is automated, should be:

```bash
docker compose --env-file .env.compose.local -f compose.yaml up -d --build --wait
```

Use the installation's normal Compose project name consistently after acceptance testing; the earlier `capstone_sprint6` name is an explicit isolated verification project.

Diagnostic commands for the verification project:

```bash
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml ps
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml logs --tail=100 gateway chat-service dashboard
docker compose --env-file .env.compose.local -p capstone_sprint6 -f compose.yaml exec -T ollama ollama list
```

Review logs locally before sharing them. Do not include credentials, private uploads, or customer conversations in evidence committed to Git.

Record exact image tags/digests, runtime versions, model checksum/tag, selected configuration, build outcome, startup time, first-response behavior, and the acceptance-test results. Update any previous README statement that the full image build is unverified only after the full build and workflow really pass.

**Complete when:** another person can follow the instructions using Docker and the documented artifacts, without access to the developer's host Python/Node/Ollama processes. Review the resulting diff and propose commit groups before committing, consistent with the existing project workflow.

**Resources:** [Compose quickstart](https://docs.docker.com/compose/gettingstarted/), [build reproducibility and image pinning](https://docs.docker.com/build/building/best-practices/), [Docker storage documentation](https://docs.docker.com/engine/storage/volumes/).

## Verification and completion checklist

Mark these only after the Docker work is actually executed:

- [ ] Standard Compose configuration validates with required values present.
- [ ] Required application images build from checked-in inputs.
- [ ] Runtime Python/Node dependencies work inside containers.
- [ ] Gateway ingestion and chat retrieval use the same database, embedding model, and vector index.
- [ ] Existing q4 model is imported and selected inside containerized Ollama.
- [ ] Model/embedding first-run requirements and CPU/GPU support are documented.
- [ ] No host inference process or developer cache is an undocumented requirement.
- [ ] No mock tenant is seeded in standard mode.
- [ ] Dashboard production pages, phone selector, and CSS render correctly.
- [ ] Container-built `/widget.js` works on a separate allowed storefront.
- [ ] Fresh-business upload, answer, escalation, contact capture, and ticket review work.
- [ ] Database/model persistence survives normal container recreation.
- [ ] Outages, recovery, tenant isolation, and origin restrictions behave as expected.
- [ ] A clean-install check succeeds with isolated data and artifacts.
- [ ] Exact commands, evidence, hardware requirements, and limitations are recorded.

**Stop condition:** the checklist passes for the declared single-machine target. Additional image-size optimization, automatic upgrades, public internet deployment, multi-replica state, and other GPU platforms can be scheduled separately.

## Preparation verification

At report preparation time: inspected the existing Dockerfiles/Compose configuration, environment examples, relevant runtime paths and interfaces; checked the official resources linked above. No Docker execution, application acceptance tests, model calls, paid APIs, or deployment edits were performed for this report. Existing operational limitations described here are findings from source inspection, not newly reproduced runtime failures.
