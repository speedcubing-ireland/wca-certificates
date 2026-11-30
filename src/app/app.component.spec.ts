import {groupCompetitions} from './app.component';
import {Competition} from '../common/types';

function makeCompetition(id: string, from: string, till = from): Competition {
  return {id, name: id, date: {from, till}, city: 'Dublin', country: 'Ireland'};
}

describe('groupCompetitions', () => {
  const today = new Date(2024, 5, 15);
  const ids = (competitions: Competition[]) => competitions.map(({id}) => id);

  it('should group competitions into in progress, upcoming and completed', () => {
    const groups = groupCompetitions([
      makeCompetition('Past', '2024-06-14'),
      makeCompetition('Current', '2024-06-15'),
      makeCompetition('MultiDay', '2024-06-14', '2024-06-16'),
      makeCompetition('Future', '2024-06-16'),
    ], today);

    expect(groups.map(group => ids(group.competitions))).toEqual([['MultiDay', 'Current'], ['Future'], ['Past']]);
  });

  it('should sort upcoming competitions soonest first and completed ones latest first', () => {
    const groups = groupCompetitions([
      makeCompetition('Later', '2024-06-20'),
      makeCompetition('Sooner', '2024-06-18'),
      makeCompetition('Older', '2024-06-01'),
      makeCompetition('Recent', '2024-06-10'),
    ], today);

    expect(ids(groups[1].competitions)).toEqual(['Sooner', 'Later']);
    expect(ids(groups[2].competitions)).toEqual(['Recent', 'Older']);
  });
});
