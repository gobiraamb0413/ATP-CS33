# DevConcord

### AI-Powered Autonomous Data Intelligence Platform

DevConcord is an AI-powered platform designed to automate and simplify data analysis workflows through intelligent multi-agent collaboration. The platform focuses on transforming raw datasets into meaningful insights by automating data inspection, quality assessment, data processing, analysis, and visualization.

Instead of requiring users to manually perform every stage of data analysis, DevConcord aims to coordinate specialized AI agents that handle different responsibilities within a unified workflow.

## Project Overview

Data analysis involves several time-consuming processes, including data preparation, quality checking, identifying patterns, processing information, and interpreting results.

DevConcord brings these processes together into a centralized platform where users can provide datasets and allow an orchestrated AI workflow to perform analytical tasks, identify potential data issues, and generate meaningful insights.

The system follows a multi-agent approach, where different agents are responsible for specialized tasks and work together through a coordinated workflow.

## Key Features

- **Automated Data Analysis** – Analyses datasets to identify patterns, trends, relationships, and meaningful findings.
- **Data Quality Assessment** – Identifies missing values, duplicates, inconsistencies, anomalies, and potential data issues.
- **Intelligent Data Processing** – Supports data preparation, cleaning, and processing to improve dataset quality.
- **Multi-Agent Collaboration** – Uses specialized AI agents to handle different stages of the analytical process.
- **Workflow Orchestration** – Coordinates agent activities, task execution, and the progression of the analysis pipeline.
- **Interactive Dashboard** – Presents analytical results and dataset information through visual dashboards.
- **Insight Generation** – Converts analytical findings into understandable summaries and actionable insights.
- **Centralized Workflow** – Brings data management, analysis, and visualization together within a single platform.

## How DevConcord Works

1. **Dataset Upload** – Users provide their datasets to the platform.
2. **Data Inspection** – The system examines the dataset structure, content, and characteristics.
3. **Quality Detection** – Identifies potential data quality issues, including missing information, duplicates, inconsistencies, and anomalies.
4. **Intelligent Processing** – The dataset undergoes the necessary preparation and processing.
5. **Multi-Agent Analysis** – Specialized AI agents perform their assigned analytical tasks.
6. **Workflow Coordination** – The orchestration layer manages task progression and agent collaboration.
7. **Insight Generation** – The system produces relevant findings and analytical results.
8. **Visualization** – Results are presented through dashboards and visual representations for easier interpretation.

## Multi-Agent Architecture

DevConcord follows a modular multi-agent architecture designed to divide complex data analysis workflows into specialized tasks.

Each agent is responsible for a particular stage of the process, allowing the system to operate through coordinated task execution rather than relying on a single AI component for the entire workflow.

The orchestration layer acts as the central coordinator, managing the workflow, delegating tasks, and connecting the different stages of data analysis.

This architecture supports modularity, scalability, and the future expansion of the platform with additional AI-driven capabilities.

## Team Members & Responsibilities

DevConcord is developed by a five-member team as part of the Software Development Group Project (SDGP).

| Team Member                     | Role             | Responsibility                                                                                                                |
| ------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Baraneetharan Gobiraam (M1)** | Scrum Master     | Sprint coordination, Scrum ceremonies, task tracking, team coordination, progress monitoring, and project documentation.      |
| **Nivethith Arasakumar (M2)**   | Product Owner    | Product vision, backlog management, user stories, requirements gathering, stakeholder needs, research, and project direction. |
| **Ashmiga Sathees (M3)**        | System Architect | System architecture, UML diagrams, design decisions, architectural planning, and data modelling.                              |
| **Poongunran Sarukan (M4)**     | UI/UX Designer   | User personas, UX research, wireframes, interface design, prototypes, design consistency, and presentation.                   |
| **Raveeswaran Saeyon (M5)**     | Developer & QA   | Web application development, implementation, client requirements elicitation, testing, and quality assurance.                 |

## Project Vision

Our vision is to make data analysis more accessible, efficient, and intelligent by combining automation, AI-driven processing, and collaborative agent systems.

DevConcord aims to reduce the complexity of traditional data analysis workflows, minimize repetitive manual tasks, and enable users to turn raw data into useful information through a structured and intelligent platform.

---

## Implemented Platform Architecture & Setup (ATP CS-33)

### Core Technology Stack
- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS, React Router v6, Lucide Icons
  - `/` — Landing page & navigation (`src/team/nivethith/pages/Home.tsx`)
  - `/workspace` — Live RootCause Analytics Studio (`src/team/nivethith/pages/Workspace.tsx`)
  - `/auth`, `/dashboard`, `/panel` — Authentication, Dashboard, and Admin Panel team modules
- **Backend API (`server/`):** Express 5, TypeScript, Zod, PapaParse (CSV), ExcelJS (XLSX), Multer (25 MB upload limit), LangGraph (`@langchain/langgraph`)
- **Shared Contracts (`shared/contracts.ts`):** TypeScript interfaces & Zod schemas shared across client and server
- **Storage:** Local JSON/blob repository in `.data/` (configurable via `DATA_STORAGE_DIR`, gitignored)
- **Test Harness:** Vitest 2 + Supertest (`tests/*.test.ts`)

### Local Development Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional for deterministic mode; required for live OpenRouter LLM calls)
cp .env.example .env

# 3. Start both backend API (http://localhost:8000) and Vite dev server (http://localhost:3001)
npm run dev:full
```

Or run servers individually:
- `npm run dev` — Vite frontend only (`http://localhost:3001`, proxies `/api/*` to `http://127.0.0.1:8000`)
- `npm run dev:server` — Express API server with `tsx watch` (`http://localhost:8000`)
- `npm run build` — Full TypeScript compile (`tsc && tsc -p tsconfig.server.json`) + Vite production build (`dist/`)
- `npm run typecheck` — Frontend + backend TypeScript type checking
- `npm test` — Run all Vitest unit, integration, security, and regression tests

### Environment Variables (`.env.example`)
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Express API listening port |
| `DATA_STORAGE_DIR` | `.data` | Directory for persisted datasets, mappings, runs, and briefs |
| `MAX_UPLOAD_MB` | `25` | Maximum CSV/XLSX upload size in MB |
| `MAX_DATASET_ROWS` | `100000` | In-memory row processing guardrail |
| `OPENROUTER_API_KEY` | _(unset)_ | Server-side OpenRouter credential (never exposed to browser) |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter or OpenAI-compatible endpoint base URL |
| `OPENROUTER_MODEL` | `openai/gpt-4o-mini` | Target LLM model identifier |
| `LLM_FALLBACK_MODE` | `deterministic` | `deterministic` (evidence-only fallback when unconfigured) or `strict` (require live provider) |
| `LLM_TIMEOUT_MS` | `30000` | Per-request timeout for LLM provider HTTP calls |
| `LLM_MAX_RETRIES` | `2` | Bounded retries for HTTP 429 / 5xx transient errors |

### 9-Stage, 6-Agent RootCause Pipeline
| Stage | Name | Agent ID & Name | Deterministic vs. AI |
|---|---|---|---|
| 1 | Objective & Context Intake | `AG-01` Supervisor & Planning Agent | Deterministic validation & plan |
| 2 | Dataset Profiling & Hygiene Audit | `AG-02` Data Ingestion & Quality Agent | Deterministic inspection |
| 3 | Cleaning Lineage & Readiness Check | `AG-02` Data Ingestion & Quality Agent | Deterministic lineage |
| 4 | Semantic Mapping & Join Integrity Audit | `AG-03` Schema Mapping & Join Agent | Deterministic compatibility check |
| 5 | Deterministic KPI & Variance Decomposition | `AG-04` KPI & Statistical RootCause Agent | Deterministic math -> `EVD-*` |
| 6 | Usage & Outcome Driver Attribution | `AG-04` KPI & Statistical RootCause Agent | Deterministic Pearson/group math -> `EVD-*` |
| 7 | RootCause Hypothesis Formulation | `AG-04` KPI & Statistical RootCause Agent | OpenRouter / OpenAI-compatible / Fallback |
| 8 | Evidence Self-Critique & Claim Validation | `AG-05` Evidence Critique & Validation Agent | Deterministic anti-hallucination gate |
| 9 | Business Action Brief Synthesis | `AG-06` Business Action Brief Agent | Measured Facts + Verified AI Synthesis |

### Backend API Endpoints (`/api/v1`)
- `GET /health` — Service, storage, and LLM provider readiness (never exposes keys)
- `GET /datasets`, `GET /datasets/samples`, `POST /datasets/sample/:sampleKey`, `POST /datasets/upload`, `GET /datasets/:datasetId`, `POST /datasets/:datasetId/clean/preview`, `POST /datasets/:datasetId/clean/apply`
- `GET /mappings/dataset/:datasetId`, `POST /mappings`, `POST /joins/preview`, `POST /joins/apply`
- `GET /analysis/dataset/:datasetId`, `GET /analysis/:analysisId`, `POST /analysis/run`
- `GET /rootcause/runs`, `GET /rootcause/runs/:runId`, `POST /rootcause/runs`, `POST /rootcause/runs/:runId/cancel`
- `GET /briefs`, `GET /briefs/:briefId`, `GET /briefs/:briefId/export?format=md|json|html`
- `POST /demo/upload`, `GET /demo/bootstrap`, `POST /demo/chat`, `GET /demo/report/pdf` (compatibility endpoints)

### Known Limitations & External Dependencies
- Live LLM reasoning in Stage 7 requires a valid server-side `OPENROUTER_API_KEY` (or compatible local endpoint such as Ollama). When unset under `LLM_FALLBACK_MODE=deterministic`, Stage 7 operates in transparent `deterministic_fallback` mode strictly from verified `EVD-*` records.
- MCP tool access is scoped to local deterministic repository metadata inspection (`mcpTools.ts`); external MCP servers require explicit environment setup.
- Datasets are stored locally under `.data/` (up to `100,000` rows per upload/join in MVP).
- See [docs/DEMO_AND_FINAL_REVIEW.md](./docs/DEMO_AND_FINAL_REVIEW.md) for the repeatable demo guide and acceptance-criteria matrix.

