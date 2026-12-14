import React from 'react';
import AdminPage from './AdminPage';
import ClubAircraftAdmin from './ClubAircraftAdmin';
import UsageStatsView from './UsageStatsView';
import FeedbackAdmin from './FeedbackAdmin';
import type { AdminAccess } from '../../types/admin';

type Tab = 'members' | 'aircraft' | 'stats' | 'feedback';

/** The admin page: members, the aircraft of the clubs the user administers, and (site admins) the statistics. */
const AdminTabs: React.FC<{ access: AdminAccess }> = ({ access }) => {
  const [tab, setTab] = React.useState<Tab>('members');
  const tabClass = (t: Tab) => 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors '
    + (tab === t ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground');
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Admin" className="inline-flex gap-1 rounded-lg bg-muted p-1">
        <button type="button" role="tab" aria-selected={tab === 'members'} className={tabClass('members')}
          onClick={() => setTab('members')}>Members</button>
        <button type="button" role="tab" aria-selected={tab === 'aircraft'} className={tabClass('aircraft')}
          onClick={() => setTab('aircraft')}>Club aircraft</button>
        {access.siteAdmin && (
          <button type="button" role="tab" aria-selected={tab === 'stats'} className={tabClass('stats')}
            onClick={() => setTab('stats')}>Statistics</button>
        )}
        {access.siteAdmin && (
          <button type="button" role="tab" aria-selected={tab === 'feedback'} className={tabClass('feedback')}
            onClick={() => setTab('feedback')}>Feedback</button>
        )}
      </div>
      {tab === 'members' && <AdminPage access={access} />}
      {tab === 'aircraft' && <ClubAircraftAdmin access={access} />}
      {tab === 'stats' && access.siteAdmin && <UsageStatsView />}
      {tab === 'feedback' && access.siteAdmin && <FeedbackAdmin />}
    </div>
  );
};

export default AdminTabs;
