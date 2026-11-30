/// <reference types="cypress" />

const PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Customize podium', () => {
  beforeEach(() => {
    cy.openCompetition();
    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
  });

  it('should keep the last valid preview while the layout JSON is invalid', () => {
    cy.get('[data-cy="edit-layout-json"]').check();
    cy.get('[data-cy="certificate-layout-json"]').clear().type('{"broken":', { parseSpecialCharSequences: false });

    cy.get('[data-cy="certificate-layout-json-error"]').should('contain.text', 'Preview stays on the last valid template');
    cy.get('[data-cy="preview-error"]').should('not.exist');
  });

  it('should reset the style to the default', () => {
    cy.get('textarea#podium-style').invoke('val').then(defaultStyle => {
      cy.get('textarea#podium-style').clear().type('edited style');
      cy.contains('button', 'Reset to Default Style').click();
      cy.get('textarea#podium-style').should('have.value', defaultStyle);
    });
  });

  it('should apply a background to the preview only, unless told otherwise', () => {
    cy.get('input#podium-background').selectFile({
      contents: Cypress.Buffer.from(PIXEL_PNG, 'base64'),
      fileName: 'background.png',
      mimeType: 'image/png',
    }, { force: true });
    cy.get('input#backgroundForPreview').should('be.checked');
    cy.contains('.mat-mdc-tab', 'Podium Certificates').click();
    cy.contains('Background applied to preview only').should('be.visible');

    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
    cy.get('input#backgroundForPreview').uncheck();
    cy.contains('.mat-mdc-tab', 'Podium Certificates').click();
    cy.contains('Background applied to preview only').should('not.exist');
  });
});
