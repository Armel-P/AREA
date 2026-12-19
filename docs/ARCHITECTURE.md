# Backend architecture: Page setups, Acts and Reacts

## Scope

The dashboard is configured through **page setups**. A user can own multiple
setups. The backend persists each setup and its JSON configuration; the
frontend decides which setup is currently selected or marked as its default.

The backend does not store a `is_default` flag and does not decide which setup
the frontend should display by default.

The old `users.dashboard_map` field and its map-specific API/query/model code
have been removed.

## Database

The `page_setups` table contains:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | UUID | Setup identifier |
| `user_id` | UUID | Owner (`users.id`, cascading delete) |
| `name` | VARCHAR(255) | User-visible setup name |
| `config` | JSONB | Acts, Reacts, and connections |
| `created_at` | TIMESTAMPTZ | Creation timestamp |
| `updated_at` | TIMESTAMPTZ | Last modification timestamp |

A user can have any number of page setups. Deleting a user cascades to their
page setups.

## JSON configuration

The `config` column stores a graph. It has two top-level arrays:

- `nodes`: function instances placed in the page.
- `links`: connections between function instances.

There is deliberately no format version field.

### Example

```json
{
  "nodes": [
    {
      "id": "act_send_email",
      "type": "act",
      "function": "send_email",
      "config": {
        "to": "person@example.com",
        "subject": "Hello"
      },
      "position": {
        "x": 120,
        "y": 180
      }
    },
    {
      "id": "react_email_result",
      "type": "react",
      "function": "email_result",
      "config": {},
      "position": {
        "x": 480,
        "y": 180
      }
    }
  ],
  "links": [
    {
      "id": "link_send_to_result",
      "from": {
        "node": "act_send_email",
        "output": "result"
      },
      "to": {
        "node": "react_email_result",
        "input": "data"
      }
    }
  ]
}
```

### Nodes

Each node represents one configured instance of a backend function.

| Property | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Unique node ID inside this page setup |
| `type` | Yes | `act` or `react` |
| `function` | Yes | Stable registered function name |
| `config` | Yes | Function-specific configuration object |
| `position` | No | Frontend canvas position (`x`, `y`) |

`id` identifies an instance. `function` identifies the implementation. This
allows the same function to appear more than once in a setup with different
configuration.

An **Act** is an operation that initiates work, such as triggering an n8n
workflow. A **React** is an operation that handles, transforms, or exposes
data/results from a workflow for the dashboard. The exact execution contracts
will be defined alongside the Act and React service interfaces.

### Links

Each link connects one node output to another node input.

| Property | Meaning |
| --- | --- |
| `id` | Unique link ID inside this page setup |
| `from.node` | Source node ID |
| `from.output` | Output name exposed by the source function |
| `to.node` | Destination node ID |
| `to.input` | Input name accepted by the destination function |

A link describes data flow; it does not itself execute a function. The backend
will use the referenced function contracts to validate compatible outputs and
inputs when the execution layer is implemented.

### Configuration validation rules

When validating a page setup, the backend should enforce at least:

1. `nodes` and `links` are arrays.
2. Every node has a non-empty `id`, a valid `type`, a registered `function`,
   and an object-valued `config`.
3. Node IDs are unique within the setup.
4. Every link ID is unique within the setup.
5. Every `from.node` and `to.node` references a node in `nodes`.
6. The referenced source exposes the named output and the destination accepts
   the named input.
7. Only supported node types (`act` and `react`) are accepted.

Rules about whether cycles are allowed, whether an Act can connect to another
Act, and whether a React can accept multiple incoming links depend on the
execution model. They should be specified when the first Act and React
implementations are designed, rather than guessed by the persistence layer.

The save endpoint currently persists the supplied JSON. Full graph validation
belongs in the next service/execution refactoring step.

## API

All endpoints below require the existing JWT authentication middleware. The
authenticated user ID is taken from the refresh-token/session context; clients
cannot choose another owner.

### Save or update a setup

`POST /api/user/page-setup/save`

Create a setup by omitting `id`:

```json
{
  "name": "My automation page",
  "config": {
    "nodes": [],
    "links": []
  }
}
```

Update a setup by including its existing `id`:

```json
{
  "id": "b5e31d72-8a5c-4c93-bb0b-9a2cde1d6e33",
  "name": "My updated page",
  "config": {
    "nodes": [],
    "links": []
  }
}
```

The endpoint returns the saved page setup. An update is scoped by both setup
ID and authenticated user ID; a user cannot update another user's setup.

### Delete a setup

`DELETE /api/user/page-setup/{id}`

Deletes only when the setup belongs to the authenticated user. Returns `404`
when the setup does not exist or belongs to someone else.

## Frontend responsibilities

- Decide which page setup is currently selected.
- Store the preferred/default setup selection on the frontend if needed.
- Manage visual layout and node positions.
- Build and edit the graph configuration.
- Send the full configuration when saving a setup.

The backend owns persistence, ownership checks, and (in the upcoming
execution layer) validation and execution of Act/React functions.


## Page setup API

All page setup routes require the authenticated user's bearer token:

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/user/page-setup/save` | Create a page setup, or update one when `id` is supplied in the body. |
| `GET` | `/api/user/page-setup` | List the current user's page setup IDs and names. |
| `GET` | `/api/user/page-setup/{id}` | Fetch one complete page setup, including its JSON configuration. |
| `DELETE` | `/api/user/page-setup/delete/{id}` | Delete one page setup owned by the current user. |

The list endpoint deliberately returns only each setup's `id` and `name`, so a
frontend can show a page selector without downloading every graph. Fetch the
selected setup by ID when its full configuration is needed. A setup ID is always
scoped to the authenticated user; knowing another user's UUID does not grant
access to their setup.

The query layer also exposes `delete_page_setups`, which deletes all page setups
for a supplied user ID. This is intended for backend maintenance or account-level
operations; the public page setup API only exposes deletion of an individual setup.
