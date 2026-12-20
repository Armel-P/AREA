# AREA

## Getting Started

### Requirements

Make sure you have the following installed:

- [Docker](https://docs.docker.com/get-docker/)
- [Docker Compose](https://docs.docker.com/compose/)
- [Rust](https://www.rust-lang.org/tools/install) (needed for database migrations and generating the admin password hash)
- [Diesel CLI](https://diesel.rs/guides/getting-started) with PostgreSQL support

### 1. Configure environment variables

Duplicate `.env.example` and rename the copy to `.env`:

```bash
cp .env.example .env
```

Your `.env` should contain:

```dotenv
SERVER_PORT=8080
SERVER_HOST=0.0.0.0

POSTGRES_PASSWORD=change-me
DATABASE_PORT=5432
DATABASE_URL=postgres://area:${POSTGRES_PASSWORD}@postgres:${DATABASE_PORT}/area

ADMIN_MAIL=admin@gmail.com
ADMIN_NAME=admin
ADMIN_PASSWORD_HASH="$$argon2id$$"

MAILPIT_PORT=8025
SMTP_PORT=1025
SMTP_FROM="Area <no-reply@area.local>"

RUST_LOG=info

SECRET=secret-here
TOKEN_ENCRYPTION_KEY=<64 hex chars>

SOUNDCLOUD_CLIENT_ID=soundcloud-id
SOUNDCLOUD_CLIENT_SECRET=soundcloud-secret

DISCORD_BOT_TOKEN=discord-bot-token
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/your-webhook-id/your-webhook-token
```

Fill in all required secrets and credentials before continuing.

**Important:**
- `POSTGRES_PASSWORD`: choose a secure database password.
- `SECRET`: use a secure random secret for token signing.
- `TOKEN_ENCRYPTION_KEY`: generate a 32-byte (64 hexadecimal characters) encryption key.
- `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET`: obtain these from your SoundCloud application credentials.
- `DISCORD_BOT_TOKEN`: bot token for reading messages from the Discord channel selected in a workflow.
- `DISCORD_WEBHOOK_URL`: webhook URL for posting workflow reactions. Keep both Discord credentials private.
- `ADMIN_PASSWORD_HASH`: generate an Argon2 password hash using the instructions below.

Never commit your actual `.env` file to Git.

### 2. Generate the administrator password hash

The initial administrator is created during database initialization.

Generate an Argon2 hash with:

```bash
cd backend
cargo run --bin hash_password -- --hash <PASSWORD>
```

For example:

```bash
cargo run --bin hash_password -- --hash admin
```

Copy the resulting hash into `ADMIN_PASSWORD_HASH` in `.env`.

The CLI automatically doubles `$` characters in its output for Docker Compose compatibility. Paste the output directly into `.env`.

**Note:** The resulting hash corresponds to the password you supplied. Change the example password before using the application outside local development.

### 3. Initialize the project

Once `.env` is configured and the administrator hash has been generated, return to the project root and run:

```bash
./init
```

The initialization script:

1. Starts PostgreSQL.
2. Waits for the database to become healthy.
3. Runs Diesel migrations to create/update the database schema.
4. Seeds the initial administrator account.

Initialization is idempotent: existing migrations are not reapplied, and an existing administrator email is not overwritten by the seed script.

### 4. Start the project

Build and start the application:

```bash
./run
```

This builds the frontend and backend Docker images and starts the services using Docker Compose.

The interface has a dark/light toggle. Two extra themes can be enabled at start-up:

```bash
./run --kermit
./run --go
```

Run `./run` without a flag to go back to the standard themes.

### 5. Access the services

| Service | URL |
|---|---|
| Area | http://localhost:8080 |
| Mailpit Web UI | http://localhost:8025 |
| PostgreSQL | localhost:5432 |

Ports can be changed through `.env`.

---

## Useful Commands

Start the application:

```bash
./run
```

Stop the services:

```bash
docker compose down
```

View application logs:

```bash
docker compose logs -f app
```

View all service logs:

```bash
docker compose logs -f
```

Run database migrations again:

```bash
./init
```

**Warning:** Do not use `docker compose down -v` or `./clean` unless you intentionally want to delete the persistent PostgreSQL volume and all database data.

---

## Notes

- PostgreSQL data is persisted through the `postgres_prod_data` Docker volume.
- Database schema changes must be implemented through Diesel migrations.
- The initial administrator is created by `seed.sql`.
- The seed operation does not reset an existing administrator's password.
- `.env` contains sensitive credentials and must never be committed.
- The `hash_password` binary is a helper for generating Argon2 password hashes; it does not start the dashboard application.
