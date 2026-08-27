'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PageHeader } from '@/components/layout/page-header';

interface ApiError {
  code: string;
  message: string;
}

interface SecurityResponse {
  enrolment?: { secret: string; uri: string };
  recoveryCodes?: string[];
  disabled?: boolean;
  error?: ApiError;
}

type Step = 'idle' | 'setup' | 'verify' | 'enabled';

export function SecurityForm(): React.JSX.Element {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ secret?: string; uri?: string; recoveryCodes?: string[] } | null>(null);
  const [step, setStep] = React.useState<Step>('idle');

  async function beginSetup(): Promise<void> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/2fa/setup', { method: 'POST' });
      const data = (await res.json()) as SecurityResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }
      if (data.enrolment) setResult(data.enrolment);
      setStep('verify');
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  async function enable(code: string): Promise<void> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/2fa/enable', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as SecurityResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Invalid code.');
        return;
      }
      if (data.recoveryCodes) setResult({ recoveryCodes: data.recoveryCodes });
      setStep('enabled');
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  async function disable(password: string): Promise<void> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as SecurityResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }
      setStep('idle');
      setResult(null);
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Security" description="Two-factor authentication and sessions." />
      <Card>
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>Protect your account with an authenticator app.</CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <Alert variant="danger" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {step === 'enabled' && result?.recoveryCodes ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium">Recovery codes</p>
              <p className="text-xs text-muted-foreground">Save these now. You will not see them again.</p>
              <div className="grid grid-cols-2 gap-2">
                {result.recoveryCodes.map((code) => (
                  <code key={code} className="rounded border border-border bg-muted px-2 py-1 text-xs">
                    {code}
                  </code>
                ))}
              </div>
              <div className="mt-4 flex gap-2">
                <Button onClick={() => router.refresh()}>Done</Button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.target as HTMLFormElement;
                    const input = form.elements.namedItem('password') as HTMLInputElement;
                    void disable(input.value);
                  }}
                >
                  <Input name="password" type="password" placeholder="Password to disable" className="mr-2" />
                  <Button type="submit" variant="destructive" disabled={loading}>
                    Disable 2FA
                  </Button>
                </form>
              </div>
            </div>
          ) : null}
          {step === 'verify' && result?.uri ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col items-center gap-2">
                <span className="text-xs text-muted-foreground">Scan with your authenticator app</span>
                <span className="text-xs font-mono">{result.secret}</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.target as HTMLFormElement;
                  const input = form.elements.namedItem('code') as HTMLInputElement;
                  void enable(input.value);
                }}
              >
                <div className="flex flex-col gap-2">
                  <Label htmlFor="code">Code</Label>
                  <Input id="code" name="code" required autoFocus />
                </div>
                <Button type="submit" className="mt-4" disabled={loading}>
                  {loading ? 'Verifying…' : 'Verify and enable'}
                </Button>
              </form>
            </div>
          ) : null}
          {step === 'idle' ? (
            <Button onClick={beginSetup} disabled={loading}>
              {loading ? 'Please wait…' : 'Enable two-factor authentication'}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
