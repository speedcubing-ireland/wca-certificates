import {Event} from '@wca/helpers/lib/models/event';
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

export function parseEventIdFromRoundId(roundId: string): string {
  return roundId.replace(/-r\d+$/, '');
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

  return liveRound.results
    .filter(result => result.best > 0 && result.global_pos > 0)
    .sort((a, b) => a.global_pos - b.global_pos)
    .flatMap(result => {
      const competitor = competitorsByRegistrationId.get(result.registration_id);
      return competitor ? [toPodiumResult({
        personId: competitor.registrant_id,
        ranking: result.global_pos,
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

function buildPodiumData(format: string | null, results: PodiumResult[]): EventPodiumFields | null {
  if (!format || !results.length) return null;
  return {hasPodiumResults: true, podiumFormat: format, podiumSourceResults: results};
}

function buildWcifPodiumData(
  event: Event,
  personIndex: PersonIndex
): EventPodiumFields | null {
  const rounds = getFinalRoundGroup(event);
  const format = rounds[0]?.format ?? null;
  if (!format) return null;

  const results = mapWcifResultsToPodiumResults(
    rounds.flatMap(round => round.results ?? []).filter(result => result.best > 0),
    personIndex
  );
  const rankedResults = rankResultsByFormat(bestResultsPerPerson(results, format), format);
  return buildPodiumData(format, rankedResults);
}

function buildLivePodiumData(eventId: string, liveRounds: LiveRound[]): EventPodiumFields | null {
  const liveRound = liveRounds.find(round =>
    parseEventIdFromRoundId(round.id) === eventId && round.results.length > 0
  );
  return liveRound
    ? buildPodiumData(liveRound.format, mapLiveRoundResults(liveRound))
    : null;
}

function buildPublishedPodiumData(
  publishedPodiums: WcaApiResult[],
  event: Event,
  personIndex: PersonIndex
): EventPodiumFields | null {
  const eventResults = publishedPodiums
    .filter(result => result.event_id === event.id && result.best > 0 && result.pos > 0);
  const format = eventResults[0]?.format_id
    ?? event.rounds?.[event.rounds.length - 1]?.format
    ?? null;
  if (!format) return null;

  const results = mapApiResultsToPodiumResults(eventResults, personIndex);
  return buildPodiumData(
    format,
    rankResultsByFormat(bestResultsPerPerson(results, format), format)
  );
}

function buildOfficialResultsPodiumData(
  officialResults: WcaApiResult[],
  event: Event,
  personIndex: PersonIndex
): EventPodiumFields | null {
  const rounds = getFinalRoundGroup(event);
  const roundTypeIds = getRoundTypeIds(event, rounds);
  if (!roundTypeIds.length) return null;

  const eventResults = officialResults.filter(result =>
    result.event_id === event.id
    && result.best > 0
    && roundTypeIds.includes(result.round_type_id)
  );
  const format = eventResults[0]?.format_id ?? rounds[0]?.format ?? null;
  if (!format) return null;

  const results = mapApiResultsToPodiumResults(eventResults, personIndex);
  return buildPodiumData(
    format,
    rankResultsByFormat(bestResultsPerPerson(results, format), format)
  );
}

export function buildEventPodiumData(
  event: Event,
  liveRounds: LiveRound[],
  publishedPodiums: WcaApiResult[],
  personIndex: PersonIndex,
  officialResults: WcaApiResult[] = []
): EventPodiumFields {
  return buildOfficialResultsPodiumData(officialResults, event, personIndex)
    ?? buildPublishedPodiumData(publishedPodiums, event, personIndex)
    ?? buildLivePodiumData(event.id, liveRounds)
    ?? buildWcifPodiumData(event, personIndex)
    ?? {hasPodiumResults: false, podiumFormat: null, podiumSourceResults: []};
}

export function applyPodiumDataToEvents(
  wcif: WCIF,
  liveRounds: LiveRound[],
  publishedPodiums: WcaApiResult[],
  officialResults: WcaApiResult[] = []
): EventWithPodium[] {
  const personIndex = buildPersonIndex(wcif);
  return wcif.events.map(event => ({
    ...event,
    ...buildEventPodiumData(event, liveRounds, publishedPodiums, personIndex, officialResults),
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
