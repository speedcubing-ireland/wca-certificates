import type {Event} from '@wca/helpers/lib/models/event';
import type {Round} from '@wca/helpers/lib/models/round';

type RoundWithLinks = Round & {linkedRounds?: string[] | null};

export function isDualRound(firstRound: Round, secondRound: Round | undefined): boolean {
  if (!secondRound) return false;

  const linkedRounds = (firstRound as RoundWithLinks).linkedRounds;
  if (linkedRounds?.includes(firstRound.id) && linkedRounds.includes(secondRound.id)) {
    return true;
  }

  // WCIF v1 backports the first half of a Dual Round as 100% advancement.
  return firstRound.advancementCondition?.type === 'percent'
    && firstRound.advancementCondition.level === 100;
}

export function getFirstRoundGroup(event: Event | undefined): Round[] {
  const rounds = event?.rounds ?? [];
  if (!rounds.length) return [];
  return isDualRound(rounds[0], rounds[1]) ? rounds.slice(0, 2) : rounds.slice(0, 1);
}

export function getFinalRoundGroup(event: Event): Round[] {
  const rounds = event.rounds ?? [];
  if (!rounds.length) return [];
  const finalPair = rounds.slice(-2);
  return isDualRound(finalPair[0], finalPair[1])
    ? finalPair
    : rounds.slice(-1);
}

export function getRoundTypeId(round: Round, roundNumber: number, totalRounds: number): string {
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
