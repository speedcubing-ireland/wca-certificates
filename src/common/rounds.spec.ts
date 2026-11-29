import {Event} from '@wca/helpers/lib/models/event';
import {getFinalRoundGroup, getFirstRoundGroup, getRoundTypeIds} from './rounds';

function makeEvent(rounds: {id: string; linkedRounds?: string[] | null; cutoff?: object}[]): Event {
  return {
    id: '333',
    rounds: rounds.map(round => ({format: 'a', results: [], cutoff: null, ...round})),
  } as unknown as Event;
}

const ids = (rounds: {id: string}[]) => rounds.map(round => round.id);

describe('rounds', () => {
  it('should group a two-round Dual Round final as both the first and final round', () => {
    // Shape of WCIF v2 for e.g. RoyalCountyColours2026 3x3x3
    const event = makeEvent([
      {id: '333-r1', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r2', linkedRounds: ['333-r1', '333-r2']},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1', '333-r2']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r1', '333-r2']);
    expect(getRoundTypeIds(event, getFinalRoundGroup(event))).toEqual(['1', 'f']);
  });

  it('should group a first-round Dual Round followed by a final', () => {
    const event = makeEvent([
      {id: '333-r1', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r2', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r3', linkedRounds: null},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1', '333-r2']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r3']);
  });

  it('should group a Dual Round final preceded by an ordinary round', () => {
    const event = makeEvent([
      {id: '333-r1', linkedRounds: null},
      {id: '333-r2', linkedRounds: ['333-r2', '333-r3']},
      {id: '333-r3', linkedRounds: ['333-r2', '333-r3']},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r2', '333-r3']);
    expect(getRoundTypeIds(event, getFinalRoundGroup(event))).toEqual(['2', 'f']);
  });

  it('should keep ordinary rounds separate', () => {
    const event = makeEvent([{id: '333-r1'}, {id: '333-r2'}]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r2']);
  });

  it('should handle events without rounds', () => {
    expect(getFirstRoundGroup(undefined)).toEqual([]);
    expect(getFinalRoundGroup(makeEvent([]))).toEqual([]);
  });
});
