/**
 * The dice's roll on every phone in the room (dice-roll.ts decides who plays it). The MATCH band reads ROLLING
 * while the titles take turns at the dice's pace, then lands on the server's pick: it zooms in, the band flips to
 * TONIGHT with a beat (and a short buzz on Android), and after a moment the poster glides into Tonight's poster on
 * phones (bigger windows fade). Hold to speed it up, tap to land it now: both only change this phone. It sits over
 * every room screen, below the header; Tonight is already underneath when it lets go. Transform and opacity only.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Candidate } from '@goodwatch/yepwatch-contracts/proposal';
import { useReducedMotion } from '../../components/ui';
import { CLAPPER_HEIGHT } from '../glow/Reveal';
import { GText, glow, native } from '../glow/theme';
import { useLayout } from '../shell/layout';
import { Poster } from './Decide';
import { diceRoll, diceStore, playsRoll, roundOf, useDiceState } from './dice-roll';
import { SPIN_STEPS, spinPath } from './matches-in';
import { useOn } from './matches-motion';
import { useRoom, useRoomLive } from './RoomProvider';
import { amber, ink } from './vote/paint';
import { PosterCopy } from './vote/shapes';
import { Word } from './vote/Word';

const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;
/** How long the pick shows once it has landed, before it goes to Tonight. */
const LANDED_MS = 1100;
/** How long a landed pick waits for the room's decision before letting go (the check of where to watch can fail). */
const DECISION_WAIT_MS = 8000;
const ZOOM = 1.22;

/** Plays the room's dice roll over whichever room screen is in front, once per roll on this phone. */
export function DiceRollLayer() {
  const { view, state } = useRoom();
  const live = useRoomLive().snapshot?.shared;
  const dice = useDiceState();
  const phase = view?.phase;
  const round = view ? roundOf(view) : null;
  useEffect(() => { if (phase === 'choosing' && round) diceStore.sawChoosing(round); }, [phase, round]);
  if (!view || !live) return null;
  const roll = diceRoll(view);
  if (!roll || dice.finger) return null;
  if (!playsRoll(roll, { sawChoosing: dice.choosing.has(roll.round), played: dice.played.has(roll.key), phase: view.phase, decidedAt: live.decision?.decidedAt ?? null, now: state.activityNow() })) return null;
  const titles = roll.candidateIds.map((id) => live.candidates.find((c) => c.id === id)).filter((c): c is Candidate => Boolean(c));
  const winner = titles.find((c) => c.id === roll.winner);
  if (titles.length < 2 || !winner) return null;
  return <DiceMoment key={roll.key} titles={titles} winner={winner} decided={view.phase === 'decided'} onDone={() => diceStore.played(roll.key)} />;
}

/** The titles take turns at the dice's own pace and land on the winner; `speed` (held) runs the rest faster, `skip` lands now. */
function useTurns(titles: Candidate[], winner: Candidate, startAfter: number) {
  const reduced = useReducedMotion();
  const path = useMemo(() => spinPath(titles.map((c) => c.id), winner.id), [titles, winner]);
  const [k, setK] = useState(reduced ? path.length - 1 : -1);
  const speed = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (reduced) return;
    const step = (i: number) => {
      setK(i);
      if (i < path.length - 1) timer.current = setTimeout(() => step(i + 1), SPIN_STEPS[i + 1] / speed.current);
    };
    timer.current = setTimeout(() => step(0), startAfter);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const skip = () => { if (timer.current) clearTimeout(timer.current); setK(path.length - 1); };
  return { lit: k < 0 ? titles[0].id : path[k], landed: k >= path.length - 1, speed, skip };
}

function DiceMoment({ titles, winner, decided, onDone }: { titles: Candidate[]; winner: Candidate; decided: boolean; onDone: () => void }) {
  const { phone, wide, z, max, width, height, header } = useLayout();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [a] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [zoom] = useState(() => new Animated.Value(1));
  const [glide] = useState(() => new Animated.Value(0));
  const [held, setHeld] = useState(false);
  const turns = useTurns(titles, winner, 380);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!reduced) Animated.timing(a, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.3)), useNativeDriver: native }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The landing: the pick zooms in with a beat, a short buzz on Android, then a moment to read it.
  useEffect(() => {
    if (!turns.landed) return;
    if (reduced) zoom.setValue(ZOOM);
    else Animated.spring(zoom, { toValue: ZOOM, useNativeDriver: native, friction: 4, tension: 120 }).start();
    if (Platform.OS === 'android') Vibration.vibrate(35);
    const t = setTimeout(() => setReady(true), LANDED_MS);
    return () => clearTimeout(t);
  }, [turns.landed]); // eslint-disable-line react-hooks/exhaustive-deps
  // Hand over once the room is decided (Tonight is underneath by then); a decision that doesn't come lets go anyway.
  useEffect(() => {
    if (!ready) return;
    if (!decided) { const t = setTimeout(onDone, DECISION_WAIT_MS); return () => clearTimeout(t); }
    const run = Animated.timing(glide, { toValue: 1, duration: reduced ? 0 : 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: native });
    run.start(() => onDone());
    return () => run.stop();
  }, [ready, decided]); // eslint-disable-line react-hooks/exhaustive-deps

  const top0 = insets.top + header;
  const stageH = height - top0;
  const pw = Math.min(phone ? max * 0.6 : z(300), (stageH * 0.48) / 1.5);
  const ph = pw * 1.5;
  const top = (stageH - ph) / 2 - (phone ? 30 : z(20));
  const word = turns.landed ? 'TONIGHT' : 'ROLLING';
  const s = Math.min((width * 0.92) / (word.length * 0.66), stageH * (phone ? 0.16 : 0.1));
  // Phones: the band crosses the poster's lower part, like MATCH; bigger windows keep the poster whole above it.
  const bandY = phone ? top + ph * 0.86 : top + ph * 1.02;
  // Tonight's poster on a phone or a narrow window (centered under its clapper); wide windows have it in a column, so they fade.
  const tonightW = Math.min(phone ? 230 : 300, max * 0.62);
  const dy = (phone ? 22 : z(40)) + CLAPPER_HEIGHT + (tonightW * 1.5) / 2 - (top + ph / 2);
  const glides = !wide && !reduced;
  const letGo = glide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const lit = titles.find((c) => c.id === turns.lit) ?? winner;
  const captionW = Math.min(width - 32, phone ? 360 : z(560));
  const caption = turns.landed ? `The dice picked ${winner.title}` : held ? 'Speeding it up' : `Everyone’s in for ${titles.length} · rolling`;
  return (
    <View testID="dice-roll" style={{ position: 'absolute', left: 0, right: 0, top: top0, bottom: 0, zIndex: 80 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={turns.landed ? caption : 'Land the dice now'} accessibilityHint={turns.landed ? undefined : 'Hold to speed it up'}
        onPress={turns.skip} onLongPress={() => {}} delayLongPress={250}
        onPressIn={() => { turns.speed.current = 3; setHeld(true); }} onPressOut={() => { turns.speed.current = 1; setHeld(false); }} style={FILL}>
        {/* The veil hides the room's screens until the pick lets go; it lifts as the poster glides into Tonight. */}
        <Animated.View pointerEvents="none" style={[FILL, { opacity: Animated.multiply(a, letGo) }]}>
          <View style={[FILL, { backgroundColor: glow.bg }]} />
          <View style={[FILL, { opacity: 0.4 }]}><PosterCopy uri={lit.posterUrl} css="blur(40px) saturate(1.3) brightness(0.45)" blur={40} tints={[{ color: '#000000', opacity: 0.4 }]} /></View>
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', top, left: 0, right: 0, alignItems: 'center' }}>
          <Animated.View style={{ width: pw, height: ph, opacity: glides ? 1 : letGo, transform: [
            { translateY: glides ? glide.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) : 0 },
            { rotate: glide.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '0deg'] }) },
            { scale: Animated.multiply(a.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }), glides ? glide.interpolate({ inputRange: [0, 1], outputRange: [1, tonightW / pw / ZOOM] }) : 1) }] }}>
            {titles.map((c) => <Turn key={c.id} c={c} on={turns.lit === c.id} won={turns.landed && c.id === winner.id} w={pw} zoom={c.id === winner.id ? zoom : undefined} />)}
          </Animated.View>
        </View>
        <Animated.View pointerEvents="none" style={[FILL, { opacity: letGo }]}>
          <Band a={a} word={word} y={bandY} s={s} />
          {/* Set widths, centered text: the words changing never move the lines. */}
          <View accessibilityLiveRegion="polite" style={{ position: 'absolute', top: bandY + s * 1.15, left: 0, right: 0, alignItems: 'center', gap: 6 }}>
            <GText bold size={phone ? 16 : z(18)} color={turns.landed ? glow.amber : glow.soft} lines={1} style={{ width: captionW, textAlign: 'center' }}>{caption}</GText>
            <GText size={phone ? 12 : z(13)} color={glow.muted} style={{ width: captionW, textAlign: 'center', opacity: turns.landed ? 0 : 1 }}>Hold to speed up · Tap to land it</GText>
          </View>
        </Animated.View>
      </Pressable>
    </View>
  );
}

/** One title at the center, tilted like MATCH; shown while its turn lasts, framed in amber when it wins. */
function Turn({ c, on, won, w, zoom }: { c: Candidate; on: boolean; won: boolean; w: number; zoom?: Animated.Value }) {
  const v = useOn(on, 90);
  return (
    <Animated.View style={[FILL, { opacity: v, transform: zoom ? [{ scale: zoom }] : [] }]}>
      <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: won ? glow.amber : 'transparent', boxShadow: '0 16px 40px #000000c0' }}>
        <Poster c={c} width={w - 6} radius={11} label={false} />
      </View>
    </Animated.View>
  );
}

/** The MATCH band: sweeps in, and flips with a beat when its word changes. */
function Band({ a, word, y, s }: { a: Animated.Value; word: string; y: number; s: number }) {
  const { width } = useLayout();
  const reduced = useReducedMotion();
  const [flip] = useState(() => new Animated.Value(1));
  const last = useRef(word);
  useEffect(() => {
    if (last.current === word) return;
    last.current = word;
    if (reduced) return;
    flip.setValue(0);
    Animated.spring(flip, { toValue: 1, useNativeDriver: native, friction: 4, tension: 140 }).start();
  }, [word]); // eslint-disable-line react-hooks/exhaustive-deps
  const scale = flip.interpolate({ inputRange: [0, 0.6, 1, 1.2], outputRange: [0.2, 1.18, 1, 0.98] });
  return (
    <Animated.View style={{ position: 'absolute', top: y - s * 0.75, left: -width * 0.1, width: width * 1.2, height: s * 1.5, backgroundColor: amber, alignItems: 'center', justifyContent: 'center',
      transform: [{ rotate: '-8deg' }, { translateX: a.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.6, 0] }) }] }}>
      <Animated.View style={{ transform: [{ scaleY: scale }, { scaleX: scale.interpolate({ inputRange: [0.2, 1.18], outputRange: [0.9, 1.06], extrapolate: 'clamp' }) }] }}>
        {/* A set width, centered: ROLLING turning into TONIGHT never moves the word's box. */}
        <Word text={word} size={s} color={ink} style={{ width: s * 7 * 0.72 }} />
      </Animated.View>
    </Animated.View>
  );
}
