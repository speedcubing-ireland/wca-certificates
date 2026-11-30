import {EventId, getEventName} from '@wca/helpers';
import type {Round} from '@wca/helpers/lib/models/round';
import {getPodiumWarning, PodiumResult, podiumByRanking, rankResultsByFormat} from './podium';
import {buildPersonIndex, CompetitionSources, getRankedRoundResults, PersonIndex, RankedRoundResults} from './results';
import {getFinalRoundGroup, getFirstRoundGroup} from './rounds';
import {WCIF} from './types';

export interface Award {
  id: string;
  label: string;
  official: boolean;
  eventId: string;
  certificateEventName: string;
  format: string;
  results: PodiumResult[];
  inProgress: boolean;
}

export function eventName(eventId: string): string {
  return getEventName(eventId as EventId).replace(' Cube', '');
}

function newcomerRounds(wcif: WCIF): Round[] {
  return getFirstRoundGroup(wcif.events.find(event => event.id === '333'));
}

export function getAwardRoundIds(wcif: WCIF): string[] {
  const rounds = [...wcif.events.flatMap(getFinalRoundGroup), ...newcomerRounds(wcif)];
  return [...new Set(rounds.map(round => round.id))];
}

function award(
  fields: Pick<Award, 'id' | 'label' | 'official' | 'eventId' | 'certificateEventName'>,
  rounds: Round[],
  ranked: RankedRoundResults | null,
  eligible?: (result: PodiumResult) => boolean
): Award {
  const format = rounds[0]?.format ?? '';
  const results = ranked?.results ?? [];
  return {
    ...fields,
    format,
    results: eligible ? rankResultsByFormat(results.filter(eligible), format) : results,
    inProgress: ranked?.inProgress ?? false,
  };
}

function podiumAward(event: WCIF['events'][number], sources: CompetitionSources, persons: PersonIndex): Award {
  const rounds = getFinalRoundGroup(event);
  const name = eventName(event.id);
  return award(
    {id: event.id, label: name, official: true, eventId: event.id, certificateEventName: name},
    rounds,
    getRankedRoundResults(rounds, sources, persons)
  );
}

function fastestNewcomerAward(sources: CompetitionSources, persons: PersonIndex): Award {
  const rounds = newcomerRounds(sources.wcif);
  return award(
    {
      id: 'fastest-newcomer-333',
      label: 'Fastest Newcomer (First Round)',
      official: false,
      eventId: '333',
      certificateEventName: '3x3x3 Newcomer',
    },
    rounds,
    sources.assignedNewcomerWcaIds === null ? null : getRankedRoundResults(rounds, sources, persons),
    result => persons.isNewcomer(result.personId)
  );
}

export function buildAwards(sources: CompetitionSources): Award[] {
  const persons = buildPersonIndex(sources.wcif, sources.assignedNewcomerWcaIds ?? []);
  return [
    ...sources.wcif.events.map(event => podiumAward(event, sources, persons)),
    fastestNewcomerAward(sources, persons),
  ];
}

export function awardPodium(award: Award, countriesFilter: string): PodiumResult[] {
  const countries = countriesFilter.split(';').map(code => code.trim().toUpperCase()).filter(Boolean);
  return podiumByRanking(countries.length
    ? award.results.filter(result => countries.includes(result.countryIso2?.toUpperCase() ?? ''))
    : award.results);
}

export function awardWarning(award: Award, countriesFilter: string): string {
  const warning = getPodiumWarning(awardPodium(award, countriesFilter).length);
  return award.inProgress
    ? ['Results still being entered', warning].filter(Boolean).join(' · ')
    : warning;
}
