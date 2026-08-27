/* eslint-disable @typescript-eslint/triple-slash-reference -- a reference is the only
   way to load these declarations; `react/canary` is a types-only module with no
   runtime counterpart, so it cannot be imported. */
/// <reference types="react/canary" />

/**
 * Loads the type declarations for React APIs that Next.js 14's App Router provides
 * but `@types/react@18.3` only declares in its canary channel.
 *
 * The one this project needs is `cache()`, used in `src/lib/auth/context.ts` to
 * memoise the session lookup for the duration of a request. The App Router runs on
 * React's server build, which Next vendors, and that build does export `cache` — the
 * gap is in the published type declarations, not in the runtime. Referencing them
 * here once, rather than casting at each call site, keeps the call sites honest.
 *
 * Removable once the project moves to React 19, where `cache` is stable and declared
 * in the main types.
 */
export {};
