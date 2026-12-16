# Target Architecture — AREA

> Design document. It describes the intended architecture based on the project requirements and the selected back-end and database technologies. It does not describe the implementation currently present in the repository.

## 1. Goals and constraints

AREA allows users to connect services, define workflows, and run them automatically when an event occurs. Business logic resides on the server; clients are presentation interfaces only.

The architecture must provide:

- an HTTP API documented with OpenAPI and verified by contract tests;
- local and OIDC authentication, as well as OAuth 2.0 authorization with third-party services;
- protected storage for credentials and tokens required for background execution;
- event detection and deduplication, even when no client is connected;
- concurrent workflow execution without processing the same job twice;
- validation of node configurations without executing user-provided code;
- a reproducible environment using Docker Compose.

## 2. Overview

```text
Clients
   │ HTTPS / JSON
   ▼
HTTP API (Rust, actix-web)
   ├── Authentication and authorization
   ├── Account, connection, and workflow management
   ├── Workflow and configuration validation
   └── OpenAPI contract (utoipa)
          │
          ▼
      PostgreSQL
          ▲
          │ events, executions, states
   Workflow runtime (Rust / tokio)
   ├── Service adapters (hooks and API calls)
   ├── Deduplication and job claiming
   ├── Condition evaluation
   └── Reaction execution
```

The API and runtime are part of the same back-end and share the same business models and data access layer. For the MVP, background tasks can run alongside the API on the tokio runtime. Multiple workers can later claim jobs concurrently through PostgreSQL, without introducing Redis as a source of truth.

## 3. Components

### 3.1 HTTP API

The API is a Rust service built on actix-web. It exposes the operations required for accounts, service connections, workflows, and execution tracking. Handlers remain an interface layer; business rules are handled by dedicated application services.

DTOs and handlers are used to generate the OpenAPI specification with utoipa. Tests must verify that actual responses remain consistent with the published contract.

### 3.2 Authentication and service connections

- Local authentication verifies passwords hashed with Argon2id.
- Identity-provider sign-in uses OIDC, with `state` and `nonce` validation.
- Authorization granted to third-party services uses OAuth 2.0; PKCE is used when supported by the provider.
- Third-party tokens are encrypted by the application before persistence. The key comes from secure environment configuration or a secrets manager.
- Expiration, renewal, and revocation are handled by the back-end because workflows run without an active client session.

External identities are linked to local accounts through a uniqueness constraint on the provider and OIDC subject. An OAuth connection is distinct from a sign-in identity.

### 3.3 Workflow management and validation

A workflow consists of a trigger, a chain of reactions, and at most one condition. There is no structural maximum on the number of reactions. Nodes and their connections are persisted; each node contains configuration specific to the relevant service.

When a workflow is saved, the server validates:

- the workflow structure and connections between nodes;
- the number and role of nodes according to the project requirements;
- the expected configuration fields for each node;
- the data keys declared and used between nodes.

Data substitutions are restricted to declared keys. They must never interpret or execute user-provided code.

### 3.4 Event detection and execution engine

Service adapters detect events (using webhooks or polling depending on provider capabilities) and pass them to the runtime. For each occurrence, the server:

1. records a stable event identity;
2. ignores an event already recorded for the relevant workflow;
3. creates or schedules a persisted execution;
4. has a worker claim the job;
5. evaluates the trigger and, where applicable, the condition;
6. executes reactions in order and persists the execution state and result.

Deduplication relies on a database uniqueness constraint, not solely on a process's memory. Workers claim executions in a transaction using `SELECT … FOR UPDATE SKIP LOCKED`, preventing them from processing the same row at the same time. The detailed retry policy, event-key retention period, and choice between polling and webhooks still need to be specified and validated.

## 4. Data and persistence

PostgreSQL is the source of truth. Diesel, with diesel-async, a connection pool, and diesel_migrations, provides data access and versioned migrations.

The logical model includes at least:

| Entity | Role |
| --- | --- |
| User | Local account and settings required by the application |
| External identity | Link between an account and an OIDC provider |
| Service connection | Encrypted OAuth tokens, provider, expiration, and renewal state |
| Workflow | Owner, status, and workflow metadata |
| Node and connection | Trigger, condition, or reaction; JSONB configuration and order/connections |
| Event and execution | Idempotency key, status, timestamps, attempts, and execution result |

Relationships and uniqueness constraints protect the integrity of accounts, connections, workflows, and events. JSONB is reserved for node-specific configuration; it does not replace the workflow's structural relationships. PostgreSQL roles for the application and migrations are separate, and the application account is not a superuser.

Redis is not required for the MVP. It may be considered later as a cache or supplementary queue, but PostgreSQL remains the source of truth.

## 5. Security and reliability

- Hash passwords with Argon2id; never log or return them.
- Use parameterized queries through Diesel.
- Encrypt persisted OAuth tokens and keep the encryption key outside the database.
- Validate `state`, PKCE when available, and the OIDC `nonce`.
- Check authorization for every operation involving an account or workflow.
- Apply uniqueness constraints and transactions to idempotency and job-claiming operations.
- Log state changes and diagnostically useful errors without exposing secrets.
- Audit Rust dependencies in CI and keep `Cargo.lock`.

## 6. Deployment and operations

Docker Compose provides a reproducible environment containing at least the back-end and PostgreSQL. Migrations are run with the dedicated role before the application uses the schema. Secrets are not built into the image or committed to version control.

Images and the build process must remain reproducible. Caching Rust dependencies and limiting build parallelism can reduce build costs on shared machines.

## 7. Decisions and items to demonstrate

The selected stack is Rust, actix-web, tokio, utoipa, Diesel/diesel-async, and PostgreSQL. Evidence required before considering the architecture validated includes:

- a concurrency test showing that two workers do not claim the same execution;
- a test that replays an event and demonstrates deduplication;
- a contract test between the served OpenAPI specification and actual responses;
- a substitution test that rejects undeclared keys and does not evaluate code;
- an OAuth/OIDC flow and verification that tokens are encrypted at rest;
- a load measurement documenting the tool, parameters, hardware, throughput, and memory.

These decisions are the initial proposals. Proofs of concept must validate them and specify the remaining open parameters, particularly the maximum number of attempts, retry delays, and event-key retention period.
