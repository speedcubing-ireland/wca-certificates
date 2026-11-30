import type {Event} from '@wca/helpers/lib/models/event';
import type {Round} from '@wca/helpers/lib/models/round';

type WcifRound = Round & {linkedRounds?: string[] | null};

function getRoundGroup(event: Event, round: Round | undefined): Round[] {
  if (!round) return [];
  const linkedRoundIds = (round as WcifRound).linkedRounds;
  return linkedRoundIds?.length
    ? event.rounds.filter(candidate => linkedRoundIds.includes(candidate.id))
    : [round];
}

export function getFirstRoundGroup(event: Event | undefined): Round[] {
  return event ? getRoundGroup(event, event.rounds?.[0]) : [];
}

export function getFinalRoundGroup(event: Event): Round[] {
  return getRoundGroup(event, event.rounds?.[event.rounds.length - 1]);
}
