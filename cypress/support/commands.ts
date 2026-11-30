/// <reference types="cypress" />

declare global {
  namespace Cypress {
    interface Chainable {
      openCompetition(): Chainable<void>;
      waitForCompetitionLoad(): Chainable<void>;
    }
  }
}

Cypress.Commands.add('openCompetition', () => {
  cy.visit('/');
  cy.get('.competition').first().click();
  cy.waitForCompetitionLoad();
});

Cypress.Commands.add('waitForCompetitionLoad', () => {
  cy.get('.loading-message').should('not.exist');
  cy.get('.comp-interface').should('be.visible');
});

export {};
