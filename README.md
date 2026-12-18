# Atoms Studio Demo — AI-Native Multi-Agent App Builder

- **🌐 Live Online Demo**: [https://atoms-demo-livid.vercel.app](https://atoms-demo-livid.vercel.app)
- **📄 Engineering & Trade-offs Doc**: [DESIGN_AND_SUBMISSION.md](./DESIGN_AND_SUBMISSION.md)

An end-to-end, runnable **Atoms (`atoms.dev`)** product prototype built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **LibSQL (SQLite / Turso)**, and an **in-browser Multi-File React + Visual Editor Sandbox**.

---

## ✨ Key Capabilities

1. **Multi-Agent SOP Collaboration (`Team Mode` & `Engineer Mode`)**
   - **Mike (Team Leader)**: Decomposes natural-language requirements into staged SOP workflows.
   - **Iris (Deep Researcher)**: Optional Deep Research pass benchmarking domain UX & differentiators.
   - **Emma (Product Manager)**: Produces structured **PRD Cards** (positioning, user personas, features, design tokens).
   - **Bob (Architect)**: Produces **System Architecture Cards** (component tree, persistence strategy, planned file graph).
   - **Alex (Engineer)**: Streams modular multi-file React + TypeScript + Tailwind applications (`src/App.tsx`, `src/components/*`, `src/data/*`) with real-time file progress indicators.
   - **Sarah (SEO Specialist)**: `@sarah` generates high-converting SEO titles, meta descriptions, and social cards synced directly to the **Overview** release center.
   - **Fast Engineer Lane (`Engineer Mode` / `@alex`)**: Skips upfront PRD/Architecture ceremonies during rapid follow-up tweaks to cut latency and token usage by ~65%.

2. **Visual Select & Edit + 5-Slot Multi-Edit Pinning (Core Extension Highlight)**
   - Toggle **`Select element`** or **`Edit text`** in the bottom Visual Editor toolbar.
   - Hover to inspect live DOM bounds (`<tag> · W×H`) and click any element to summon the **Floating Context Toolbar**:
     - Adjust **Font Size, Text Color, Background Fill, Corner Radius, Alignment, and Inline Copy** with **60fps real-time DOM preview**.
     - Click **`Pin`** to stage up to **5 numbered visual edit drafts** in the bottom bar, then submit all pinned visual changes + natural-language instructions to `Alex` in one atomic code update.

3. **Runtime Error Self-Healing (`Issue Report → Resolve`)**
   - Both compile-time syntax/import errors and React runtime exceptions are caught inside `/sandbox-frame` and surfaced in the left chat stream with a 1-click **`Resolve`** button that feeds the stack trace to `Alex` for automatic repair.

4. **Zero-Login Persistence, Version Time-Travel, Remix & Standalone Publish**
   - **Pre-seeded Discover Gallery**: 3 interactive multi-file showcase apps (`PulseBoard Cockpit`, `FocusFlow Studio`, `MemoryMatrix Arcade`) available immediately without sign-up.
   - **Version Snapshots & 1-Click Revert**: Every build creates an immutable version snapshot (`v1`, `v2`, ...); roll back anytime from the `History` drawer or version cards.
   - **1-Click Remix & Portable Vite ZIP Export**: Fork any project or download a standard runnable Vite + React + TypeScript `.zip` archive (`pnpm install && pnpm dev`).
   - **Standalone Hosted Publish (`/app/[slug]`)**: Publish any build to a clean standalone URL with dynamic SEO metadata.

---

## 🚀 Quick Start (Local Development)

```bash
pnpm install
cp .env.example .env.local
```

Edit `.env.local` with any OpenAI-compatible API key (e.g. **DeepSeek**, **OpenRouter**, **OpenAI**, **SiliconFlow**):

```env
OPENAI_API_KEY="sk-..."
OPENAI_BASE_URL="https://api.deepseek.com/v1"
OPENAI_MODEL="deepseek-chat"

# Local SQLite works automatically with zero setup:
DATABASE_URL="file:./data/atoms.db"
```

*(Tip: You can also configure or override the API Key, Base URL, and Model directly in the browser via the top-right **Engine / API Settings** button!)*

Start the dev server:

```bash
pnpm dev
```

Open `http://localhost:3000`.

---

## ☁️ 3-Minute Production Deployment (Vercel + Turso Cloud SQLite)

Because Serverless functions (like Vercel) have ephemeral filesystems, use **Turso** (free cloud LibSQL/SQLite, zero credit card required) for permanent production persistence using the exact same SQLite schema:

1. **Create a free Turso database**:
   ```bash
   brew install tursodatabase/tap/turso   # or use https://app.turso.tech web dashboard
   turso auth login
   turso db create atoms-demo
   turso db show atoms-demo --url         # -> libsql://atoms-demo-<yourname>.turso.io
   turso db tokens create atoms-demo      # -> eyJhbGci...
   ```
2. **Deploy to Vercel**:
   - Push this repository to a **Public GitHub repo**.
   - Import the repo at [vercel.com/new](https://vercel.com/new) and set 5 Environment Variables:
     - `OPENAI_API_KEY` = your LLM API key
     - `OPENAI_BASE_URL` = e.g. `https://api.deepseek.com/v1`
     - `OPENAI_MODEL` = e.g. `deepseek-chat`
     - `DATABASE_URL` = `libsql://atoms-demo-<yourname>.turso.io`
     - `DATABASE_AUTH_TOKEN` = your Turso token
   - Click **Deploy** — your live public link is ready for testing with zero registration required!
