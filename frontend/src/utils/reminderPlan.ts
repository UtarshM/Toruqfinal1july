/** Which attendance reminders should be waiting on the phone. Pure, so it can be tested without a phone. */
export interface PlannedReminder {
  id: string;
  at: Date;
  title: string;
  body: string;
}

// shortcut: office hours 9:30 to 6:00 for everyone; read the person's shift when shifts are set up in HR.
const IN_AT: [number, number] = [9, 45];
// Both before 8:00 PM, when the app logs staff out for the day.
const OUT_AT: [number, number][] = [[18, 15], [19, 30]];
const DAYS_AHEAD = 7;
const WEEK_OFF = 0; // Sunday

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function planReminders(todaySwipes: { swipeType: string; createdAt: string }[], now: Date): PlannedReminder[] {
  const asc = [...todaySwipes].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const last = asc[asc.length - 1]?.swipeType;
  const stillIn = !!last && last !== 'punch_out';
  const out: PlannedReminder[] = [];

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, IN_AT[0], IN_AT[1]);
    if (at <= now || at.getDay() === WEEK_OFF || (i === 0 && last)) continue;
    out.push({
      id: `att-in-${key(at)}`,
      at,
      title: 'Did you punch in?',
      body: 'If you are working today, open Torque and punch in.',
    });
  }

  if (stillIn) {
    OUT_AT.forEach(([h, m], i) => {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
      if (at <= now) return;
      out.push({
        id: `att-out-${i}-${key(at)}`,
        at,
        title: 'You have not punched out',
        body: 'Punch out when you finish work. A day with no punch-out counts as a half day.',
      });
    });
  }
  return out;
}
