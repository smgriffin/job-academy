# CLAUDE.md — Job Academy

This document is the **constitution** of Job Academy. It defines what the app is, what it isn't, the principles that guide every decision, and the architecture that supports those principles.

When implementing features, consult this document first. When this document is wrong, update it before changing code. When in doubt, prefer the principle over the convenience.

---

## 1. Purpose

Job Academy is a **personal career skill tree builder**. It helps the user map a path from where they are today to a set of target job titles by:

1. Ingesting real job descriptions for those target roles.
2. Extracting and organizing the skills those roles require, weighted by frequency.
3. Letting the user attach credentials (courses, projects, books, milestones) to skills and track progress toward filling each skill.
4. Visualizing the whole picture as a single interconnected tree, inspired by video game skill trees and Math Academy's mastery model.

The tree is **the artifact**. Every feature exists to make the tree more useful, more accurate, or easier to navigate.

---

## 2. Non-goals (v1)

These are out of scope. Do not build them. Do not architect for them.

- Multi-user, sharing, collaboration
- Cloud sync, accounts, authentication
- Mobile-optimized UI (must work on mobile but not optimized)
- Resume parsing or matching
- Job board integration, job recommendations
- Salary data, market data, anything pulled from external sources beyond the user's pasted JDs
- Suggesting job titles to target (the user brings the targets)
- LLM-suggested credentials (v2)
- Spaced-repetition todo generation (v3)
- Any analytics, telemetry, or tracking
- Any backend service beyond static file hosting

---

## 3. Core principles

These are non-negotiable. They take precedence over feature requests, convenience, and cleverness.

### 3.1 The user owns the tree
The LLM proposes; the user disposes. Every extracted skill, suggested merge, suggested hierarchy, and suggested credential weight enters a **review queue** before touching the tree. Nothing auto-applies. The user clicks accept, reject, or edit.

### 3.2 Local-first, cloud-never
All user data lives in the user's browser (IndexedDB). Vercel hosts static files only. No analytics, no telemetry, no sync, no server. If a future version adds cloud sync, it must be opt-in and explicit.

### 3.3 The LLM is a librarian, not an oracle
The LLM organizes what the user gives it. It does not decide what's important. **Bubble size is determined by frequency in the user's JDs, not by what the LLM thinks should matter.**

### 3.4 Parsing is a discrete event
LLM calls happen only when the user explicitly triggers them. No background calls, no ambient reprocessing, no surprise costs.

### 3.5 Cost transparency
Every LLM call shows a cost estimate before execution and requires user confirmation. A running total of session cost is visible in settings. Provider-reported usage is logged locally for the user to inspect.

### 3.6 Data is portable
Full export to JSON at any time. Full import from JSON. Schema is versioned. The user is never trapped.

### 3.7 Graceful degradation
If LLM call fails: fall back to keyword matching for extraction (with a clear warning that quality is degraded). If IndexedDB fails: fall back to localStorage. The app must never lock the user out of their own data.

### 3.8 Build small, iterate
v1 ships the core loop: paste JDs → extract → review → tree → credentials → completion. Don't build v2 or v3 features into v1 architecture. Prefer simplicity now, refactor later.

### 3.9 No skill slop
The tree is empty by default. The user adds. The LLM never seeds the tree with hardcoded "common skills" lists. No taxonomies pulled from Lightcast, EMSI, O*NET, etc.

### 3.10 Honest math
The bubble size, fill percentage, and saturation formulas are simple, predictable, and visible to the user. The user should always be able to answer "why does this node look the way it does."

---

## 4. The data model

### 4.1 Entities

**JobDescription**
- `id`: uuid
- `rawText`: string (full pasted text, never modified)
- `summary`: object (LLM-generated structured summary at parse time)
  - `extractedTitle`: string
  - `extractedCompany`: string | null
  - `extractedSeniority`: string | null
  - `keyResponsibilities`: string[]
- `userMetadata`: object (user-provided at upload)
  - `jobTitle`: string (the target the user is mapping to)
  - `industry`: string | null
  - `company`: string | null
  - `sourceUrl`: string | null
- `status`: 'pending' | 'parsing' | 'parsed' | 'failed' | 'reviewed'
- `extractedSkillIds`: string[] (canonical skill ids after dedup)
- `addedAt`: timestamp
- `parsedAt`: timestamp | null
- `schemaVersion`: number

**Skill** (canonical)
- `id`: uuid
- `canonicalName`: string ("Python")
- `aliases`: string[] (["Python 3", "python programming", "Pythonic code"])
- `parentSkillId`: string | null (for sub-skills)
- `description`: string | null (user notes)
- `manuallyAdded`: boolean (true if user-created without JD support)
- `createdAt`: timestamp
- `schemaVersion`: number

**SkillMention** (the link between a JD and a Skill)
- `id`: uuid
- `jobDescriptionId`: string
- `skillId`: string (canonical)
- `originalPhrase`: string (what was actually written in the JD)
- Frequency is computed by counting distinct (skillId, jobDescriptionId) pairs grouped by job title.

**JobTitle** (a node, derived from JD `userMetadata.jobTitle` values)
- `id`: uuid
- `name`: string
- `industryId`: string | null
- `description`: string | null
- `manuallyAdded`: boolean

**Industry** (a node)
- `id`: uuid
- `name`: string
- `description`: string | null
- `manuallyAdded`: boolean

**Credential**
- `id`: uuid
- `name`: string ("DataCamp Python Course")
- `notes`: string | null
- `parentCredentialId`: string | null (for sub-credentials)
- `attachments`: array of `{ skillId: string, weight: number }` — a credential can target multiple skills
- `completed`: boolean
- `completedAt`: timestamp | null
- `manuallyAdded`: boolean
- `schemaVersion`: number

A credential is **completed** if and only if `completed === true` (binary). If a credential has sub-credentials, `completed` is computed: completed iff all children completed. The rule "if it can't be answered yes/no, decompose into sub-credentials" is a user-facing principle, not a machine-enforced constraint.

**Milestone** (self-assessed proficiency)
- A `Credential` with `manuallyAdded: true` and a required `notes` field. UI marks them visually distinct ("self-assessed" badge) but the data model is unified.

**ReviewQueueItem**
- `id`: uuid
- `type`: 'skill_extraction' | 'skill_merge' | 'hierarchy_proposal' | 'industry_grouping' | 'credential_weight'
- `payload`: object (depends on type)
- `sourceJobDescriptionIds`: string[] | null
- `status`: 'pending' | 'accepted' | 'rejected' | 'edited'
- `createdAt`: timestamp

**Settings**
- `apiProvider`: 'anthropic' | 'openai' | 'gemini' | 'ollama'
- `apiKey`: string (stored locally only)
- `concurrency`: number (default 3)
- `costEstimates`: { totalUsd: number, totalTokens: number }

### 4.2 Schema versioning

Every persisted object has a `schemaVersion` field. On app load:

1. Read `schemaVersion` of stored data.
2. If older than current, run migrations in order via `src/migrations/`.
3. Save migrated data back.
4. If migration fails, halt and show the user a recovery UI offering JSON export of raw data.

Never silently drop fields. Never assume a field exists without a default.

---

## 5. The math

### 5.1 Frequency

For a given `(skill, jobTitle)` pair:

```
mentionCount = number of distinct JDs (with that jobTitle) where the skill is mentioned
totalJDs = number of JDs with that jobTitle
frequency = mentionCount / totalJDs   // a number in [0, 1]
```

A skill is mentioned in a JD or it isn't. Multiple mentions in the same JD count once. (Verbose JDs do not get extra weight.)

If `totalJDs < 3` for a job title, **the job title's tree branch is hidden**. Sizes are noise below this threshold.

### 5.2 Bubble size

```
SCALE_FACTOR = 10  // configurable in settings, default 10
size(skill, jobTitle) = frequency(skill, jobTitle) × SCALE_FACTOR
```

Range: `(0, 10]`. A skill in 100% of JDs has size 10. A skill in 30% has size 3.

Manually added skills with no JD support default to `size = 1`.

### 5.3 Credential contribution

Each credential has a list of `attachments: { skillId, weight }`. The `weight` is a number proposed by the LLM (user-overridable) representing roughly "how many frequency-points worth of competence this credential provides."

Default LLM-proposed weights:
- Beginner course: ~1.5
- Intermediate course: ~3
- Advanced course / cert: ~5
- Multi-month bootcamp / degree level: ~8
- Real project demonstrating skill: ~2-4 depending on complexity

These are starting points. The user edits.

### 5.4 Skill fill percentage (in a specific tree)

```
completedWeight(skill, jobTitle) = sum of credential.attachments[skill].weight 
                                    for all completed credentials targeting skill
fill_pct(skill, jobTitle) = min(100%, completedWeight / size(skill, jobTitle))
```

The same credential fills different percentages of the same skill in different trees, because `size` varies by `jobTitle`. This is the central feature of the model.

### 5.5 Parent saturation (weighted)

For a parent node (sub-skill rolling up to skill, skill rolling up to job title, job title rolling up to industry):

```
fill_pct(parent, jobTitle) = 
    sum(child.fill_pct × child.size) / sum(child.size)
    for all children of parent in the context of jobTitle
```

Bigger children contribute more to parent fill. Empty parents (no children) are 0%.

### 5.6 Visual encoding

- **Bubble area** ∝ size (not radius — area, so visual perception matches numerical weight)
- **Pie fill** of bubble = fill_pct (sweep from 12 o'clock clockwise)
- **Color saturation** of bubble = fill_pct (more vivid as more complete)
- **Border style:** solid for "real" (JD-derived), dashed for manually added
- **Completion check icon** appears at 100%

### 5.7 Edge cases

- **Credential weight exceeds bubble size:** cap fill at 100%, no rollover.
- **Skill exists in 0 JDs but manually added:** default size = 1, user-editable.
- **Adding new JDs increases frequency:** existing fill % decreases proportionally. This is honest and intended.
- **Deleting a JD drops a skill to 0 frequency:** mark skill as orphaned, show in side panel, user decides whether to delete (preserves attached credentials) or keep with `size = 1`.
- **Credential targets multiple skills:** each attachment has its own weight. Completing the credential fills each targeted skill independently.

---

## 6. Architecture

### 6.1 Stack

- **Vite + React + TypeScript** — strict mode on
- **Tailwind CSS** — styling
- **React Flow** — tree rendering, node interactions, zoom/pan
  - We chose React Flow over raw D3 because the tree needs heavy interactivity (click, double-click, side panel, expand/collapse). React Flow handles this idiomatically.
  - Custom node types for Industry, JobTitle, Skill, Credential.
- **Zustand** — state management
- **Dexie.js** — IndexedDB wrapper
- **Zod** — runtime validation of LLM outputs and imported JSON
- **Vitest** — unit tests
- **Vercel** — deploy (static, free tier)

No backend. No serverless functions. No middleware.

### 6.2 Repo structure

```
job-academy/
├── CLAUDE.md
├── README.md
├── package.json
├── vite.config.ts
├── tsconfig.json
├── tailwind.config.ts
├── .env.example          # Documents env vars (none required for runtime)
├── .gitignore            # Includes .env, node_modules, dist
├── public/
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── components/       # React components
│   │   ├── tree/         # Tree view, custom nodes, side panel
│   │   ├── queue/        # JD upload queue, review queue UI
│   │   ├── settings/     # Settings, API key management
│   │   └── shared/       # Buttons, modals, etc.
│   ├── tree/             # Pure tree math, layout helpers
│   │   ├── math.ts       # Bubble sizes, fill %, saturation
│   │   └── layout.ts     # Layout algorithms
│   ├── llm/              # Provider adapters
│   │   ├── types.ts      # Shared interface
│   │   ├── anthropic.ts
│   │   ├── openai.ts
│   │   ├── gemini.ts
│   │   ├── ollama.ts
│   │   └── index.ts      # Factory + dispatch
│   ├── prompts/          # Versioned prompt templates
│   │   ├── extract.ts
│   │   ├── dedupe.ts
│   │   └── hierarchy.ts
│   ├── storage/          # Dexie schema, queries, exports
│   │   ├── db.ts
│   │   ├── jds.ts
│   │   ├── skills.ts
│   │   ├── credentials.ts
│   │   └── settings.ts
│   ├── migrations/       # Schema migrations
│   │   ├── index.ts
│   │   └── v1_to_v2.ts   # (placeholder; v1 ships at v1)
│   ├── types/            # TypeScript types
│   ├── utils/
│   └── store/            # Zustand stores
├── tests/                # Vitest tests
│   ├── tree-math.test.ts
│   └── migrations.test.ts
└── dist/                 # Build output
```

### 6.3 LLM provider adapter

`src/llm/types.ts` defines the shared interface every provider implements:

```ts
interface LLMProvider {
  name: 'anthropic' | 'openai' | 'gemini' | 'ollama';
  estimateCost(prompt: string): { tokens: number; usd: number };
  extractSkills(jd: JobDescription): Promise<ExtractionResult>;
  dedupeAndHierarchize(skills: RawSkill[]): Promise<DedupResult>;
  proposeIndustryGrouping(jobTitles: JobTitle[]): Promise<GroupingResult>;
  proposeCredentialWeights(credential: Credential, skills: Skill[]): Promise<WeightProposal>;
}
```

Each adapter implements this interface. Switching providers is changing one setting. Adding a new provider is adding one file.

### 6.4 Pipeline

The two-phase LLM pipeline:

```
JDs uploaded → queue (status: pending)
   │
   ├─ User triggers "Parse all"
   │
   ▼
Per-JD extraction calls (concurrency: 3, configurable)
   │  Each JD → ExtractionResult { rawSkills: [{ phrase, suggestedCanonical, suggestedParent }] }
   │  Failures retry up to 2× automatically, then surface as 'failed' for manual retry
   │
   ▼
Single dedupe + hierarchy + industry-grouping call
   │  All raw skills + existing canonical skills → proposed merges, hierarchy, groupings
   │
   ▼
Review queue (skill merges, hierarchy proposals, grouping proposals)
   │
   ├─ User accepts / rejects / edits each item
   │
   ▼
Tree updates (atomic per acceptance)
```

Each phase's output is persisted before the next phase runs. If the user closes the browser mid-pipeline, work is preserved. Re-opening shows where they left off.

### 6.5 State management

Zustand stores, organized by concern:

- `useTreeStore` — derived tree state (computed from skills + JDs + credentials)
- `useQueueStore` — JD queue and review queue
- `useSettingsStore` — provider, API key, concurrency, scale factor
- `useUIStore` — selected node, side panel state, collapse level, undo log

Persistence: on every mutation, Zustand writes through to Dexie. On app load, hydrate from Dexie.

### 6.6 Undo

In-memory action log of last 50 mutations. Each entry stores enough state to invert the action. Lost on page refresh — that's acceptable. Don't persist undo to disk in v1.

Undoable actions:
- Delete skill / credential / JD
- Merge skills
- Edit credential weights
- Accept / reject review queue item
- Mark credential complete / incomplete

Not undoable:
- API key changes
- Provider changes
- Settings changes (rarely changed, low risk)

---

## 7. UX

### 7.1 The tree (primary view)

- Single tree, all job titles and industries visible (after the 3-JD threshold per job title is met)
- Layout: hierarchical with force-directed adjustments for organic feel — exact algorithm chosen at implementation time, but result should resemble a video game skill tree, not an org chart
- Pan and zoom with mouse / touch
- **Click node:** opens side panel (selection)
- **Double-click node:** marks credential as complete (only on credential nodes; on skill nodes shows a confirmation to mark all sub-credentials complete)
- **Drag:** disabled in v1 (auto-layout only)
- **Collapse levels:** five buttons in toolbar
  - L0: Industries only
  - L1: + Job Titles
  - L2: + Top-level Skills
  - L3: + Sub-skills
  - L4: + Credentials (full detail)
- **Manual collapse:** small chevron on any node with children to hide its subtree

### 7.2 Side panel

Opens on node click. Contains:

- Node name, type, parent breadcrumb
- For skills: bubble size per containing job title, fill % per containing job title, list of attached credentials, "add credential" button
- For credentials: completion toggle, attachments (skills it targets) with weights, sub-credentials, notes field
- For JDs (clickable from queue): raw text, parsed summary, extracted skills
- Edit, expand subtree, collapse subtree, complete (where applicable), delete

### 7.3 Onboarding (first-run)

1. Welcome screen explaining what Job Academy is in 3 sentences
2. API key setup — choose provider, paste key, confirm with a small free test call
3. "Add your first job description" CTA — paste, tag with job title, save
4. Repeat until 3+ JDs for at least one job title (UI nudges this threshold)
5. "Parse" button enabled — runs full pipeline
6. Walk-through of review queue with tooltips
7. First tree branch appears
8. Walk-through of adding a credential

After onboarding, the empty-state UI on the main tree view always shows next steps: "Add more JDs," "Resolve N items in review queue," "Attach credentials to skills."

### 7.4 API key warnings

On the settings screen and in onboarding, prominently display:

> Your API key is stored only in your browser. We never see it. Anyone with access to this browser can see it. Do not use this app on a shared computer.

Mask the key by default with a reveal toggle.

---

## 8. Security and privacy

- **Never log API keys.** No `console.log(settings)`, no error reports including settings, no analytics. Audit any logging touching the settings store.
- **Strict CSP** in `index.html` — disallow inline scripts beyond what Vite needs, disallow eval, restrict connect-src to API provider domains.
- **No third-party scripts.** No fonts from CDN, no Google Analytics, no Sentry, nothing.
- **Sanitize JD text before rendering.** JDs are user-pasted but might contain HTML; render as text only.
- **Validate LLM outputs with Zod** before applying. LLMs can return malformed JSON or unexpected shapes; never trust without validation.
- **Validate imported JSON with Zod** before applying. Imports are a vector for malformed data.

---

## 9. Testing

For v1, test what is silent-when-broken and expensive-when-broken:

- **Tree math (`src/tree/math.ts`):** pure functions, full unit test coverage. Every formula in §5 has a test.
- **Migrations (`src/migrations/`):** every migration tested with fixtures of old data.
- **LLM output parsers:** test that valid LLM responses parse, malformed responses are rejected gracefully.
- **Storage layer:** smoke tests for round-tripping objects through Dexie.

Skip in v1: component tests, e2e tests, visual regression, accessibility audits.

---

## 10. Performance budget

Optimize for:
- 100 JDs, 1000 skills, 500 credentials — must stay smooth (60fps tree interaction)
- Single LLM extraction call latency: 5-30 seconds is acceptable
- Full pipeline for 50 JDs: under 5 minutes wall clock at concurrency 3

Beyond these limits is v2 territory. Don't pre-optimize for 10,000 skills.

---

## 11. v1 ship criteria

v1 ships when, end to end:

1. User can choose provider, paste API key, save in settings.
2. User can paste 10+ JDs across at least 2 job titles, tag with job title and (optional) industry.
3. User can trigger parsing; pipeline runs to completion with progress UI.
4. User can review and accept/reject extracted skills, proposed merges, proposed hierarchy, proposed industry grouping.
5. Tree renders with correct bubble sizes per the math in §5.
6. User can add credentials manually via side panel, attach to one or more skills with weights.
7. User can mark credentials complete via double-click or side panel.
8. Fill % propagates correctly up the tree (verified by tree math tests).
9. Collapse levels (L0-L4) work.
10. Export to JSON and re-import to JSON produces identical state.
11. Deployed to Vercel at a stable URL.

Anything not in this list is v2+.

---

## 12. v2 and beyond (stub)

Not commitments. Just what the architecture should not preclude.

- LLM-suggested credentials per skill
- Spaced-repetition todo generation using SM-2 algorithm on credential nodes
- Optional cloud sync (encrypted, opt-in)
- Sharing read-only tree views via export-to-static-page
- Mobile-optimized UI
- Comparison mode: two job-title trees side by side with shared-skill highlighting

---

## 13. Code style

- TypeScript `strict: true`. No `any` without a comment justifying it.
- Functional React. No class components.
- Pure functions for tree math. No side effects, no I/O, no global reads.
- Side effects isolated to `storage/`, `llm/`, and Zustand actions.
- Prefer named exports over default exports.
- File names: kebab-case for files, PascalCase for components.
- Components < 200 lines. If longer, refactor.
- No comments explaining what code does. Comments explain why.

---

## 14. Git and release

- Commit to `main`. No PR ceremony for solo development.
- Conventional commit messages preferred but not enforced.
- Tag releases: `v0.1`, `v0.2`, ...
- Tag v1 only when §11 ship criteria are met.
- `.gitignore` covers `.env`, `node_modules`, `dist`, `.DS_Store`.
- `.env` is not used at runtime (no env vars needed). `.env.example` exists only to document this.

---

## 15. When this document is wrong

This document will be wrong. When it is:

1. Update CLAUDE.md first. Make the new principle or decision explicit.
2. Then change code to match.
3. Reference the CLAUDE.md section in the commit message.

Do not let code drift from the constitution silently. Either the constitution is the source of truth or it isn't.

---

*Last updated: v1 draft. Update this date and add a changelog when meaningful changes occur.*
