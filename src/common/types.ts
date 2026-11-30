import { Event, Person } from '@wca/helpers';

export interface WcifExtension {
  id: string;
  specUrl: string;
  data: unknown;
}

export interface WCIF {
  id: string;
  name: string;
  shortName: string;
  persons: Person[];
  events: Event[];
  schedule: {startDate?: string};
  competitorLimit: number | null;
  extensions: WcifExtension[];
}

export interface Competition {
  id: string;
  name: string;
  date: {
    from: string;
    till: string;
  };
  city: string;
  country: string;
}

export interface PdfDocument {
  pageOrientation: 'landscape' | 'portrait';
  pageMargins: number[];
  styles: Record<string, Record<string, unknown>>;
  content: PdfContentItem[];
  defaultStyle: Record<string, unknown>;
  background?: {
    image: string;
    width: number;
    alignment: string;
  };
}

export interface PdfContentItem {
  text: unknown;
  alignment: string;
  margin: number[];
  pageBreak?: string;
}

export interface PdfMakeStatic {
  fonts: Record<string, { normal: string; bold: string; italics?: string; bolditalics?: string }>;
  createPdf(document: PdfDocument): {
    getBlob(callback: (blob: Blob) => void): void;
    getBuffer(callback: (buffer: ArrayBuffer) => void): void;
  };
}

export interface PdfjsLib {
  getDocument(data: { data: ArrayBuffer }): { promise: Promise<PdfjsDocument> };
  GlobalWorkerOptions: { workerSrc: string };
}

export interface PdfjsDocument {
  getPage(pageNumber: number): Promise<PdfjsPage>;
}

export interface PdfjsPage {
  getViewport(params: { scale: number }): PdfjsViewport;
  render(params: { canvasContext: CanvasRenderingContext2D; viewport: PdfjsViewport; background?: string }): { promise: Promise<void> };
}

export interface PdfjsViewport {
  width: number;
  height: number;
}
