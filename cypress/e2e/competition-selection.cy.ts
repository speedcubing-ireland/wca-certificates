/// <reference types="cypress" />

describe('Competition selection', () => {
  it('should list competitions and open the one clicked', () => {
    cy.visit('/');
    cy.get('.comp-category').should('have.length.at.least', 1);
    cy.get('.competition').first().click();

    cy.waitForCompetitionLoad();
    cy.location('search').should('contain', 'competition=');
  });

  it('should open a competition by ID', () => {
    cy.visit('/');
    cy.get('input[placeholder="Enter competition ID"]').type('CustomComp2024');
    cy.contains('button', 'Load').click();

    cy.waitForCompetitionLoad();
    cy.get('.comp-title').should('contain', 'CustomComp2024');
    cy.location('search').should('contain', 'competition=CustomComp2024');
  });

  it('should show that the competition is loading', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif.json', delay: 1000 });
    cy.visit('/');
    cy.get('.competition').first().click();

    cy.get('.loading-message').should('be.visible');
    cy.waitForCompetitionLoad();
  });

  it('should show the error when a competition fails to load', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      statusCode: 404,
      body: { error: 'Competition not found' },
    });
    cy.visit('/');
    cy.get('.competition').first().click();

    cy.get('.error-message').should('contain', 'Competition not found');
  });
});
