# Conversational Data Analyst

A small full-stack analytics app for asking questions about synthetic banking data. It turns a natural-language question into a validated query plan, builds parameterized SQL from a fixed whitelist, runs that query against read-only SQLite, and renders the result in a chat UI.

## Architecture

```mermaid
flowchart LR
  User --> React["React + TypeScript UI"]
  React -->|POST /api/chat| Express["Express routes and controller"]
  Express --> Chat["Chat service"]
  Chat --> Planner["Injected LLM provider"]
  Planner --> Validator["Zod shape + field whitelist"]
  Validator --> Builder["Deterministic query builder"]
  Builder -->|SQL + bound values| Executor["Read-only SQLite executor"]
  Executor --> Database["SQLite banking database"]
  Chat --> React
```

Repository layout:

```text
/backend
  /src
    /controllers
    /db            schema.sql and deterministic seed script
    /middleware
    /routes
    /services      planner, whitelist, validator, builder, executor
  /tests
/frontend         React, TypeScript, Vite, Recharts
/shared           Query plan and API types/schemas
README.md
.env.example
```

## Completed functionality

- NVIDIA Nemotron-backed planning by default; Anthropic and an explicit deterministic mock provider are optional alternatives.
- Zod request and plan validation with dataset-specific field, metric, and dimension whitelists.
- SQL assembled only from fixed table/field definitions. Filter values are always bound parameters; the planner never returns SQL.
- Read-only SQLite execution with a hard maximum of 100 result rows.
- Chat API with request validation, Helmet, frontend-origin CORS, rate limiting, request logging, and centralized JSON errors.
- Responsive chat interface with example prompts, friendly errors, answer/CSV/JSON copy actions, and text, table, KPI, bar, and line result views.
- Fixed-seed synthetic data: 15 branches, 300 customers, 1,500 onboarding applications, and 5,000 transactions.
- Strict TypeScript checks and Vitest/supertest coverage.

## Setup and run

Requires Node.js 20 or newer and npm.

```sh
npm install
# Add your NVIDIA API key to .env
npm run seed
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` requests to the backend at `http://localhost:3001`.

The seed script creates/replaces `backend/data/analyst.sqlite`. It uses a fixed random seed and dates in calendar year 2025, so rerunning it recreates the same sample data.

Useful commands:

```sh
npm run build
npm test
npm run seed
```

NVIDIA is the default provider, using the OpenAI-compatible NVIDIA API endpoint and the `nvidia/nemotron-3.5-super-vl-120b-a12b` model. Set `NVIDIA_API_KEY` in `.env` before starting the backend. `NVIDIA_MODEL` can override the model. The server refuses to start without a key; it does not silently switch providers. Anthropic is also available by setting `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`. The deterministic mock provider remains available only when explicitly selected with `LLM_PROVIDER=mock`.

## API

`GET /api/health` returns a basic health status.

`POST /api/chat` accepts a JSON body:

```json
{ "question": "Compare retail and SME onboarding volumes" }
```

Success response:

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
      "filters": [{ "field": "segment", "op": "in", "value": ["Retail", "SME"] }],
      "visualization": "bar"
    },
    "sql": "SELECT a.segment AS \"segment\", COUNT(*) AS \"count\" FROM onboarding_applications a JOIN branches b ON b.id = a.branch_id WHERE a.segment IN (?, ?) GROUP BY a.segment LIMIT ?"
  }
}
```

Error responses use `success: false` and a stable error code: `INVALID_QUESTION`, `UNSUPPORTED_QUERY`, `VALIDATION_ERROR`, or `INTERNAL_ERROR`. Questions are trimmed, required, and limited to 500 characters. The returned SQL contains placeholders only; filter values are not included.

## Assumptions and known limitations

- The data model is intentionally small and synthetic. It has no real customer data or connection to a banking system.
- Mock mode supports the four demonstrated question patterns rather than being a general-purpose natural-language analyst.
- NVIDIA and Anthropic modes depend on the configured model being available and returning the requested JSON plan. Invalid model output is rejected by the same validator; there is no SQL-generation fallback.
- The supported fields and metrics are deliberately limited to those declared in the backend whitelist. Unsupported queries should be rephrased.
- The database and rate limiter are local, single-process development defaults. There is no authentication, authorization, user-specific tenancy, or conversation persistence.
- The date data is generated for 2025. The week grouping uses SQLite's `%W` week number.
- Results are capped at 100 rows. The returned SQL is provided for transparency, but query parameters are not returned.

## Productionising

Before using this beyond a local assessment:

1. Add authentication, authorization, tenant isolation, and audit controls appropriate to the data.
2. Replace the local SQLite file with an appropriately managed database, migrations, backups, and operational monitoring.
3. Use a distributed rate limiter, configure trusted proxy handling, and set strict deployment-specific CORS origins.
4. Manage API keys through a secret manager, add provider timeouts/retry policy, and monitor model and query failures without logging sensitive prompts or results.
5. Add stronger workload limits (query timeouts, concurrency controls, and dataset-specific cost limits) and review every allowed field and aggregate.
6. Add deployment, dependency, accessibility, and browser-level checks; configure HTTPS, security headers, and retention policies.

## AI tools used & decisions I made personally

- AI tools used: Copilot SDK in VS Code assisted with planning, implementation, and validation.
- Decisions I made personally: I chose SQLite because this project is a proof of concept and benefits from a lightweight relational database with a simple local setup.
- Validation performed on the AI-assisted implementation: strict TypeScript builds, 12 automated tests, and end-to-end smoke checks against the seeded database.
