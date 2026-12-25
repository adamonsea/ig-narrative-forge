// Pure rules for the owner's usage email: who gets one, which level, and wording that is true for that owner now.
// What pauses mirrors SQL `automation_pause_reason` exactly; the monthly credit count itself pauses nothing.

/** The shape returned by SQL `billing_owner_status`. */
export interface OwnerStatus {
  is_pro: boolean; exempt: boolean; enforce: boolean; pause_free: boolean;
  balance: number; trial_over: boolean; trial_ends_at: string; trial_stories: number;
  month_stories: number; month_credits: number; today_credits: number;
  daily_cap: number; story_limit: number; credit_limit: number; reset_at: string;
}
export interface Crossed { metric: 'stories' | 'credits'; threshold: number }
export interface UsageEmail { subject: string; lines: string[]; sent: Crossed }

/** What is paused for this owner right now (nothing unless billing is enforced for them). */
export function pausedNow(s: OwnerStatus): { all: boolean; stories: boolean; pictures: null | 'balance' | 'daily' } {
  if (s.exempt || !s.enforce) return { all: false, stories: false, pictures: null };
  const all = (!s.is_pro && s.pause_free) || s.trial_over;
  return {
    all,
    stories: all || s.month_stories >= s.story_limit,
    pictures: all || s.balance < 1 ? 'balance' : s.today_credits >= s.daily_cap ? 'daily' : null,
  };
}

/** The most serious newly crossed level: highest first, stories before credits on a tie. */
export function pickAlert(fresh: Crossed[]): Crossed | null {
  return [...fresh].sort((a, b) => b.threshold - a.threshold || (a.metric === 'stories' ? -1 : 1))[0] ?? null;
}

const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso));
const n = (v: number) => v.toLocaleString('en-GB');

/** The one email to send, or null: exempt owners get none, and nobody gets a second one the same day. */
export function usageEmail(s: OwnerStatus, fresh: Crossed[], sentToday: boolean): UsageEmail | null {
  const c = pickAlert(fresh);
  if (!c || s.exempt || sentToday) return null;
  const trial = !s.is_pro;
  const stories = c.metric === 'stories';
  const what = `${trial ? 'trial ' : ''}${stories ? 'stories' : 'credits'}`;
  const subject = c.threshold >= 100 ? `You've used all your ${what}${trial ? '' : ' this month'}` : `You've used ${c.threshold}% of your ${what}${trial ? '' : ' this month'}`;
  const used = stories ? (trial ? s.trial_stories : s.month_stories) : s.month_credits;
  const limit = stories ? s.story_limit : s.credit_limit;
  const lines = [
    trial
      ? stories ? `You've published ${n(used)} of the ${n(limit)} stories in your trial.` : `You've used ${n(used)} of the ${n(limit)} credits in your trial.`
      : `You've ${stories ? 'published' : 'used'} ${n(used)} of ${n(limit)} ${stories ? 'stories' : 'credits'} this month. The count starts again on ${day(s.reset_at)}.`,
  ];
  const p = pausedNow(s);
  const up = trial ? '' : ' Your live feed stays up.';
  if (!s.enforce) lines.push('Nothing is paused. Everything carries on as normal.');
  else if (p.all) lines.push('Your trial has ended. Gathering, new stories and new pictures are paused until you choose a plan.');
  else if (stories && p.stories) lines.push(`New stories are paused until ${day(s.reset_at)}.${up}`);
  else if (!stories && p.pictures === 'balance') lines.push(`New pictures are paused until you add credits. Stories keep arriving.${up}`);
  else if (!stories && p.pictures === 'daily') lines.push(`New pictures are paused until tomorrow: today's limit of ${n(s.daily_cap)} credits is reached. Stories keep arriving.${up}`);
  else if (trial) lines.push(`Nothing is paused. Your trial ends at ${n(s.story_limit)} stories or on ${day(s.trial_ends_at)}, whichever comes first. After that, gathering, new stories and new pictures pause until you choose a plan.`);
  else if (stories) lines.push(`Nothing is paused. New stories pause at ${n(s.story_limit)} and start again on ${day(s.reset_at)}.${up}`);
  else lines.push(`Nothing is paused. You have ${n(s.balance)} credits left; new pictures pause only when they run out. Stories keep arriving.${up}`);
  return { subject, lines, sent: c };
}
