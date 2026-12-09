# ConnectX Placement Club Platform — Admin Portal Workspace

This repository is organized into clear, separated top-level layers aligned with the platform architecture diagram ([mermaid-diagram-2026-12-07-115256.png](mermaid-diagram-2026-12-07-115256.png)):

```text
connectx portal/
├── frontend/                  # Admin Portal (React + Vite + Tailwind CSS + TypeScript)
│   ├── src/
│   │   ├── types/             # Shared TypeScript contracts & entity schemas
│   │   ├── rbac/              # Role-Based Access Control (super_admin, placement_officer, coordinator, faculty_viewer)
│   │   ├── mocks/             # Separated mock datasets & in-memory store
│   │   ├── services/api/      # Swappable API service layer (Mock <-> Node.js + Express)
│   │   ├── components/        # Reusable UI primitives & AdminLayout
│   │   └── pages/             # All 13 Admin Portal modules
│   └── README.md
│
├── backend/                   # Shared Node.js + Express API contract & RBAC specs
│   ├── src/
│   │   ├── config/            # 10-service manifest matching the architecture diagram
│   │   ├── middleware/        # Unified Supabase JWT + RBAC guard contract
│   │   └── routes/            # Shared `/api/v1` REST endpoint definitions
│   └── README.md
│
├── db/                        # Unified Supabase PostgreSQL schema & RLS policies
│   ├── schema/
│   │   ├── 001_shared_core_schema.sql
│   │   └── 002_shared_rls_policies.sql
│   └── README.md
│
└── docs/
    └── SHARED_API_CONTRACT.md # Integration guide for Student Portal developer
```

> **Scope Boundary:** `frontend/` implements **only** the **Admin Portal**. The **Student Portal** is developed independently by another team member and integrates with the same shared `backend/` endpoints and `db/` Supabase schema.

## Quick Start (Admin Portal)
```bash
cd frontend
npm install
npm run dev
```
