// The admin page's API (weight-balance-backend AdminDtos).

export type ClubRole = 'MEMBER' | 'ADMIN';

export interface ClubOption {
  id: number;
  name: string;
}

/** What the signed-in user may administer; admin is false for most users. */
export interface AdminAccess {
  siteAdmin: boolean;
  /** Clubs whose members they manage: every club for a site admin. */
  clubs: ClubOption[];
  admin: boolean;
}

export interface Membership {
  clubId: number;
  clubName: string;
  role: ClubRole;
}

/** INVITED: has neither set a password nor signed in with Google yet. */
export type MemberStatus = 'ACTIVE' | 'INVITED' | 'DISABLED';

export interface MemberView {
  id: number;
  email: string;
  displayName: string;
  pictureUrl?: string | null;
  status: MemberStatus;
  hasPassword: boolean;
  google: boolean;
  siteAdmin: boolean;
  lastLoginAt?: string | null;
  createdAt?: string | null;
  /** Only the clubs the viewer administers. */
  clubs: Membership[];
}

export interface InviteRequest {
  email: string;
  displayName?: string;
  clubId?: number;
  role?: ClubRole;
}

export type InviteOutcome = 'INVITED' | 'REINVITED' | 'ADDED' | 'ALREADY_MEMBER';

export interface InviteResponse {
  outcome: InviteOutcome;
  /** False when a link went out to this address less than a minute ago. */
  emailSent: boolean;
  member: MemberView;
}

export interface PasswordLinkResponse {
  kind: 'RESET' | 'INVITE';
  email: string;
}

/** Usage statistics (GET /api/admin/usage; weight-balance-backend UsageDtos). Days are UTC days. */
export type UsageEvent = 'planner' | 'calculation' | 'navigation';
export type UsagePlatform = 'web' | 'ios' | 'android';

/**
 * people: different people (someone not signed in counts once a day: over several days, once for each
 * day they came); uses: how many times; signedIn: of the people, those signed in (exact over any period).
 */
export interface UsageCount { people: number; uses: number; signedIn: number }

export interface UsagePeriod {
  days: number;
  events: Partial<Record<UsageEvent, UsageCount>>;
  platforms: Partial<Record<UsageEvent, Partial<Record<UsagePlatform, UsageCount>>>>;
}

export interface UsageStats {
  today: string;
  periods: UsagePeriod[];
  days: Array<{ day: string; events: Partial<Record<UsageEvent, UsageCount>> }>;
  months: Array<{ month: string; events: Partial<Record<UsageEvent, UsageCount>> }>;
  /** Visits to /app (QR codes, links) by their ?src= ("untagged" without one): per period (1, 7, 30 days), and per platform over 30. */
  /** Devices flying with the navigation mode in the last 10 minutes (kept in memory only). */
  navigatingNow?: number;
  sources?: Array<{ source: string; periods: Partial<Record<string, UsageCount>>; platforms: Partial<Record<UsagePlatform, UsageCount>> }>;
}
