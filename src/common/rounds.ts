import type {Event} from '@wca/helpers/lib/models/event';
import type {Round} from '@wca/helpers/lib/models/round';

/** WCIF v2 lists every round of a Dual Round (a.k.a. linked rounds) on each of those rounds. */
type WcifRound = Round & {linkedRounds?: string[] | null};

/** The rounds ranked together with `round`: its whole Dual Round, or just the round itself. */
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

function getRoundTypeId(round: Round, roundNumber: number, totalRounds: number): string {
  if (roundNumber === totalRounds) return round.cutoff ? 'c' : 'f';
  if (roundNumber === 1) return round.cutoff ? 'd' : '1';
  if (roundNumber === 2) return round.cutoff ? 'e' : '2';
  return round.cutoff ? 'g' : '3';
}

export function getRoundTypeIds(event: Event, rounds: Round[]): string[] {
  return rounds.map(round => {
    const roundIndex = event.rounds.indexOf(round);
    return getRoundTypeId(round, roundIndex + 1, event.rounds.length);
  });
}
