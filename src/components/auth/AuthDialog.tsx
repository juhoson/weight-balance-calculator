import React from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { session } from '../../api/session';
import { fetchClubNames } from '../../api/backend';
import type { ClubName } from '../../types/profile';
import AppleSignInButton from './AppleSignInButton';
import { nativePlatform } from '../../lib/native';
import GoogleSignInButton from './GoogleSignInButton';

type Mode = 'signIn' | 'register' | 'forgot';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: Mode;
  /** Why sign-in is asked for here, shown in place of the usual line (e.g. navigation mode needs an account). */
  reason?: string;
}

function Field({ id, label, ...props }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input id={id} className="bg-background text-foreground" {...props} />
    </div>
  );
}

/** Sign in or create an account. Closes itself on success. */
const AuthDialog: React.FC<AuthDialogProps> = ({ open, onOpenChange, initialMode = 'signIn', reason }) => {
  const [mode, setMode] = React.useState<Mode>(initialMode);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [displayName, setDisplayName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [googleAvailable, setGoogleAvailable] = React.useState(false);
  const [resetSentTo, setResetSentTo] = React.useState<string | null>(null);
  const [clubs, setClubs] = React.useState<ClubName[]>([]);
  const [clubId, setClubId] = React.useState('');
  // News by email: asked, never ticked for the user.
  const [news, setNews] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setPassword('');
      setResetSentTo(null);
    }
  }, [open, initialMode]);

  const register = mode === 'register';

  // The club question only needs the list once someone starts creating an account.
  React.useEffect(() => {
    if (!open || !register || clubs.length > 0) return;
    let cancelled = false;
    fetchClubNames().then(list => { if (!cancelled) setClubs(list); });
    return () => { cancelled = true; };
  }, [open, register, clubs.length]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setResetSentTo(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'forgot') {
        await session.requestPasswordReset(email.trim());
        setResetSentTo(email.trim());
        return;
      }
      if (register) {
        await session.register(email.trim(), password, displayName.trim(), clubId ? Number(clubId) : undefined, news);
      } else {
        await session.signIn(email.trim(), password);
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'forgot') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset your password</DialogTitle>
            <DialogDescription>
              Enter your account&apos;s email and we&apos;ll send you a link to choose a new password.
            </DialogDescription>
          </DialogHeader>
          {resetSentTo ? (
            <p role="status" className="text-sm">
              If <strong>{resetSentTo}</strong> has an account, a reset link is on its way. It works for an hour.
              Check your spam folder if it doesn&apos;t arrive within a few minutes.
            </p>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <Field id="auth-email" label="Email" type="email" autoComplete="email" required
                value={email} onChange={e => setEmail(e.target.value)} />
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Send reset link
              </Button>
            </form>
          )}
          <p className="text-center text-sm">
            <button type="button" className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              onClick={() => switchMode('signIn')}>
              Back to sign in
            </button>
          </p>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{register ? 'Create an account' : 'Sign in'}</DialogTitle>
          <DialogDescription>
            {register
              ? 'An account lets you add your own aircraft and use them on any device.'
              : reason ?? 'Sign in to add aircraft and see your own aircraft in the calculator.'}
          </DialogDescription>
        </DialogHeader>
        <AppleSignInButton onSuccess={() => onOpenChange(false)} onError={setError}/>
        <GoogleSignInButton
          onSuccess={() => onOpenChange(false)}
          onError={setError}
          onAvailability={setGoogleAvailable}
        />
        {(googleAvailable || nativePlatform() === 'ios') && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            or with email
            <span className="h-px flex-1 bg-border" />
          </div>
        )}
        <form onSubmit={submit} className="space-y-3">
          {register && (
            <Field id="auth-name" label="Name" autoComplete="name" required maxLength={100}
              value={displayName} onChange={e => setDisplayName(e.target.value)} />
          )}
          <Field id="auth-email" label="Email" type="email" autoComplete="email" required
            value={email} onChange={e => setEmail(e.target.value)} />
          <Field id="auth-password" label="Password" type="password" required
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={register ? 8 : undefined} maxLength={100}
            value={password} onChange={e => setPassword(e.target.value)} />
          {register && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
          {register && clubs.length > 0 && (
            <div className="space-y-1">
              <label htmlFor="auth-club" className="text-sm font-medium">Which club do you fly with?</label>
              <select id="auth-club" value={clubId} onChange={e => setClubId(e.target.value)}
                className="h-10 w-full rounded-md border border-gray-300 bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">None / not listed</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">Shows the club&apos;s aircraft. You can change this later under Profile.</p>
            </div>
          )}
          {register && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={news} onChange={e => setNews(e.target.checked)}/>
              <span>Send me news about new features and tips now and then (unsubscribe any time)</span>
            </label>
          )}
          {!register && (
            <button type="button" className="text-sm text-blue-600 hover:underline dark:text-blue-400"
              onClick={() => switchMode('forgot')}>
              Forgot password?
            </button>
          )}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {register ? 'Create account' : 'Sign in'}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {register ? 'Already have an account?' : 'New here?'}{' '}
          <button type="button" className="font-medium text-blue-600 hover:underline dark:text-blue-400"
            onClick={() => switchMode(register ? 'signIn' : 'register')}>
            {register ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </DialogContent>
    </Dialog>
  );
};

export default AuthDialog;
