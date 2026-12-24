# ProcurePilot

**Open-source AI-assisted construction material procurement operations platform — from material intake and statutory specification matching to supplier RFQ voice outreach, landed-cost comparison, and buyer-approved purchase orders.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-procure--pilot--one.vercel.app-0f172a.svg)](https://procure-pilot-one.vercel.app/)
[![Node.js](https://img.shields.io/badge/Node.js-24.x%20LTS-green.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16.2-black.svg)](https://nextjs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%2B-336791.svg)](https://www.postgresql.org/)

**Live Demo:** https://procure-pilot-one.vercel.app/

---

## Table of Contents

1. [Product Requirements Document (PRD)](#product-requirements-document-prd)
   - [1.1 Executive Summary & Vision](#11-executive-summary--vision)
   - [1.2 Problem Statement](#12-problem-statement)
   - [1.3 Target Users & Personas](#13-target-users--personas)
   - [1.4 Core Functional Requirements](#14-core-functional-requirements)
   - [1.5 Non-Functional & Security Requirements](#15-non-functional--security-requirements)
   - [1.6 System Architecture & Workflow](#16-system-architecture--workflow)
   - [1.7 Operational Boundaries & Invariants](#17-operational-boundaries--invariants)
2. [Technology Stack](#technology-stack)
3. [Getting Started & Local Setup](#getting-started--local-setup)
   - [3.1 Prerequisites](#31-prerequisites)
   - [3.2 Installation & Database Setup](#32-installation--database-setup)
   - [3.3 Running the Application](#33-running-the-application)
   - [3.4 Demo Access](#34-demo-access)
4. [Using ProcurePilot](#using-procurepilot)
5. [Optional: Sarvam AI Voice Integration](#optional-sarvam-ai-voice-integration)
6. [Automated Testing & Verification](#automated-testing--verification)
7. [Project Structure](#project-structure)
8. [License](#license)

---

## Product Requirements Document (PRD)

### 1.1 Executive Summary & Vision

ProcurePilot is a multi-tenant procurement operations platform built for construction contractors, builders, and site procurement teams. It standardizes informal material requests against Indian statutory specifications (BIS/IS codes), orchestrates supplier discovery and optional AI voice quotation outreach, normalizes commercial offers into comparable total landed costs, and enforces explicit human-in-the-loop authorization before issuing purchase orders.

### 1.2 Problem Statement

Construction material procurement (TMT rebar, OPC/PPC cement, aggregates, and site consumables) is fragmented, manual, and error-prone:

- **Ambiguous Material Requests**: Site engineers often send unstructured requirements (e.g., *"send 10 MT of 12mm rebar"*) without mandatory grade specifications (`Fe 500D` vs `Fe 550D`), delivery windows, or test-certificate requirements.
- **Manual Price Discovery**: Procurement teams spend hours calling regional stockists and distributors to verify stock availability and daily mill-linked rates.
- **Incomparable Commercial Terms**: Quotes arrive with inconsistent baselines—some include 18% GST while others quote ex-mill rates with freight, unloading, and crane charges excluded.
- **Weak Audit & Fulfillment Trails**: Verbal orders lead to disputes over rolling weight tolerances, off-spec substitutions, split deliveries, and missing challans.

### 1.3 Target Users & Personas

| Persona | Role in Workspace | Primary Responsibilities |
| :--- | :--- | :--- |
| **Workspace Owner / Commercial Head** | `OWNER` (`canApproveQuotes: true`, `canManageSettings: true`) | Configures sourcing policies, reviews normalized commercial comparisons, and authorizes purchase orders. |
| **Procurement Buyer / Site Engineer** | `BUYER` (`canCreateRequests: true`, `canRecordReceipts: true`) | Raises material requests, manages delivery sites, initiates supplier outreach, and logs delivery milestones and exceptions. |

### 1.4 Core Functional Requirements

| ID | Capability | Description & Implemented Behavior |
| :--- | :--- | :--- |
| **FR-1** | **Multi-Tenant Workspace & Demo Access** | Isolated workspaces with one-click demo login (`/login`) and self-service workspace provisioning (`/register`) creating default sites, RBAC roles, and procurement rules. |
| **FR-2** | **Canonical Material Catalogue** | Pre-seeded BIS-aligned catalogue (`IS 1786:2008` for TMT Steel, `IS 269:2015` / `IS 1489` for Cement, plus provisional construction categories) with unit conversions and technical specs. |
| **FR-3** | **Structured Procurement Intake** | 4-step intake wizard (`NewRequestModal`) that normalizes specifications, computes theoretical steel weights, flags missing attributes for clarification (`NEEDS_CLARIFICATION`), and allocates atomic `PP-REQ-XXXX` codes. |
| **FR-4** | **Supplier Directory & Discovery** | Filterable supplier registry (`SuppliersView`) linked to verified brands, service geographies, and supported material categories. |
| **FR-5** | **AI Voice RFQ Outreach (Sarvam AI)** | Outbound call orchestration (`/api/procurement/calls`) and constant-time token-verified webhook ingestion (`/api/integrations/sarvam/webhook`) that extracts quoted rates, GST, freight, and lead times into `PENDING_REVIEW` draft quotations. |
| **FR-6** | **Landed-Cost Quotation Comparison** | Side-by-side comparison (`QuotationsView`) distinguishing complete, comparable offers from incomplete offers missing freight, unloading, or payment terms. |
| **FR-7** | **Approval-Gated Purchase Orders** | Explicit `OWNER`-authorized approval (`/api/procurement/quotations/[id]/approve`) generating immutable `PO-XXXX` records with SHA-256 consistency checksums, delivery milestones, and sanitized CSV export. |
| **FR-8** | **Exceptions & Audit Trail** | Exception tracking (`ExceptionsView`) for delivery shortfalls, rolling-weight variances, and damaged goods with mandatory resolution actions and append-only `audit_logs`. |

### 1.5 Non-Functional & Security Requirements

- **Database Tenant Isolation**: PostgreSQL 16+ Row-Level Security (`FORCE ROW LEVEL SECURITY`) enforced via transaction-local `SET LOCAL app.current_workspace_id` (`withTenantContext`) using a non-superuser `NOBYPASSRLS` application role.
- **Authentication & Sessions**: Asynchronous `crypto.scrypt` password hashing with `crypto.timingSafeEqual` verification, 64-char cryptographic `HttpOnly` session cookies (`procurepilot_session`), and sliding-window login rate limiting.
- **Role-Based Access Control (RBAC)**: Server-side enforcement of `canApproveQuotes` on PO approvals, `canManageSettings` on workspace rules, and dedicated `ADMIN_API_KEY` (timing-safe SHA-256 comparison) or `OWNER` session for catalogue imports.
- **Input & Output Hardening**: Zod schema validation across API routes, CSV formula-injection neutralization on PO exports, and non-leaking generic 500 error responses.

### 1.6 System Architecture & Workflow

```text
[1. Material Request] ──> [2. Catalogue Resolution] ──> [3. Supplier Discovery]
  (PP-REQ-XXXX)              (IS 1786 / IS 269)            (Regional Stockists)
                                                                   │
[6. Orders & Milestones] <── [5. Quote Comparison] <── [4. Voice / Manual RFQ]
  (OWNER Approval + PO)       (Landed Cost + GST)         (Sarvam Webhook)
```

### 1.7 Operational Boundaries & Invariants

1. **Human-in-the-Loop Commitment**: ProcurePilot **never** places purchase orders or commits commercial terms autonomously. Every PO requires explicit `OWNER` authorization.
2. **No Silent Substitution**: Ambiguous or non-standard specifications (e.g., missing rebar grade) are routed to `NEEDS_CLARIFICATION` rather than silently substituted.
3. **Illustrative Seed Fixtures**: Baseline supplier contacts and sample quotations are development fixtures for evaluation. Live outbound voice calls require valid Sarvam AI telephony credentials.

---

## Technology Stack

- **Framework**: Next.js 16.2 (App Router) & React 19
- **Language**: TypeScript 5.7+
- **Database & ORM**: PostgreSQL 16+ & Prisma ORM 6 with Row-Level Security (RLS)
- **Validation**: Zod
- **Icons**: Lucide React
- **Testing**: `tsx` test runners + `@electric-sql/pglite` (embedded PostgreSQL WASM) + native PostgreSQL integration suite

---

## Getting Started & Local Setup

### 3.1 Prerequisites

- **Node.js 24 LTS** (`node -v` >= 24.0.0)
- **npm** (v10+)
- **PostgreSQL 16+** (local installation, Docker via `docker-compose.test.yml`, or managed Postgres)

### 3.2 Installation & Database Setup

1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/<your-username>/ProcurePilot.git
   cd ProcurePilot
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set at minimum:
   - `DATABASE_URL`: PostgreSQL connection string (for production, use a non-superuser role with `NOBYPASSRLS`)
   - `DIRECT_URL`: Direct PostgreSQL connection string for migrations
   - `SESSION_SECRET`: A random string of at least 32 characters
   - `ADMIN_API_KEY`: (Optional) A separate 32+ character key for headless admin catalogue imports

   *(Optional Docker Postgres for local testing)*:
   ```bash
   docker compose -f docker-compose.test.yml up -d
   ```

3. **Generate Prisma client, push schema, and seed demo data:**
   ```bash
   npx prisma generate
   npx prisma db push
   npx prisma db seed
   ```
   This seeds GST tax rules (HSN `2523` Cement, HSN `7214` Steel), 18 canonical construction products, supplier fixtures, and the pre-configured demo workspace (`Concrete & Co.`).

### 3.3 Running the Application

```bash
# Development server
npm run dev

# Or production build & start
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3.4 Demo Access

Try the hosted demo at **https://procure-pilot-one.vercel.app/** or run locally:

The login screen (`/login`) is configured for instant open-source evaluation:
- Click **Enter Demo Workspace** to sign in immediately to the pre-seeded **Concrete & Co.** workspace as a Workspace Owner.
- To test multi-tenant isolation from scratch, click **Provision a fresh workspace** (`/register`) to create a separate organization.

---

## Using ProcurePilot

1. **Overview Dashboard**: Monitor open requests, pending quotations, active purchase orders, and open exceptions in real time.
2. **Raise a Material Request**: Click **New Request** in the top bar, choose a material category (TMT Steel or Cement), enter grade/diameter/quantity, and select a delivery site.
3. **Explore the Catalogue & Suppliers**: Browse BIS-standardized products in **Product catalogue** and filter verified regional suppliers in **Suppliers**.
4. **Compare Quotations & Issue a PO**: Open **Quotations** to inspect base rate, GST, freight, and total landed cost, then approve a comparable offer to generate a checksummed Purchase Order in **Orders & delivery** (exportable as CSV).
5. **Track Exceptions & Rules**: Log delivery variances in **Exceptions** and tune calling windows or approval thresholds in **Settings & rules**.

---

## Optional: Sarvam AI Voice Integration

ProcurePilot includes outbound call payload generation and webhook ingestion for Sarvam AI Voice Agents. To enable live supplier calls, set the following in `.env`:

- `SARVAM_VOICE_WORKSPACE_API_KEY`
- `SARVAM_ORG_ID`
- `SARVAM_WORKSPACE_ID`
- `SARVAM_APP_ID`
- `SARVAM_CONNECTION_ID`
- `SARVAM_AGENT_PHONE_NUMBER`
- `APP_BASE_URL` (public HTTPS URL for webhook callbacks)

See [SARVAM_VOICE_SETUP.md](docs/integrations/SARVAM_VOICE_SETUP.md) for full configuration details. Without these credentials, the app safely disables live dialing and reports missing configuration in the **Integrations** tab.

---

## Automated Testing & Verification

```bash
# Unit & architecture test suite (runs in-memory with PGlite — no external DB needed)
npm test

# Real PostgreSQL 16 connection & RLS isolation verification (requires running Postgres + .env)
npm run test:real-postgres

# End-to-end authentication flow verification (requires running app server)
npx tsx tests/auth-flows.ts

# Complete release acceptance verification (requires running app server)
npx tsx tests/final-acceptance.ts
```

---

## Project Structure

```text
ProcurePilot/
├── catalogue_seed/          # Canonical BIS product, manufacturer & supplier CSV fixtures
├── docs/                    # Architecture decisions, audit notes & integration guides
├── prisma/                  # Prisma schema, SQL migrations & seed script
├── public/images/products/  # Material category SVG technical illustrations
├── scripts/                 # DB bootstrap, catalogue import/rollback & verification scripts
├── src/
│   ├── app/                 # Next.js App Router pages & REST API routes
│   ├── components/          # Sidebar, Topbar, Modals & operational Views
│   └── lib/                 # Auth, RLS tenant context, catalogue importer & Sarvam client
└── tests/                   # Unit, PGlite RLS, auth flow & acceptance test suites
```

---

## License

This project is licensed under the [MIT License](LICENSE).
