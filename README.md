# ConnectX Placement Club Platform — Universal AI University

Unified frontend, shared backend API contracts, and Supabase PostgreSQL schema for the **ConnectX Placement Club Platform**, built with **React + Vite + Tailwind CSS + TypeScript**.

## Workspace Structure

```text
connectx portal/
├── frontend/                              # Unified ConnectX Portal (Admin + Student views)
│   ├── src/
│   │   ├── components/                    # Reusable UI primitives, layout, & RecruitmentStagesEditor
│   │   ├── context/                       # Unified AuthContext & RBAC session state
│   │   ├── mocks/                         # Separated mock store & initial configurations
│   │   ├── pages/                         # All 13 Admin Portal modules + unified LoginPage
│   │   ├── rbac/                          # Role-Based Access Control matrix
│   │   ├── services/api/                  # Swappable API services (Mock <-> Express + Resend)
│   │   ├── student/                       # Scoped Student Portal views & live bridge
│   │   ├── types/                         # Shared TypeScript contracts & entity schemas
│   │   └── utils/                         # Stage helpers, email renderer, formatters
│   └── README.md
│
├── backend/                               # Shared Node.js + Express API contracts & RBAC specs
│   ├── src/
│   │   ├── config/                        # 10-service manifest matching system architecture
│   │   ├── middleware/                    # Unified Supabase JWT + RBAC authorization contract
│   │   └── routes/                        # Shared `/api/v1` REST endpoint definitions
│   └── README.md
│
├── db/                                    # Unified Supabase PostgreSQL schema & RLS policies
│   ├── schema/
│   │   ├── 001_shared_core_schema.sql
│   │   └── 002_shared_rls_policies.sql
│   └── README.md
│
├── docs/
│   ├── SHARED_API_CONTRACT.md             # Shared REST API & schema integration reference
│   └── mermaid-diagram-2026-12-07-115256.png
│
├── .gitignore
└── README.md
```

## Key Capabilities Implemented
- **Unified Role-Based Portal**: Single login routes `student` accounts to the **Student Portal** and Admin roles (`super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`) to the **Admin Portal** with a 1-click portal switcher.
- **Dynamic Company-Specific Recruitment Pipeline**: Each placement drive defines any number of ordered recruitment rounds (`RecruitmentStagesEditor`) with full stage progression, scores, feedback, elimination filtering, and `CandidateStageHistory`.
- **Event-Driven Email Automation**: Automated email triggers via Resend for every application, eligibility evaluation, shortlist, recruitment round update (`scheduled`, `passed`, `on_hold`, `failed`), interview slot, and offer lifecycle (`selected`, `offer_released`, `offer_accepted`, `offer_declined`), complete with rule toggles, approval queue, live template preview, and delivery logs.
- **Universal AI University Branding & Year Batches**: Pure white, cobalt/navy blue, and olive/leaf green palette with year-batch cohorts (`2023-2027`, `2024-2028`, `2025-2029`).

## Run Locally
```bash
cd frontend
npm install
npm run dev
```
