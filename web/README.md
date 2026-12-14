# AREA web client

The web client uses React, TypeScript, Vite, and React Router. It communicates
with the backend through the `/api` HTTP endpoints.

## Development

```bash
npm install
npm run dev
```

Vite serves the application at `http://localhost:5173/`.
During development, `/api` requests are proxied to the backend at
`http://localhost:8080`.

## Production build

```bash
npm run build
npm run preview
```
