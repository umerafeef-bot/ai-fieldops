'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface ApiError {
  code: string;
  message: string;
}

interface SignInResponse {
  requiresTwoFactor?: boolean;
  sessionId?: string;
  session?: {
    viewer: {
      id: string;
      name: string;
      email: string;
      role: string;
      organizationId: string;
      organizationName: string;
    };
    token: string;
  };
  token?: string;
  error?: ApiError;
}

export function SignInForm(): React.JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [orgSlug, setOrgSlug] = React.useState('');
  const [code, setCode] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [requiresTwoFactor, setRequiresTwoFactor] = React.useState(false);
  const [_sessionId, setSessionId] = React.useState<string | null>(searchParams.get('sessionId'));

  const redirected = searchParams.get('redirected');

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, organizationSlug: orgSlug || undefined }),
      });

      const data = (await res.json()) as SignInResponse;

      if (data.requiresTwoFactor) {
        setRequiresTwoFactor(true);
        if (data.sessionId) setSessionId(data.sessionId);
        return;
      }

      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  async function submitTwoFactor(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/two-factor', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      const data = (await res.json()) as SignInResponse;

      if (!res.ok) {
        setError(data.error?.message ?? 'Invalid code.');
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl">{requiresTwoFactor ? 'Two-factor authentication' : 'Sign in'}</CardTitle>
        <CardDescription>
          {requiresTwoFactor
            ? 'Enter the code from your authenticator app, or use a recovery code.'
            : 'Enter your credentials to access your workspace.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="danger" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {redirected === 'true' ? (
          <Alert className="mb-4">
            <AlertDescription>Please sign in to continue.</AlertDescription>
          </Alert>
        ) : null}
        <form onSubmit={requiresTwoFactor ? submitTwoFactor : submit} className="flex flex-col gap-4">
          {!requiresTwoFactor ? (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="org">Organisation (optional)</Label>
                <Input
                  id="org"
                  type="text"
                  value={orgSlug}
                  onChange={(e) => setOrgSlug(e.target.value)}
                  placeholder="e.g. northwind"
                  autoComplete="organization"
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456 or recovery code"
                required
                autoFocus
              />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Please wait…' : requiresTwoFactor ? 'Verify' : 'Sign in'}
          </Button>
        </form>
        {requiresTwoFactor ? (
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Lost your device?{' '}
            <button
              type="button"
              className="underline"
              onClick={async () => {
                setError(null);
                setLoading(true);
                try {
                  const res = await fetch('/api/auth/recovery-code', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ code }),
                  });
                  const data = (await res.json()) as SignInResponse;
                  if (!res.ok) {
                    setError(data.error?.message ?? 'Invalid recovery code.');
                    return;
                  }
                  router.push('/dashboard');
                  router.refresh();
                } catch {
                  setError('Network error. Try again.');
                } finally {
                  setLoading(false);
                }
              }}
            >
              Use recovery code
            </button>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
