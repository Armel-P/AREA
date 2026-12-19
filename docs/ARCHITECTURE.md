# Backend architecture: Acts and Reacts

This backend no longer exposes widgets. A provider registers **Acts** and/or **Reacts**. A page setup stores instances of those functions and the links between them.

## Provider registration

Each provider implements `services::traits::Service`:

- `name()` and `label()` identify the provider.
- `services()` is the single registration function. It returns one `ServiceSpec` containing the provider's `acts` and `reacts` documentation (`FunctionSpec` entries).
- `execute_act()` executes one polling pass and returns JSON (normally an array of event objects).
- `execute_react()` receives an event and returns `true` when the action succeeded or `false` when it did not.
- `auth()` optionally declares OAuth. Providers without OAuth can still implement Reacts.

The `Registry` (in `services/registry.rs`) owns the provider instances, returns the service documentation and dispatches function calls to the selected provider. A function is identified by the pair `(service, function)`.

## Service documentation API

`GET /api/services` returns the registered providers, whether they require OAuth, and the available Act/React specs. This is the documentation the frontend should use when building a page setup.

OAuth routes are under `/api/services`:

- `POST /connect/{service}` starts OAuth for providers that declare OAuth.
- `GET /connect/{service}/callback` completes OAuth.
- `GET /connected/{service}` checks a provider connection.
- `DELETE /connect/{service}` disconnects a provider.

Discord's current proof-of-concept React uses a Discord webhook and therefore does not require OAuth.

## Page setup JSON

A page setup's `config` is a JSON object with `nodes` and `links` arrays. There is intentionally no schema version field for this school project.

```json
{
  "nodes": [
    {
      "id": "soundcloud-feed",
      "type": "act",
      "service": "soundcloud",
      "function": "new_activity",
      "config": {}
    },
    {
      "id": "discord-notification",
      "type": "react",
      "service": "discord",
      "function": "send_message",
      "config": {}
    }
  ],
  "links": [
    {
      "from": { "node": "soundcloud-feed", "output": "event" },
      "to": { "node": "discord-notification", "input": "event" }
    }
  ]
}
```

### Node fields

| Field | Meaning |
|---|---|
| `id` | Unique node identifier within this page setup. |
| `type` | Exactly `act` or `react`. |
| `service` | Provider key registered in the backend, e.g. `soundcloud` or `discord`. |
| `function` | Function ID declared in that provider's `services()` spec. |
| `config` | Function-specific JSON configuration. Defaults to `{}`. |

### Link fields

| Field | Meaning |
|---|---|
| `from.node` | ID of the source Act node. |
| `from.output` | Optional name of the Act output (reserved for future typed outputs). |
| `to.node` | ID of the destination React node. |
| `to.input` | Optional name of the React input (reserved for future typed inputs). |

Current validation rules:

- Node IDs must be non-empty and unique.
- Every node's provider and function must exist in the registry.
- A page setup must contain at least one Act.
- Every link must reference existing nodes.
- Links must go from an Act to a React.
- Every Act must be connected to at least one React.

The manager currently passes the event to the React as:

```json
{ "event": { "...": "Act output" }, "config": { "...": "React node config" } }
```

`output` and `input` are documented in the JSON but are not yet used to transform or select fields. Each Act currently emits JSON events and each linked React receives the full event.

## Activation lifecycle

Saving a page setup only persists its name and JSON. It does not start background work.

- `POST /api/user/page-setup/{id}/activate` validates the JSON, verifies registered functions, checks required OAuth connections and starts the page's Act polling loops.
- `POST /api/user/page-setup/{id}/deactivate` stops those loops.
- Deleting a page setup also asks the manager to stop its loops first.

The manager is currently in-memory and shared between Actix workers. Each activated setup has one task. Acts are polled every 60 seconds. On the first successful poll for each Act, the manager records the existing feed as a baseline; only subsequently observed new event IDs are dispatched. Duplicate IDs are ignored for the lifetime of that activation.

This is a development implementation: active state and deduplication are lost on backend restart. A production deployment would need persistent execution state and a worker/recovery strategy.

## First proof of concept

### SoundCloud Act: `soundcloud.new_activity`

Polls `GET /me/feed?limit=50` using the authenticated SoundCloud connection. It returns feed entries as JSON events with an ID, activity type, timestamp, actor and origin. The manager baselines the first response and dispatches newly seen events.

### Discord React: `discord.send_message`

Posts a message to the Discord webhook configured by the backend environment variable `DISCORD_WEBHOOK_URL`. For this first proof of concept, the destination is configured globally rather than per page setup. The React formats the incoming SoundCloud event into a readable message. The HTTP success status determines its boolean result.

Do not commit the webhook URL: it is a secret and anyone possessing it can post to its channel.
