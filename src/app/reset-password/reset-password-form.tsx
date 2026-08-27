'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface ApiError {
  code: string;
  message: string;
}

interface ResetPasswordResponse {
  sent?: boolean;
  reset?: boolean;
  error?: ApiError;
}

type Step = 'request' | 'confirm';

export function ResetPasswordForm(): React.JSX.Element {
  const router = useRouter();
  const [step, setStep] = React.useState<Step>('request');
  const [email, setEmail] = React.useState('');
  const [orgSlug, setOrgSlug] = React.useState('');
  const [token, setToken] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  async function requestReset(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, organizationSlug: orgSlug || undefined }),
      });
      const data = (await res.json()) as ResetPasswordResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }
      setSent(true);
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  async function confirmReset(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as ResetPasswordResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }
      router.push('/sign-in');
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl">Reset password</CardTitle>
        <CardDescription>
          {step === 'request'
            ? 'Enter your email and we will send you a reset link.'
            : 'Enter the code from the email and choose a new password.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="danger" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {sent && step === 'request' ? (
          <p className="text-sm text-muted-foreground">If an account exists, a reset link has been sent.</p>
        ) : null}
        <form onSubmit={step === 'request' ? requestReset : confirmReset} className="flex flex-col gap-4">
          {step === 'request' ? (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="org">Organisation (optional)</Label>
                <Input id="org" type="text" value={orgSlug} onChange={(e) => setOrgSlug(e.target.value)} />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="token">Reset code</Label>
                <Input id="token" value={token} onChange={(e) => setToken(e.target.value)} required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">New password</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
            </>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Please wait…' : step === 'request' ? 'Send reset link' : 'Reset password'}
          </Button>
          {step === 'request' && sent ? (
            <Button type="button" variant="ghost" className="w-full" onClick={() => setStep('confirm')}>
              I have the code
            </Button>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
