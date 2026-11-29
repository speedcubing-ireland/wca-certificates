import {TestBed} from '@angular/core/testing';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideHttpClient} from '@angular/common/http';
import {ApiService, WCA_RESULTS_CLIENT, WcaResultsClient} from './api';
import {AuthService} from './auth';
import {signal} from '@angular/core';
import {environment} from '../environments/environment';
import {WCIF} from './types';
import type {LiveRound} from '../wca-api/openapiClient';

describe('ApiService', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;
  let mockAccessToken: ReturnType<typeof signal<string | null>>;
  let mockWcaResultsClient: jasmine.SpyObj<WcaResultsClient>;

  const API_BASE = 'https://raw.githubusercontent.com/speedcubing-ireland/wca-analysis/api';
  const WCA_BASE = environment.wcaUrl;

  beforeEach(() => {
    mockAccessToken = signal<string | null>('test-token');
    mockWcaResultsClient = jasmine.createSpyObj<WcaResultsClient>('WcaResultsClient', [
      'getLiveRound',
      'getCompetitionPodiums',
      'getCompetitionResults',
      'getPersonCompetitions',
    ]);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ApiService,
        {provide: WCA_RESULTS_CLIENT, useValue: mockWcaResultsClient},
        {provide: AuthService, useValue: {getValidAccessToken: () => mockAccessToken()}}
      ]
    });

    service = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('isNorthernIreland (via getIrishCompetitions)', () => {
    function flushWithUkComps(cities: string[]) {
      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      ieReq.flush({items: []});

      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      const today = new Date();
      const items = cities.map((city, i) => ({
        id: `UKComp${i}`,
        name: `UK Comp ${i}`,
        date: {
          from: today.toISOString().split('T')[0],
          till: today.toISOString().split('T')[0]
        },
        city,
        country: 'United Kingdom'
      }));
      ukReq.flush({items});
    }

    it('should include competitions from Northern Ireland counties', (done) => {
      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(6);
        expect(comps.map(c => c.city)).toContain('Belfast, County Antrim');
        expect(comps.map(c => c.city)).toContain('Newry, County Down');
        expect(comps.map(c => c.city)).toContain('Enniskillen, County Fermanagh');
        expect(comps.map(c => c.city)).toContain('Derry, County Londonderry');
        expect(comps.map(c => c.city)).toContain('Omagh, County Tyrone');
        expect(comps.map(c => c.city)).toContain('Armagh, County Armagh');
        done();
      });

      flushWithUkComps([
        'Belfast, County Antrim',
        'Newry, County Down',
        'Enniskillen, County Fermanagh',
        'Derry, County Londonderry',
        'Omagh, County Tyrone',
        'Armagh, County Armagh'
      ]);
    });

    it('should exclude competitions from non-NI UK cities', (done) => {
      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(0);
        done();
      });

      flushWithUkComps([
        'London, England',
        'Edinburgh, Scotland',
        'Cardiff, Wales',
        'Manchester, Greater Manchester'
      ]);
    });

    it('should include NI and exclude non-NI in the same response', (done) => {
      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(1);
        expect(comps[0].city).toBe('Belfast, County Antrim');
        done();
      });

      flushWithUkComps([
        'Belfast, County Antrim',
        'London, England'
      ]);
    });
  });

  describe('getIrishCompetitions', () => {
    function flushWithDates(competitions: {id: string; from: string; till: string}[]) {
      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      const items = competitions.map(c => ({
        id: c.id,
        name: c.id,
        date: {from: c.from, till: c.till},
        city: 'Dublin',
        country: 'Ireland'
      }));
      ieReq.flush({items});

      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      ukReq.flush({items: []});
    }

    it('should combine Irish and NI competitions', (done) => {
      const today = new Date().toISOString().split('T')[0];

      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(2);
        const ids = comps.map(c => c.id);
        expect(ids).toContain('IrishComp');
        expect(ids).toContain('NIComp');
        done();
      });

      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      ieReq.flush({items: [{
        id: 'IrishComp', name: 'Irish Comp',
        date: {from: today, till: today},
        city: 'Dublin', country: 'Ireland'
      }]});

      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      ukReq.flush({items: [{
        id: 'NIComp', name: 'NI Comp',
        date: {from: today, till: today},
        city: 'Belfast, County Antrim', country: 'United Kingdom'
      }]});
    });

    it('should filter out competitions outside the date range', (done) => {
      // testMode is true, so range is 1 year
      const today = new Date();
      const twoYearsAgo = new Date(today);
      twoYearsAgo.setDate(today.getDate() - 800);
      const twoYearsFromNow = new Date(today);
      twoYearsFromNow.setDate(today.getDate() + 800);

      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(1);
        expect(comps[0].id).toBe('Current');
        done();
      });

      flushWithDates([
        {id: 'TooOld', from: twoYearsAgo.toISOString().split('T')[0], till: twoYearsAgo.toISOString().split('T')[0]},
        {id: 'Current', from: today.toISOString().split('T')[0], till: today.toISOString().split('T')[0]},
        {id: 'TooFar', from: twoYearsFromNow.toISOString().split('T')[0], till: twoYearsFromNow.toISOString().split('T')[0]}
      ]);
    });

    it('should sort competitions by end_date descending (most recent first)', (done) => {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);

      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(3);
        expect(comps[0].id).toBe('Tomorrow');
        expect(comps[1].id).toBe('Today');
        expect(comps[2].id).toBe('Yesterday');
        done();
      });

      flushWithDates([
        {id: 'Yesterday', from: yesterday.toISOString().split('T')[0], till: yesterday.toISOString().split('T')[0]},
        {id: 'Today', from: today.toISOString().split('T')[0], till: today.toISOString().split('T')[0]},
        {id: 'Tomorrow', from: tomorrow.toISOString().split('T')[0], till: tomorrow.toISOString().split('T')[0]}
      ]);
    });

    it('should map raw competition format to Competition interface', (done) => {
      const today = new Date().toISOString().split('T')[0];

      service.getIrishCompetitions().subscribe(comps => {
        expect(comps.length).toBe(1);
        expect(comps[0]).toEqual({
          id: 'TestComp2024',
          name: 'Test Competition 2024',
          start_date: today,
          end_date: today,
          city: 'Dublin',
          country: 'Ireland'
        });
        done();
      });

      // Flush directly with a proper name instead of using flushWithDates helper
      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      ieReq.flush({items: [{
        id: 'TestComp2024',
        name: 'Test Competition 2024',
        date: {from: today, till: today},
        city: 'Dublin',
        country: 'Ireland'
      }]});
      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      ukReq.flush({items: []});
    });

    it('should handle API errors gracefully', (done) => {
      service.getIrishCompetitions().subscribe(comps => {
        // Should return empty array when both APIs fail
        expect(comps).toEqual([]);
        done();
      });

      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      ieReq.error(new ProgressEvent('error'));

      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      ukReq.error(new ProgressEvent('error'));
    });

    it('should handle empty items array', (done) => {
      service.getIrishCompetitions().subscribe(comps => {
        expect(comps).toEqual([]);
        done();
      });

      const ieReq = httpMock.expectOne(`${API_BASE}/competitions/IE.json`);
      ieReq.flush({items: []});

      const ukReq = httpMock.expectOne(`${API_BASE}/competitions/GB.json`);
      ukReq.flush({items: []});
    });
  });

  describe('getWcif', () => {
    const mockWcif: WCIF = {
      id: 'TestComp2024',
      name: 'Test Competition 2024',
      shortName: 'Test 2024',
      events: [],
      persons: [],
      schedule: {},
      competitorLimit: null,
      extensions: []
    };

    it('should fetch WCIF with Authorization header', (done) => {
      service.getWcif('TestComp2024').subscribe(wcif => {
        expect(wcif).toEqual(mockWcif);
        done();
      });

      const req = httpMock.expectOne(`${WCA_BASE}/api/v0/competitions/TestComp2024/wcif/version/2`);
      expect(req.request.method).toBe('GET');
      expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
      expect(req.request.headers.get('Content-Type')).toBe('application/json');
      req.flush(mockWcif);
    });

    it('should emit an error when not authenticated', (done) => {
      mockAccessToken.set(null);
      service.getWcif('TestComp2024').subscribe({
        next: () => fail('Expected authentication error'),
        error: error => {
          expect(error.message).toBe('Not authenticated');
          done();
        },
      });
    });
  });

  describe('WCA OpenAPI endpoints', () => {
    function makeLiveRound(id: string): LiveRound {
      return {
        id,
        format: 'a',
        scrambleSetCount: 1,
        scrambleSets: [],
        extensions: [],
        results: [],
        competitors: [],
        round_id: 1,
        state_hash: '',
      };
    }

    it('should load the live results of each requested round', (done) => {
      mockWcaResultsClient.getLiveRound.and.callFake((_competitionId, roundId) =>
        Promise.resolve({data: makeLiveRound(roundId)}));

      service.getLiveRounds('TestComp2024', ['333-r1', '333-r2']).subscribe(result => {
        expect(mockWcaResultsClient.getLiveRound).toHaveBeenCalledWith('TestComp2024', '333-r1');
        expect(mockWcaResultsClient.getLiveRound).toHaveBeenCalledWith('TestComp2024', '333-r2');
        expect(result.data.map(round => round.id)).toEqual(['333-r1', '333-r2']);
        expect(result.outcome).toBe('ok');
        done();
      });
    });

    it('should skip missing live rounds without failing', (done) => {
      mockWcaResultsClient.getLiveRound.and.callFake((_competitionId, roundId) => Promise.resolve(
        roundId === '333-r1'
          ? {data: makeLiveRound(roundId)}
          : {error: {message: 'Not found'}, response: new Response(null, {status: 404})}
      ));

      service.getLiveRounds('TestComp2024', ['333-r1', '222-r1']).subscribe(result => {
        expect(result.data.map(round => round.id)).toEqual(['333-r1']);
        expect(result.outcome).toBe('ok');
        done();
      });
    });

    it('should return error outcome when a live round request fails', (done) => {
      spyOn(console, 'error');
      mockWcaResultsClient.getLiveRound.and.resolveTo({
        error: {message: 'Server error'},
        response: new Response(null, {status: 500}),
      });

      service.getLiveRounds('TestComp2024', ['333-r1']).subscribe(result => {
        expect(result.data).toEqual([]);
        expect(result.outcome).toBe('error');
        expect(console.error).toHaveBeenCalled();
        done();
      });
    });

    it('should not request live results when no rounds are needed', (done) => {
      service.getLiveRounds('TestComp2024', []).subscribe(result => {
        expect(result).toEqual({data: [], outcome: 'ok'});
        expect(mockWcaResultsClient.getLiveRound).not.toHaveBeenCalled();
        done();
      });
    });

    it('should return not_found outcome for 404 without logging an error', (done) => {
      spyOn(console, 'error');
      mockWcaResultsClient.getCompetitionPodiums.and.resolveTo({
        error: {message: 'Not found'},
        response: new Response(null, {status: 404}),
      });

      service.getCompetitionPodiums('TestComp2024').subscribe(result => {
        expect(result.data).toEqual([]);
        expect(result.outcome).toBe('not_found');
        expect(console.error).not.toHaveBeenCalled();
        done();
      });
    });

    it('should recognize an assigned WCA ID at the persons first competition', (done) => {
      mockWcaResultsClient.getPersonCompetitions.and.resolveTo({data: [{id: 'TestComp2024'}]});
      const wcif = {
        id: 'TestComp2024',
        schedule: {startDate: '2024-06-15'},
        persons: [{
          name: 'New Person',
          registrantId: 1,
          wcaId: '2024PERS01',
          countryIso2: 'IE',
          roles: [],
          registration: {status: 'accepted', eventIds: ['333']},
        }],
      } as unknown as WCIF;

      service['getAssignedNewcomerWcaIds'](wcif).subscribe(result => {
        expect(result).toEqual({data: ['2024PERS01'], outcome: 'ok'});
        done();
      });
    });
  });
});
