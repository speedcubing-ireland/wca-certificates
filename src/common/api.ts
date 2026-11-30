import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {Observable, catchError, forkJoin, map, of, switchMap} from 'rxjs';
import {environment} from '../environments/environment';
import type {Competitions, LiveRound, V1CompetitionInfo, V1CompetitionRound} from '../wca-api';
import {getAwardRoundIds} from './awards';
import {CompetitionSources} from './results';
import {Competition, WCIF} from './types';

export const WCA_API = `${environment.wcaUrl}/api`;
const COMPETITION_LISTS = 'https://raw.githubusercontent.com/speedcubing-ireland/wca-analysis/api/competitions';
const NORTHERN_IRELAND_COUNTIES = [
  'County Antrim',
  'County Armagh',
  'County Down',
  'County Fermanagh',
  'County Londonderry',
  'County Tyrone',
];
const DAY_MS = 24 * 60 * 60 * 1000;

function forkJoinAll<T>(requests: Observable<T>[]): Observable<T[]> {
  return requests.length ? forkJoin(requests) : of([]);
}

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private http = inject(HttpClient);

  getIrishCompetitions(): Observable<Competition[]> {
    const window = (environment.testMode ? 365 : 56) * DAY_MS;
    const now = Date.now();
    return forkJoin([this.getCompetitionList('IE'), this.getCompetitionList('GB')]).pipe(
      map(([irish, uk]) => [
        ...irish,
        ...uk.filter(competition => NORTHERN_IRELAND_COUNTIES.some(county => competition.city.includes(county))),
      ].filter(competition =>
        new Date(competition.date.till).getTime() >= now - window
        && new Date(competition.date.from).getTime() <= now + window
      ))
    );
  }

  private getCompetitionList(country: string): Observable<Competition[]> {
    return this.http.get<{items?: Competition[]}>(`${COMPETITION_LISTS}/${country}.json`).pipe(
      map(response => response.items ?? []),
      catchError(() => of([]))
    );
  }

  getWcif(competitionId: string): Observable<WCIF> {
    // Only v2 has `linkedRounds`, which identify Dual Rounds.
    return this.http.get<WCIF>(`${WCA_API}/v0/competitions/${competitionId}/wcif/version/2`);
  }

  loadCompetition(competitionId: string): Observable<CompetitionSources> {
    return forkJoin({
      wcif: this.getWcif(competitionId),
      competition: this.getOptional<V1CompetitionInfo>(`/v1/competitions/${competitionId}`),
    }).pipe(
      switchMap(({wcif, competition}) => {
        const posted = competition?.status === 'results_posted';
        // WCA IDs are only assigned after a competition, so no newcomer has one yet.
        const running = competition?.status === 'announced';
        return forkJoin({
          postedRounds: posted ? this.getPostedRounds(competitionId) : of([]),
          liveRounds: posted ? of([]) : this.getLiveRounds(competitionId, getAwardRoundIds(wcif)),
          assignedNewcomerWcaIds: running ? of([]) : this.getAssignedNewcomerWcaIds(wcif),
        }).pipe(map(results => ({wcif, competition, ...results})));
      })
    );
  }

  private getPostedRounds(competitionId: string): Observable<V1CompetitionRound[]> {
    return this.getOptional<V1CompetitionRound[]>(`/v1/competitions/${competitionId}/results`)
      .pipe(map(rounds => rounds ?? []));
  }

  private getLiveRounds(competitionId: string, roundIds: string[]): Observable<LiveRound[]> {
    return forkJoinAll(roundIds.map(roundId =>
      this.getOptional<LiveRound>(`/v1/competitions/${competitionId}/live/rounds/${roundId}`)
    )).pipe(map(rounds => rounds.filter((round): round is LiveRound => round !== null)));
  }

  /** WCA IDs first assigned at this competition, or null if any could not be checked. */
  private getAssignedNewcomerWcaIds(wcif: WCIF): Observable<string[] | null> {
    const year = wcif.schedule?.startDate?.slice(0, 4);
    if (!year) return of(null);

    const candidates = wcif.persons
      .filter(person => person.wcaId?.startsWith(year) && person.registration?.eventIds.includes('333'))
      .map(person => person.wcaId!);
    return forkJoinAll(candidates.map(wcaId =>
      this.getOptional<Competitions>(`/v0/persons/${wcaId}/competitions`)
    )).pipe(map(competitionLists => competitionLists.every(list => list !== null)
      ? candidates.filter((_, index) =>
        competitionLists[index]!.length > 0 && competitionLists[index]!.every(({id}) => id === wcif.id))
      : null));
  }

  private getOptional<T>(path: string): Observable<T | null> {
    return this.http.get<T>(`${WCA_API}${path}`).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status !== 404) console.error(`WCA API ${path} failed`, error);
        return of(null);
      })
    );
  }
}
