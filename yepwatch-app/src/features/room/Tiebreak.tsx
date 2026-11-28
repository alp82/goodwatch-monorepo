/**
 * The dice: everyone's in for two or more titles. Someone taps Pick one of N on Matches (`confirm_in`); the
 * server rolls as the tiebreak opens and Matches opens this on every phone. The dice lights one title at a time
 * and lands on the server's outcome, the same title on every phone, before Tonight takes over. A bottom sheet on
 * phones, a centered panel on bigger windows.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import type { Candidate } from '@goodwatch/yepwatch-contracts/proposal';
import { useReducedMotion } from '../../components/ui';
import { GText, Icon, glow } from '../glow/theme';
import { useLayout } from '../shell/layout';
import { Sheet } from '../shell/Sheet';
import { R } from '../shell/tokens';
import { Poster } from './Decide';
import { useOn } from './matches-motion';
import { SPIN_STEPS, spinPath, type TieOutcome } from './matches-in';

export interface TiebreakProps {
  tied: Candidate[];
  /** The server's outcome; the dice lands on its winner. */
  outcome: TieOutcome | null;
  /** The winner is showing (the dice has landed); may return a cleanup. */
  onLanded?: () => void | (() => void);
  onClose: () => void;
}

/** The dice's light on one title at a time, landing on the winner; reduced motion lands at once. */
function useSpin(among: string[] | null, winner: string | null) {
  const reduced = useReducedMotion();
  const key = among && winner ? `${among.join(',')}>${winner}` : '';
  const [at, setAt] = useState<{ key: string; lit: string | null; done: boolean }>({ key: '', lit: null, done: false });
  useEffect(() => {
    if (!key || !among || !winner || reduced) return;
    const path = spinPath(among, winner);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 0;
    path.forEach((id, i) => {
      t += SPIN_STEPS[i];
      timers.push(setTimeout(() => setAt({ key, lit: id, done: i === path.length - 1 }), t));
    });
    return () => timers.forEach(clearTimeout);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (key && reduced) return { key, lit: winner, done: true };
  return at.key === key ? at : { key, lit: null, done: false };
}

function TieTile({ c, width, lit, dim }: { c: Candidate; width: number; lit: boolean; dim: boolean }) {
  const { z } = useLayout();
  const frame = useOn(lit, 120);
  const faded = useOn(dim, 260);
  return (
    <View accessible accessibilityLabel={c.title} style={{ width }}>
      <Animated.View style={{ gap: 8, opacity: faded.interpolate({ inputRange: [0, 1], outputRange: [1, 0.38] }), transform: [{ scale: frame.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] }}>
        <View>
          <Poster c={c} width={width} radius={R.control} label={false} />
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -3, right: -3, top: -3, bottom: -3, borderRadius: R.control + 3, borderWidth: 3, borderColor: glow.amber, opacity: frame }} />
        </View>
        <GText bold size={z(14)} lines={2} style={{ textAlign: 'center' }}>{c.title}</GText>
      </Animated.View>
    </View>
  );
}

export function Tiebreak({ tied, outcome, onLanded, onClose }: TiebreakProps) {
  const { phone, z, width: windowWidth } = useLayout();
  const spin = useSpin(outcome ? outcome.among : null, outcome ? outcome.winner : null);
  const done = outcome ? (!outcome.spun || spin.done) : false;
  const landedRef = useRef(onLanded);
  useEffect(() => { landedRef.current = onLanded; });
  useEffect(() => (done ? landedRef.current?.() ?? undefined : undefined), [done]);
  const winner = done && outcome ? tied.find((c) => c.id === outcome.winner) ?? null : null;
  const inner = (phone ? windowWidth - 40 : z(560));
  const gap = phone ? 10 : z(16);
  const tileW = Math.min(phone ? 130 : z(160), Math.floor((inner - gap * (tied.length - 1)) / tied.length));
  return (
    <Sheet testID="tiebreak" title={`Everyone’s in for ${tied.length}`} onClose={onClose} width={620}
      actions={<View style={{ minHeight: z(54) }} />}>
      <View style={{ gap: 6 }}>
        <GText bold size={phone ? 24 : z(30)} style={{ letterSpacing: -0.8 }}>{winner ? winner.title : 'Which one tonight?'}</GText>
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
          <Icon name="dice" size={16} color={glow.amber} />
          <GText size={z(14)} color={winner ? glow.amber : glow.soft} style={{ flex: 1 }}>{winner ? `The dice picked ${winner.title}` : 'Rolling the dice'}</GText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap }}>
        {tied.map((c) => (
          <TieTile key={c.id} c={c} width={tileW} lit={spin.lit === c.id || (done && outcome?.winner === c.id)} dim={done && outcome?.winner !== c.id} />
        ))}
      </View>
    </Sheet>
  );
}
