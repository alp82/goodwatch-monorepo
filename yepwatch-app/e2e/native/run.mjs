#!/usr/bin/env node
// Android E2E runner.  node e2e/native/run.mjs journey|subset|gate|full [--only=name,name] [--keep]
// journey: what CI runs on GitHub's emulator (yepwatch-gate.yml android job, nightly / on demand / native changes):
//   cold start to the start page, then one mixed room (Android host + browser friend) to a match. No video, no
//   timings (software rendering). Gates: journey, a11y + 48 dp, blocking words, errors.
// subset: the deploy gate's Android check (yepwatch-gate.yml, owner decision Q28): cold start, then one mixed room
//   (Android host + browser friend: create/join, Start, vote to a match) on one emulator.
// gate: the two-phone Android journey (~1.5 min warm). full: everything, incl. long background, mixed rooms;
//   runs before each OTA (e2e/ci/ota-gate.mjs).
// Timings (subset/gate/full) are reported against their targets (budgets.mjs), never a gate.
// No retries: a step that fails once fails the run. Results: e2e/native/.cache/runs/<stamp>/result.json
import fs from 'node:fs';
import path from 'node:path';
import { budgets as B } from './budgets.mjs';
import { ensureApk, PACKAGE } from './lib/build.mjs';
import { boot, install, reverse, shell, shutdown } from './lib/device.mjs';
import { RUNS_DIR, log, mkdirp, sleep } from './lib/env.mjs';
import { Logcat, a11yAudit, blockingWords, gfxFrames, gfxReset } from './lib/gates.mjs';
import { START_RE, createRoom, freshStart, toStart, fillAndSubmit, hostAction, inviteCode, inviteUrl, joinFromJoinScreen, measure, pickNetflix, posterTitle, roiOf, setUpDevice, tapAction } from './lib/journey.mjs';
import { Phone } from './lib/phone.mjs';
import { startTrace, tracing } from './lib/trace.mjs';
import { resolveStack, stackPorts } from './lib/stack.mjs';

const mode = process.argv[2] ?? 'gate';
const only = (process.argv.find(a => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const keep = process.argv.includes('--keep');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const RUN = mkdirp(path.join(RUNS_DIR, `${mode}-${stamp}`));
const result = { mode, startedAt: new Date().toISOString(), phases: {}, scenarios: [], speed: [], gates: { flash: [], errors: [], a11y: [], stuck: [], frames: [], journey: [] } };
const t0 = Date.now();
const phase = (name, ms) => { result.phases[name] = ms; };

// ---------- gate recorders ----------
// `budget` is the target: reported, never a gate. A transition that never reached its target screen is a journey failure.
function timing(name, budget, r, extra = {}) {
  const row = { name, budgetMs: budget, ...extra };
  if (!r?.ok) { row.error = r?.error ?? 'not measured'; if (!extra.informational) journeyFail(name, row.error); }
  else {
    const ms = extra.use === 'settled' ? r.settledMs : r.ms;
    Object.assign(row, { ms, firstMs: r.ms, settledMs: r.settledMs, onTarget: ms <= budget, resolutionMs: r.resolutionMs, clockErrMs: r.clockErrMs, maxGapMs: r.maxGapMs, ...(r.animatedRegions?.length ? { animatedRegions: r.animatedRegions } : {}), video: path.relative(RUN, r.file) });
  }
  result.speed.push(row);
  log(`  timing ${name}: ${row.ms ?? '-'} ms (first change ${row.firstMs ?? '-'}, settled ${row.settledMs ?? '-'}) target ${budget}${row.onTarget === false ? ' (over)' : ''}${row.error ? ' ' + row.error : ''}`);
  if (r?.ok && r.flash?.failed) {
    result.gates.flash.push({ name, blankFrames: r.flash.blank.length, spikes: r.flash.spikes, intermediate: r.flash.plateaus, frames: path.relative(RUN, r.file.replace(/\.(webm|mp4)$/, '-frames')) });
    log(`  flash ${name}: ${JSON.stringify({ blank: r.flash.blank.length, spikes: r.flash.spikes.length, plateaus: r.flash.plateaus.length })}`);
  }
}
const audited = new Set();
async function audit(p, screen) {
  if (audited.has(screen)) return;
  audited.add(screen);
  // Audit the settled screen: while the soft keyboard slides in, a scroll view's bounds and scrollable flag lag
  // its content, so a chip cut by its edge read as a 10 dp target (2026-11-14). Read until two reads agree.
  const shape = (ns) => JSON.stringify(ns.map(n => [n.bounds, n.scrollable]));
  let nodes = await p.nodes();
  for (let i = 0; i < 6; i++) {
    await sleep(300);
    const again = await p.nodes();
    if (shape(again) === shape(nodes)) break;
    nodes = again;
  }
  const found = a11yAudit(nodes, { screen, density: p.density, minDp: B.native.minTargetDp });
  if (found.length) { try { const shot = path.relative(RUN, p.screenshot(path.join(RUN, `a11y-${screen.replace(/\W+/g, '-')}-${p.name}.png`))); for (const f of found) f.shot = shot; } catch { /* best effort */ } }
  for (const f of found) result.gates.a11y.push(f);
}
async function notStuck(p, where) {
  const words = blockingWords(await p.nodes());
  if (words.length) { result.gates.stuck.push({ where, phone: p.name, words }); log(`  stuck ${where}: ${words.join(' | ')}`); }
}

// Settings and History can extend beyond the phone's viewport as the suite creates more rooms.
async function findByScrolling(p, selector) {
  for (let i = 0; i < 5; i++) {
    const node = await p.find(selector, { timeout: 500 }).catch(() => null);
    if (node) return node;
    await p.swipe(540, 1800, 540, 600, 250);
  }
  return p.find(selector, { timeout: 1000 });
}

// ---------- scenario runner ----------
let phones = []; let logcats = [];
async function scenario(name, fn, { modes = ['gate', 'full'] } = {}) {
  if (!modes.includes(mode) || (only.length && !only.includes(name))) return;
  for (const l of logcats) l.mark(name);
  const started = Date.now(); log(`▶ ${name}`);
  const row = { name, pass: true };
  try { await fn(); } catch (e) {
    row.pass = false; row.error = e.message; row.lastActions = phones.map(p => ({ phone: p.name, actions: p.steps.slice(-5) })); if (e.screen) row.screen = e.screen;
    for (const p of phones) { try { row[`shot${p.name}`] = path.relative(RUN, p.screenshot(path.join(RUN, `fail-${name}-${p.name}.png`))); } catch { /* best effort */ } }
    log(`✖ ${name}: ${e.message}`);
  }
  row.ms = Date.now() - started; result.scenarios.push(row);
  if (row.pass) log(`✔ ${name} (${row.ms} ms)`);
  return row.pass;
}
function journeyFail(name, detail, phone) {
  const row = { name, detail };
  if (phone) { try { row.shot = path.relative(RUN, phone.screenshot(path.join(RUN, `journey-${name.replace(/\W+/g, '-')}-${phone.name}.png`))); } catch { /* best effort */ } }
  result.gates.journey.push(row); log(`  journey ${name}: ${detail}`);
}

// ---------- shared state between scenarios ----------
const S = {};
if (mode !== 'journey' && Number(process.env.YW_E2E_DISPLAY_SCALE ?? 1) !== 1) throw new Error('Video journeys require the full-resolution display');

async function main() {
  const stack = resolveStack();
  result.stack = { source: stack.source, api: stack.api, ws: stack.ws, app: stack.app, capabilities: stack.capabilities };
  log('stack', JSON.stringify(result.stack));
  let t = Date.now();
  const apk = await ensureApk(stack);
  phase('apk', Date.now() - t); result.apk = apk; log('apk', apk.gradle ? 'gradle' : apk.repack ? 'repacked js' : 'cached', apk.ms, 'ms');
  t = Date.now();
  const devs = await boot(mode === 'subset' || mode === 'journey' ? 1 : 2);
  phase('boot', Date.now() - t); result.devices = devs;
  t = Date.now();
  const ports = stackPorts(stack);
  await Promise.all(devs.map(async (d, i) => {
    reverse(d.serial, ports); install(d.serial, apk.apk);
    // The AVD has a hardware keyboard (hw.keyboard, for typing through adb), which hides the soft keyboard unless
    // told otherwise; phones show it, and it covers the bottom of the page, so every run has it.
    shell(d.serial, 'settings put secure show_ime_with_hard_keyboard 1');
  }));
  phones = [];
  for (const [i, d] of devs.entries()) phones.push(await new Phone(d.serial, i, i ? 'B' : 'A').start());
  logcats = phones.map(p => new Logcat(p).start());
  phase('install', Date.now() - t);
  const [A, Bp] = phones;
  const vid = name => path.join(RUN, 'video', `${name}.webm`);

  // ---- cold start (first visit, then returning) ----
  await scenario('cold-start', async () => {
    A.forceStop(); A.sh(`pm clear ${PACKAGE}`);
    let am;
    const traced = tracing('cold-start') ? await startTrace(A, 'cold-start', path.join(RUN, 'video'), 12000) : null;
    let first;
    try {
      first = await measure({ actor: A, phones: [A], file: vid('cold-first'), recorder: 'android', targets: { A: roiOf(A, START_RE, 20000) },
        action: hostAction(() => { am = A.launch(); }), appWindowMs: () => am?.totalTime, allowIntermediate: 0, settleMs: 800 });
    } finally { if (traced) await traced(); }
    timing('cold start, first visit -> start page usable', B.native.coldStartUsableMs, first.A, { amStartTotalTime: am.totalTime, use: 'settled' });
    await audit(A, 'start page (first visit)');
    // A user cold-launches from the launcher. Force-stop alone can leave the previous app's
    // surface onscreen; Android's Y starting window then falsely reads as app -> Y -> app.
    A.home(); await sleep(500);
    A.forceStop(); await sleep(500);
    const again = await measure({ actor: A, phones: [A], file: vid('cold-again'), recorder: 'android', targets: { A: roiOf(A, START_RE, 20000) },
      action: hostAction(() => { am = A.launch(); }), appWindowMs: () => am?.totalTime, allowIntermediate: 0, settleMs: 800 });
    timing('cold start, returning -> start page usable', B.native.coldStartUsableMs, again.A, { amStartTotalTime: am.totalTime, use: 'settled' });
    if (again.A?.ok) S.coldReturningMs = again.A.settledMs;
  }, { modes: ['gate', 'full', 'subset'] });

  // ---- CI journey (no video, no timings): cold start, then the mixed room ----
  await scenario('cold-start-journey', async () => {
    A.forceStop(); A.sh(`pm clear ${PACKAGE}`);
    const am = A.launch();
    await A.find(START_RE, { timeout: 30000 });
    result.coldStart = { amStartTotalTime: am.totalTime };
    await audit(A, 'start page (first visit)');
    await notStuck(A, 'start page (first visit)');
  }, { modes: ['journey'] });
  await scenario('mixed-room-journey', async () => {
    const { mixedJourneyRoom } = await import('./lib/mixed.mjs');
    await mixedJourneyRoom({ phone: A, stack, audit, notStuck, journeyFail, errors: result.gates.errors });
  }, { modes: ['journey'] });

  // ---- deploy gate: one mixed room, Android host + browser friend, to a match ----
  await scenario('mixed-room-to-match', async () => {
    const { mixedGateRoom } = await import('./lib/mixed.mjs');
    await mixedGateRoom({ phone: A, stack, runDir: RUN, B, timing, audit, notStuck, journeyFail, errors: result.gates.errors, frames: result.gates.frames });
  }, { modes: ['subset'] });

  // ---- setup, then New couch on A (straight to the couch setup), with its timing, a11y, back priority ----
  await scenario('create-room', async () => {
    await toStart(A);
    if (await A.has('Start with you')) await audit(A, 'start page (first visit)');
    await setUpDevice(A, 'Ann');
    const tile = await A.find('New couch', { timeout: 15000 });
    const cr = await measure({ actor: A, phones: [A], file: vid('create-room'), action: tapAction(A, tile), targets: { A: roiOf(A, 'share-row', 10000) } });
    timing('New couch -> couch setup', B.createRoomMs, cr.A);
    await notStuck(A, 'room page after create');
    await audit(A, 'room page (host, before start)');
    await fillAndSubmit(A, 'Describe what you want to watch', 'cheer me up');
    // Streaming is in the dock's Settings.
    await A.tap(/^Settings/);
    await A.waitFor('room-sheet');
    await A.tap(/^Streaming services/);
    await A.waitFor('services-sheet');
    await audit(A, 'services sheet');
    A.back(); // back priority: the top sheet closes, Settings and the room stay
    await A.waitGone('services-sheet', { timeout: 3000 });
    if (!(await A.has('room-sheet'))) journeyFail('back priority', 'Back on the services sheet closed Settings too');
    await A.tap(/^Streaming services/);
    await pickNetflix(A);
    A.back();
    await A.waitGone('room-sheet', { timeout: 3000 });
    if (!(await A.has('room-setup'))) journeyFail('back priority', 'Back on Settings left the room page');
    // The name came with setup: the couch setup asks only a host without one.
    S.code = await inviteCode(A);
  });

  // ---- B: invitation link with the app installed and backgrounded ----
  await scenario('invite-installed', async () => {
    if (!S.code) throw new Error('no room from create-room');
    await freshStart(Bp); Bp.home(); await sleep(800);
    let am;
    const r = await measure({ actor: Bp, phones: [Bp], file: vid('invite-installed'), targets: { B: roiOf(Bp, 'Join', 10000) },
      action: hostAction(() => { am = Bp.openLink(inviteUrl(S.code)); }) });
    timing('invite link (app in background) -> join page', B.native.inviteInstalledMs, r.B, { amStart: am, use: 'settled' });
    await audit(Bp, 'join page');
    await joinFromJoinScreen(Bp, 'Bob');
    await audit(Bp, 'room page (friend, waiting)');
    await A.waitFor('Who’s here: 2 people', { timeout: 5000 });
  });

  // ---- Start -> first card on host and friend ----
  await scenario('start-round', async () => {
    const start = await A.find(/^Start( with \d+| on my own)$/);
    const r = await measure({ actor: A, phones: [A, Bp], file: vid('start'), action: tapAction(A, start),
      // The tutorial deliberately moves the poster. Measure the stable choice controls; the
      // real poster and its title are verified separately below, on both phones.
      targets: { A: roiOf(A, 'Undo', 10000), B: roiOf(Bp, 'Undo', 10000) },
      // The lesson intentionally moves and pauses the real card; screen flashes are judged outside
      // that animated region. Blank-screen detection still inspects the entire screen.
      animatedRegions: { A: async () => [(await A.waitFor('poster')).bounds], B: async () => [(await Bp.waitFor('poster')).bounds] } });
    timing('Start -> voting bar (host)', B.startToFirstCardMs, r.A);
    timing('Start -> voting bar (friend)', B.startToPeerVotingMs, r.B);
    for (const p of [A, Bp]) {
      await p.waitFor('poster', { timeout: 10000 });
      // Audit resting targets, after exercising the first-round tutorial's explicit Skip action.
      if (await p.has('Skip the how-to')) {
        await p.tap('Skip the how-to');
        await p.waitGone('Skip the how-to');
        if (await p.has('details-panel')) journeyFail('tutorial Skip', 'Skip opened title details', p);
      }
    }
    await audit(A, 'voting');
    S.firstCard = { A: await posterTitle(A), B: await posterTitle(Bp) };
    if (!S.firstCard.A || !S.firstCard.B) journeyFail('empty deck', JSON.stringify(S.firstCard));
  });

  // ---- relaunch mid-vote (owner decision Q25a): back in the room at the same card, never via the start page ----
  // The app is up when a cold start shows the start page; the room's extra time after that is the budget.
  async function relaunchMidVote(p, label, kill) {
    await p.waitFor('poster', { timeout: 8000 });
    const before = await posterTitle(p);
    await kill();
    let am;
    const r = await measure({ actor: p, phones: [p], file: vid(`relaunch-${label.replace(/\W+/g, '-')}`), targets: { [p.name]: roiOf(p, 'poster', 15000) },
      action: hostAction(() => { am = p.launch(); }), appWindowMs: () => am?.totalTime, allowIntermediate: 0, settleMs: 800 });
    const got = r[p.name];
    timing(`relaunch mid-vote (${label}) -> card`, B.native.coldStartUsableMs, got, { amStartTotalTime: am?.totalTime, use: 'settled' });
    if (got?.ok && S.coldReturningMs) {
      const after = Math.max(0, got.settledMs - S.coldReturningMs);
      timing(`relaunch mid-vote (${label}) -> card, after the app is up`, B.native.relaunchToCardMs, { ...got, ms: after, settledMs: after }, { use: 'settled', startPageMs: S.coldReturningMs });
    }
    if (!(await p.has('poster'))) {
      const seen = (await p.nodes()).map(n => n.desc || n.text).filter(Boolean).slice(0, 25).join(' | ');
      journeyFail(`relaunch mid-vote (${label})`, `did not come back to the room's card; screen: ${seen}`, p);
      await p.tap(/cheer me up/); await p.waitFor('poster', { timeout: 8000 });
      return;
    }
    const after = await posterTitle(p);
    if (after !== before) journeyFail(`relaunch mid-vote (${label})`, `came back at "${after}", not the card it was on ("${before}")`, p);
    await sleep(1500); await notStuck(p, `after relaunch (${label})`);
  }
  await scenario('kill-relaunch-mid-vote', async () => {
    await relaunchMidVote(Bp, 'killed', async () => { Bp.forceStop(); await sleep(500); });
  });
  // Android ended the process in the background (memory); the person opens the app again.
  await scenario('process-death-mid-vote', async () => {
    await relaunchMidVote(Bp, 'process death', async () => {
      Bp.home(); await sleep(800);
      Bp.sh(`am kill ${PACKAGE}`); await sleep(500);
      if (Bp.sh(`pidof ${PACKAGE} || true`).trim()) throw new Error('am kill left the app process running');
    });
  }, { modes: ['full'] });

  // ---- vote on one phone -> other phone; frame pacing while voting ----
  await scenario('vote-to-peer', async () => {
    // B says Yep to its next cards; A skips (Nope) to one of them, then its Yep makes the match.
    const bYeps = new Set();
    for (let i = 0; i < 4; i++) { const t = await posterTitle(Bp); if (t) bYeps.add(t); await Bp.tap('Yep'); await sleep(350); }
    for (let i = 0; i < 12 && !bYeps.has(await posterTitle(A)); i++) { const t = await posterTitle(A); await A.tap('Nope'); const end = Date.now() + 3000; while (Date.now() < end && (await posterTitle(A)) === t) await sleep(60); }
    if (!bYeps.has(await posterTitle(A))) throw new Error(`decks never overlapped: B said Yep to ${[...bYeps].join(', ')}`);
    await sleep(600);
    const yep = await A.find('Yep');
    const r = await measure({ actor: A, phones: [A, Bp], file: vid('vote-to-peer'), action: tapAction(A, yep),
      targets: { B: async () => (await Bp.waitFor(/^\d+ match(es)?$/, { timeout: 5000 })).bounds } });
    timing('Yep on A -> match shows on B', B.voteToPeerMs, r.B);
    // Frame pacing: swipe 6 cards on A with real drags (Yep/Nope effects animate).
    await A.waitFor('poster');
    gfxReset(A);
    for (let i = 0; i < 6; i++) {
      const before = await posterTitle(A);
      await A.swipe(540, 1300, i % 2 ? 100 : 980, 1250, 180);
      const end = Date.now() + 3000;
      while (Date.now() < end && (await posterTitle(A)) === before) await sleep(60);
      if ((await posterTitle(A)) === before) { journeyFail('swipe', `card "${before}" did not leave after a swipe`); break; }
      if (!(await posterTitle(A))) journeyFail('empty deck', `no card after swipe ${i + 1}`);
    }
    const gfx = gfxFrames(A);
    result.gates.frames.push({ name: 'voting swipes (A)', budgetMs: B.native.frameMaxMs, ...gfx.summary, pass: gfx.summary.over20 === 0 });
    log(`  frames: ${JSON.stringify(gfx.summary)}`);
    await notStuck(A, 'voting'); await notStuck(Bp, 'voting');
  });

  // ---- match -> Matches -> proposal -> Tonight on both ----
  await scenario('decide', async () => {
    await A.tap(/^\d+ match(es)?$/);
    await A.waitFor('matches');
    await audit(A, 'matches');
    // The end of the list: the last match's I'm in row sits fully above the system navigation bar.
    await A.swipe(540, 1800, 540, 500, 250); await sleep(700);
    await audit(A, 'matches (end of the list)');
    const nodes = await A.nodes();
    const bar = nodes[0].bounds[3] - Math.round(24 * 420 / 160); // gesture navigation bar: 24 dp on the Pixel 8 AVD
    const last = nodes.filter(n => n.desc.startsWith('I’m in for ')).at(-1);
    if (!last) journeyFail('I’m in at the end of the list', 'no I’m in row on screen after scrolling to the end', A);
    else if (last.bounds[3] > bar) journeyFail('I’m in under the navigation bar', `the last I’m in row ends at y=${last.bounds[3]} px; the navigation bar starts at ${bar}`, A);
    await A.swipe(540, 500, 540, 1800, 250); await sleep(700);
    // A Yep is I'm in: the match already has everyone in, with no tap.
    const choice = await A.find(/^I’m in for /);
    const title = choice.desc.replace(/^I’m in for /, '').replace(/, \d+ of \d+ in$/, '');
    // Opening Matches never pulls a friend out of voting.
    await Bp.waitFor('voting');
    await Bp.tap(/^\d+ match(es)?$/);
    await Bp.waitFor('matches');
    const titlePattern = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await Bp.waitFor(new RegExp(`^I’m in for ${titlePattern},`));
    await audit(Bp, 'everyone’s in (friend)');
    // One match: Watch decides it. Several (the earlier steps often make more): everyone's in on all of them, so
    // Pick one of N rolls the dice and Tonight follows on both phones.
    const decide = await Bp.find(/^(Watch .+|Pick one of \d+)$/);
    const r = await measure({ actor: Bp, phones: [A, Bp], file: vid('agree'), action: tapAction(Bp, decide),
      targets: { A: roiOf(A, 'tonight-poster', 10000), B: roiOf(Bp, 'tonight-poster', 10000) } });
    timing('Watch (or the dice) on B -> Tonight on A (peer)', B.voteToPeerMs, r.A, { informational: true });
    await audit(A, 'tonight (host)');
  });

  // ================= full only =================
  await scenario('restart-round', async () => {
    await A.tap('Start again');
    await A.waitFor('room-setup', { timeout: 8000 });
    await A.tap(/^Start( with \d+| on my own)$/);
    await A.waitFor('poster', { timeout: 8000 });
    await Bp.waitFor('poster', { timeout: 8000 });
  }, { modes: ['full'] });

  await scenario('details-and-back', async () => {
    await A.tap(/^Details about /);
    await A.waitFor('details-panel', { timeout: 5000 });
    await audit(A, 'details');
    A.back();
    await A.waitGone('details-panel', { timeout: 3000 });
    if (!(await A.has('poster'))) journeyFail('back priority', 'Back on details did not return to the card');
  }, { modes: ['full'] });

  await scenario('back-everywhere', async () => {
    // Each sheet: Back closes the sheet and keeps the screen under it.
    for (const [open, sheet] of [['Profile', 'profile-panel'], [/switch couch$/, 'rooms-sheet']]) {
      await A.tap(open); await A.waitFor(sheet, { timeout: 4000 });
      await audit(A, `sheet ${sheet}`);
      A.back(); await A.waitGone(sheet, { timeout: 3000 });
      if (!(await A.has('voting'))) journeyFail('back priority', `Back on ${sheet} left voting`);
    }
    // Screen level: Back from voting goes to the start page (app stays open).
    A.back(); await sleep(800);
    const top = A.foreground();
    if (!top.includes(PACKAGE)) journeyFail('back', `Back from voting left the app: ${top}`);
    else { await A.waitFor('New couch', { timeout: 4000 }).catch(() => journeyFail('back', 'Back from voting did not reach the start page')); }
    await audit(A, 'start page (returning)');
    // Return to the room through the open-room card.
    await A.tap(/cheer me up/);
    await A.waitFor('voting', { timeout: 6000 });
  }, { modes: ['full'] });

  await scenario('rapid-taps', async () => {
    const yep = await A.find('Yep'); const before = await posterTitle(A);
    for (let i = 0; i < 8; i++) { A.tapXY(yep.cx, yep.cy).catch(() => {}); await sleep(40); }
    await sleep(2000);
    if ((await posterTitle(A)) === before) journeyFail('rapid taps', 'eight fast Yep taps did not move past the card');
    await notStuck(A, 'after rapid taps');
    if (!A.foreground().includes(PACKAGE)) journeyFail('rapid taps', 'app left the foreground');
  }, { modes: ['full'] });

  await scenario('background-resume', async () => {
    const minutes = Number(process.env.YW_E2E_BACKGROUND_MIN ?? B.native.backgroundMinutesFull);
    A.home(); log(`  backgrounded ${minutes} min`);
    await sleep(minutes * 60000);
    A.sh(`am start -n ${PACKAGE}/.MainActivity`);
    if (!(await A.waitFor('voting', { timeout: 8000 }).then(() => true, () => false))) journeyFail('background resume', `not on voting after resuming from ${minutes} min in background`, A);
    await sleep(3000); await notStuck(A, `resume after ${minutes} min`);
    // Live again? B votes Yep on its current card; A has to see its own matches chip stay consistent and no error.
    await Bp.tap('Yep'); await sleep(1500); await notStuck(A, 'after peer vote post-resume');
  }, { modes: ['full'] });

  await scenario('cold-invite-link', async () => {
    // A makes another room; B's app is killed; the link cold-starts it.
    await toStart(A);
    const code = await createRoom(A, { name: '' });
    Bp.forceStop(); await sleep(500);
    let am;
    const r = await measure({ actor: Bp, phones: [Bp], file: vid('invite-cold'), targets: { B: roiOf(Bp, 'services-sheet', 20000) },
      action: hostAction(() => { am = Bp.openLink(inviteUrl(code)); }), appWindowMs: () => am?.totalTime });
    timing('invite link (app not running) -> automatically joined', B.native.inviteColdMs, r.B, { amStart: am, use: 'settled' });
    // Bob's name is remembered: opening the link joins without touching the Join form.
    await pickNetflix(Bp);
    await Bp.waitFor(/^Waiting for /, { timeout: 10000 });
    S.code2 = code;
  }, { modes: ['full'] });

  await scenario('leave-archive-restore', async () => {
    // B leaves through the room sheet.
    await Bp.tap(/switch couch$/); await Bp.tap(/Couch page$/); await Bp.waitFor('room-sheet');
    await audit(Bp, 'room sheet (friend)');
    await Bp.tap('Leave couch');
    // The confirmation is appended below Settings; bring its actual action into view on a phone.
    await Bp.swipe(540, 1900, 540, 800, 250);
    await Bp.waitFor('Leave');
    await audit(Bp, 'leave confirm');
    await Bp.tap('Leave');
    await Bp.waitFor(START_RE, { timeout: 8000 });
    // A archives, then restores from History.
    await A.tap(/switch couch$/); await A.tap(/Couch page$/); await A.waitFor('room-sheet');
    await A.tap('Archive couch');
    await A.waitFor('New couch', { timeout: 8000 });
    const history = await findByScrolling(A, /^Decided, |^History$/);
    await A.tapXY(history.cx, history.cy);
    await A.waitFor('history-panel');
    const restore = await findByScrolling(A, /^Restore/);
    await audit(A, 'history');
    await A.tapXY(restore.cx, restore.cy);
  }); // gate too: Leave and Archive once tore React Native down on Android (black window)

  await scenario('mixed-android-host-web-guest', async () => {
    const { mixedHostAndroid } = await import('./lib/mixed.mjs');
    await mixedHostAndroid({ phone: A, stack, runDir: RUN, timing, journeyFail });
  }, { modes: ['full'] });
  await scenario('mixed-web-host-android-guest', async () => {
    const { mixedHostWeb } = await import('./lib/mixed.mjs');
    await mixedHostWeb({ phone: Bp, stack, runDir: RUN, timing, journeyFail });
  }, { modes: ['full'] });

  await scenario('maestro-flows', async () => {
    const { runFlows } = await import('./lib/maestro.mjs');
    const r = await runFlows(A, ['smoke-create-room.yaml'], RUN);
    result.maestro = r;
    if (!r.pass) throw new Error(`maestro flows failed: ${r.failed.join(', ')}`);
  }, { modes: ['full'] });

  await scenario('maestro-two-phone-journey', async () => {
    // The same journey through the YAML flows only (what iOS runs on EAS), two phones in sequence.
    const { runFlows } = await import('./lib/maestro.mjs');
    const steps = [];
    const flow = async (p, f, env) => { const r = await runFlows(p, [f], RUN, env); steps.push(...r.results.map(x => ({ phone: p.name, ...x }))); if (!r.pass) throw new Error(`maestro ${f} failed on ${p.name}`); };
    try {
      await flow(A, 'smoke-create-room.yaml', { NAME: 'Ann' });
      const code = await (await import('./lib/journey.mjs')).inviteCode(A);
      Bp.home();
      await flow(Bp, 'join-by-link.yaml', { INVITE_URL: inviteUrl(code), NAME: 'Bob' });
      await flow(A, 'host-start-and-vote.yaml');
      await flow(Bp, 'guest-vote-yep.yaml');
      await flow(A, 'host-propose.yaml');
      await flow(Bp, 'guest-agree.yaml');
    } finally { result.maestro = steps; }
  }, { modes: ['maestro'] });

  for (const [i, l] of logcats.entries()) for (const f of l.stop(path.join(RUN, `logcat-${phones[i].name}.txt`))) result.gates.errors.push({ phone: phones[i].name, ...f });
  for (const p of phones) p.close();
  if (!keep && process.env.YW_E2E_SHUTDOWN === '1') shutdown();
}

try { await main(); } catch (e) { result.fatal = e.stack; log('FATAL', e.message); }
result.wallMs = Date.now() - t0;
const g = result.gates;
result.summary = {
  scenarios: `${result.scenarios.filter(s => s.pass).length}/${result.scenarios.length}`,
  flash: g.flash.length, errors: g.errors.length,
  a11y: g.a11y.length, stuck: g.stuck.length, frames: g.frames.filter(f => !f.pass).length, journey: g.journey.length,
};
// Frame pacing is reported, never a gate, unless asked for on a GPU-backed emulator (YW_E2E_FRAMES=gate).
const framesGate = process.env.YW_E2E_FRAMES === 'gate';
result.pass = !result.fatal && result.scenarios.every(s => s.pass) && Object.entries(result.summary).every(([k, v]) => k === 'scenarios' || (k === 'frames' && !framesGate) || v === 0);
fs.writeFileSync(path.join(RUN, 'result.json'), JSON.stringify(result, null, 2));
log(`${result.pass ? 'PASS' : 'FAIL'} ${mode} in ${(result.wallMs / 1000).toFixed(1)} s ${JSON.stringify(result.summary)} phases ${JSON.stringify(result.phases)}`);
log('result', path.join(RUN, 'result.json'));
process.exit(result.pass ? 0 : 1);
