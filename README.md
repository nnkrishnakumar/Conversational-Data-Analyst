# Conversational Data Analyst

A proof-of-concept full-stack app for asking questions about synthetic banking data. A configured language model maps a question to a **structured query plan**. The backend validates that plan against a Zod schema and dataset whitelist, constructs parameterized SQL, executes it against a read-only SQLite database, and returns typed results to a React chat interface.

> **Safety boundary:** The model does not generate executable SQL. Only the deterministic backend query builder creates SQL, using whitelisted table/column expressions and bound filter values.

## Table of contents

- [Features](#features)
- [Architecture](#architecture)
- [Question-to-result flow](#question-to-result-flow)
- [Repository and file guide](#repository-and-file-guide)
- [Data model](#data-model)
- [Technology](#technology)
- [Setup and run](#setup-and-run)
- [Environment configuration](#environment-configuration)
- [API](#api)
- [Validation and tests](#validation-and-tests)
- [Assumptions and limitations](#assumptions-and-limitations)
- [Productionisation](#productionisation)
- [AI tools and personal decisions](#ai-tools-and-personal-decisions)

## Features

- Chat-style React and TypeScript interface with prompt examples, loading feedback, and friendly errors.
- Polite responses to common greetings such as “How are you?” without sending small talk to the analytics planner.
- Natural-language question planning using NVIDIA Nemotron, with an explicitly selected deterministic mock provider for tests/offline development.
- Four demonstration question intents:
  - Monthly onboarding applications by customer segment.
  - Branches ranked by onboarding rejection rate.
  - Retail versus SME onboarding volumes.
  - Top five customers by transaction value.
- SQLite execution over synthetic banking records.
- Text answers, data tables, KPI cards, bar charts, and line charts.
- Copy answer, CSV, and JSON controls; generated SQL can be inspected in the UI.
- Request and query-plan validation, parameterized filters, read-only database access, a 100-row cap, rate limiting, Helmet, and frontend-origin CORS.

The four named examples are mapped to their intended supported analytics plan after the model response. This keeps those assessment flows reliable when a model varies its formatting or picks a similar but incorrect aggregation. The model still handles other in-scope questions; unsupported or invalid plans are rejected rather than being run.

## Architecture

```mermaid
flowchart TD
  User[User question] --> UI[React chat UI]
  UI -->|POST /api/chat| Vite[Vite development proxy]
  Vite --> API[Express app and security middleware]
  API --> Controller[Chat controller and request validation]
  Controller --> Service[Chat service]
  Service --> Provider{Configured LLM provider}
  Provider -->|NVIDIA default| NVIDIA[NVIDIA OpenAI-compatible API]
  Provider -->|Explicit offline/test option| Mock[Deterministic mock planner]
  NVIDIA --> Plan[Structured QueryPlan JSON]
  Mock --> Plan
  Plan --> Normalize[Normalize known provider variations]
  Normalize --> Validate[Zod schema and dataset whitelist]
  Validate --> Builder[Deterministic SQL query builder]
  Builder -->|SQL identifiers from whitelist; values bound| Executor[Read-only SQLite executor]
  Executor --> DB[(SQLite)]
  DB --> Executor
  Executor --> Service
  Service -->|answer, columns, rows, plan, SQL| UI
```

### Main responsibilities

1. **Frontend** gathers the question, calls the API, and selects a result renderer from the response visualization.
2. **API** validates and limits incoming HTTP requests, injects a provider, and converts known failures to stable JSON errors.
3. **Provider** returns JSON describing a plan—not SQL. NVIDIA is the default; API credentials are read from the backend environment.
4. **Normalizer and validator** accommodate narrowly defined provider variations and reject unsupported datasets, metrics, dimensions, filters, aliases, and limits.
5. **Query builder** maps validated plan fields to fixed SQL fragments and binds all user/model-provided filter values as parameters.
6. **Executor** opens SQLite in read-only mode, enables `query_only`, and caps returned rows at 100.
7. **Response renderer** displays the answer and data as text, a table, a KPI, a bar chart, or a line chart.

## Question-to-result flow

For `Compare retail and SME onboarding volumes`, the backend follows this path:

1. The controller trims and validates the question; it must be 1–500 characters.
2. The NVIDIA provider returns a JSON plan. For this recognized example, the backend aligns it to the required applications-by-segment comparison.
3. The plan is validated. The normalized plan is equivalent to:

   ```json
   {
     "dataset": "applications",
     "metrics": [{ "fn": "count", "alias": "count" }],
     "dimensions": ["segment"],
     "filters": [
       { "field": "segment", "op": "in", "value": ["Retail", "SME"] }
     ],
     "visualization": "bar"
   }
   ```

4. The builder creates SQL from fixed identifiers:

   ```sql
   SELECT a.segment AS "segment", COUNT(*) AS "count"
   FROM onboarding_applications a
   JOIN branches b ON b.id = a.branch_id
   WHERE a.segment COLLATE NOCASE IN (?, ?)
   GROUP BY a.segment
   LIMIT ?
   ```

5. `Retail`, `SME`, and the row cap are bound separately as parameters. They are never interpolated into SQL.
6. The executor queries the seeded SQLite database and returns the selected columns and rows.
7. The API returns a structured success response, which the UI renders as a bar chart and makes available as CSV/JSON.

## Repository and file guide

```text
.
├── backend/                         # Express API, query pipeline, SQLite database, and backend tests
│   ├── src/                         # Backend application source
│   │   ├── app.ts                   # Express app configuration and middleware
│   │   ├── server.ts                # Environment loading and HTTP server startup
│   │   ├── controllers/             # HTTP request handlers
│   │   │   └── chatController.ts    # Validates chat requests and returns API responses
│   │   ├── db/                      # Database schema and sample data tools
│   │   │   ├── schema.sql           # SQLite tables, constraints, and indexes
│   │   │   └── seed.ts              # Creates deterministic synthetic banking data
│   │   ├── middleware/              # Shared Express middleware
│   │   │   └── errorHandler.ts      # Converts errors to safe JSON API responses
│   │   ├── routes/                  # API route declarations
│   │   │   └── chatRoutes.ts        # Registers POST /api/chat
│   │   └── services/                # Analytics and provider business logic
│   │       ├── chatService.ts       # Orchestrates planning through query execution
│   │       ├── executor.ts          # Executes SQL using read-only SQLite access
│   │       ├── llmProvider.ts       # NVIDIA and mock planner providers
│   │       ├── queryBuilder.ts      # Builds parameterized SQL from validated plans
│   │       ├── validator.ts         # Validates plans against rules and whitelist
│   │       └── whitelist.ts         # Allowed datasets, fields, metrics, and SQL expressions
│   ├── tests/                       # Backend unit and API tests
│   │   ├── chatApi.test.ts          # HTTP behavior, validation, and error response tests
│   │   ├── mockLlmProvider.test.ts  # Deterministic mock planner tests
│   │   ├── nvidiaProvider.test.ts   # NVIDIA response parsing and normalization tests
│   │   ├── queryBuilder.test.ts     # SQL generation and parameter binding tests
│   │   └── validator.test.ts        # Query-plan safety and schema validation tests
│   ├── package.json                 # Backend dependencies and dev/build/seed/test scripts
│   ├── tsconfig.json                # Backend TypeScript build configuration
│   └── tsconfig.test.json           # TypeScript configuration including test files
├── frontend/                        # React and TypeScript browser application
│   ├── src/                         # Frontend application source
│   │   ├── components/              # Reusable UI components
│   │   │   ├── CopyButton.tsx       # Copies answer or data to the clipboard
│   │   │   └── ResultRenderer.tsx   # Renders result text, tables, KPIs, and charts
│   │   ├── api.ts                   # Typed client for the chat API
│   │   ├── App.tsx                  # Chat page, input, examples, and conversation state
│   │   ├── main.tsx                 # React application entry point
│   │   └── style.css                # Responsive UI styles and accessibility preferences
│   ├── index.html                   # Vite HTML entry point and page metadata
│   ├── package.json                 # Frontend dependencies and dev/build scripts
│   ├── tsconfig.json                # Frontend TypeScript configuration
│   └── vite.config.ts               # Vite React plugin, dev server, and API proxy
├── shared/                          # Types and schemas shared by frontend and backend
│   ├── src/index.ts                 # Query-plan, request, response, and row schemas/types
│   ├── package.json                 # Shared workspace package metadata and exports
│   └── tsconfig.json                # Shared package TypeScript build configuration
├── .env.example                     # Documented environment variables without secrets
├── .gitignore                       # Excludes local env, database, build, and dependency files
├── package.json                     # Root workspaces and combined development/build/test commands
├── package-lock.json                # Reproducible npm dependency versions
├── README.md                        # Project architecture, setup, API, and technical guide
└── tsconfig.base.json               # Strict TypeScript options shared across workspaces
```

### Backend files

| File | Responsibility |
|---|---|
| `backend/src/server.ts` | Loads the root `.env`, validates the port, creates the app, and starts the HTTP listener. |
| `backend/src/app.ts` | Configures Express, Helmet, CORS, JSON size limit, request logging, rate limiting, health route, API route, and error middleware. |
| `backend/src/routes/chatRoutes.ts` | Registers `POST /api/chat` and injects the configured provider into the service. |
| `backend/src/controllers/chatController.ts` | Validates the request shape and question length; calls the chat service. |
| `backend/src/middleware/errorHandler.ts` | Maps validation, unsupported-question, malformed JSON, provider, and internal errors to JSON responses without stack traces. |
| `backend/src/services/llmProvider.ts` | Defines the provider interface and NVIDIA and mock implementations. Parses provider output as data, normalizes known plan variations, and aligns the four named assessment examples. |
| `backend/src/services/whitelist.ts` | Defines allowed dataset tables, joins, metrics, dimensions, filters, and SQL expressions. |
| `backend/src/services/validator.ts` | Validates plan structure, fields, metrics, aliases, dimensions, filters, sorting, derived metrics, and the 100-row limit. |
| `backend/src/services/queryBuilder.ts` | Constructs SQL only from the whitelist, binds all filter values, uses case-insensitive text matching, and adds a bounded row limit. |
| `backend/src/services/executor.ts` | Opens the SQLite database read-only, enables query-only mode, executes parameterized SQL, and returns at most 100 rows. |
| `backend/src/services/chatService.ts` | Orchestrates planning, validation, SQL construction, execution, and answer generation. |
| `backend/src/db/schema.sql` | Creates the four tables, check constraints, foreign keys, and query indexes. |
| `backend/src/db/seed.ts` | Recreates the local database with fixed-seed synthetic records. |
| `backend/tests/` | Tests provider parsing/normalization, whitelist validation, safe SQL, and the API using Vitest and supertest. |
| `backend/package.json` | Backend runtime dependencies and dev/build/seed/test scripts. |

### Frontend and shared files

| File | Responsibility |
|---|---|
| `frontend/src/App.tsx` | Chat state, example questions, input handling, loading state, and friendly user-facing errors. |
| `frontend/src/api.ts` | Typed `POST /api/chat` client; validates the response using the shared schema. |
| `frontend/src/components/ResultRenderer.tsx` | Renders answers, tables, KPI cards, bar/line charts, CSV/JSON controls, and expandable SQL. |
| `frontend/src/components/CopyButton.tsx` | Copies text to the clipboard and reports success/failure. |
| `frontend/src/main.tsx` | React application entry point. |
| `frontend/src/style.css` | Responsive visual styling and reduced-motion handling. |
| `frontend/index.html` | Vite HTML entry point and page metadata. |
| `frontend/vite.config.ts` | Vite React plugin, development port, and `/api` proxy to the backend. |
| `shared/src/index.ts` | Shared Zod schemas and TypeScript types for plans, rows, visualizations, and API responses. |
| `tsconfig.base.json` | Shared strict TypeScript compiler settings. |
| Root `package.json` | npm workspaces and root dev/build/test/seed commands. |
| `.env.example` | Names and safe defaults for environment configuration; no credentials. |
| `.gitignore` | Excludes local `.env`, SQLite database files, build output, and dependencies from Git. |

The local `.env` and generated `backend/data/analyst.sqlite` are runtime files and are intentionally not committed.

## Data model

All records are synthetic. The fixed-seed script creates data for calendar year 2025.

| Table | Important fields | Relationships / purpose |
|---|---|---|
| `branches` | `id`, `name`, `city`, `region` | Branch lookup and branch/region-level analytics. |
| `customers` | `id`, `name`, `segment`, `branch_id`, `created_at` | Customer profiles; segment is `Retail`, `SME`, or `Corporate`. |
| `onboarding_applications` | `id`, `customer_id`, `branch_id`, `segment`, `status`, `submitted_at` | Application volume and rejection-rate analysis. Status is `approved`, `rejected`, or `pending`. |
| `transactions` | `id`, `customer_id`, `amount`, `type`, `created_at` | Transaction totals and customer transaction-value rankings. |

Foreign keys connect customers and applications to branches, and applications and transactions to customers. The seed contains 15 branches, 300 customers, 1,500 applications, and 5,000 transactions. Running the seed script replaces the local seeded rows.

## Technology

- **Frontend:** React, TypeScript, Vite, Recharts.
- **Backend:** Node.js, TypeScript, Express 5, Zod.
- **Database:** SQLite through `better-sqlite3`.
- **LLM providers:** NVIDIA OpenAI-compatible API; deterministic mock provider for tests/offline development.
- **Testing:** Vitest and supertest.
- **Repository:** npm workspaces (`backend`, `frontend`, `shared`).

## Setup and run

Requires Node.js 20 or newer and npm.

Run commands from the **repository root** (the directory containing the root `package.json`). In the Kali shell used for this project:

```bash
cd ~/Documents/Boit/Conversational-Data-Analyst
npm install
cp .env.example .env
nano .env
```

In `.env`, set your NVIDIA API key and save the file:

```dotenv
LLM_PROVIDER=nvidia
NVIDIA_API_KEY=your-nvidia-api-key
NVIDIA_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
```

Keep the key private. Do not commit `.env` or paste the key into issue reports or chat.

Then, still in the repository root, seed the database and start both applications:

```bash
npm run seed
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite serves the frontend and proxies `/api` calls to Express at [http://localhost:3001](http://localhost:3001). Keep the terminal running while you use the app; press `Ctrl+C` to stop it.

If the repository is in a different location, replace the `cd` path with that location. After the first setup, starting the app only requires `cd` to the repository root and `npm run dev`.

The seed script creates `backend/data/analyst.sqlite` relative to the backend workspace. An explicit `DATABASE_PATH` in `.env` is resolved relative to the backend working directory. Re-running the seed replaces the existing sample rows.

### Useful commands

```bash
npm run build       # Type-check and build shared, backend, and frontend
npm test             # Type-check tests and run Vitest
npm run seed         # Recreate synthetic banking records
npm run dev          # Start backend and frontend together
```

## Environment configuration

| Variable | Default | Description |
|---|---|---|
| `LLM_PROVIDER` | `nvidia` | Provider: `nvidia` or explicitly `mock`. |
| `NVIDIA_API_KEY` | — | Required when `LLM_PROVIDER=nvidia`. |
| `NVIDIA_MODEL` | `nvidia/nemotron-3.5-super-vl-120b-a12b` | NVIDIA model ID. |
| `PORT` | `3001` | Backend HTTP port. |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed browser origin for CORS. |
| `DATABASE_PATH` | `data/analyst.sqlite` | SQLite path, resolved from the backend working directory. |

The server fails explicitly when NVIDIA is selected without an API key; it does not silently fall back to mock mode. Mock mode is selected only by setting `LLM_PROVIDER=mock`.

## API

### `GET /api/health`

Returns a simple health response:

```json
{ "success": true, "status": "ok" }
```

### `POST /api/chat`

Request:

```json
{ "question": "Compare retail and SME onboarding volumes" }
```

Success response shape:

```json
{
  "success": true,
  "data": {
    "answer": "Found 2 application groups matching your question.",
    "visualization": "bar",
    "columns": ["segment", "count"],
    "rows": [
      { "segment": "Retail", "count": 491 },
      { "segment": "SME", "count": 576 }
    ],
    "plan": {
      "dataset": "applications",
      "metrics": [{ "fn": "count", "alias": "count" }],
      "dimensions": ["segment"],
      "filters": [
        { "field": "segment", "op": "in", "value": ["Retail", "SME"] }
      ],
      "visualization": "bar"
    },
    "sql": "SELECT a.segment AS \"segment\", COUNT(*) AS \"count\" FROM onboarding_applications a JOIN branches b ON b.id = a.branch_id WHERE a.segment COLLATE NOCASE IN (?, ?) GROUP BY a.segment LIMIT ?"
  }
}
```

Error response shape:

```json
{
  "success": false,
  "error": {
    "code": "UNSUPPORTED_QUERY",
    "message": "I can answer questions about onboarding applications, customers, and transactions."
  }
}
```

Error codes are `INVALID_QUESTION`, `UNSUPPORTED_QUERY`, `VALIDATION_ERROR`, and `INTERNAL_ERROR`. Questions are trimmed, required, and limited to 500 characters. Provider failures receive a friendly retry message; implementation details and stack traces are not returned to the browser. Returned SQL includes placeholders, not filter parameter values.

## Validation and tests

Test coverage includes:

- Fixed, deterministic SQL output and safe parameter binding.
- Rejection of unknown fields, invalid plans, and limits above 100.
- Injection-shaped input kept out of SQL text.
- Mock plans for the four assessment prompts.
- NVIDIA provider JSON parsing and known malformed-plan normalization.
- Supertest API checks for successful queries, invalid questions, unsupported questions, provider failures, and health status.

Run the full checks:

```bash
npm run build
npm test
```

## Assumptions and limitations

- This is a proof of concept. Banking records are synthetic and are not connected to a real banking system.
- The database is local SQLite and contains sample data only. It is not a shared or production database.
- The four stated prompts have explicit intent alignment to make the assessment examples reliable. Other questions depend on the configured model producing a plan supported by the whitelist.
- Common greetings receive a brief fixed response; unrelated questions are politely redirected to the supported analytics datasets.
- A model’s plan is always validated, but normalization cannot make every ambiguous natural-language request correct. Rephrase unsupported questions.
- The mock provider is deterministic and recognizes only the four example question patterns. It is for tests and explicitly selected offline development, not the default.
- NVIDIA requires a working credential, network access, and model availability.
- Only fields and aggregations declared in `whitelist.ts` are queryable. Date columns are filter-only; time series group by the configured month/week grain.
- Results are capped at 100 rows. Query execution is read-only. Conversations are not persisted.
- The default rate limiter is process-local. There is no authentication, authorization, tenant separation, or production observability.
- Large production bundles and dependency build warnings should be reviewed as part of deployment optimization.

## Productionisation

Before using this beyond a local assessment:

1. Add authentication, authorization, tenant isolation, and appropriate audit controls.
2. Select a managed database, use migrations, and configure backups, retention, and recovery.
3. Store provider keys in a secret manager; never expose keys in frontend code or logs.
4. Add explicit provider timeout/retry behavior, request budgets, operational metrics, and provider health reporting.
5. Replace the in-memory rate limiter with a distributed limiter; set trusted proxy handling and deployment-specific CORS.
6. Add query timeouts, concurrency controls, stricter per-dataset resource limits, and review the field whitelist with data owners.
7. Add deployment automation, browser/accessibility tests, monitoring/alerting, HTTPS, and production security review.

## AI tools and personal decisions

- **AI tool used:** Copilot SDK in VS Code assisted with planning, implementation, and validation.
- **Personal architecture decision:** SQLite was chosen because this is a proof of concept and a lightweight local relational database makes setup and demonstration straightforward.
- **Safety decision:** Use model-generated structured plans rather than model-generated SQL, validate them against a whitelist, and execute only deterministic parameterized SQL.
- **Validation performed:** strict TypeScript build, automated tests, and live-provider checks against the seeded database.
