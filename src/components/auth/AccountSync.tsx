import React from 'react';
import { Mail } from 'lucide-react';
import { chooseMarketing, fetchMe } from '../../api/backend';
import { useAuth } from '../../api/useAuth';
import { Button } from '../ui/Button';

/**
 * Signed in: the profile as the server has it now (settings changed on another device), and, once,
 * the question about news by email for a user who hasn't answered it.
 */
const AccountSync: React.FC = () => {
  const { user } = useAuth();
  const id = user?.id ?? null;
  React.useEffect(() => {
    if (id == null) return;
    Promise.resolve().then(() => fetchMe()).catch(() => undefined);
  }, [id]);
  const [busy, setBusy] = React.useState(false);
  const [later, setLater] = React.useState(false);

  // Only on the server's own answer (null): an older copy without the field doesn't ask.
  if (!user || user.marketingOptIn !== null || later) return null;
  const answer = async (optIn: boolean) => {
    setBusy(true);
    try {
      await chooseMarketing(optIn);
    } catch {
      setLater(true); // asked again next time
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="dialog" aria-label="News by email"
      className="fixed inset-x-3 bottom-3 z-[2500] mx-auto max-w-md rounded-lg border border-border bg-background p-4 shadow-xl sm:inset-x-auto sm:right-4">
      <p className="flex items-center gap-2 font-semibold"><Mail className="h-4 w-4 text-blue-600"/> News from Flight Planning Tool?</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Now and then an email about new features and tips for getting more out of the app. No spam, and
        a link in every email to stop. You can change this under Profile.
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => answer(false)}>No thanks</Button>
        <Button type="button" size="sm" disabled={busy} onClick={() => answer(true)}>Yes, send me news</Button>
      </div>
    </div>
  );
};

export default AccountSync;
