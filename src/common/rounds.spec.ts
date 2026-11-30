import {getFinalRoundGroup, getFirstRoundGroup} from './rounds';
import {makeEvent} from '../testing/fixtures';

const ids = (rounds: {id: string}[]) => rounds.map(round => round.id);

describe('rounds', () => {
  it('should group a two-round Dual Round final as both the first and final round', () => {
    const event = makeEvent('333', [
      {id: '333-r1', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r2', linkedRounds: ['333-r1', '333-r2']},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1', '333-r2']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r1', '333-r2']);
  });

  it('should group a first-round Dual Round followed by a final', () => {
    const event = makeEvent('333', [
      {id: '333-r1', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r2', linkedRounds: ['333-r1', '333-r2']},
      {id: '333-r3', linkedRounds: null},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1', '333-r2']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r3']);
  });

  it('should group a Dual Round final preceded by an ordinary round', () => {
    const event = makeEvent('333', [
      {id: '333-r1', linkedRounds: null},
      {id: '333-r2', linkedRounds: ['333-r2', '333-r3']},
      {id: '333-r3', linkedRounds: ['333-r2', '333-r3']},
    ]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r2', '333-r3']);
  });

  it('should keep ordinary rounds separate', () => {
    const event = makeEvent('333', [{id: '333-r1'}, {id: '333-r2'}]);

    expect(ids(getFirstRoundGroup(event))).toEqual(['333-r1']);
    expect(ids(getFinalRoundGroup(event))).toEqual(['333-r2']);
  });

  it('should handle events without rounds', () => {
    expect(getFirstRoundGroup(undefined)).toEqual([]);
    expect(getFinalRoundGroup(makeEvent('333', []))).toEqual([]);
  });
});
