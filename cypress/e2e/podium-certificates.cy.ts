/// <reference types="cypress" />

describe('Podium certificates', () => {
  beforeEach(() => {
    cy.openCompetition();
  });

  it('should list the event podiums and the unofficial awards', () => {
    cy.get('.events-table').first().find('.event-row').should('have.length.at.least', 1);
    cy.contains('.event-row', 'Fastest Newcomer (First Round)').should('be.visible');
  });

  it('should select awards by their checkbox or row, enabling printing', () => {
    cy.contains('button', 'Download PDF').should('be.disabled');

    cy.get('.event-checkbox').first().click();
    cy.get('.event-row').first().should('have.class', 'selected');
    cy.contains('button', 'Download PDF').should('not.be.disabled');

    cy.get('.event-row').first().click();
    cy.get('.event-checkbox').first().should('not.be.checked');
    cy.contains('button', 'Download PDF').should('be.disabled');
  });

  it('should show that the data is refreshing', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif.json', delay: 500 });
    cy.contains('button', 'Refresh Data').click();

    cy.get('.status-refreshing').should('be.visible');
    cy.get('.status-refreshing').should('not.exist');
    cy.get('.events-table').should('be.visible');
  });
});
