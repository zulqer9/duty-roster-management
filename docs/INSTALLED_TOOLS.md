# Installed Tools & Dependencies Register

Per `AI_DEVELOPMENT_BLUEPRINT.md` Task 12.5.

| Tool / Package | Version | Source | Purpose | Free / License |
|---|---|---|---|---|
| Node.js (nvm) | v26.13.0 | Preinstalled (`~/.nvm`) | JavaScript runtime | MIT |
| npm | 11.20.0 | Preinstalled | Package manager | Artistic-2.0 |
| Git & GitHub CLI (`gh`) | 2.43.0 / 2.45.0 | System apt | Version control & private GitHub repo | GPL-2.0 / MIT |
| Next.js | 15.5.29 | npm (`next`) | Full-stack React App Router + API routes | MIT |
| React / React DOM | 19.x | npm (`react`) | UI framework | MIT |
| TypeScript | 5.x | npm (`typescript`) | Static type safety | Apache-2.0 |
| Tailwind CSS | 3.4.x | npm (`tailwindcss`) | Responsive desktop/mobile UI styling | MIT |
| `@supabase/supabase-js` & `@supabase/ssr` | 2.49.x / 0.6.x | npm | Supabase PostgreSQL, Auth, & RLS SSR client | MIT |
| `zod` | 3.24.x | npm | Runtime API input validation | MIT |
| `exceljs` | 4.4.0 | npm | Multi-sheet Excel (`.xlsx`) roster export | MIT |
| `jspdf` & `jspdf-autotable` | 4.2.1+ / 5.0.2 | npm | Landscape PDF roster export (patched >=4.2.1) | MIT |
| `lucide-react` | 0.487.x | npm | UI icons | ISC |
| `vitest` | 3.x | npm (dev) | Unit & PostgreSQL integration tests | MIT |
| `@electric-sql/pglite` | 0.2.17 | npm (dev/test) | Local in-process PostgreSQL for schema/E2E tests | Apache-2.0 |
| `@playwright/test` | 1.51.x | npm (dev) | Desktop & Mobile browser E2E testing | Apache-2.0 |
| Chrome DevTools Plugin & Superpowers | Installed | Antigravity | Browser debugging & engineering workflow | Free |

## Explicitly Excluded (Not Installed)
OmniRoute, 21st.dev, Roo Code, Spec-Kit, Ollama, LM Studio.
