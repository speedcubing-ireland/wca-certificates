import {Person} from '@wca/helpers';
import {Event} from '@wca/helpers/lib/models/event';
import {Result} from '@wca/helpers/lib/models/result';
import type {
  LiveRound,
  RankingMode,
  V1CompetitionInfo,
  V1CompetitionRound,
} from '../wca-api';
import type {Award} from '../common/awards';
import type {PodiumResult} from '../common/podium';
import type {CompetitionSources} from '../common/results';
import type {WCIF} from '../common/types';

export function makePerson(
  name: string,
  registrantId: number,
  wcaId: string | null,
  countryIso2 = 'IE'
): Person {
  return {name, registrantId, wcaId, countryIso2, roles: [], registration: {status: 'accepted'}} as Person;
}

export function makeWcif(events: Event[] = [], persons: Person[] = []): WCIF {
  return {
    id: 'Test2024',
    name: 'Test Competition 2024',
    shortName: 'Test 2024',
    persons,
    events,
    schedule: {startDate: '2024-06-15'},
    competitorLimit: null,
    extensions: [],
  };
}

export function makeEvent(
  id: string,
  rounds: {id: string; format?: string; linkedRounds?: string[] | null; results?: Result[]}[]
): Event {
  return {id, rounds: rounds.map(round => ({format: 'a', results: [], ...round}))} as unknown as Event;
}

export function makeWcifResult(fields: {
  personId: number;
  best: number;
  average: number;
  ranking?: number | null;
}): Result {
  return {
    personId: fields.personId,
    ranking: fields.ranking ?? null,
    best: fields.best,
    average: fields.average,
    attempts: fields.best === 0 ? [] : [{value: fields.best, reconstruction: null}],
  } as unknown as Result;
}

export type SourceOverrides = Partial<Omit<CompetitionSources, 'wcif'>>;

export function makeSources(wcif: WCIF, overrides: SourceOverrides = {}): CompetitionSources {
  return {wcif, competition: null, postedRounds: [], liveRounds: [], assignedNewcomerWcaIds: [], ...overrides};
}

export interface LiveResultFixture {
  personId: number;
  best: number;
  average: number;
  globalPos?: number | null;
  countryIso2?: string;
}

/** Registration ids equal registrant ids. */
export function makeLiveRound(
  id: string,
  results: LiveResultFixture[],
  completedCompetitors = results.length
): LiveRound {
  return {
    id,
    format: 'a',
    scrambleSetCount: 5,
    extensions: [],
    round_id: 1,
    state_hash: '',
    completed_competitors: completedCompetitors,
    competitors: results.map(result => ({
      id: result.personId,
      registrant_id: result.personId,
      user_id: result.personId,
      wca_id: null,
      name: `Person ${result.personId}`,
      country_iso2: result.countryIso2 ?? 'IE',
    })),
    results: results.map(result => ({
      registration_id: result.personId,
      best: result.best,
      average: result.average,
      global_pos: result.globalPos ?? null,
      local_pos: null,
      round_wcif_id: id,
      single_record_tag: '',
      average_record_tag: '',
      advancing: false,
      advancing_questionable: false,
      attempts: result.best === 0 ? [] : [{attempt_number: 1, value: result.best}],
      last_attempt_entered_at: '',
    })),
  } as LiveRound;
}

export interface PostedResultFixture {
  wcaId: string;
  name: string;
  best: number;
  average: number;
  globalPos: number;
  countryIso2?: string;
}

export function makePostedRound(
  wcifId: string,
  results: PostedResultFixture[],
  rankingMode: RankingMode = 'round'
): V1CompetitionRound {
  return {
    wcif_id: wcifId,
    event_id: wcifId.replace(/-r\d+$/, ''),
    round_type_id: 'f',
    format_id: 'a',
    ranking_mode: rankingMode,
    results: results.map((result, index) => ({
      id: index + 1,
      pos: result.globalPos,
      global_pos: result.globalPos,
      best: result.best,
      average: result.average,
      attempts: [result.best],
      wca_id: result.wcaId,
      name: result.name,
      country_iso2: result.countryIso2 ?? 'IE',
      regional_single_record: null,
      regional_average_record: null,
    })),
  };
}

export function makeCompetitionInfo(status: V1CompetitionInfo['status']): V1CompetitionInfo {
  return {id: 'Test2024', status} as V1CompetitionInfo;
}

export function makeAward(fields: Partial<Award> = {}): Award {
  return {
    id: '333', label: '3x3x3', official: true, eventId: '333', certificateEventName: '3x3x3', format: 'a',
    results: [], inProgress: false, ...fields,
  };
}

export function makePodiumResult(personId: number, ranking: number, fields: Partial<PodiumResult> = {}): PodiumResult {
  return {personId, ranking, best: 700 + ranking * 100, average: 800 + ranking * 100, countryIso2: 'IE', ...fields};
}
