import React from 'react';
import { Dialog, DialogContent, DialogTitle } from './ui/Dialog';
/** Public, so the app stores can link it too (public/privacy.html). */
export const PRIVACY_URL = 'https://www.flightplanningtool.com/privacy.html';
/** Google Play's account deletion link (public/delete-account.html). */
export const DELETE_ACCOUNT_URL = 'https://www.flightplanningtool.com/delete-account.html';

const FeedbackCard = React.lazy(() => import('./nav/FeedbackCard'));

const CompanyFooter: React.FC = () => {
  const [feedback, setFeedback] = React.useState(false);
  return (
    <div className="mt-8 text-center text-sm text-muted-foreground">
      <p>
                Created by{' '}
        <a
          href="https://songerconsulting.se"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
                    Songer Consulting AB
        </a>
        {' · '}
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Privacy
        </a>
        {' · '}
        <a href={DELETE_ACCOUNT_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Delete account
        </a>
        {' · '}
        <button type="button" onClick={() => setFeedback(true)} className="underline-offset-4 hover:underline">Send feedback</button>
      </p>
      <Dialog open={feedback} onOpenChange={setFeedback}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-white p-0 text-left text-neutral-900 sm:max-w-lg">
          <DialogTitle className="sr-only">Send feedback</DialogTitle>
          <div className="pt-4">
            <React.Suspense fallback={<p className="p-4 text-sm">Loading…</p>}>
              <FeedbackCard asked={false} anywhere flightName={null} points={[]}/>
            </React.Suspense>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CompanyFooter;