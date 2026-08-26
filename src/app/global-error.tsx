'use client';

/**
 * Last-resort boundary.
 *
 * Replaces the root layout, so it renders its own `html` and `body` and cannot use
 * anything from the design system — the failure may well be in a provider above it.
 * Styling is therefore inline and the copy assumes the rest of the app is gone.
 *
 * If this page ever appears, the correct response is to look at the server log for
 * the digest, not to add features to this file.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          background: '#fbfcfd',
          color: '#151b26',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        }}
      >
        <div style={{ maxWidth: '28rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.125rem', fontWeight: 600, margin: '0 0 0.5rem' }}>
            AI FieldOps could not start
          </h1>
          <p style={{ fontSize: '0.875rem', lineHeight: 1.6, color: '#4b5563', margin: '0 0 1.25rem' }}>
            Something failed before the interface could load. Reloading usually clears it. If it does
            not, send the reference below to your administrator.
          </p>
          {error.digest ? (
            <p
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                fontSize: '0.75rem',
                color: '#6b7280',
                margin: '0 0 1.25rem',
              }}
            >
              Reference {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              cursor: 'pointer',
              borderRadius: '0.375rem',
              border: '1px solid #0b4f5c',
              background: '#0b4f5c',
              color: '#f5fdff',
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              fontWeight: 500,
            }}
          >
            Reload the app
          </button>
        </div>
      </body>
    </html>
  );
}
