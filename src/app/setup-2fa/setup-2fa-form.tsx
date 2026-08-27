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

interface Setup2faResponse {
  enrolment?: { secret: string; uri: string };
  recoveryCodes?: string[];
  error?: ApiError;
}

type Step = 'setup' | 'verify' | 'enabled';

export function SetupTwoFactorForm(): React.JSX.Element {
  const router = useRouter();
  const [step, setStep] = React.useState<Step>('setup');
  const [enrolment, setEnrolment] = React.useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);

  async function begin(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/2fa/setup', { method: 'POST' });
      const data = (await res.json()) as Setup2faResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Something went wrong.');
        return;
      }
      if (data.enrolment) setEnrolment(data.enrolment);
      setStep('verify');
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  async function confirm(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/2fa/enable', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as Setup2faResponse;
      if (!res.ok) {
        setError(data.error?.message ?? 'Invalid code.');
        return;
      }
      if (data.recoveryCodes) setRecoveryCodes(data.recoveryCodes);
      setStep('enabled');
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl">Two-factor authentication</CardTitle>
        <CardDescription>
          {step === 'setup'
            ? 'Set up an authenticator app to protect your account.'
            : step === 'verify'
              ? 'Enter a code from your authenticator app to confirm setup.'
              : 'Save these recovery codes in a safe place.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="danger" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {step === 'setup' && !enrolment ? (
          <form onSubmit={begin} className="flex flex-col gap-4">
            <Button type="submit" disabled={loading}>
              {loading ? 'Please wait…' : 'Start setup'}
            </Button>
          </form>
        ) : null}
        {step === 'verify' && enrolment ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs text-muted-foreground">Enter this secret in your authenticator app:</span>
              <code className="rounded border border-border bg-muted px-2 py-1 text-xs">{enrolment.secret}</code>
              <span className="text-xs text-muted-foreground">Or scan the URI:</span>
              <code className="break-all rounded border border-border bg-muted px-2 py-1 text-xs">{enrolment.uri}</code>
            </div>
            <form onSubmit={confirm} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="code">Code</Label>
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Verifying…' : 'Verify and enable'}
              </Button>
            </form>
          </div>
        ) : null}
        {step === 'enabled' && recoveryCodes ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium">Recovery codes</p>
            <p className="text-xs text-muted-foreground">Save these now. You will not see them again.</p>
            <div className="grid grid-cols-2 gap-2">
              {recoveryCodes.map((code) => (
                <code key={code} className="rounded border border-border bg-muted px-2 py-1 text-xs">
                  {code}
                </code>
              ))}
            </div>
            <Button onClick={() => router.push('/account/security')} className="mt-2">
              Done
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
