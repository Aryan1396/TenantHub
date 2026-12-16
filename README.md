
<div align="center">

# TenantHub

### Multi-Tenant SaaS | Enterprise Workspace & Project Management Platform

**Isolated organizations. Granular authorization. Concurrent operations. Measured performance.**

A full-stack B2B SaaS platform engineered around database-level tenant isolation, role-based authorization, subscription management and distributed application workflows.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-0F172A?style=for-the-badge&logo=react&logoColor=61DAFB)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)

![Architecture](https://img.shields.io/badge/Architecture-Monorepo-0891B2?style=flat-square)
![Security](https://img.shields.io/badge/Security-PostgreSQL_RLS-059669?style=flat-square)
![Authorization](https://img.shields.io/badge/Authorization-Granular_RBAC-0891B2?style=flat-square)
![Testing](https://img.shields.io/badge/Testing-Vitest_%26_k6-7C3AED?style=flat-square)

[Overview](#overview) · [Benchmarks](#measured-engineering-results) · [Architecture](#system-architecture) · [Security](#multi-tenant-security) · [Permissions](#role-based-authorization) · [Installation](#getting-started)

</div>

---

## Measured Engineering Results

<div align="center">

| Cross-Tenant Security | Database Optimization | Redis Throughput | Authorization Coverage |
|:---:|:---:|:---:|:---:|
| **0 Leaks** | **62.3× Faster** | **+23.6%** | **92.93%** |
| 110 isolation attempts | Indexed query speedup | 120-VU benchmark | Authorization line coverage |

| Benchmark Dataset | Webhook Idempotency | Quota Concurrency | Peak Stress Load |
|:---:|:---:|:---:|
| **100,921 Rows** | **100 → 1** | **100 → 1** | **996 VUs** |
| 100 independent tenants | One billing state change | One available project slot | Saturation experiment |

![Isolation](https://img.shields.io/badge/110_Isolation_Attempts-0_Observed_Leaks-059669?style=for-the-badge)
![Permission Tests](https://img.shields.io/badge/Permission_Matrix-21%2F21-059669?style=for-the-badge)
![Database Testing](https://img.shields.io/badge/PostgreSQL_RLS-4%2F4-059669?style=for-the-badge)

[![Benchmark Report](https://img.shields.io/badge/Read_Published_Benchmark_Report-0891B2?style=for-the-badge&logo=markdown&logoColor=white)](docs/benchmarks/results.md)

</div>

<sub>Core benchmark measurements were recorded in a local Docker environment. Additional stress, quota and coverage measurements are reported from subsequent local test runs.</sub>

---

## Overview

TenantHub is a multi-tenant B2B SaaS application that allows independent organizations to manage their teams, members, projects, tasks, subscriptions and operational workflows from a unified platform.

The project focuses on the engineering challenges behind real SaaS systems rather than conventional CRUD functionality alone.

| Engineering Challenge | Implemented Approach |
|---|---|
| Cross-tenant data exposure | Database-enforced row-level security |
| Complex access control | Shared typed permission engine |
| Concurrent resource allocation | Transactional quota locking |
| Duplicate payment notifications | Idempotent webhook processing |
| Growing tenant datasets | Composite database indexing |
| Asynchronous operations | Transactional outbox and background workers |
| Scaling bottlenecks | Executed load and saturation experiments |

---

## Engineering at a Glance

<div align="center">

| Tenant-Scoped Tables | Permission Codes | Built-in Tenant Roles | Backend Modules | Applications |
|:---:|:---:|:---:|:---:|:---:|
| **36** | **46** | **6** | **15** | **3** |
| PostgreSQL RLS | Typed RBAC | Role-based access | Domain architecture | Web, API, Worker |

</div>

---

## System Architecture

<div align="center">

<img width="65%" src="https://quickchart.io/graphviz?format=png&amp;graph=digraph%20G%20%7Bgraph%20%5Brankdir%3DTB%2Cbgcolor%3D%22white%22%2Cpad%3D.2%2Cnodesep%3D.35%2Cranksep%3D.45%5D%3Bnode%20%5Bshape%3Dbox%2Cstyle%3D%22rounded%2Cfilled%22%2Cfontname%3D%22Arial%22%2Cfontsize%3D12%2Cfillcolor%3D%22%23f0f9ff%22%2Ccolor%3D%22%2394a3b8%22%2Cfontcolor%3D%22%230f172a%22%2Cmargin%3D%22.18%2C.12%22%5D%3Bedge%20%5Bcolor%3D%22%2364748b%22%2Carrowsize%3D.7%5D%3BU%20%5Blabel%3D%22Organizations%20%2F%20Users%22%5D%3BW%20%5Blabel%3D%22React%20%2B%20Vite%20Web%22%2Cfillcolor%3D%22%23164e63%22%2Cfontcolor%3D%22white%22%5D%3BA%20%5Blabel%3D%22NestJS%20API%22%2Cfillcolor%3D%22%230891b2%22%2Cfontcolor%3D%22white%22%5D%3BG%20%5Blabel%3D%22JWT%20%2B%20Tenant%20Context%20%2B%20RBAC%22%5D%3BS%20%5Blabel%3D%22Tenant%20Domain%20Services%22%5D%3BD%20%5Blabel%3D%22PostgreSQL%2016%0A36%20RLS%20tables%22%2Cshape%3Dcylinder%2Cfillcolor%3D%22%23164e63%22%2Cfontcolor%3D%22white%22%5D%3BR%20%5Blabel%3D%22Redis%20%2F%20BullMQ%22%2Cfillcolor%3D%22%23164e63%22%2Cfontcolor%3D%22white%22%5D%3BM%20%5Blabel%3D%22MinIO%20Object%20Storage%22%5D%3BO%20%5Blabel%3D%22Transactional%20Outbox%22%5D%3BB%20%5Blabel%3D%22Background%20Worker%22%2Cfillcolor%3D%22%230891b2%22%2Cfontcolor%3D%22white%22%5D%3BU-%3EW-%3EA-%3EG-%3ES%3BS-%3ED%3BS-%3ER%3BS-%3EM%3BD-%3EO-%3ER%3BR-%3EB%3B%7Brank%3Dsame%3BD%3BR%3BM%7D%7D" alt="TenantHub system architecture showing React, NestJS, tenant context, RBAC, PostgreSQL RLS, Redis, BullMQ, MinIO and worker processing"/>

</div>

### Application Layers

| Layer | Location | Responsibility |
|---|---|---|
| Presentation | `apps/web` | React workspace and user interactions |
| API | `apps/api` | Domain services and authorization |
| Background Jobs | `apps/worker` | Asynchronous event processing |
| Database | `packages/database` | Prisma, RLS and tenant context |
| Authorization | `packages/authorization` | Shared permission evaluation |
| Infrastructure | `infrastructure` | Supporting deployment services |

---

## Platform Capabilities

<table>
<tr>
<td width="50%" valign="top">

### Organization Management

![Domain](https://img.shields.io/badge/DOMAIN-MULTI_TENANCY-0891B2?style=flat-square)

- Independent organization workspaces
- Tenant switching
- Membership management
- Organization invitations
- Custom roles
- Tenant settings

</td>
<td width="50%" valign="top">

### Project Management

![Domain](https://img.shields.io/badge/DOMAIN-PRODUCTIVITY-0891B2?style=flat-square)

- Projects and teams
- Public and private projects
- Task assignment
- Custom task statuses
- Labels and comments
- Attachments and activity

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Identity & Access

![Domain](https://img.shields.io/badge/DOMAIN-SECURITY-059669?style=flat-square)

- JWT authentication
- Role-based authorization
- 46 permission codes
- Membership validation
- Anti-escalation controls
- Protected owner permissions

</td>
<td width="50%" valign="top">

### Billing & Entitlements

![Domain](https://img.shields.io/badge/DOMAIN-SUBSCRIPTIONS-0891B2?style=flat-square)

- Subscription management
- Plan entitlements
- Resource limits
- Usage tracking
- Idempotent billing operations
- Verified webhook signatures

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Platform Administration

![Domain](https://img.shields.io/badge/DOMAIN-ADMINISTRATION-0891B2?style=flat-square)

- Separate platform administration
- Tenant lifecycle management
- Audit visibility
- Operational oversight

</td>
<td width="50%" valign="top">

### Infrastructure Services

![Domain](https://img.shields.io/badge/DOMAIN-INFRASTRUCTURE-0891B2?style=flat-square)

- Redis-backed queues
- Background workers
- Object storage
- Notifications
- Search and integrations
- Health monitoring

</td>
</tr>
</table>

---

## Multi-Tenant Security

TenantHub uses a shared-database tenancy model with database-enforced row isolation.

```mermaid
flowchart TD
    subgraph A["Organization A"]
        A1["Members"]
        A2["Projects"]
        A3["Tasks"]
    end

    subgraph B["Organization B"]
        B1["Members"]
        B2["Projects"]
        B3["Tasks"]
    end

    subgraph C["Organization C"]
        C1["Members"]
        C2["Projects"]
        C3["Tasks"]
    end

    A --> RLS["PostgreSQL Row-Level Security"]
    B --> RLS
    C --> RLS

    RLS --> DB[("Shared Database")]

    classDef tenant fill:#164e63,color:#ffffff,stroke:#67e8f9
    class A1,A2,A3,B1,B2,B3,C1,C2,C3 tenant
    style RLS fill:#065f46,color:#ffffff
    style DB fill:#0f172a,color:#ffffff
```

### Tenant Isolation Pipeline

```mermaid
flowchart LR
    A["Authenticated Request"] --> B["Membership Check"]
    B --> C["Permission Evaluation"]
    C --> D["Tenant Transaction"]
    D --> E["PostgreSQL RLS"]
    E --> F["Tenant Records"]

    classDef control fill:#164e63,color:#ffffff,stroke:#67e8f9
    class B,C,D,E control
    style F fill:#065f46,color:#ffffff
```

### Database-Level Enforcement

| Security Mechanism | Implementation |
|---|---|
| Tenant scope | `app.tenant_id` |
| Row-level security | `ENABLE ROW LEVEL SECURITY` |
| Forced enforcement | `FORCE ROW LEVEL SECURITY` |
| Read isolation | RLS `USING` policy |
| Write isolation | RLS `WITH CHECK` policy |
| Database relationships | Tenant-aware composite foreign keys |
| Runtime role | `tenanthub_app` |
| Migration role | `tenanthub_owner` |

Transaction-local tenant context:

```sql
SELECT set_config('app.tenant_id', $1, true);
```

Tenant isolation policy:

```sql
tenant_id = NULLIF(
    current_setting('app.tenant_id', true),
    ''
)::uuid
```

The restricted runtime database role uses `NOSUPERUSER` and `NOBYPASSRLS`, separating application execution from privileged database management.

**Source:** [`RLS Implementation`](packages/database/src/rls.sql)

---

## Role-Based Authorization

<div align="center">

<img width="95%" src="https://quickchart.io/chart?version=4&amp;format=png&amp;width=820&amp;height=340&amp;backgroundColor=white&amp;c=%7B%22type%22%3A%22bar%22%2C%22data%22%3A%7B%22labels%22%3A%5B%22Owner%22%2C%22Admin%22%2C%22Manager%22%2C%22Member%22%2C%22Guest%22%2C%22Billing%20admin%22%5D%2C%22datasets%22%3A%5B%7B%22data%22%3A%5B46%2C42%2C26%2C14%2C5%2C4%5D%2C%22backgroundColor%22%3A%5B%22%23164e63%22%2C%22%230e7490%22%2C%22%230891b2%22%2C%22%2322d3ee%22%2C%22%2367e8f9%22%2C%22%23a5f3fc%22%5D%2C%22borderRadius%22%3A5%7D%5D%7D%2C%22options%22%3A%7B%22indexAxis%22%3A%22y%22%2C%22plugins%22%3A%7B%22legend%22%3A%7B%22display%22%3Afalse%7D%2C%22title%22%3A%7B%22display%22%3Atrue%2C%22text%22%3A%22Default%20permission%20grants%20by%20tenant%20role%22%7D%7D%2C%22scales%22%3A%7B%22x%22%3A%7B%22beginAtZero%22%3Atrue%2C%22max%22%3A46%2C%22ticks%22%3A%7B%22stepSize%22%3A10%7D%7D%7D%7D%7D" alt="Owner 46, Admin 42, Manager 26, Member 14, Guest 5, Billing Admin 4 default permissions"/>

</div>

| Role | Default Permissions | Responsibility |
|---|---:|---|
| Owner | **46** | Complete tenant ownership |
| Admin | **42** | Administrative operations |
| Manager | **26** | Team and project management |
| Member | **14** | Workspace collaboration |
| Guest | **5** | Restricted resource access |
| Billing Admin | **4** | Billing and usage management |

### Permission Matrix

| Permission | Owner | Admin | Manager | Member | Guest | Billing Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Read tenant | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Manage settings | ✓ | ✓ | — | — | — | — |
| Invite members | ✓ | ✓ | — | — | — | — |
| Create custom roles | ✓ | ✓ | — | — | — | — |
| View projects | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Create projects | ✓ | ✓ | ✓ | — | — | — |
| Delete projects | ✓ | ✓ | — | — | — | — |
| Create and assign tasks | ✓ | ✓ | ✓ | ✓ | — | — |
| Delete tasks | ✓ | ✓ | ✓ | — | — | — |
| Create comments | ✓ | ✓ | ✓ | ✓ | — | — |
| Upload files | ✓ | ✓ | ✓ | ✓ | — | — |
| Read billing | ✓ | ✓ | — | — | — | ✓ |
| Manage billing | ✓ | — | — | — | — | ✓ |
| View usage | ✓ | ✓ | ✓ | — | — | ✓ |
| View audit logs | ✓ | ✓ | — | — | — | — |
| Export data | ✓ | ✓ | ✓ | — | — | — |
| Transfer ownership | ✓ | — | — | — | — | — |
| Request tenant deletion | ✓ | — | — | — | — | — |

### Permission Evaluation

```mermaid
flowchart TD
    A["Request Permission"] --> B{"Active Membership?"}
    B -->|No| X["Access Denied"]
    B -->|Yes| C{"Tenant Status Valid?"}
    C -->|No| X
    C -->|Yes| D{"Permission Granted?"}
    D -->|No| X
    D -->|Yes| E{"Resource Scope Valid?"}
    E -->|No| X
    E -->|Yes| F["Authorized Operation"]

    style X fill:#991b1b,color:#ffffff
    style F fill:#065f46,color:#ffffff
```

Effective permissions depend on tenant status, membership state, resource ownership and private-project access. Platform administrators are separate from tenant roles.

**Source:** [`Authorization Engine`](packages/authorization/src/index.ts)

---

## Data Architecture

```mermaid
erDiagram
    USER ||--o{ TENANT_MEMBERSHIP : joins
    TENANT ||--o{ TENANT_MEMBERSHIP : contains
    TENANT ||--o{ TENANT_ROLE : defines
    TENANT_MEMBERSHIP ||--o{ MEMBERSHIP_ROLE : receives
    TENANT_ROLE ||--o{ MEMBERSHIP_ROLE : assigns
    TENANT ||--o{ TEAM : contains
    TENANT ||--o{ PROJECT : owns
    PROJECT ||--o{ TASK : contains
    TASK ||--o{ TASK_COMMENT : receives
    TASK ||--o{ ATTACHMENT : contains
    TENANT ||--o{ SUBSCRIPTION : manages
    TENANT ||--o{ QUOTA_COUNTER : tracks
    TENANT ||--o{ OUTBOX_EVENT : publishes
```

<sub>Simplified domain relationship model. Refer to the Prisma schema for complete constraints and relationships.</sub>

**Source:** [`Database Schema`](packages/database/prisma)

---

# Performance & Security Benchmarks

<div align="center">

![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis)
![k6](https://img.shields.io/badge/Load_Testing-Grafana_k6-7D64FF?style=for-the-badge&logo=k6)
![Testing](https://img.shields.io/badge/Automated_Tests-Vitest-6E9F18?style=for-the-badge&logo=vitest)

</div>

The core benchmark suite was executed against live local PostgreSQL, Redis and NestJS infrastructure, rather than exclusively using mocked services.

Published results: [`docs/benchmarks/results.md`](docs/benchmarks/results.md)

---

## Cross-Tenant Isolation Testing

<div align="center">

| Isolation Attempts | Tested Endpoints | Observed Data Leaks | RLS Tests |
|:---:|:---:|:---:|:---:|
| **110** | **18** | **0** | **4/4 Passed** |

</div>

```mermaid
flowchart LR
    A["110 Cross-Tenant Attempts"] --> B["18 API Endpoints"]
    B --> C["Authorization"]
    C --> D["Database RLS"]
    D --> E["Zero Observed Leaks"]

    style A fill:#991b1b,color:#ffffff
    style D fill:#164e63,color:#ffffff
    style E fill:#065f46,color:#ffffff
```

| Test Scenario | Observed Result |
|---|---|
| Unauthorized cross-tenant reads | No exposed data |
| Cross-tenant edits and deletes | Protected |
| Guessed foreign resource IDs | Protected |
| Forged tenant headers | Protected |
| 20 concurrent cross-tenant attempts | No observed leaks |
| Missing tenant context | Zero rows returned |
| Foreign tenant insert | PostgreSQL `42501` rejection |
| Connection pool reuse after rollback | Zero observed context leakage |

**Test sources:** [`Tenant Isolation Tests`](tests/tenant-isolation)

---

## PostgreSQL Index Optimization

### EXPLAIN ANALYZE — Before vs. After

<div align="center">

<img width="95%" src="https://quickchart.io/chart?version=4&amp;format=png&amp;width=760&amp;height=300&amp;backgroundColor=white&amp;c=%7B%22type%22%3A%22bar%22%2C%22data%22%3A%7B%22labels%22%3A%5B%22Sequential%20scan%22%2C%22Composite%20index%22%5D%2C%22datasets%22%3A%5B%7B%22data%22%3A%5B36.997%2C0.594%5D%2C%22backgroundColor%22%3A%5B%22%2394a3b8%22%2C%22%230891b2%22%5D%2C%22borderRadius%22%3A6%7D%5D%7D%2C%22options%22%3A%7B%22indexAxis%22%3A%22y%22%2C%22plugins%22%3A%7B%22legend%22%3A%7B%22display%22%3Afalse%7D%2C%22title%22%3A%7B%22display%22%3Atrue%2C%22text%22%3A%22PostgreSQL%20query%20time%20(ms)%20%E2%80%94%2062.3x%20faster%22%7D%2C%22datalabels%22%3A%7B%22anchor%22%3A%22end%22%2C%22align%22%3A%22end%22%2C%22color%22%3A%22%230f172a%22%2C%22font%22%3A%7B%22weight%22%3A%22bold%22%7D%7D%7D%2C%22scales%22%3A%7B%22x%22%3A%7B%22beginAtZero%22%3Atrue%2C%22max%22%3A45%7D%7D%7D%7D" alt="PostgreSQL query benchmark: 36.997 ms sequential scan versus 0.594 ms composite index"/>

| Query Speedup | Execution Time Reduction | Buffer Read Reduction |
|:---:|:---:|:---:|
| **62.3×** | **98.39%** | **98.74%** |

</div>

| Metric | Sequential Scan | Composite Index |
|---|---:|---:|
| Dataset size | 100,921 rows | 100,921 rows |
| Execution time | 36.997 ms | **0.594 ms** |
| Buffer reads | 1,984 | **25** |
| Rows filtered before indexing | 99,921 | — |

### Optimized Query

```sql
SELECT *
FROM tasks
WHERE tenant_id = $1
  AND deleted_at IS NULL
ORDER BY created_at DESC
LIMIT 50;
```

### Composite Index Strategy

```sql
CREATE INDEX ON tasks (
    tenant_id,
    deleted_at,
    created_at DESC
);
```

The measured improvement applies to this tenant-scoped query and benchmark dataset, rather than every database operation.

**Benchmark:** [`bench-index-explain.ts`](scripts/bench-index-explain.ts)

---

## Redis Performance Benchmark

### 120 Virtual Users Across 10 Tenants

<div align="center">

<img width="95%" src="https://quickchart.io/chart?version=4&amp;format=png&amp;width=760&amp;height=300&amp;backgroundColor=white&amp;c=%7B%22type%22%3A%22bar%22%2C%22data%22%3A%7B%22labels%22%3A%5B%22Redis%20OFF%22%2C%22Redis%20ON%22%5D%2C%22datasets%22%3A%5B%7B%22data%22%3A%5B49.83%2C61.61%5D%2C%22backgroundColor%22%3A%5B%22%2394a3b8%22%2C%22%230891b2%22%5D%2C%22borderRadius%22%3A6%7D%5D%7D%2C%22options%22%3A%7B%22indexAxis%22%3A%22y%22%2C%22plugins%22%3A%7B%22legend%22%3A%7B%22display%22%3Afalse%7D%2C%22title%22%3A%7B%22display%22%3Atrue%2C%22text%22%3A%22120-VU%20throughput%20(req%2Fs)%20%E2%80%94%20Redis%20ON%20%2B23.6%25%22%7D%2C%22datalabels%22%3A%7B%22anchor%22%3A%22end%22%2C%22align%22%3A%22end%22%2C%22color%22%3A%22%230f172a%22%2C%22font%22%3A%7B%22weight%22%3A%22bold%22%7D%7D%7D%2C%22scales%22%3A%7B%22x%22%3A%7B%22beginAtZero%22%3Atrue%2C%22max%22%3A75%7D%7D%7D%7D" alt="Redis benchmark: throughput improved from 49.83 to 61.61 requests per second"/>

<img width="95%" src="https://quickchart.io/chart?version=4&amp;format=png&amp;width=760&amp;height=300&amp;backgroundColor=white&amp;c=%7B%22type%22%3A%22bar%22%2C%22data%22%3A%7B%22labels%22%3A%5B%22Average%22%2C%22Median%22%2C%22P95%22%5D%2C%22datasets%22%3A%5B%7B%22label%22%3A%22Redis%20OFF%22%2C%22data%22%3A%5B1090%2C1120%2C1820%5D%2C%22backgroundColor%22%3A%22%2394a3b8%22%2C%22borderRadius%22%3A5%7D%2C%7B%22label%22%3A%22Redis%20ON%22%2C%22data%22%3A%5B848.69%2C755.39%2C1940%5D%2C%22backgroundColor%22%3A%22%230891b2%22%2C%22borderRadius%22%3A5%7D%5D%7D%2C%22options%22%3A%7B%22plugins%22%3A%7B%22title%22%3A%7B%22display%22%3Atrue%2C%22text%22%3A%22120-VU%20response%20latency%20(milliseconds)%22%7D%2C%22datalabels%22%3A%7B%22anchor%22%3A%22end%22%2C%22align%22%3A%22end%22%2C%22color%22%3A%22%230f172a%22%2C%22font%22%3A%7B%22size%22%3A10%7D%7D%7D%2C%22scales%22%3A%7B%22y%22%3A%7B%22beginAtZero%22%3Atrue%2C%22max%22%3A2200%7D%7D%7D%7D" alt="Comparison of average, median and P95 latency with Redis OFF and ON"/>

</div>

| Metric | Redis OFF | Redis ON | Change |
|---|---:|---:|---:|
| Total requests | 2,346 | 2,885 | +23.0% |
| Throughput | 49.83 req/s | **61.61 req/s** | **+23.6%** |
| Average latency | 1,090 ms | **848.69 ms** | **−22.1%** |
| Median latency | 1,120 ms | **755.39 ms** | **−32.6%** |
| P95 latency | 1,820 ms | 1,940 ms | +6.6% |
| Error rate | 0.42% | 1.49% | +1.07 pp |

### Workload Distribution

```mermaid
pie showData
    title Benchmark Request Distribution
    "Tenant overview GET" : 30
    "Task listing GET" : 30
    "Report summary GET" : 20
    "Task creation POST" : 20
```

| Profile | Configuration |
|---|---|
| Virtual users | 120 |
| Tenant contexts | 10 |
| Read operations | 80% |
| Write operations | 20% |
| Configured duration | 45 seconds |
| HTTP failure threshold | Below 2% |

**Finding:** Redis-enabled execution increased throughput and reduced average and median latency. All observed Redis-enabled failures originated from concurrent task identifier collisions on task creation, while P95 latency increased slightly.

**Benchmark:** [`load-k6-benchmark.js`](scripts/load-k6-benchmark.js)

---

## Billing Webhook Idempotency

<div align="center">

| Signed Deliveries | Duplicate Detections | Billing State Changes | Invoices |
|:---:|:---:|:---:|:---:|
| **100** | **99** | **1** | **1** |

</div>

```mermaid
flowchart TD
    A["100 Identical Webhook Deliveries"] --> B["HMAC-SHA256 Verification"]
    B --> C["Idempotency Check"]
    C --> D["1 Unique Event"]
    C --> E["99 Duplicate Events"]
    D --> F["1 State Change"]
    F --> G["1 Invoice"]
    E --> H["No Duplicate Changes"]

    classDef success fill:#065f46,color:#ffffff
    class D,F,G success
    style E fill:#92400e,color:#ffffff
```

The executed test submitted 100 identical signed events in five concurrent batches of 20.

**Test:** [`webhook-idempotency.test.ts`](tests/billing/webhook-idempotency.test.ts)

---

## Concurrency & Quota Enforcement

Additional local tests exercised resource allocation under simultaneous requests.

```mermaid
flowchart LR
    A["100 Concurrent Project Requests"] --> B["One Available Quota Slot"]
    B --> C["Transactional Row Lock"]
    C --> D["1 Accepted"]
    C --> E["99 Rejected"]

    style C fill:#164e63,color:#ffffff
    style D fill:#065f46,color:#ffffff
    style E fill:#991b1b,color:#ffffff
```

| Scenario | Limit | Requests | Result |
|---|---|---:|---|
| Project quota race | 3 active projects | 100 | **1 accepted, 99 rejected** |
| Storage quota race | 1 KB remaining | 10 | **1 accepted, 9 rejected** |
| Maximum file size | 50 MB | 1 oversized file | **Rejected — 400** |
| Login rate limit | 10 attempts / 60s | 12 | **2 rate-limited — 429** |

### Transactional Quota Protection

```mermaid
sequenceDiagram
    participant A as Request A
    participant B as Request B
    participant D as PostgreSQL

    A->>D: Lock quota counter
    B->>D: Wait for quota lock
    A->>D: Allocate final resource
    A->>D: Commit
    D-->>A: Resource created
    D-->>B: Lock acquired
    B->>D: Check remaining quota
    D-->>B: Quota exhausted
```

Resource allocation uses `SELECT ... FOR UPDATE` to coordinate concurrent modifications to quota counters.

**Sources:** [`Concurrency Tests`](tests/concurrency)

---

## Authorization & Automated Testing

<div align="center">

![Permission Matrix](https://img.shields.io/badge/Permission_Test_Cases-21%2F21-059669?style=for-the-badge)
![RLS Tests](https://img.shields.io/badge/RLS_Test_Cases-4%2F4-059669?style=for-the-badge)
![Unit Tests](https://img.shields.io/badge/Reported_Unit_Tests-8_Passed-059669?style=for-the-badge)

</div>

| Test Category | Verified or Reported Outcome |
|---|---|
| Owner, member and guest permissions | Expected permission decisions |
| Expired JWT | `401 Unauthorized` |
| Tampered JWT | `401 Unauthorized` |
| Reused invitation | `409 Conflict` |
| Authorization unit tests | 5 passed |
| API security unit tests | 3 passed |
| CSV formula injection protection | Passed |
| SSRF egress blocking | Passed |
| Raw-body HMAC verification | Passed |

### Authorization Package Coverage

| Coverage Metric | Result |
|---|---:|
| Statements | ![Statements](https://img.shields.io/badge/92.93%25-059669?style=flat-square) |
| Branches | ![Branches](https://img.shields.io/badge/70.37%25-EAB308?style=flat-square) |
| Functions | ![Functions](https://img.shields.io/badge/100%25-059669?style=flat-square) |
| Lines | ![Lines](https://img.shields.io/badge/92.93%25-059669?style=flat-square) |

<sub>Coverage percentages are from the reported authorization-package unit test run, not whole-monorepo coverage.</sub>

---

## High-Concurrency Stress Testing

### 200 → 500 → 1,000 Virtual Users Across 25 Tenants

<div align="center">

| Maximum Active VUs | Total HTTP Requests | Reported Throughput |
|:---:|:---:|:---:|
| **996** | **8,966** | **115.89 req/s** |

<img width="95%" src="https://quickchart.io/chart?version=4&amp;format=png&amp;width=760&amp;height=300&amp;backgroundColor=white&amp;c=%7B%22type%22%3A%22doughnut%22%2C%22data%22%3A%7B%22labels%22%3A%5B%22Successful%3A%202%2C286%20(25.5%25)%22%2C%22Failed%3A%206%2C680%20(74.5%25)%22%5D%2C%22datasets%22%3A%5B%7B%22data%22%3A%5B2286%2C6680%5D%2C%22backgroundColor%22%3A%5B%22%230891b2%22%2C%22%23f97316%22%5D%2C%22borderColor%22%3A%22white%22%2C%22borderWidth%22%3A3%7D%5D%7D%2C%22options%22%3A%7B%22cutout%22%3A%2265%25%22%2C%22plugins%22%3A%7B%22legend%22%3A%7B%22position%22%3A%22right%22%7D%2C%22title%22%3A%7B%22display%22%3Atrue%2C%22text%22%3A%22Single-instance%20stress%20test%20%E2%80%94%208%2C966%20requests%22%7D%7D%7D%7D" alt="Stress test results: 2286 successful requests and 6680 failed requests"/>

</div>

### Reported Saturation Measurements

| Metric | Result |
|---|---:|
| API instances | 1 |
| PostgreSQL containers | 1 |
| Tenant contexts | 25 |
| Average latency | 3.04 s |
| Median latency | 2.08 s |
| P90 latency | 6.19 s |
| P95 latency | 7.34 s |
| Successful requests | 2,286 |
| Failed requests | 6,680 |
| Failure rate | **74.50%** |
| Observed saturation onset | **Approximately 272 VUs** |

### Identified Bottleneck

```mermaid
flowchart TD
    A["Increasing Concurrent Requests"] --> B["Single API Instance"]
    B --> C["Default Prisma Connection Pool"]
    C --> D{"Transaction Connection Available?"}

    D -->|Yes| E["Database Transaction"]
    D -->|No| F["Transaction Wait Queue"]
    F --> G["5,000 ms maxWait"]
    G --> H["Transaction Timeout"]
    H --> I["HTTP Request Failure"]

    style C fill:#92400e,color:#ffffff
    style H fill:#991b1b,color:#ffffff
    style I fill:#991b1b,color:#ffffff
```

The stress experiment identifies database transaction acquisition as a bottleneck. Reported throughput includes failed requests and should not be treated as sustainable production capacity.

**Benchmark:** [`load-k6-max.js`](scripts/load-k6-max.js)

---

## Horizontal Scaling Strategy

```mermaid
flowchart TD
    U["Concurrent Clients"] --> N["Nginx Load Balancer"]

    N --> A1["API Replica 1"]
    N --> A2["API Replica 2"]
    N --> A3["API Replica 3"]

    A1 --> P["Database Connection Management"]
    A2 --> P
    A3 --> P

    P --> D[("PostgreSQL")]

    A1 --> R[("Redis")]
    A2 --> R
    A3 --> R

    R --> W["BullMQ Workers"]

    classDef replicas fill:#0891b2,color:#ffffff,stroke:#67e8f9
    class A1,A2,A3 replicas

    style N fill:#065f46,color:#ffffff
    style D fill:#0f172a,color:#ffffff
    style R fill:#991b1b,color:#ffffff
```

| Identified Limitation | Next Engineering Improvement |
|---|---|
| Single API instance | Horizontal API replication |
| Prisma pool saturation | Connection-pool optimization |
| Task identifier collisions | Collision-resistant task generation |
| Increased P95 latency | Transaction and query profiling |
| High-load failures | Repeatable post-optimization stress testing |

The multi-replica configuration is a scaling strategy to be benchmarked, not a demonstrated guarantee of supporting 1,000 concurrent users.

---

## Asynchronous Event Architecture

```mermaid
sequenceDiagram
    actor Client
    participant API as NestJS API
    participant DB as PostgreSQL
    participant Q as Redis / BullMQ
    participant W as Background Worker

    Client->>API: Authorized business operation
    API->>DB: Begin transaction
    API->>DB: Persist domain data
    API->>DB: Persist outbox event
    API->>DB: Commit transaction
    API-->>Client: Response

    DB->>Q: Dispatch pending event
    Q->>W: Deliver job
    W->>DB: Check idempotency
    W->>W: Process event
    W->>DB: Record processing result
```

| Mechanism | Purpose |
|---|---|
| Transactional outbox | Persist events with domain changes |
| `FOR UPDATE SKIP LOCKED` | Coordinate concurrent event dispatch |
| Redis and BullMQ | Background job delivery |
| `processed_events` | Consumer-side idempotency |
| Worker application | Isolate asynchronous processing |

---

## Technology Stack

<div align="center">

### Frontend

![React](https://img.shields.io/badge/React-0F172A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![TanStack](https://img.shields.io/badge/TanStack_Query-FF4154?style=for-the-badge&logo=reactquery&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-18181B?style=for-the-badge)

### Backend

![NodeJS](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
![SocketIO](https://img.shields.io/badge/Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![Swagger](https://img.shields.io/badge/Swagger-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)

### Database & Infrastructure

![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-DC382D?style=for-the-badge)
![MinIO](https://img.shields.io/badge/MinIO-C72E49?style=for-the-badge&logo=minio&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

### Engineering & Testing

![Turborepo](https://img.shields.io/badge/Turborepo-EF4444?style=for-the-badge&logo=turborepo&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![k6](https://img.shields.io/badge/Grafana_k6-7D64FF?style=for-the-badge&logo=k6&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)

</div>

---

## Backend Module Architecture

```mermaid
flowchart TD
    API["NestJS API"]

    API --> A["Identity & Access"]
    API --> B["Workspace Management"]
    API --> C["SaaS Operations"]
    API --> D["Supporting Services"]

    A --> A1["Auth"]
    A --> A2["Memberships"]
    A --> A3["Tenants"]

    B --> B1["Teams"]
    B --> B2["Projects"]
    B --> B3["Tasks"]
    B --> B4["Search"]

    C --> C1["Billing"]
    C --> C2["Quotas"]
    C --> C3["Platform"]
    C --> C4["Audit"]

    D --> D1["Storage"]
    D --> D2["Notifications"]
    D --> D3["Integrations"]
    D --> D4["Health"]

    classDef module fill:#164e63,color:#ffffff,stroke:#67e8f9
    class A,B,C,D module
    style API fill:#0891b2,color:#ffffff
```

### Selected API Endpoints

| Method | Endpoint | Purpose |
|:---:|---|---|
| POST | `/api/v1/auth/login` | Authenticate |
| GET | `/api/v1/me/tenants` | Tenant memberships |
| GET | `/api/v1/tenants/:tenantId` | Tenant overview |
| GET | `/api/v1/tenants/:tenantId/projects` | Retrieve projects |
| GET | `/api/v1/tenants/:tenantId/projects/:projectId/tasks` | Retrieve tasks |
| POST | `/api/v1/tenants/:tenantId/projects/:projectId/tasks` | Create task |
| GET | `/api/v1/tenants/:tenantId/reports/summary` | Tenant reports |

Interactive API documentation:

```text
http://localhost:4000/api/docs
```

---

## Repository Structure

```text
TenantHub/
│
├── apps/
│   ├── web/                        # React frontend
│   ├── api/                        # NestJS backend
│   │   └── src/
│   │       ├── common/
│   │       ├── infrastructure/
│   │       └── modules/
│   └── worker/                     # Background workers
│
├── packages/
│   ├── authorization/               # RBAC engine
│   ├── config/                      # Shared configuration
│   ├── contracts/                   # Shared contracts
│   ├── database/                    # Prisma and RLS
│   └── logger/                      # Shared logging
│
├── tests/
│   ├── billing/
│   ├── concurrency/
│   ├── security/
│   └── tenant-isolation/
│
├── scripts/
│   ├── bench-index-explain.ts
│   ├── load-k6-benchmark.js
│   ├── load-k6-max.js
│   ├── load-k6.js
│   └── run-all-benchmarks.ps1
│
├── docs/
│   ├── benchmarks/
│   │   └── results.md
│   ├── decisions/
│   ├── operations/
│   └── security/
│
├── infrastructure/
├── .github/workflows/
├── .env.example
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
├── vitest.config.ts
└── package.json
```

---

## Getting Started

### Prerequisites

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs)
![pnpm](https://img.shields.io/badge/pnpm-10.34.10-F69220?style=flat-square&logo=pnpm)
![Docker](https://img.shields.io/badge/Docker-Required-2496ED?style=flat-square&logo=docker)

### 1. Clone Repository

```bash
git clone https://github.com/Aryan1396/TenantHub.git

cd TenantHub
```

### 2. Install Dependencies

```bash
corepack enable

pnpm install
```

### 3. Configure Environment

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

### 4. Start Infrastructure

```bash
docker compose up -d
```

This starts PostgreSQL, Redis, MinIO and Mailpit.

### 5. Initialize Database

Generate the Prisma client:

```bash
pnpm --filter @tenanthub/database generate
```

Load the configured local environment variables in a Bash-compatible shell, then initialize the schema using the database owner role:

```bash
set -a
source .env
set +a

DATABASE_URL="$DATABASE_OWNER_URL" \
pnpm --filter @tenanthub/database exec prisma db push
```

Apply RLS policies to the default local Docker database:

```bash
docker exec -i tenanthub-postgres \
psql -v ON_ERROR_STOP=1 \
-U tenanthub_owner -d tenanthub \
< packages/database/src/rls.sql
```

Verify policies and initialize demo data:

```bash
pnpm --filter @tenanthub/database verify:rls

DATABASE_URL="$DATABASE_OWNER_URL" \
pnpm --filter @tenanthub/database seed
```

Keep privileged database credentials restricted to administrative operations. Runtime services must use the restricted application role.

### 6. Run Applications

```bash
pnpm dev
```

### Local Services

| Service | URL |
|---|---|
| Web Application | http://localhost:5173 |
| NestJS API | http://localhost:4000 |
| Swagger Documentation | http://localhost:4000/api/docs |
| MinIO Console | http://localhost:9001 |
| Mailpit | http://localhost:8025 |

---

## Demo Workspaces

| Account | Acme Engineering | Northstar Design | Cobalt Ventures |
|---|---|---|---|
| `alice@tenanthub.local` | Owner | Member | — |
| `bob@tenanthub.local` | Admin | Owner | — |
| `charlie@tenanthub.local` | Guest | — | Owner |

Local demo credentials:

```text
Password: DemoPassword123!
```

Platform administrator:

```text
Email: platform@tenanthub.local
Route: /platform
```

These credentials are intended exclusively for locally seeded development environments.

---

## Development & Testing

```bash
pnpm lint

pnpm typecheck

pnpm test

pnpm test:integration

pnpm build
```

Authorization package:

```bash
pnpm --filter @tenanthub/authorization test
```

Run the configured k6 benchmark with the required local services and seeded data:

```bash
k6 run scripts/load-k6-benchmark.js
```

> Run database and load benchmarks only in isolated development or benchmark environments. Benchmark utilities can modify database indexes and test data.

---

## Engineering Documentation

| Resource | Location |
|---|---|
| Measured benchmark results | [`docs/benchmarks/results.md`](docs/benchmarks/results.md) |
| Architecture decisions | [`docs/decisions`](docs/decisions) |
| Security documentation | [`docs/security`](docs/security) |
| Operational documentation | [`docs/operations`](docs/operations) |
| Authorization engine | [`packages/authorization`](packages/authorization) |
| Database policies | [`packages/database`](packages/database) |
| Automated tests | [`tests`](tests) |
| Performance scripts | [`scripts`](scripts) |

---

## Current Limitations & Next Improvements

- Improve task identifier generation under concurrent creation.
- Benchmark multi-replica deployment behind Nginx.
- Optimize PostgreSQL connection management.
- Investigate elevated tail latency under load.
- Extend authorization branch coverage.
- Continue validating asynchronous and integration workflows.

Local development uses mock billing by default.

---

## Repository Insights

<div align="center">

![Last Commit](https://img.shields.io/github/last-commit/Aryan1396/TenantHub?style=for-the-badge&color=0891B2&labelColor=0F172A)
![Repository Size](https://img.shields.io/github/repo-size/Aryan1396/TenantHub?style=for-the-badge&color=0891B2&labelColor=0F172A)
![Stars](https://img.shields.io/github/stars/Aryan1396/TenantHub?style=for-the-badge&color=0891B2&labelColor=0F172A)

[Commit History](https://github.com/Aryan1396/TenantHub/commits/main/) · [Actions](https://github.com/Aryan1396/TenantHub/actions) · [Repository](https://github.com/Aryan1396/TenantHub)

</div>

---

<div align="center">

## Engineered Around Real SaaS Challenges

**Multi-Tenancy · Security · Concurrency · Performance · Scalability**

**Built. Tested. Measured. Documented.**

---

### Designed & Developed by Aryan Patel

Software Engineer | Full-Stack Development | Backend Engineering | System Architecture

[![GitHub](https://img.shields.io/badge/GitHub-Aryan1396-0F172A?style=for-the-badge&logo=github)](https://github.com/Aryan1396)
[![TenantHub](https://img.shields.io/badge/Explore-TenantHub-0891B2?style=for-the-badge&logo=github)](https://github.com/Aryan1396/TenantHub)

</div>
