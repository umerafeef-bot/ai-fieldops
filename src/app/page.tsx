import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { QueueMark } from '@/components/brand/mark';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { PriorityRail } from '@/components/domain/priority-rail';
import { serverEnv } from '@/lib/env/server';
import { PRIORITY_META, PRIORITY_ORDER } from '@/lib/domain/priority';
import { PREVIEW_ROLES, PREVIEW_VIEWERS } from '@/lib/preview/fixtures';
import { ROLE_META } from '@/lib/rbac';

/**
 * Entry page.
 *
 * Two jobs, in this order: get a signed-in person to their work, and tell an unsigned
 * visitor what this is. It is not a marketing page — this is an internal operations
 * tool and the metadata blocks indexing — so it stays short and says only what is
 * true today.
 *
 * The preview links are development-only, matching the guard on the routes
 * themselves. In a production build this page offers sign-in and nothing else.
 */
export default function HomePage(): React.JSX.Element {
  const showPreview = !serverEnv.isProduction;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 tablet:px-6">
        <span className="flex items-center gap-2.5">
          <QueueMark />
          <span className="text-sm font-semibold tracking-tight">AI FieldOps</span>
        </span>
        <ThemeToggle />
      </header>

      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-4 py-12 tablet:px-6">
        <div className="flex flex-col gap-4">
          <h1 className="max-w-xl text-3xl font-semibold leading-tight tracking-tight tablet:text-4xl">
            Field service work, handled in the order it should be.
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
            Customers raise requests. Requests are triaged, ranked and queued by a rule you can
            read. Technicians work the queue from a phone — including in a basement with no signal —
            and the record catches up when they surface.
          </p>
        </div>

        {/*
          The priority scale is the product's thesis, so it is the one piece of
          substance on this page. It also doubles as a legend: anyone who reads it
          here recognises the rail everywhere else in the interface.
        */}
        <dl className="flex flex-col divide-y divide-border border-y border-border">
          {PRIORITY_ORDER.map((priority) => (
            <div key={priority} className="flex items-start gap-3 py-2.5 tablet:gap-4">
              <PriorityRail priority={priority} className="mt-1 h-4" />
              <dt className="w-20 shrink-0 text-sm font-medium tablet:w-24">
                {PRIORITY_META[priority].label}
              </dt>
              <dd className="text-sm text-muted-foreground">{PRIORITY_META[priority].description}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-3">
          <Button asChild size="lg" className="w-full tablet:w-auto tablet:self-start">
            <Link href="/sign-in">
              Sign in
              <ArrowRight />
            </Link>
          </Button>
          <p className="text-xs text-muted-foreground">
            Sign-in is not wired up yet — accounts, two-factor and sessions land next. Until then the
            link will not resolve.
          </p>
        </div>

        {showPreview ? (
          <section className="flex flex-col gap-3 rounded-lg border border-dashed border-border p-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold tracking-tight">Interface preview</h2>
              <p className="text-sm text-muted-foreground">
                The shell, navigation and design system rendered per role with sample content.
                Development builds only.
              </p>
            </div>
            <div className="grid gap-2 mobile:grid-cols-2">
              {PREVIEW_ROLES.map((role) => (
                <Link
                  key={role}
                  href={`/preview/${role}`}
                  className="group flex flex-col gap-0.5 rounded-md border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-accent"
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium">
                    {ROLE_META[PREVIEW_VIEWERS[role].role].label}
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {ROLE_META[PREVIEW_VIEWERS[role].role].description}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <footer className="border-t border-border px-4 py-4 text-xs text-muted-foreground tablet:px-6">
        Internal operations tool. Not indexed, not public.
      </footer>
    </div>
  );
}
