import { test, expect, eventually, type Person } from '../lib/harness';
import { cardTitle, inviteLink, join, readyHost, start, vote } from './flows';

const COMMANDS = /\/api\/yepwatch\/v1\/proposal\/rooms\/[^/]+\/commands(?:\?|$)/;
/** Past the 500 ms after a press within which the browser excuses a layout shift. */
const LATE_PROPOSAL_MS = 900;

/** The last Yep that makes a match is timed until the other phones' matches peek shows it. */
async function matchAcross(people: Person[]) {
  const [last, ...others] = [...people].reverse();
  for (let round = 0; round < 15; round++) {
    for (const p of others) await vote(p, true);
    const want = (last.latest?.matches?.length ?? 0) + 1;
    const label = { text: `^${want} match(es)?$` };
    const before = await cardTitle(last);
    await last.tap(last.button('Yep'), {
      repeatable: true,
      expect: { cardChanged: { from: before } },
      moment: 'swipeNextCardMs',
      observers: others.map((p) => [p, { label }, 'voteToPeerMs'] as [Person, { label: { text: string } }, string]),
      timeout: 3000,
      soft: true,
    });
    if ((last.latest?.matches?.length ?? 0) >= want) return;
  }
  last.journeyFailure('no match after 15 rounds of everyone saying Yep');
}

/** A match's I'm in checkbox on Matches ("I'm in for <title>, 3 of 3 in"); `n`: which match. Tapping it steps out (or back in). */
const imIn = (p: Person, n = 0) => p.page.getByRole('checkbox', { name: /^I’m in for / }).filter({ visible: true }).nth(n);
/** The room's I'm in count on its first match (counts only). */
const firstCount = (p: Person) => (p.latest?.ins as { count: number }[] | undefined)?.[0]?.count ?? 0;

test.describe('match, everyone’s in, Tonight', () => {
  test('match → Matches with everyone in → step out and back → Watch → Tonight → Start again @core', async ({ room }) => {
    const host = await readyHost(room);
    const mia = await room.person('Mia');
    const sam = await room.person('Sam', { device: 'desktop', locale: 'en-US' });
    const invite = await inviteLink(host);
    await join(mia, invite, 'Mia', 'Netflix');
    await join(sam, invite, 'Sam', 'Netflix');
    await start(host, [mia, sam]);
    await sam.audit('voting (desktop)');
    await room.point('voting');
    await matchAcross([host, mia, sam]);
    for (const p of [host, mia, sam]) await p.tap(p.button(/^\d+ match(es)?$/), { expect: { visible: ['matches'] } });
    // A Yep is I'm in: the match already has everyone in, with no tap.
    for (const p of [host, mia, sam]) {
      await expect(p.page.getByText(/^Everyone’s in on /).first()).toBeVisible();
      await expect(imIn(p)).toBeChecked();
    }
    await host.audit('Matches, everyone’s in');
    await room.point('decide');
    // Stepping out counts on the match for everyone, never who; stepping back in restores it.
    await host.tap(imIn(host), { expect: { text: '1 of 3 stepped out' }, observers: [[mia, { label: { text: ', 2 of 3 in$' } }, 'inToPeerMs'], [sam, { label: { text: ', 2 of 3 in$' } }, 'inToPeerMs']] });
    await host.audit('Matches, stepped out');
    await expect(mia.page.getByText(/Alp/)).toHaveCount(0); // never says who
    await host.tap(imIn(host), { expect: { text: 'Everyone’s in on ' }, observers: [[mia, { label: { text: ', 3 of 3 in$' } }, 'inToPeerMs']] });
    await host.page.waitForTimeout(500);
    expect(host.latest?.phase, 'taps alone decide nothing').toBe('choosing');
    // Any one of them taps Watch: the room decides it.
    await mia.tap(mia.button(/^Watch /), { expect: { visible: ['tonight'] }, observers: [[host, { visible: ['tonight'] }, 'agreeToPeerMs'], [sam, { visible: ['tonight'] }, 'agreeToPeerMs']] });
    await host.audit('Tonight (host)');
    await sam.audit('Tonight (desktop)');
    await expect(host.page.getByRole('link', { name: /^(Watch|Find) on / }).first()).toBeVisible();
    await expect(mia.page.getByText('Alp can start again', { exact: true })).toBeVisible();
    // Restart the round.
    await host.tap(host.button('Start again'), { expect: { visible: ['room-setup'] }, observers: [[mia, { visible: ['waiting'] }, 'restartToPeerMs']] });
    await eventually(() => host.latest?.phase, (p) => p === 'setup', 'room back in setup', host);
    // A beat to reach Start, as people need: with no Ready hold the friends' room screen lasts exactly
    // until the round arrives, so a Start within ~150 ms of Start again would show it for less than a flash.
    await host.page.waitForTimeout(300);
    await start(host, [mia, sam]);
    await eventually(() => host.latest?.generation, (g) => (g ?? 0) >= 1, 'a new round (generation advanced)', host);
  });

  // CI run 43605791062 (1 in 10): an answer came back 550 ms after the press, past the 500 ms a press excuses,
  // and Matches moved under it. Here the step-out always comes back late; the layout-shift gate judges Matches,
  // which shows it at once and holds still until the server's answer.
  test('a step-out comes back late: Matches holds still', async ({ room }) => {
    const host = await readyHost(room);
    const mia = await room.person('Mia');
    await join(mia, await inviteLink(host), 'Mia', 'Netflix');
    await start(host, [mia]);
    await matchAcross([host, mia]);
    await host.tap(host.button(/^\d+ match(es)?$/), { expect: { visible: ['matches'] } });
    await expect(imIn(host)).toBeChecked();
    await host.page.route(COMMANDS, async (route) => {
      if (route.request().method() === 'POST' && /"type":"set_in"/.test(route.request().postData() ?? '')) await new Promise((resolve) => setTimeout(resolve, LATE_PROPOSAL_MS));
      await route.continue().catch(() => undefined);
    });
    await host.tap(imIn(host), { expect: { text: '1 of 2 stepped out' }, timeout: 15000 });
    await eventually(() => firstCount(host), (n) => n === 1, 'the step-out arrived', host, 15000);
    await host.page.waitForTimeout(500);
    await host.harvest();
    expect(host.recordings.at(-1)?.shifts ?? [], 'no layout shift while the step-out arrives').toEqual([]);
    await expect(host.testId('matches')).toBeVisible();
  });

  test('a friend stepping out leaves everyone where they are; Matches counts it on its row', async ({ room }) => {
    const host = await readyHost(room);
    const mia = await room.person('Mia');
    await join(mia, await inviteLink(host), 'Mia', 'Netflix');
    await start(host, [mia]);
    await matchAcross([host, mia]);
    await host.tap(host.button(/^\d+ match(es)?$/), { expect: { visible: ['matches'] } });
    await host.tap(imIn(host), { expect: { text: 'stepped out' } });
    await eventually(() => firstCount(mia), (n) => n === 1, 'the friend’s step-out arrived', mia);
    await expect(mia.testId('voting')).toBeVisible();
    await expect(mia.testId('proposal')).toHaveCount(0);
    await mia.tap(mia.button(/^\d+ match(es)?$/), { expect: { visible: ['matches'] } });
    await expect(mia.page.getByRole('checkbox', { name: /, 1 of 2 in$/ }).filter({ visible: true })).toHaveCount(1);
    await mia.audit('Matches with a friend stepped out');
    // The host steps back in: everyone's in again.
    await host.tap(imIn(host), { expect: { text: 'Everyone’s in on ' } });
    await eventually(() => firstCount(host), (n) => n === 2, 'back in', host);
  });

  // Everyone in for two titles: someone taps Pick one of 2 and the dice picks Tonight on every phone, no favorites.
  test('everyone in for two → Pick one of 2 → the dice → Tonight', async ({ room }) => {
    const host = await readyHost(room);
    const mia = await room.person('Mia');
    const sam = await room.person('Sam');
    const invite = await inviteLink(host);
    await join(mia, invite, 'Mia', 'Netflix');
    await join(sam, invite, 'Sam', 'Netflix');
    await start(host, [mia, sam]);
    await matchAcross([host, mia, sam]);
    await matchAcross([host, mia, sam]);
    for (const p of [host, mia, sam]) await p.tap(p.button(/^\d+ matches$/), { expect: { visible: ['matches'] } });
    await expect(host.page.getByText('Everyone’s in on 2')).toBeVisible();
    await expect(host.page.getByRole('checkbox', { name: /, 3 of 3 in$/, checked: true }).filter({ visible: true })).toHaveCount(2);
    await mia.audit('Matches, everyone’s in on two');
    // Nothing opens or decides until someone asks for it.
    await host.page.waitForTimeout(500);
    for (const p of [host, mia, sam]) await expect(p.testId('tiebreak')).toHaveCount(0);
    expect(host.latest?.phase, 'nothing decides by itself').toBe('choosing');
    await mia.tap(mia.button('Pick one of 2'), { expect: { visible: ['tiebreak'] }, observers: [[host, { visible: ['tiebreak'] }, 'tiebreakToPeerMs'], [sam, { visible: ['tiebreak'] }, 'tiebreakToPeerMs']], timeout: 15000 });
    await host.audit('The dice');
    // No favorites: the dice lands on the same title on every phone, then Tonight.
    await expect(host.page.getByRole('radio')).toHaveCount(0);
    for (const p of [host, mia, sam]) await expect(p.testId('tonight')).toBeVisible({ timeout: 20000 });
    await eventually(() => host.latest?.phase, (p) => p === 'decided', 'the room decided', host);
    const tiebreak = host.latest?.tiebreak as { candidateIds: string[]; outcome: { candidateId: string; spun: boolean; among: string[] } | null } | null | undefined;
    const decision = host.latest?.decision as { candidateId: string } | null | undefined;
    expect(tiebreak?.outcome?.spun, 'the dice rolled').toBe(true);
    expect(tiebreak?.outcome?.among, 'among both titles').toEqual(tiebreak?.candidateIds);
    expect(decision?.candidateId, 'Tonight is the dice’s pick').toBe(tiebreak?.outcome?.candidateId);
    await host.audit('Tonight after the dice');
  });
});
