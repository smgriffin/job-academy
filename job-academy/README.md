# Job Academy

A personal career skill tree builder. Paste real job descriptions for the roles you're targeting; it extracts the skills, weights them by frequency across JDs, and builds a visual skill tree you fill in with credentials and milestones.

The tree is the artifact. The LLM proposes; you dispose.

See [CLAUDE.md](../CLAUDE.md) for the full constitution: principles, data model, math, architecture, and ship criteria.

## Stack

Vite + React + TypeScript (strict), Tailwind, React Flow, Zustand, Dexie (IndexedDB), Zod, Vitest. Static deploy on Vercel — no backend.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tree-math + LLM parser + storage tests
npm run build
```

## Privacy

All data is local to the browser. API keys, JDs, skills, credentials — nothing leaves your machine except direct calls to the LLM provider you configure.
