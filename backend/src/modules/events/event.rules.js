// When can a marquee list leftovers from an event? (testing issue 6, 21 Dec 2026)
// Only from an event that has already started, at most EVENT_LEFTOVER_HOURS ago, and
// whose leftovers are not confirmed yet. Without the age limit, food from an event days
// ago could be listed with "prepared at" set to now and pass every food-safety time check.
// Used by both ways in: "Add a donation" (listings) and "Confirm leftovers" (event page).
export const EVENT_LEFTOVER_HOURS = 24;

/** Why leftovers cannot be listed from this event right now, or null when they can. */
export function leftoverWindowProblem(event, now = new Date()) {
  const start = new Date(event.date);
  if (start > now) return 'Leftovers can be listed only after the event has started';
  if (now.getTime() - start.getTime() > EVENT_LEFTOVER_HOURS * 3_600_000) {
    return `Leftovers can be listed only within ${EVENT_LEFTOVER_HOURS} hours of the event's start`;
  }
  if (event.status === 'CONFIRMED') return 'Leftovers for this event are already confirmed';
  return null;
}
