import {Event} from '@wca/helpers/lib/models/event';
import type {Round} from '@wca/helpers/lib/models/round';
import {Result} from '@wca/helpers/lib/models/result';
import {Person} from '@wca/helpers';
import type {LiveRound, Result as WcaApiResult} from '../wca-api/openapiClient';
import {bestResultsPerPerson, getPodiumWarning, podiumByRanking, rankResultsByFormat} from './podium';
import {getFinalRoundGroup, getRoundTypeIds} from './rounds';
import {WCIF} from './types';

export interface PodiumResult extends Result {
  countryIso2?: string;
  rankingAfterFiltering?: number;
}

/** Results loaded from the WCA API, from freshest to most final. */
export interface CompetitionResults {
  /** Integrated live results for the rounds certificates need. */
  liveRounds: LiveRound[];
  /** Submitted results (`/results`). */
  officialResults: WcaApiResult[];
  /** Submitted podium summary (`/podiums`). */
  publishedPodiums: WcaApiResult[];
}

export interface RankedRoundResults {
  format: string;
  /** One result per person, ranked by `format`. */
  results: PodiumResult[];
}

export interface EventPodiumFields {
  hasPodiumResults: boolean;
  podiumFormat: string | null;
  podiumSourceResults: PodiumResult[];
}

export type EventWithPodium = Event & EventPodiumFields & {
  printCertificate?: boolean;
};

export interface PersonIndex {
  resolveRegistrantId(wcaId: string, name: string): number;
  resolvePerson(registrantId: number): Person | undefined;
  isNewcomer(registrantId: number): boolean;
}

export function buildPersonIndex(
  wcif: WCIF,
  assignedNewcomerWcaIds: readonly string[] = []
): PersonIndex {
  const byName = new Map(wcif.persons.map(person => [person.name, person]));
  const byWcaId = new Map(
    wcif.persons.filter(person => person.wcaId).map(person => [person.wcaId!, person])
  );
  const byRegistrantId = new Map(wcif.persons.map(person => [person.registrantId, person]));
  const assignedNewcomers = new Set(assignedNewcomerWcaIds);

  return {
    resolveRegistrantId(wcaId: string, name: string): number {
      return byWcaId.get(wcaId)?.registrantId ?? byName.get(name)?.registrantId ?? 0;
    },
    resolvePerson(registrantId: number): Person | undefined {
      return byRegistrantId.get(registrantId);
    },
    isNewcomer(registrantId: number): boolean {
      const person = byRegistrantId.get(registrantId);
      return !!person && (!person.wcaId || assignedNewcomers.has(person.wcaId));
    },
  };
}

function mapAttempts(values: number[]): Result['attempts'] {
  return values.map(attempt => ({
    result: attempt,
    reconstruction: null,
  }));
}

function toPodiumResult(fields: {
  personId: number;
  ranking: number;
  best: number;
  average: number;
  attempts: Result['attempts'];
  countryIso2?: string;
}): PodiumResult {
  return {
    personId: fields.personId,
    ranking: fields.ranking,
    best: fields.best,
    average: fields.average,
    attempts: fields.attempts,
    countryIso2: fields.countryIso2,
  };
}

function mapLiveRoundResults(liveRound: LiveRound): PodiumResult[] {
  const competitorsByRegistrationId = new Map(
    liveRound.competitors.map(competitor => [competitor.id, competitor])
  );

  return liveRound.results.flatMap(result => {
    const competitor = competitorsByRegistrationId.get(result.registration_id);
    return competitor ? [toPodiumResult({
      personId: competitor.registrant_id,
      ranking: result.global_pos ?? 0,
      best: result.best,
      average: result.average,
      attempts: mapAttempts(result.attempts.map(attempt => attempt.value)),
      countryIso2: competitor.country_iso2,
    })] : [];
  });
}

export function mapApiResultsToPodiumResults(
  apiResults: WcaApiResult[],
  personIndex: PersonIndex
): PodiumResult[] {
  return apiResults.flatMap(result => {
    const personId = personIndex.resolveRegistrantId(result.wca_id, result.name);
    return personId ? [toPodiumResult({
      personId,
      ranking: result.pos,
      best: result.best,
      average: result.average,
      attempts: mapAttempts(result.attempts),
      countryIso2: result.country_iso2,
    })] : [];
  });
}

export function mapWcifResultsToPodiumResults(
  results: Result[],
  personIndex: PersonIndex
): PodiumResult[] {
  return results.map(result => ({
    ...result,
    countryIso2: personIndex.resolvePerson(result.personId)?.countryIso2,
  }));
}

/** Raw results for a group of rounds from one data source; empty when it has none yet. */
type RoundResultsSource = (event: Event, rounds: Round[]) => PodiumResult[];

function liveResultsSource(liveRounds: LiveRound[]): RoundResultsSource {
  const liveRoundsById = new Map(liveRounds.map(liveRound => [liveRound.id, liveRound]));
  return (_event, rounds) => rounds.flatMap(round => {
    const liveRound = liveRoundsById.get(round.id);
    return liveRound ? mapLiveRoundResults(liveRound) : [];
  });
}

function officialResultsSource(officialResults: WcaApiResult[], personIndex: PersonIndex): RoundResultsSource {
  return (event, rounds) => {
    const roundTypeIds = getRoundTypeIds(event, rounds);
    return mapApiResultsToPodiumResults(
      officialResults.filter(result =>
        result.event_id === event.id && roundTypeIds.includes(result.round_type_id)),
      personIndex
    );
  };
}

/** Only covers the final round podium, so it can't stand in for a full round. */
function publishedPodiumsSource(publishedPodiums: WcaApiResult[], personIndex: PersonIndex): RoundResultsSource {
  return event => mapApiResultsToPodiumResults(
    publishedPodiums.filter(result => result.event_id === event.id && result.pos > 0),
    personIndex
  );
}

function wcifResultsSource(personIndex: PersonIndex): RoundResultsSource {
  return (_event, rounds) => mapWcifResultsToPodiumResults(
    rounds.flatMap(round => round.results ?? []),
    personIndex
  );
}

/**
 * Ranks the rounds' results (all halves of a Dual Round together) from the first source that
 * has any, keeping each person's best result.
 */
function rankFromFirstAvailableSource(
  event: Event,
  rounds: Round[],
  sources: RoundResultsSource[]
): RankedRoundResults | null {
  const format = rounds[0]?.format;
  if (!format) return null;

  for (const source of sources) {
    const results = source(event, rounds).filter(result => result.best > 0);
    if (results.length) {
      return {format, results: rankResultsByFormat(bestResultsPerPerson(results, format), format)};
    }
  }
  return null;
}

/** Live results first, then submitted results, then the results in the WCIF. */
export function getRankedRoundResults(
  event: Event,
  rounds: Round[],
  competitionResults: CompetitionResults,
  personIndex: PersonIndex
): RankedRoundResults | null {
  return rankFromFirstAvailableSource(event, rounds, [
    liveResultsSource(competitionResults.liveRounds),
    officialResultsSource(competitionResults.officialResults, personIndex),
    wcifResultsSource(personIndex),
  ]);
}

export function buildEventPodiumData(
  event: Event,
  competitionResults: CompetitionResults,
  personIndex: PersonIndex
): EventPodiumFields {
  const ranked = rankFromFirstAvailableSource(event, getFinalRoundGroup(event), [
    liveResultsSource(competitionResults.liveRounds),
    officialResultsSource(competitionResults.officialResults, personIndex),
    publishedPodiumsSource(competitionResults.publishedPodiums, personIndex),
    wcifResultsSource(personIndex),
  ]);
  return ranked
    ? {hasPodiumResults: true, podiumFormat: ranked.format, podiumSourceResults: ranked.results}
    : {hasPodiumResults: false, podiumFormat: null, podiumSourceResults: []};
}

export function applyPodiumDataToEvents(
  wcif: WCIF,
  competitionResults: CompetitionResults
): EventWithPodium[] {
  const personIndex = buildPersonIndex(wcif);
  return wcif.events.map(event => ({
    ...event,
    ...buildEventPodiumData(event, competitionResults, personIndex),
  }));
}

export function filterPodiumResults(
  sourceResults: PodiumResult[],
  countriesFilter: string
): PodiumResult[] {
  let results = sourceResults.filter(result => result.best > 0);
  if (countriesFilter?.trim()) {
    const codes = new Set(
      countriesFilter.split(';').map(code => code.trim().toUpperCase()).filter(Boolean)
    );
    results = results.filter(result =>
      result.countryIso2 && codes.has(result.countryIso2.toUpperCase())
    );
  }
  return results;
}

export function derivePodiumPlaces(
  podiumSourceResults: PodiumResult[],
  countriesFilter: string
): PodiumResult[] {
  return podiumByRanking(filterPodiumResults(podiumSourceResults, countriesFilter)) as PodiumResult[];
}

export function getEventPodiumWarning(
  event: Pick<EventPodiumFields, 'hasPodiumResults' | 'podiumSourceResults'>,
  countriesFilter: string,
  includeOverflowWarning = true
): string {
  if (!event.hasPodiumResults) {
    return getPodiumWarning(0);
  }
  return getPodiumWarning(
    derivePodiumPlaces(event.podiumSourceResults, countriesFilter).length,
    includeOverflowWarning
  );
}
