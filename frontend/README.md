# ConnectX Frontend — Admin Portal

This folder contains **only the ConnectX Admin Portal** built with React, Vite, Tailwind CSS, and TypeScript.
The Student Portal frontend is developed independently by another team member and is intentionally not included here.

## Folder Structure
- `src/types/` — Shared TypeScript interfaces matching `../db/schema/` and `../backend/`
- `src/rbac/` — Role-Based Access Control (`super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`; blocks `student`)
- `src/mocks/` — Separated mock data & in-memory store (isolated from UI components)
- `src/services/api/` — Modular API clients with `VITE_USE_MOCK_API` switch to connect to the shared Express backend
- `src/components/` — Reusable UI primitives & `AdminLayout`
- `src/pages/` — All 13 Admin Portal modules

## Run Locally
```bash
npm install
npm run dev
```
