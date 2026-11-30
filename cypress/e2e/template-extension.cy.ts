/// <reference types="cypress" />

function expectSavedTemplateApplied(): void {
  cy.contains('.mat-mdc-tab', 'Customize Podium').click();
  cy.get('textarea#podium-style').should('have.value', '{"font": "mono"}');
  cy.get('#podium-orientation').should('have.value', 'portrait');
  cy.get('input#podium-countries').should('have.value', 'IE');
}

describe('Saved templates', () => {
  it('should apply the saved template when a competition opens', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif-with-template.json' });
    cy.openCompetition();

    cy.get('[data-cy="template-message"]').should('contain', 'Saved template applied.');
    expectSavedTemplateApplied();
  });

  it('should reset the layout of a template saved by an older version', () => {
    cy.fixture('wcif-with-template.json').then(wcif => {
      delete wcif.extensions[0].data.templateVersion;
      cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', wcif);
    });
    cy.openCompetition();

    cy.get('[data-cy="template-message"]').should('contain', 'older version');
    expectSavedTemplateApplied();
  });

  it('should load the latest saved template on request', () => {
    cy.openCompetition();
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif-with-template.json', delay: 500 });

    cy.get('[data-cy="load-template"]').click();
    cy.get('[data-cy="load-template"]').should('be.disabled');
    cy.get('[data-cy="template-message"]').should('contain', 'Template loaded successfully.');
    expectSavedTemplateApplied();
  });

  describe('saving', () => {
    beforeEach(() => {
      cy.openCompetition();
    });

    it('should save the template once confirmed', () => {
      cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', { body: {} }).as('saveWcif');
      cy.on('window:confirm', () => true);

      cy.get('[data-cy="save-template"]').click();

      cy.wait('@saveWcif').its('request.body.extensions').should('have.length', 1);
      cy.get('[data-cy="template-message"]').should('contain', 'Template saved successfully.');
    });

    it('should not save when not confirmed', () => {
      cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', { body: {} }).as('saveWcif');
      cy.on('window:confirm', () => false);

      cy.get('[data-cy="save-template"]').click();

      cy.get('[data-cy="template-message"]').should('not.exist');
      cy.get('@saveWcif.all').should('have.length', 0);
    });

    it('should show why saving failed', () => {
      cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', { statusCode: 403, body: { error: 'Not allowed to manage' } });
      cy.on('window:confirm', () => true);

      cy.get('[data-cy="save-template"]').click();

      cy.get('[data-cy="template-message"]').should('contain', 'Not allowed to manage');
    });
  });
});
