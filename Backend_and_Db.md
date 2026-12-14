# AREA – Back-end and Persistence Technology Selection

Milestone 1 (Plan) · Author: PEIRANO Armel · Scope: application server and database (the web and mobile clients are covered by their own documents)

## 1. What the subject asks of the server

The choice is driven by the requirements of the subject, not by taste. These are the ones that constrain the back-end and the database.

| Requirement (from the subject) | Technical consequence |
| --- | --- |
| Business logic lives on the server; clients are presentation only | A standalone HTTP API, no full-stack framework (explicitly discouraged) |
| OpenAPI description served with a browsable UI, plus a test that fails when implementation and description disagree | Tooling that generates the spec from the code, so the contract cannot silently drift |
| Local login and OIDC login; OAuth 2.0 for third-party services; delegated credentials stored for unattended hooks | Mature OAuth2/OIDC libraries, safe password hashing, encrypted storage of tokens, a token refresh lifecycle |
| Hooks detect Actions and start workflows without any client open; the same occurrence must not be treated as new indefinitely | A background runtime next to the API, persisted event identity, and atomic claiming of work |
| Workflows: one trigger, a chain of reactions, at most one condition, no structural maximum on reactions; node data keys declared and validated on save | A relational core for the graph and a flexible column type for per-node configuration |
| Reproducible build with Docker Compose | Small, predictable images and a database with an official image |
| Security is an explicit selection criterion | Memory safety, dependency hygiene, parameterised queries, secrets handling |

## 2. Back-end language and framework

### 2.1 Candidates

Full-stack frameworks are excluded by the subject, so every candidate is an API-only stack.

1. Rust with actix-web
2. Rust with axum
3. Go with chi or Gin
4. TypeScript on Node with Fastify or NestJS
5. Python with FastAPI

### 2.2 Comparison

Ratings are qualitative (++ strong, + good, o neutral, − weak) and come from documentation and prior experience. Rows marked *to measure* will be backed by the proofs of concept in section 5 before the document is final.

| Criterion | Rust / actix-web | Rust / axum | Go | Node / TS | Python / FastAPI |
| --- | --- | --- | --- | --- | --- |
| Throughput and memory use (*to measure*) | ++ | ++ | + | o | − |
| Memory safety and data-race safety | ++ (compile time) | ++ (compile time) | + (memory safe, races possible) | o | o |
| Type strictness for workflow data and errors | ++ | ++ | + | + (TS, erased at runtime) | o |
| OpenAPI generated from code | + (utoipa) | + (utoipa) | + | ++ | ++ |
| OAuth 2.0 and OIDC libraries | + (oauth2, openidconnect crates) | + | ++ | ++ | + |
| Background hooks in the same process | + (tokio tasks) | + (tokio tasks) | ++ (goroutines) | o | o |
| Container footprint | + (single binary, slow builds) | + | ++ | o | o |
| Learning curve and delivery speed | − | − | ++ | ++ | ++ |
| Existing experience in the team | ++ (prior actix-web + utoipa work) | o | o | + | o |
| Supply-chain exposure | + | + | + | − (large npm tree) | o |

### 2.3 Decision

**Rust with actix-web on the tokio runtime.**

Why, in order of weight:

1. **Correctness and security by construction.** The server stores third-party credentials and runs unattended code paths. Rust removes whole classes of memory and concurrency bugs at compile time, and its type system lets workflow node outputs, error cases and missing values be modelled explicitly instead of discovered at runtime.
2. **One runtime for API and hooks.** Hooks, the workflow engine and the HTTP server can share tokio, with no external scheduler required for the MVP.
3. **Contract-first-enough API.** utoipa generates the OpenAPI document from the handlers and DTOs; a test can compare the served document to real responses, which is what the subject requires.
4. **Efficiency.** Rust is in the same performance class as C and C++ and has no garbage collector, so memory use stays low. This matters less than points 1–3: the server is mostly I/O-bound (HTTP, database, third-party APIs), so raw speed will rarely be the bottleneck. The claim will be confirmed with a measurement rather than assumed (section 5).
5. **Ecosystem and prior work.** Mature crates exist for every building block needed (serde, reqwest, oauth2, openidconnect, argon2, tracing), and the author has already built an actix-web and utoipa back-end for the Dashboard project, which lowers integration risk.

actix-web versus axum: both are production-grade and close in capability. actix-web is retained because of existing experience and its large ecosystem; this is a pragmatic tie-break, not a technical win, and it is recorded as such.

### 2.4 Costs we accept

- A steeper learning curve, slower compile times than Go or TypeScript, and heavy CPU use while compiling (about 700% on the author's machine, seven cores busy). Once built, the binary is a single stable artifact. Mitigation: Docker layer caching for dependencies, CI build cache, a cap on build parallelism (cargo -j) on shared machines, and keeping the back-end code focused on business logic and glue.
- The ecosystem moves quickly. Mitigation: pin versions through Cargo.lock and review updates with a dependency audit (section 4.3).
- Teammates working on the clients cannot share types with the server. Mitigation: the OpenAPI document is the contract, and client types can be generated from it.

## 3. Data access layer

| Option | Strengths | Weaknesses |
| --- | --- | --- |
| Diesel (with diesel-async) | Query DSL checked at compile time against a schema generated from migrations; strong support for PostgreSQL types; no hidden queries; needs about as little code as sqlx in practice | Synchronous by default, so an async wrapper or pool is needed; DSL has a learning curve |
| SeaORM | Async-native, familiar ORM style | More checks happen at runtime; in previous hands-on use it needed much more preparation code than Diesel |
| sqlx | Async, plain SQL checked against a live database at compile time | Used before and liked, but it is not an ORM: no query builder or model mapping, so more manual work; CI needs a database or an offline query cache |

**Decision: Diesel**, with diesel-async and a connection pool so that database calls do not block the tokio workers, and diesel\_migrations for versioned schema changes. Compile-time checking of queries and the generated schema fit the goal of catching mistakes before they reach the running hooks. The choice also rests on hands-on use of the alternatives on earlier projects: sqlx was pleasant but is not an ORM, SeaORM demanded much more preparation code, and Diesel needs about as much code as sqlx while keeping the ORM layer.

## 4. Persistence

### 4.1 Candidates

Diesel supports PostgreSQL, MySQL and SQLite, so those are the relational options in scope. MongoDB is included as the non-relational alternative, although it would not go through Diesel.

### 4.2 Comparison

| Criterion | PostgreSQL | MySQL / MariaDB | SQLite | MongoDB |
| --- | --- | --- | --- | --- |
| Relational integrity (users, linked identities, connections, workflows, runs) | ++ | ++ | + | − |
| Flexible per-node configuration | ++ (JSONB, indexable) | + (JSON) | o (JSON text functions) | ++ |
| Event deduplication (unique key plus INSERT … ON CONFLICT) | ++ | + (different syntax) | + | + |
| Safe concurrent work claiming for hooks (SELECT … FOR UPDATE SKIP LOCKED) | ++ | + | − (single writer) | o |
| Rich types (enums, arrays, UUID, timestamptz) | ++ | + | − | n/a |
| Diesel support depth | ++ | + (no RETURNING in Diesel's MySQL backend) | + | none |
| Security features (roles, row-level security, pgcrypto) | ++ | + | − (file based, no roles) | + |
| Docker Compose fit | ++ official image | ++ | ++ (no server) | ++ |
| Backup and restore tooling | ++ | ++ | + | + |

### 4.3 Decision

**PostgreSQL.** It is the most capable of the databases Diesel supports, and the capabilities are directly tied to AREA requirements rather than to feature count:

- **Workflow model.** The graph (workflows, nodes, successors) is relational, while each node's service-specific configuration and declared output keys fit in JSONB without schema changes per connector. Nothing in the model caps the number of reactions.
- **Hooks without duplicates.** A unique constraint on (workflow, event key) combined with INSERT … ON CONFLICT DO NOTHING makes event identity a database guarantee. SELECT … FOR UPDATE SKIP LOCKED lets several workers claim runs without double execution, and keeps the door open for asynchronous execution and retries.
- **Credentials and identities.** A unique constraint on (provider, subject) links external OIDC identities to local users; OAuth tokens are stored encrypted by the application (key from the environment or a secret store), with expiry and refresh state in dedicated columns.
- **Least privilege.** Separate database roles for the application and for migrations; no superuser in the application connection.

Why not the others: SQLite has a single writer and lives in a file, which is a poor fit once the API and the hook workers are separate processes. MySQL would work, but the Diesel backend offers fewer types and no RETURNING, which complicates insert-and-read flows. MongoDB would give up relational integrity for users, identities and connections and cannot be used through Diesel.

Redis may be added later as a cache or queue, but it is not needed for the MVP and is not a source of truth.

## 5. Practical evidence

The subject requires choices to be supported by exploratory code. Nothing below is claimed as proven until the status is filled in with a link and a result.

| Proof of concept | What it demonstrates | Status |
| --- | --- | --- |
| Dashboard back-end (actix-web, utoipa, PostgreSQL, one external service) | Stack integration and OpenAPI generation already work together | Working per the author: actix-web, Diesel and PostgreSQL run together, OpenAPI is generated by utoipa and served, health endpoints respond. |
| Diesel migration, insert and query against PostgreSQL in Docker Compose | Schema generation and compile-time checked queries | Working: initial migration and Diesel schema run against PostgreSQL. |
| Two workers claiming rows with SKIP LOCKED | No double execution | Partial: diesel-async workers on tokio run without issues so far. TODO: demonstrate the SKIP LOCKED claim with two workers and no double execution |
| Event insert with ON CONFLICT on a unique key, replayed twice | Deduplication of hook events | Partial: unique keys are already enforced by PostgreSQL and by the middleware (unique mail and UUID on users, refresh tokens table, oauth\_connections table). TODO: replay test on a hook events table |
| OAuth 2.0 authorization code flow with one real provider, tokens encrypted at rest | Delegated access lifecycle | Working: authorization code flow tested with the SoundCloud API, connections stored in oauth\_connections. |
| OIDC login with an external provider | Identity linking to a local user | Working: OIDC login implemented. |
| Email confirmation of new accounts | Account creation and confirmation, as the subject requires | Partial: a link is already sent at registration. TODO: add a code sent at connection |
| Template substitution that rejects undeclared keys and never evaluates code | Safe data mapping between nodes | TODO |
| OpenAPI served and compared to real responses in a test | Contract enforcement | Partial: OpenAPI generated by utoipa and served with a browsable interface, health endpoints respond. TODO: contract test comparing the served spec with real responses, planned once the services are connected |
| Load test of a simple endpoint (tool and parameters recorded) | Throughput and memory figures for section 2.2 | TODO: record numbers, hardware and tool |

## 6. Security notes

- Passwords hashed with Argon2id; never logged or returned.
- All queries parameterised through Diesel; no string-built SQL.
- OAuth and OIDC flows use state, PKCE where the provider supports it, and OIDC nonce validation.
- Third-party tokens encrypted at rest, with a rotation and revocation path documented in the persistence model.
- Dependencies audited in CI (cargo audit or cargo deny) and locked with Cargo.lock.
- The template engine substitutes data only and never evaluates user-supplied code.

## 7. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Rust learning curve and compile times | Slower iteration | Cached builds in CI; keep modules small; pair on hard borrow-checker issues |
| Diesel is synchronous at its core | Blocked workers under load | diesel-async with a pool; measured in the load test |
| Third-party OAuth approval delays | Fewer demo-able services | Pick services that grant access without review, keep a fallback recording |
| Estimate of implementation effort too optimistic | Missed MVP | Break the back-end into scheduled tasks in the task breakdown, including OAuth, OIDC, hooks and OpenAPI tests |

## 9. Revision history

| Date | Change | Reason |
| --- | --- | --- |
| 2026-12-02 | First version | Milestone 1 |
