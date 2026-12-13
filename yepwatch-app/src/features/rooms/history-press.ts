import type { DecisionRecord } from '../../core/continuous/room-registry-state';

/**
 * What a tap on a decided card does. A member's tap is a deliberate history selection (badge credit, #829). A live
 * room opens; an expired room's card stays tappable and opens the title on GoodWatch, since the history keeps no
 * title id.
 */
export function historyPress(record: DecisionRecord, { canOpen, member }: { canOpen: boolean; member: boolean }) {
  if (canOpen) return { credit: member, room: record.roomId };
  const query = record.year ? `${record.title} ${record.year}` : record.title;
  return { credit: member, url: `https://goodwatch.app/search?q=${encodeURIComponent(query)}` };
}
