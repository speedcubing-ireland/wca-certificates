import {Injectable, InjectionToken, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, defer, forkJoin, of, throwError} from 'rxjs';
import {map, catchError, switchMap} from 'rxjs/operators';
import {environment} from '../environments/environment';
import {AuthService} from './auth';
import {
  Competition,
  RawCompetition,
  CompetitionsApiResponse,
  WCIF,
  WcaApiLoadOutcome,
} from './types';
import {configureWcaClient, client, getWcaAuthHeaders} from './wca-client';
import {
  competitionPodiums,
  liveRoundResults,
  personCompetitions,
  resultsByCompetition,
  type LiveRound,
  type PersonCompetition,
  type Result as WcaApiResult,
} from '../wca-api/openapiClient';
import {getCertificateRoundIds, type CompetitionApiSources} from './competition-certificate-data';

interface WcaClientResponse<T> {
  data?: T;
  error?: unknown;
  response?: Response;
}

export interface WcaResultsClient {
  getLiveRound(competitionId: string, roundId: string): Promise<WcaClientResponse<LiveRound>>;
  getCompetitionPodiums(competitionId: string): Promise<WcaClientResponse<WcaApiResult[]>>;
  getCompetitionResults(competitionId: string): Promise<WcaClientResponse<WcaApiResult[]>>;
  getPersonCompetitions(wcaId: string): Promise<WcaClientResponse<PersonCompetition[]>>;
}

export const WCA_RESULTS_CLIENT = new InjectionToken<WcaResultsClient>('WCA_RESULTS_CLIENT', {
  providedIn: 'root',
  factory: () => ({
    getLiveRound: (competitionId, roundId) => liveRoundResults({client, path: {competitionId, roundId}}),
    getCompetitionPodiums: competitionId => competitionPodiums({client, path: {competitionId}}),
    getCompetitionResults: competitionId => resultsByCompetition({client, path: {competitionId}}),
    getPersonCompetitions: wcaId => personCompetitions({client, path: {wcaId}}),
  }),
});

@Injectable({
  providedIn: 'root'
})
export class ApiService {

  private httpClient = inject(HttpClient);
  private authService = inject(AuthService);
  private wcaResultsClient = inject(WCA_RESULTS_CLIENT);

  private ONE_YEAR = 365;
  private EIGHT_WEEKS = 56;
  private UNOFFICIAL_API_BASE = 'https://raw.githubusercontent.com/speedcubing-ireland/wca-analysis/api';
  private NORTHERN_IRELAND_COUNTIES = [
    'County Antrim',
    'County Armagh',
    'County Down',
    'County Fermanagh',
    'County Londonderry',
    'County Tyrone'
  ];

  constructor() {
    configureWcaClient(() => this.authService.getValidAccessToken());
  }

  private isNorthernIreland(city: string): boolean {
    return this.NORTHERN_IRELAND_COUNTIES.some(county => city.includes(county));
  }

  private mapToCompetitionFormat(data: RawCompetition): Competition {
    return {
      id: data.id,
      name: data.name,
      start_date: data.date.from,
      end_date: data.date.till,
      city: data.city,
      country: data.country
    };
  }

  private callWcaApi<T>(
    call: () => Promise<WcaClientResponse<T>>,
    endpointName: string,
    emptyValue: T
  ): Observable<WcaApiLoadOutcome<T>> {
    return defer(call).pipe(
      map(result => {
        if (result.data !== undefined) {
          return {data: result.data, outcome: 'ok' as const};
        }
        if (result.response?.status === 404) {
          return {data: emptyValue, outcome: 'not_found' as const};
        }
        console.error(`WCA API ${endpointName} failed`, result.error);
        return {data: emptyValue, outcome: 'error' as const};
      }),
      catchError((error: {status?: number}) => {
        if (error?.status === 404) {
          return of({data: emptyValue, outcome: 'not_found' as const});
        }
        console.error(`WCA API ${endpointName} failed`, error);
        return of({data: emptyValue, outcome: 'error' as const});
      })
    );
  }

  getIrishCompetitions(): Observable<Competition[]> {
    const irishUrl = `${this.UNOFFICIAL_API_BASE}/competitions/IE.json`;
    const ukUrl = `${this.UNOFFICIAL_API_BASE}/competitions/GB.json`;

    return forkJoin({
      irish: this.httpClient.get<CompetitionsApiResponse>(irishUrl).pipe(
        catchError(() => of<CompetitionsApiResponse>({items: []}))
      ),
      uk: this.httpClient.get<CompetitionsApiResponse>(ukUrl).pipe(
        catchError(() => of<CompetitionsApiResponse>({items: []}))
      )
    }).pipe(
      map(({irish, uk}) => {
        const irishComps = (irish.items || []).map((comp) => this.mapToCompetitionFormat(comp));
        const niComps = (uk.items || [])
          .filter((comp) => this.isNorthernIreland(comp.city))
          .map((comp) => this.mapToCompetitionFormat(comp));

        const allComps = [...irishComps, ...niComps];

        const startDate = new Date();
        startDate.setDate(startDate.getDate() - (environment.testMode ? this.ONE_YEAR : this.EIGHT_WEEKS));
        const endDate = new Date();
        endDate.setDate(endDate.getDate() + (environment.testMode ? this.ONE_YEAR : this.EIGHT_WEEKS));

        return allComps.filter((comp) => {
          const compEndDate = new Date(comp.end_date);
          return compEndDate >= startDate && new Date(comp.start_date) <= endDate;
        }).sort((a, b) => {
          return new Date(b.end_date).getTime() - new Date(a.end_date).getTime();
        });
      })
    );
  }

  getWcif(competitionId: string): Observable<WCIF> {
    const token = this.authService.getValidAccessToken();
    if (!token) {
      return throwError(() => new Error('Not authenticated'));
    }
    // WCIF v2 is needed for `linkedRounds`, the only reliable way to identify Dual Rounds.
    return this.httpClient.get<WCIF>(
      `${environment.wcaUrl}/api/v0/competitions/${competitionId}/wcif/version/2`,
      {headers: getWcaAuthHeaders(token)}
    );
  }

  loadCompetitionApiSources(competitionId: string): Observable<CompetitionApiSources> {
    return this.getWcif(competitionId).pipe(
      switchMap(wcif => forkJoin({
        wcif: of(wcif),
        liveRounds: this.getLiveRounds(competitionId, getCertificateRoundIds(wcif)),
        publishedPodiums: this.getCompetitionPodiums(competitionId),
        competitionResults: this.getCompetitionResults(competitionId),
        assignedNewcomerWcaIds: this.getAssignedNewcomerWcaIds(wcif),
      }))
    );
  }

  private getAssignedNewcomerWcaIds(wcif: WCIF): Observable<WcaApiLoadOutcome<string[]>> {
    const startDate = (wcif.schedule as {startDate?: unknown})?.startDate;
    if (typeof startDate !== 'string') {
      return of({data: [], outcome: 'error'});
    }

    const competitionYear = startDate.slice(0, 4);
    const candidates = wcif.persons
      .filter(person =>
        person.wcaId?.startsWith(competitionYear)
        && person.registration?.eventIds.includes('333')
      )
      .map(person => person.wcaId!);
    if (!candidates.length) {
      return of({data: [], outcome: 'ok'});
    }

    return forkJoin(candidates.map(wcaId => this.callWcaApi(
      () => this.wcaResultsClient.getPersonCompetitions(wcaId),
      `competitions for ${wcaId}`,
      [] as PersonCompetition[]
    ))).pipe(
      map(outcomes => ({
        data: candidates.filter((wcaId, index) =>
          outcomes[index].outcome === 'ok'
          && outcomes[index].data.length > 0
          && outcomes[index].data.every(competition => competition.id === wcif.id)
        ),
        outcome: outcomes.every(outcome => outcome.outcome === 'ok') ? 'ok' as const : 'error' as const,
      }))
    );
  }

  /** Integrated live results; competitions that didn't use them return rounds without results. */
  getLiveRounds(competitionId: string, roundIds: string[]): Observable<WcaApiLoadOutcome<LiveRound[]>> {
    if (!roundIds.length) {
      return of({data: [], outcome: 'ok'});
    }

    return forkJoin(roundIds.map(roundId => this.callWcaApi(
      () => this.wcaResultsClient.getLiveRound(competitionId, roundId),
      `live results for ${competitionId} ${roundId}`,
      null as LiveRound | null
    ))).pipe(
      map(outcomes => ({
        data: outcomes.flatMap(outcome => outcome.data ? [outcome.data] : []),
        outcome: outcomes.some(outcome => outcome.outcome === 'error') ? 'error' as const : 'ok' as const,
      }))
    );
  }

  getCompetitionPodiums(competitionId: string): Observable<WcaApiLoadOutcome<WcaApiResult[]>> {
    return this.callWcaApi(
      () => this.wcaResultsClient.getCompetitionPodiums(competitionId),
      `podiums for ${competitionId}`,
      []
    );
  }

  getCompetitionResults(competitionId: string): Observable<WcaApiLoadOutcome<WcaApiResult[]>> {
    return this.callWcaApi(
      () => this.wcaResultsClient.getCompetitionResults(competitionId),
      `results for ${competitionId}`,
      []
    );
  }

}
