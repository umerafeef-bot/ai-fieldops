import { verifyEmail } from './actions';

export const metadata = {
  title: 'Verify email',
};

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }): Promise<React.JSX.Element> {
  const params = await searchParams;
  const result = params.token ? await verifyEmail(params.token) : null;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4">
      <div className="w-full max-w-sm">
        {result?.verified ? (
          <div className="flex flex-col gap-2">
            <h1 className="text-xl font-semibold">Email verified</h1>
            <p className="text-sm text-muted-foreground">Your address is confirmed. You can now sign in.</p>
            <a href="/sign-in" className="text-sm font-medium underline">
              Go to sign-in
            </a>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <h1 className="text-xl font-semibold">Verification link</h1>
            <p className="text-sm text-muted-foreground">
              {result?.error ?? 'Check your email for a verification link, or click the button below to resend it.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
