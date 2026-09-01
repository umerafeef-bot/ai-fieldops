'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronsUpDown, LogOut, Settings, UserCircle } from 'lucide-react';
import { Avatar, AvatarFallback, initialsOf } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ROLE_META } from '@/lib/rbac';
import type { Viewer } from '@/lib/auth/viewer';
import { cn } from '@/lib/utils';

/**
 * Account menu.
 *
 * Shows the organisation as well as the person, because a support engineer looking
 * over someone's shoulder needs to know which tenant they are in, and because
 * multi-tenant mistakes are expensive. Role is named too — permissions are
 * confusing enough without having to guess what you are.
 */
export function UserMenu({ viewer, className }: { viewer: Viewer; className?: string }): React.JSX.Element {
  const [signingOut, setSigningOut] = React.useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/sign-out', { method: 'POST' });
    } catch {
      // ignore — we redirect regardless
    }
    window.location.href = '/';
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={cn('h-9 gap-2 px-1.5 laptop:px-2', className)}
          aria-label={`Account menu for ${viewer.name}`}
        >
          <Avatar>
            <AvatarFallback>{initialsOf(viewer.name)}</AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 flex-col items-start leading-tight laptop:flex">
            <span className="max-w-[10rem] truncate text-xs font-medium">{viewer.name}</span>
            <span className="max-w-[10rem] truncate text-2xs text-muted-foreground">
              {ROLE_META[viewer.role].label}
            </span>
          </span>
          <ChevronsUpDown className="hidden size-3.5 text-muted-foreground laptop:block" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="min-w-[15rem]">
        <DropdownMenuLabel>{viewer.organizationName}</DropdownMenuLabel>
        <div className="px-2 pb-2">
          <p className="truncate text-sm font-medium">{viewer.name}</p>
          <p className="truncate text-xs text-muted-foreground">{viewer.email}</p>
          <p className="mt-1 text-xs text-muted-foreground">{ROLE_META[viewer.role].description}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account">
            <UserCircle />
            Your account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/security">
            <Settings />
            Security and devices
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* Sign-out is a POST to a route handler, added with authentication on Day 2.
            A GET link would let any page log the user out with an image tag. */}
        <DropdownMenuItem onClick={handleSignOut} disabled={signingOut}>
          <LogOut />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
