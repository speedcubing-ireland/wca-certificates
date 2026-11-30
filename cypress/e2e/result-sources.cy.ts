/// <reference types="cypress" />

describe('Result sources', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif-no-results.json' });
  });

  describe('when results are posted', () => {
    beforeEach(() => {
      cy.intercept('GET', '**/api/v1/competitions/*/results', { fixture: 'posted-results.json' }).as('getPostedResults');
      cy.intercept('GET', '**/api/v1/competitions/*/live/rounds/*', { body: {competitors: [], results: [], completed_competitors: 0} }).as('getLiveRound');
      cy.openCompetition();
    });

    it('should use the posted results, not live results', () => {
      cy.wait('@getPostedResults');
      cy.get('@getLiveRound.all').should('have.length', 0);
    });

    it('should warn about podiums with fewer than 3 places', () => {
      cy.get('.event-row').first().find('.event-warning').should('be.empty');
      cy.get('.event-row').eq(1).find('.event-warning').should('contain', 'Only 2 persons on the podium');
    });
  });

  describe('while the competition is running', () => {
    beforeEach(() => {
      cy.intercept('GET', '**/api/v1/competitions/*', { body: {id: 'TestCompetition2024', status: 'announced'} });
      cy.intercept('GET', '**/api/v1/competitions/*/results', { fixture: 'posted-results.json' }).as('getPostedResults');
      cy.intercept('GET', '**/api/v1/competitions/*/live/rounds/333-r1', { fixture: 'live-round-333-r1.json' }).as('getLive333');
      cy.openCompetition();
    });

    it('should use live results, not posted results', () => {
      cy.wait('@getLive333');
      cy.get('@getPostedResults.all').should('have.length', 0);
    });

    it('should show the live podium and warn that results are still being entered', () => {
      cy.get('.event-row').first().find('.event-warning')
        .should('contain', 'Results still being entered')
        .and('contain', 'Only 2 persons on the podium');
      cy.get('.event-row').eq(1).find('.event-warning').should('contain', 'Not available yet');
    });
  });
});
