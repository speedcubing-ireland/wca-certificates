import {Injectable} from '@angular/core';
import {saveAs} from 'file-saver';
import {formatCentiseconds} from '@wca/helpers/lib/helpers/time';
import {decodeMultiResult, formatMultiResult} from '@wca/helpers/lib/helpers/result';
import {environment} from '../environments/environment';
import {Award, awardPodium} from './awards';
import {PodiumResult} from './podium';
import {PdfContentItem, PdfDocument, PdfMakeStatic, WCIF} from './types';

declare const pdfMake: PdfMakeStatic;

export const DEFAULT_CERTIFICATE_JSON = `[
"\\n\\n\\n\\n\\n",
{"text": "certificate.event", "fontSize": "40", "bold": "true"},
"\\n",
{"text": "certificate.capitalisedPlace Place", "fontSize": "32", "bold": "true"},
"\\n\\n",
{"text": "certificate.name", "fontSize": "40", "bold": "true"},
"\\n\\n",
"with certificate.resultType of ",
{"text": "certificate.result", "bold": "true"},
"  certificate.resultUnit"
]`;

export const DEFAULT_CERTIFICATE_STYLE_JSON = JSON.stringify({font: 'Roboto', otherFonts: ['barriecito', 'mono']}, null, 2);

export interface Certificate {
  delegate: string;
  organizers: string;
  competitionName: string;
  name: string;
  place: string;
  event: string;
  resultType: string;
  result: string;
  resultUnit: string;
  locationAndDate: string;
}

const PLACES = ['first', 'second', 'third'];
const BLANK_NAME = ' '.repeat(28);
const BLANK_RESULT = ' '.repeat(12);

const SAMPLE_CERTIFICATE: Certificate = {
  delegate: 'John Smith',
  organizers: 'Jane Doe and Bob Wilson',
  competitionName: 'Example Open 2025',
  name: 'Patrick Roger Smith',
  place: 'first',
  event: '3x3x3',
  resultType: 'an average',
  result: '7.64',
  resultUnit: '',
  locationAndDate: '',
};

function withoutLocalName(name: string): string {
  return name.replace(/ \(.+\)/, '');
}

function namesWithRole(wcif: WCIF, role: string): string {
  const names = wcif.persons
    .filter(person => person.roles.includes(role))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(person => withoutLocalName(person.name));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
}

function formatResult(result: PodiumResult, eventId: string): string {
  switch (eventId) {
    case '333fm':
      return result.average > 0 ? (result.average / 100).toFixed(2) : String(result.best);
    case '333bf':
    case '444bf':
    case '555bf':
      return formatCentiseconds(result.best);
    case '333mbf':
      return formatMultiResult(decodeMultiResult(result.best));
    default:
      return formatCentiseconds(result.average > 0 ? result.average : result.best);
  }
}

const AVERAGE_RESULT_TYPES: Record<string, string> = {a: 'an average', m: 'a mean'};
const BEST_OF_FORMATS = ['1', '2', '3', '5'];

function resultType(format: string, result: PodiumResult): string {
  if (format in AVERAGE_RESULT_TYPES && result.average > 0) return AVERAGE_RESULT_TYPES[format];
  return format in AVERAGE_RESULT_TYPES || BEST_OF_FORMATS.includes(format) ? 'a best result' : 'a result';
}

export function getCertificates(wcif: WCIF, awards: Award[], countriesFilter: string): Certificate[] {
  const competition = {
    delegate: namesWithRole(wcif, 'delegate'),
    organizers: namesWithRole(wcif, 'organizer'),
    competitionName: wcif.name,
    locationAndDate: '',
  };
  return [...awards].reverse().flatMap(award => {
    const shared = {...competition, event: award.certificateEventName, resultUnit: award.eventId === '333fm' ? 'moves' : ''};
    const podium = awardPodium(award, countriesFilter);
    return podium.length
      ? podium.map(result => ({
        ...shared,
        name: withoutLocalName(wcif.persons.find(person => person.registrantId === result.personId)?.name ?? ''),
        place: PLACES[(result.rankingAfterFiltering ?? 0) - 1] ?? '',
        resultType: resultType(award.format, result),
        result: formatResult(result, award.eventId),
      }))
      : [3, 2, 1].map(place => ({
        ...shared,
        name: BLANK_NAME,
        place: PLACES[place - 1],
        resultType: 'a result',
        result: BLANK_RESULT,
      }));
  });
}

export function fillTemplate(template: string, certificate: Certificate): string {
  const values: Record<string, string> = {
    ...certificate,
    capitalisedPlace: certificate.place.charAt(0).toUpperCase() + certificate.place.slice(1),
  };
  return template.replace(/certificate\.(\w+)/g, (placeholder, field: string) =>
    Object.hasOwn(values, field) ? values[field] : placeholder);
}

function parseJson<T>(value: string, fallbackValue: string, context: string): T {
  try {
    return JSON.parse(value) as T;
  } catch (error) {
    console.error(`Invalid ${context} JSON. Falling back to the last safe value.`, error);
    return JSON.parse(fallbackValue) as T;
  }
}

@Injectable({
  providedIn: 'root'
})
export class PrintService {
  pageOrientation: 'landscape' | 'portrait' = 'landscape';
  background: string | null = null;
  backgroundForPreviewOnly = true;
  countries = '';
  xOffset = 0;
  yOffset = 0;
  podiumCertificateJson = DEFAULT_CERTIFICATE_JSON;
  podiumCertificateStyleJson = DEFAULT_CERTIFICATE_STYLE_JSON;

  constructor() {
    const roboto = 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.1.66/fonts/Roboto';
    pdfMake.fonts = {
      barriecito: {
        normal: `${environment.appUrl}fonts/Barriecito-Regular.ttf`,
        bold: `${environment.appUrl}fonts/Barriecito-Regular.ttf`,
      },
      mono: {
        normal: `${environment.appUrl}fonts/RobotoMono.ttf`,
        bold: `${environment.appUrl}fonts/RobotoMono-Bold.ttf`,
      },
      Roboto: {
        normal: `${roboto}/Roboto-Regular.ttf`,
        bold: `${roboto}/Roboto-Medium.ttf`,
        italics: `${roboto}/Roboto-Italic.ttf`,
        bolditalics: `${roboto}/Roboto-MediumItalic.ttf`,
      },
    };
  }

  resetPodiumCertificateJson(): void {
    this.podiumCertificateJson = DEFAULT_CERTIFICATE_JSON;
  }

  resetPodiumCertificateStyleJson(): void {
    this.podiumCertificateStyleJson = DEFAULT_CERTIFICATE_STYLE_JSON;
  }

  printCertificates(wcif: WCIF, awards: Award[], preview: boolean): void {
    const content = getCertificates(wcif, awards, this.countries)
      .map(certificate => this.certificateContent(certificate, this.xOffset, this.yOffset));
    const withBackground = preview || !this.backgroundForPreviewOnly;
    pdfMake.createPdf(this.document(content, withBackground)).getBlob(blob => {
      if (preview) {
        window.open(URL.createObjectURL(blob), '_blank');
      } else {
        saveAs(blob, `Certificates ${wcif.name}.pdf`);
      }
    });
  }

  generatePreviewBuffer(callback: (buffer: ArrayBuffer) => void): void {
    pdfMake.createPdf(this.document([this.certificateContent(SAMPLE_CERTIFICATE, 0, 0)], false))
      .getBuffer(callback);
  }

  handleBackgroundSelected(files: FileList): void {
    const reader = new FileReader();
    reader.readAsDataURL(files.item(0));
    reader.onloadend = () => {
      this.background = reader.result as string;
    };
    this.backgroundForPreviewOnly = true;
  }

  clearBackground(): void {
    this.background = null;
  }

  private certificateContent(certificate: Certificate, xOffset: number, yOffset: number): PdfContentItem {
    return {
      text: parseJson(
        fillTemplate(this.podiumCertificateJson, certificate),
        fillTemplate(DEFAULT_CERTIFICATE_JSON, certificate),
        'certificate template'
      ),
      alignment: 'center',
      margin: [xOffset, yOffset, -xOffset, -yOffset],
    };
  }

  private document(content: PdfContentItem[], withBackground: boolean): PdfDocument {
    return {
      pageOrientation: this.pageOrientation,
      pageMargins: [100, 60, 100, 60],
      // Unused by the default template, but saved templates may refer to it.
      styles: {tableOverview: {lineHeight: 0.8}},
      content: content.map((item, index) => index < content.length - 1 ? {...item, pageBreak: 'after'} : item),
      defaultStyle: {fontSize: 22, ...parseJson<object>(this.podiumCertificateStyleJson, '{}', 'certificate style')},
      background: withBackground && this.background ? {
        image: this.background,
        width: this.pageOrientation === 'landscape' ? 840 : 594,
        alignment: 'center',
      } : undefined,
    };
  }
}
