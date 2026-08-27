import { Suspense } from 'react';
import { SignInForm } from './sign-in-form';
import { QueueMark } from '@/components/brand/mark';
import { serverEnv } from '@/lib/env/server';

export const metadata = {
  title: 'Sign in',
};

export default function SignInPage(): React.JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
      <div className="flex flex-col items-center gap-2">
        <QueueMark />
        <span className="text-sm font-semibold tracking-tight">AI FieldOps</span>
      </div>
      <Suspense fallback={<div className="h-6 w-32 animate-pulse rounded bg-muted" />}>
        <SignInForm />
      </Suspense>
      {serverEnv.isDevelopment && (
        <p className="text-xs text-muted-foreground">
          Demo accounts: admin@northwind.test / manager@northwind.test / lena@northwind.test — password is FieldOps-Dev-2026
        </p>
      )}
    </div>
  );
}
