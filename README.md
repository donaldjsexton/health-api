# DemoMed Healthcare API Assessment (TypeScript + React)

Next.js (React) app that:

- Fetches all patients from the paginated DemoMed REST API (with retry/backoff).
- Computes the required alert lists using the rubric.
- Displays results in the UI.
- Submits the alert lists back to the assessment endpoint.

## Setup

```bash
npm install
npm run dev
```

Create a `.env.local` file:

```bash
DEMOMED_API_KEY="your-key-here"
```

Then open `http://localhost:3000` and click **Load patients**.

### Node.js version

Use Node.js 18/20/22 (LTS). Next.js 14 dev mode is unstable on Node 23+.

## Notes

- The UI uses `useState`, `useEffect`, and `Array.map` to fetch, compute, and render results.
- The app proxies requests through Next.js route handlers (`app/api/*`) to avoid browser CORS issues and to centralize retry/backoff behavior.
