import Link from 'next/link';
import { FlaskConical } from 'lucide-react';
import { PREVIEW_ROLES, PREVIEW_VIEWERS, type PreviewRole } from '@/lib/preview/fixtures';
import { ROLE_META } from '@/lib/rbac';
import { cn } from '@/lib/utils';

/**
 * The line that keeps the preview honest.
 *
 * It appears above every preview page and says three things plainly: nothing here is
 * real, nobody is signed in, and this route does not exist in a production build. A
 * reviewer should never have to wonder whether they are looking at data.
 *
 * The role switcher next to it is the point of the whole harness — navigation,
 * permissions and the mobile tab bar are all derived from the viewer's role, and
 * flipping between four roles in one click is how that gets checked.
 */
export function PreviewBanner({ active }: { active: PreviewRole }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/5 p-3 laptop:flex-row laptop:items-center laptop:justify-between">
      <p className="flex items-start gap-2 text-sm text-foreground">
        <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <span>
          <span className="font-medium">Interface preview.</span>{' '}
          <span className="text-muted-foreground">
            Sample content, nobody signed in. Available in development only.
          </span>
        </span>
      </p>

      <nav aria-label="Preview role" className="flex flex-wrap items-center gap-1">
        {PREVIEW_ROLES.map((role) => {
          const isActive = role === active;
          return (
            <Link
              key={role}
              href={`/preview/${role}`}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {ROLE_META[PREVIEW_VIEWERS[role].role].label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
