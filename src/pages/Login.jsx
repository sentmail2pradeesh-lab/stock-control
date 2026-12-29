import React, { useState } from 'react';
import { getSupabaseClient } from '../lib/supabase.js';
import { Button, Card, Field, H1, Note, inputCls } from '../components/ui.jsx';

export default function Login() {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!email.trim() || !password) {
      setErr('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const sb = await getSupabaseClient();
      if (!sb) throw new Error('Supabase is not configured.');
      if (mode === 'signin') {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data?.session) {
          setMsg('Account created. Check your email to confirm, then sign in.');
          setMode('signin');
        }
      }
    } catch (ex) {
      setErr(ex?.message || 'Sign-in failed. Check your email and password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="p-5 pt-[calc(48px+env(safe-area-inset-top,0px))] max-w-[440px] mx-auto flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <H1>RFID Stock Control</H1>
        <p className="text-muted m-0">
          {mode === 'signin'
            ? 'Sign in with your store account to sync stock and counts.'
            : 'Create your store account.'}
        </p>
      </div>
      <Card>
        <form onSubmit={submit} className="flex flex-col gap-3">
          {err && <Note tone="warn">{err}</Note>}
          {msg && <Note>{msg}</Note>}
          <Field label="Email">
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@store.com"
              disabled={busy}
            />
          </Field>
          <Field label="Password">
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={busy}
            />
          </Field>
          <Button type="submit" variant="primary" size="lg" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
          <button
            type="button"
            className="bg-transparent border-0 text-[13px] text-accent underline cursor-pointer self-center mt-1"
            onClick={() => { setErr(''); setMsg(''); setMode(mode === 'signin' ? 'signup' : 'signin'); }}
            disabled={busy}
          >
            {mode === 'signin' ? 'First time? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      </Card>
      <p className="text-xs text-muted text-center m-0">
        Your session stays saved on this device until you sign out.
      </p>
    </main>
  );
}
