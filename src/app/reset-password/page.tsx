import { ResetPasswordForm } from './reset-password-form';

export const metadata = {
  title: 'Reset password',
};

export default function ResetPasswordPage(): React.JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
      <div className="flex flex-col items-center gap-2">
        <span className="text-sm font-semibold tracking-tight">AI FieldOps</span>
      </div>
      <ResetPasswordForm />
    </div>
  );
}
