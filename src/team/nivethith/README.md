# Workspace: Nivethith Arasakumar (M2 — Product Owner / Project Lead & Platform Architect)

## Developer Profile
- **Full Name:** Nivethith Arasakumar
- **Handle:** Nive
- **Role:** Product Owner (M2) / Project Lead & Platform Architect
- **Primary Domain:** Product Backlog, End-to-End Platform Architecture, Deterministic Data Pipeline, 9-Stage RootCause Orchestration, Landing Page (`/`) & Live Studio (`/workspace`), Integration Review

---

## Assigned Files & Platform Contributions

```text
src/team/nivethith/
├── pages/
│   ├── Home.tsx                         # Public landing page experience (/)
│   └── Workspace.tsx                    # Live 6-step RootCause Analytics Studio (/workspace)
├── components/
│   ├── Navbar.tsx                       # Top navigation, mobile menu & session badge
│   ├── Hero.tsx                         # Interactive Kanban hero showcase & studio launcher
│   ├── Features.tsx                     # Core deterministic + multi-agent capabilities
│   ├── HowItWorks.tsx                   # 9-stage RootCause architecture walkthrough
│   ├── Integrations.tsx                 # Supported formats (CSV/XLSX), OpenRouter & storage stack
│   ├── Comparison.tsx                   # Feature comparison matrix
│   ├── Testimonials.tsx                 # Beta feedback & trust cards
│   ├── Pricing.tsx                      # Deployment tiers & transparency calculator
│   ├── FAQ.tsx                          # Technical & architecture FAQs
│   ├── Blog.tsx                         # Engineering briefs & case study articles
│   ├── Footer.tsx                       # Site footer, legal modals & ATP-CS33 repo link
│   ├── ScrollToTop.tsx                  # Floating scroll navigation widget
│   ├── CTA.tsx                          # Final conversion callout
│   ├── PartnerLogos.tsx                 # Team & workflow stack marquee
│   └── workspace/
│       ├── DatasetIngestPanel.tsx       # Step 1: CSV/XLSX upload, multi-sheet selection & sample loader
│       ├── DataQualityPanel.tsx         # Step 2: Deterministic profiling, diff preview & versioned apply
│       ├── MappingAndJoinPanel.tsx      # Step 3: Semantic field mapping & multi-dataset join preview/apply
│       ├── DeterministicAnalysisPanel.tsx # Step 4: Reproducible KPI, period delta, segment & driver metrics
│       ├── RootCausePipelinePanel.tsx   # Step 5: 9-stage, 6-agent LangGraph runner & stage trace inspector
│       └── BusinessActionBriefPanel.tsx # Step 6: Action Brief viewer, EVD-* drawer & MD/JSON/PDF export
├── services/
│   └── apiClient.ts                     # Typed API client for /api/v1 endpoints
└── README.md                            # Workspace documentation

shared/
└── contracts.ts                         # Shared Zod schemas, TS interfaces, OFFICIAL_AGENTS & OFFICIAL_ROOTCAUSE_STAGES

server/
├── index.ts & app.ts                    # Express 5 API entrypoint & router composition (/api/v1)
├── config/env.ts                        # Secure env loading & API key redaction
├── storage/repository.ts                # File-backed storage (.data/) with path-traversal guards
├── utils/                               # Error envelope & structured logger
├── middleware/errorHandler.ts           # Request ID middleware & centralized error handler
├── engine/                              # Deterministic parser, profiler, cleaner, joiner, evidenceBuilder, kpiAnalyzer
├── orchestration/                       # LangGraph StateGraph (rootCauseGraph), modelProvider, state, mcpTools, claimVerifier, briefGenerator
└── routes/                              # health, datasets, mappingsAndJoins, analysis, rootcause, briefs, demoCompat

fixtures/ & scripts/
├── scripts/generateFixtures.ts          # Reproducible synthetic SaaS + usage fixture generator
├── fixtures/saas_accounts_billing.csv   # 123-row sample CSV with intentional hygiene issues
└── fixtures/product_usage_support.xlsx  # Multi-sheet 120-row XLSX sample workbook

docs/
├── PRODUCT_BACKLOG.md                   # MoSCoW backlog (BL-01..BL-20), epics, user stories & risks
├── ARCHITECTURE_AND_DATAFLOW.md         # System & data flow architecture
├── ROOTCAUSE_AGENT_SPEC.md              # 9-stage, 6-agent contract & Stage 8 verification rules
├── API_CONTRACTS_AND_TYPES.md           # Full /api/v1 REST contracts
├── IMPLEMENTATION_CHECKLIST_AND_TESTING.md # Phase checklist & test strategy
└── DEMO_AND_FINAL_REVIEW.md             # Repeatable demo walkthrough, verification matrix & limitations

tests/
├── foundation.test.ts                   # Phase 2 health, fixtures, contracts & compat tests
├── phase3_ingestion_quality.test.ts     # Phase 3 parser, profiler & cleaner tests
├── phase4_mapping_analysis.test.ts      # Phase 4 mapping, joiner & KPI calculation tests
├── phase5_rootcause_orchestration.test.ts # Phase 5 9-stage LangGraph, OpenRouter & Stage 8 verifier tests
├── phase6_action_brief.test.ts          # Phase 6 Business Action Brief & export tests
└── phase8_security_regression.test.ts   # Phase 8 path-traversal, secret redaction, XSS & regression tests
```

---

## Protected Teammate Workspaces (Untouched)
- `src/team/gobiraam/` (M1 Dashboard)
- `src/team/ashmiga/` (M3 Data Visualizer / Flow)
- `src/team/sarukan/` (M4 Chat / Theme)
- `src/team/saeyon/` (M5 Auth / QA)
- Root duplicate directories (`pages/`, `components/`, `services/`)

## Git Workflow
- **Active Branch:** `main` (ready for final review & push only after explicit approval)
- **Original Spec Branch Reference:** `feature/nivethith-landing` -> `develop` -> `main`
