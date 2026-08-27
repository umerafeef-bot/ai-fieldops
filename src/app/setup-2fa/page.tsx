import { SetupTwoFactorForm } from './setup-2fa-form';

export const metadata = {
  title: 'Setup two-factor authentication',
};

export default function SetupTwoFactorPage(): React.JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
      <div className="flex flex-col items-center gap-2">
        <span className="text-sm font-semibold tracking-tight">AI FieldOps</span>
      </div>
      <SetupTwoFactorForm />
    </div>
  );
}
