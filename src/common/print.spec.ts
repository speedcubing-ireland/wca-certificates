import {TestBed} from '@angular/core/testing';
import {
  Certificate,
  DEFAULT_CERTIFICATE_JSON,
  DEFAULT_CERTIFICATE_STYLE_JSON,
  fillTemplate,
  getCertificates,
  PrintService,
} from './print';
import {Award} from './awards';
import {PodiumResult} from './podium';
import {PdfDocument} from './types';
import {makeAward, makePerson, makePodiumResult, makeWcif} from '../testing/fixtures';

const createPdf = jasmine.createSpy('createPdf');
Object.assign(window, {pdfMake: {fonts: {}, createPdf}});

const person = (name: string, registrantId: number, roles: string[] = []) =>
  ({...makePerson(name, registrantId, null), roles});
const result = makePodiumResult;

const SAMPLE: Certificate = {
  delegate: 'Jane Delegate',
  organizers: 'Org One and Org Two',
  competitionName: 'Irish Open 2024',
  name: 'Max Solver',
  place: 'first',
  event: '3x3x3',
  resultType: 'an average',
  result: '8.45',
  resultUnit: '',
  locationAndDate: 'Dublin, 2024',
};

describe('getCertificates', () => {
  const wcif = makeWcif([], [person('First', 1), person('Second', 2), person('Third', 3)]);

  function winner(fields: Partial<PodiumResult>, award: Partial<Award> = {}): Certificate {
    return getCertificates(wcif, [makeAward({...award, results: [result(1, 1, fields)]})], '')[0];
  }

  it('should create a certificate per podium place, from third place up', () => {
    const certificates = getCertificates(wcif, [makeAward({results: [result(1, 1), result(2, 2), result(3, 3)]})], '');
    expect(certificates.map(certificate => [certificate.name, certificate.place])).toEqual([
      ['Third', 'third'],
      ['Second', 'second'],
      ['First', 'first'],
    ]);
  });

  it('should give tied competitors the same place', () => {
    const certificates = getCertificates(wcif, [makeAward({results: [result(1, 1), result(2, 1), result(3, 3)]})], '');
    expect(certificates.map(certificate => certificate.place)).toEqual(['third', 'first', 'first']);
  });

  it('should place competitors among those from the filtered countries', () => {
    const award = makeAward({results: [result(1, 1, {countryIso2: 'US'}), result(2, 2)]});
    expect(getCertificates(wcif, [award], 'IE').map(certificate => [certificate.name, certificate.place]))
      .toEqual([['Second', 'first']]);
  });

  it('should create blank certificates when there is no podium', () => {
    const certificates = getCertificates(wcif, [makeAward()], '');

    expect(certificates.map(certificate => certificate.place)).toEqual(['third', 'second', 'first']);
    expect(certificates[0].name).toMatch(/^\s+$/);
    expect(certificates[0].result).toMatch(/^\s+$/);
    expect(certificates[0].resultType).toBe('a result');
  });

  it('should create blank certificates when the countries filter leaves no podium', () => {
    const award = makeAward({results: [result(1, 1, {countryIso2: 'US'})]});
    expect(getCertificates(wcif, [award], 'IE').map(certificate => certificate.name.trim())).toEqual(['', '', '']);
  });

  it('should print the awards in reverse order', () => {
    const awards = [
      makeAward({results: [result(1, 1)]}),
      makeAward({id: 'fastest-newcomer-333', certificateEventName: '3x3x3 Newcomer', results: [result(2, 1)]}),
    ];
    expect(getCertificates(wcif, awards, '').map(certificate => certificate.event)).toEqual(['3x3x3 Newcomer', '3x3x3']);
  });

  it('should name the delegates and organizers, without local names', () => {
    const team = makeWcif([], [
      person('Charlie Brown', 3, ['organizer']),
      person('Alice Smith (アリス)', 1, ['organizer', 'delegate']),
      person('Bob Jones', 2, ['organizer']),
    ]);
    const [certificate] = getCertificates(team, [makeAward()], '');

    expect(certificate.delegate).toBe('Alice Smith');
    expect(certificate.organizers).toBe('Alice Smith, Bob Jones and Charlie Brown');
  });

  describe('results', () => {
    it('should show the average, or the best result without one', () => {
      expect(winner({average: 1234, best: 1100}).result).toBe('12.34');
      expect(winner({average: 0, best: 1100}).result).toBe('11.00');
      expect(winner({average: -1, best: 987}).result).toBe('9.87');
    });

    it('should show the FMC mean or best in moves', () => {
      expect(winner({average: 2867, best: 27}, {eventId: '333fm'})).toEqual(jasmine.objectContaining({result: '28.67', resultUnit: 'moves'}));
      expect(winner({average: 0, best: 31}, {eventId: '333fm'}).result).toBe('31');
    });

    it('should show the best time for blindfolded events', () => {
      expect(winner({best: 6543, average: 7200}, {eventId: '333bf'}).result).toBe('1:05.43');
      expect(winner({best: 30000}, {eventId: '444bf'}).result).toBe('5:00.00');
      expect(winner({best: 60000}, {eventId: '555bf'}).result).toBe('10:00.00');
    });

    it('should decode multi-blind results', () => {
      expect(winner({best: 580345602}, {eventId: '333mbf'}).result).toBe('43/45 57:36');
    });

    it('should describe the result by format', () => {
      expect(winner({average: 1234}, {format: 'a'}).resultType).toBe('an average');
      expect(winner({average: 0}, {format: 'a'}).resultType).toBe('a best result');
      expect(winner({average: 1234}, {format: 'm'}).resultType).toBe('a mean');
      expect(winner({average: 0}, {format: 'm'}).resultType).toBe('a best result');
      expect(['1', '2', '3', '5'].map(format => winner({}, {format}).resultType)).toEqual(Array(4).fill('a best result'));
      expect(winner({}, {format: 'x'}).resultType).toBe('a result');
    });
  });
});

describe('fillTemplate', () => {
  it('should fill every certificate placeholder', () => {
    const template = 'certificate.name won certificate.capitalisedPlace (certificate.place) at certificate.competitionName '
      + 'in certificate.event with certificate.resultType of certificate.result certificate.resultUnit, '
      + 'by certificate.delegate and certificate.organizers, certificate.locationAndDate';
    expect(fillTemplate(template, SAMPLE)).toBe('Max Solver won First (first) at Irish Open 2024 in 3x3x3 with an '
      + 'average of 8.45 , by Jane Delegate and Org One and Org Two, Dublin, 2024');
  });

  it('should leave unknown placeholders and special replacement patterns alone', () => {
    expect(fillTemplate('certificate.unknown certificate.name', {...SAMPLE, name: 'A $& B'}))
      .toBe('certificate.unknown A $& B');
  });
});

describe('PrintService', () => {
  let service: PrintService;
  let document: PdfDocument;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PrintService);
    createPdf.and.callFake((pdf: PdfDocument) => {
      document = pdf;
      return {getBlob: () => undefined, getBuffer: (callback: (buffer: ArrayBuffer) => void) => callback(new ArrayBuffer(0))};
    });
  });

  function print(preview = false): PdfDocument {
    service.printCertificates(makeWcif(), [makeAward()], preview);
    return document;
  }

  it('should put each certificate on its own page', () => {
    expect(print().content.map(item => item.pageBreak)).toEqual(['after', 'after', undefined]);
  });

  it('should fall back to the default template when the current one is invalid JSON', () => {
    service.podiumCertificateJson = '{"broken":';
    expect(print().content[0].text).toEqual(JSON.parse(fillTemplate(DEFAULT_CERTIFICATE_JSON, getCertificates(makeWcif(), [makeAward()], '')[0])));
  });

  it('should merge the style JSON into the default style, ignoring invalid JSON', () => {
    expect(print().defaultStyle).toEqual({fontSize: 22, ...JSON.parse(DEFAULT_CERTIFICATE_STYLE_JSON)});
    service.podiumCertificateStyleJson = '{"font":';
    expect(print().defaultStyle).toEqual({fontSize: 22});
  });

  it('should apply the offsets as margins', () => {
    service.xOffset = 10;
    service.yOffset = -5;
    expect(print().content[0].margin).toEqual([10, -5, -10, 5]);
  });

  it('should only use a preview-only background for previews', () => {
    service.background = 'data:image/png;base64,';
    expect(print(false).background).toBeUndefined();
    expect(print(true).background?.image).toBe('data:image/png;base64,');
    service.backgroundForPreviewOnly = false;
    expect(print(false).background?.image).toBe('data:image/png;base64,');
  });

  it('should render the layout editor sample without offsets or background', () => {
    service.background = 'data:image/png;base64,';
    service.xOffset = 10;
    service.generatePreviewBuffer(() => undefined);
    expect(document.content).toEqual([jasmine.objectContaining({margin: [0, 0, -0, -0]})]);
    expect(document.background).toBeUndefined();
  });
});
