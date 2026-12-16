'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LoaderCircle } from 'lucide-react';
export function LoginForm({ mode }: { mode: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  if (mode === 'cognito')
    return (
      <a className="button primary full" href="/api/auth/start">
        Continue with organization sign-in <ArrowRight size={16} />
      </a>
    );
  return (
    <form
      method="post"
      action="/api/auth/login"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        setBusy(true);
        const form = new FormData(e.currentTarget);
        try {
          const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message);
          const landing =
            typeof data.redirectTo === 'string' && data.redirectTo.startsWith('/')
              ? data.redirectTo
              : '/';
          router.push(landing);
          router.refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Sign-in is unavailable.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Email address
        <input
          name="email"
          type="email"
          autoComplete="username"
          placeholder="you@company.com"
          required
        />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary full" disabled={busy}>
        {busy ? (
          <LoaderCircle size={16} className="spin" />
        ) : (
          <>
            Sign in to workspace <ArrowRight size={16} />
          </>
        )}
      </button>
    </form>
  );
}
