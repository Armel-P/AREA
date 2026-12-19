# Administration area

The administration area lets an administrator list, search, filter, block and unblock users from the web client. It is the start of the `ENG-ADMIN` feature: section 5 lists what is done and what is missing.

## 1. Access

| Visitor | Result when opening `/admin` |
| --- | --- |
| Not logged in | Redirected to `/login` |
| Normal user | Redirected to `/dashboard` |
| Administrator | The administration page |

Administrators use the same login page as everyone else. After login, they are sent to `/admin`, and an "Admin" link is shown in the top bar. They log out from `/profile`.

These redirections only guide the visitor. The protection is on the server: every `/api/admin` route requires a valid token (`jwt_auth`) and reads the role from the database (`admin_check`).

The first administrator is created by `seed.sql`, from `ADMIN_MAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD_HASH` in `.env`. See the README for the commands. The interface cannot promote a user to administrator.

## 2. Using the page

- **List:** 20 users per page, most recent first.
- **Search:** by part of a name or email, up to 50 results.
- **Status filter:** All, Active or Blocked. It also applies to the search, and the number next to "Users" follows it.
- **Block:** a dialog asks for a message. "Block user" stays disabled until the message contains text (500 characters maximum). Cancel or Escape closes the dialog without blocking.
- **Unblock:** immediate, without a message.

Administrators cannot block their own account from the page.

## 3. Effect of blocking

A blocked user can no longer log in: the server answers `401` with "User is blocked". The account and its data are kept.

A user who is already logged in is not disconnected at once. Reloading the page ends the session, because the server refuses to issue a new token. Until then, the current token stays valid for up to one day.

## 4. API

All routes need the header `Authorization: Bearer <access_token>`.

| Route | Input | Success |
| --- | --- | --- |
| `GET /api/admin/users/count` | Query: `active` (optional) | `{ "value": 12 }` |
| `POST /api/admin/users/list` | `{ "begin": 0, "end": 20, "active": true }` | Array of users |
| `POST /api/admin/users/search` | `{ "search": "doe", "limit": 50, "active": false }` | Array of users |
| `PATCH /api/admin/switch_active/{id}` | None read by the server | `{ "message": "User blocked successfully" }` |
| `GET /api/admin/is_active/{id}` | None | `{ "value": true }` |
| `GET /api/admin/is_admin/{id}` | None | `{ "value": false }` |

- `active` is optional everywhere: `true` for active users, `false` for blocked users, omitted for all.
- `begin` is included and `end` is excluded.
- `switch_active` reverses the current status: it blocks an active user and unblocks a blocked one.

A user is returned without the password hash or any third-party token:

```json
{
  "id": "7b0c8a52-3c1e-4c55-9a53-0d7d6f0f2a11",
  "admin_level": false,
  "active": true,
  "mail": "jane@example.com",
  "name": "Jane Doe",
  "created_at": "2026-12-19T10:00:00Z"
}
```

| Error | Meaning |
| --- | --- |
| `400` | `begin` is negative, or `end` is not greater than `begin` |
| `401` | Missing or invalid token |
| `403` | The user is not an administrator |
| `404` | Unknown user, or session no longer in the database |

## 5. `ENG-ADMIN` progress

| Acceptance criterion | Status | Where to see it |
| --- | --- | --- |
| An administrator role protects the area, and a normal user is refused | Done | `/admin` and any `/api/admin` route with a normal account |
| Administrators can inspect and disable users; a disabled user can no longer authenticate | Done for new logins; an open session can last up to one day | `/admin`, then `/login` with the blocked account |
| Administrators can inspect and disable services, and AREA that depend on them stop | Missing | |
| Administrators can inspect users' AREA without seeing third-party tokens | Missing | |
| Administrative actions are recorded with their author and time | Missing | |

Other known limits:

- **The blocking message is not saved.** The web client sends it as `{ "message": "..." }`, but the server ignores it and does not require it.
- The server does not stop administrators from blocking their own account, or another administrator, through the API.

## 6. Demonstration

1. Log in as the administrator: the administration page opens.
2. Block a test account with a message, then select "Blocked": the account is listed.
3. In a private window, log in with that account: "User is blocked" is displayed.
4. Unblock the account and log in again: it works.
5. With the normal account, open `/admin`: the dashboard opens instead.
6. Call `GET /api/admin/users/count` with the token of the normal account: the server answers `403`.

## 7. Code

| File | Role |
| --- | --- |
| `web/src/pages/AdminPage.tsx` | Page, filters and blocking dialog |
| `web/src/routing/RouteGuards.tsx` | `AdminRoute` and redirection after login |
| `backend/src/api/admin.rs` | Routes |
| `backend/src/api/helpers/mod.rs` | `admin_check` |
| `backend/src/queries/users.rs` | Database queries |
