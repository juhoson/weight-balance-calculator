import React from 'react';
import { Info } from 'lucide-react';
import { cn } from '../../lib/utils';

const KEY_PREFIX = 'about.';

/**
 * The fine print a pilot reads once (where the data comes from, what's left out), behind a small
 * "About" toggle; open or closed is remembered by id. Warnings never go in here.
 */
const About: React.FC<{ id: string; label?: string; className?: string; children: React.ReactNode }> = ({ id, label = 'About', className, children }) => {
  const [open, setOpen] = React.useState(() => {
    try { return localStorage.getItem(KEY_PREFIX + id) === 'open'; } catch { return false; }
  });
  const toggle = () => setOpen(v => {
    try { localStorage.setItem(KEY_PREFIX + id, v ? 'closed' : 'open'); } catch { /* private mode */ }
    return !v;
  });
  const bodyId = `about-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <div className={cn('min-w-0 text-[11px] text-muted-foreground', className)}>
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={toggle}
        className="inline-flex items-center gap-1 rounded py-0.5 hover:text-foreground">
        <Info aria-hidden className="h-3.5 w-3.5"/> {open ? `Hide ${label.toLowerCase()}` : label}
      </button>
      {open && <div id={bodyId} className="mt-0.5 space-y-1">{children}</div>}
    </div>
  );
};

export default About;
