// The pickup place is named correctly: a marquee's food says "marquee", a restaurant's food
// says "restaurant", in the task view and in the server's messages (2026-12-21).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetDb, prisma, user, acceptedScenario } from './helpers.js';
import { pickupKind, getTask, confirmPickup, claimTask } from '../src/modules/rescue/rescue.service.js';

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

describe('pickupKind', () => {
  it('event leftovers and marquee / caterer accounts are a marquee, the rest a restaurant', () => {
    expect(pickupKind({ sourceType: 'EVENT', organisation: { type: 'MARQUEE_CATERER' } })).toBe('MARQUEE');
    expect(pickupKind({ sourceType: 'RESTAURANT', organisation: { type: 'MARQUEE_CATERER' } })).toBe('MARQUEE');
    expect(pickupKind({ sourceType: 'RESTAURANT', organisation: { type: 'RESTAURANT' } })).toBe('RESTAURANT');
    expect(pickupKind(null)).toBe('RESTAURANT');
  });
});

describe('task view and messages', () => {
  it('a restaurant task says restaurant', async () => {
    const s = await acceptedScenario();
    const view = await getTask(await user('ngo@foodrescue.test'), s.task.id);
    expect(view.pickupKind).toBe('RESTAURANT');
    await claimTask(await user('volunteer@foodrescue.test'), s.task.id);
    // Before the collector arrives there is no pickup code: the message names the restaurant
    await expect(confirmPickup(await user('restaurant@foodrescue.test'), s.task.id, { code: '123456', quantity: 5 }))
      .rejects.toThrow(/at the restaurant first/);
  });

  it('a marquee task says marquee', async () => {
    const s = await acceptedScenario();
    const marquee = await user('events@foodrescue.test');
    await prisma.surplusListing.update({ where: { id: s.listing.id }, data: { organisationId: marquee.organisationId } });
    const view = await getTask(await user('ngo@foodrescue.test'), s.task.id);
    expect(view.pickupKind).toBe('MARQUEE');
    await claimTask(await user('volunteer@foodrescue.test'), s.task.id);
    await expect(confirmPickup(marquee, s.task.id, { code: '123456', quantity: 5 })).rejects.toThrow(/at the marquee first/);
  });
});
