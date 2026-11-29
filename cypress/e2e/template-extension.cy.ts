/// <reference types="cypress" />

describe('Template Extension - Auto-load', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/IE.json', {
      fixture: 'competitions.json'
    }).as('getIrishCompetitions');

    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/GB.json', {
      fixture: 'competitions-gb.json'
    }).as('getUKCompetitions');
  });

  it('should auto-load template when competition with saved template is opened', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif-with-template.json'
    }).as('getWcif');

    cy.visit('/');
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    // Template should be auto-loaded with distinct message
    cy.get('[data-cy="template-message"]').should('contain', 'Saved template applied.');
    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
    cy.get('[data-cy="preview-canvas"]').should('be.visible');
    cy.get('textarea#podium-style').should('have.value', '{"font": "mono"}');
    cy.get('#podium-orientation').should('have.value', 'portrait');
    cy.get('input#podium-countries').should('have.value', 'IE');
  });

  it('should keep default template when competition has no saved template', () => {
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif.json'
    }).as('getWcif');

    cy.visit('/');
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    // No auto-load message should appear
    cy.get('[data-cy="template-message"]').should('not.exist');
    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
    cy.get('[data-cy="preview-canvas"]').should('be.visible');
    cy.get('textarea#podium-style').should('contain.value', 'Roboto');
    cy.get('#podium-orientation').should('have.value', 'landscape');
  });
});

describe('Template Extension - Migration for old templates', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/IE.json', {
      fixture: 'competitions.json'
    }).as('getIrishCompetitions');

    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/GB.json', {
      fixture: 'competitions-gb.json'
    }).as('getUKCompetitions');
  });

  it('should migrate old saved template and show migration message', () => {
    cy.fixture('wcif-with-template.json').then((wcif) => {
      const oldWcif = JSON.parse(JSON.stringify(wcif));
      // Simulate old template: missing templateVersion and old template JSON
      delete oldWcif.extensions[0].data.templateVersion;
      oldWcif.extensions[0].data.podiumCertificateJson = '["old format"]';

      cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', oldWcif).as('getWcif');

      cy.visit('/');
      cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
      cy.get('.competition').first().click();
      cy.wait('@getWcif');
      cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

      cy.get('[data-cy="template-message"]').should('contain', 'older version');
      cy.contains('.mat-mdc-tab', 'Customize Podium').click();
      cy.get('[data-cy="preview-canvas"]').should('be.visible');
      cy.get('textarea#podium-style').should('have.value', '{"font": "mono"}');
    });
  });
});

describe('Template Extension - Load from Server', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/IE.json', {
      fixture: 'competitions.json'
    }).as('getIrishCompetitions');

    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/GB.json', {
      fixture: 'competitions-gb.json'
    }).as('getUKCompetitions');

    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif.json'
    }).as('getWcif');

    cy.visit('/');
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');
  });

  it('should show Load Saved Template button', () => {
    cy.get('[data-cy="load-template"]').should('be.visible');
  });

  it('should be disabled while loading', () => {
    // Delay the response so we can check the disabled state
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif-with-template.json',
      delay: 500
    }).as('getWcifRefresh');

    cy.get('[data-cy="load-template"]').click();
    cy.get('[data-cy="load-template"]').should('be.disabled');
    cy.wait('@getWcifRefresh');
    cy.get('[data-cy="load-template"]').should('not.be.disabled');
  });

  it('should fetch WCIF and apply template when clicked', () => {
    // Now intercept with template for the load fetch
    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif-with-template.json'
    }).as('getWcifRefresh');

    cy.get('[data-cy="load-template"]').click();
    cy.wait('@getWcifRefresh');

    cy.get('[data-cy="template-message"]').should('be.visible');
    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
    cy.get('[data-cy="preview-canvas"]').should('be.visible');
    cy.get('textarea#podium-style').should('have.value', '{"font": "mono"}');
    cy.get('#podium-orientation').should('have.value', 'portrait');
    cy.get('input#podium-countries').should('have.value', 'IE');
  });
});

describe('Template Extension - Save', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/IE.json', {
      fixture: 'competitions.json'
    }).as('getIrishCompetitions');

    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/GB.json', {
      fixture: 'competitions-gb.json'
    }).as('getUKCompetitions');

    cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', {
      fixture: 'wcif.json'
    }).as('getWcif');
  });

  it('should show save button when logged in', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    cy.get('[data-cy="save-template"]').should('be.visible');
  });

  it('should return to login prompt when logging out from competition view', () => {
    cy.visit('/');
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    // Log out (accept confirm dialog)
    cy.on('window:confirm', () => true);
    cy.contains('button', 'Log Out (WCA)').click();

    // Should return to selection screen with login prompt
    cy.get('.comp-interface').should('not.exist');
    cy.get('.comp-selection').should('be.visible');
    cy.contains('Please log in with your WCA account to access competitions').should('be.visible');
  });

  it('should not save when confirmation is cancelled', () => {
    cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', {
      statusCode: 200,
      body: {}
    }).as('saveWcif');

    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    cy.on('window:confirm', () => false);
    cy.get('[data-cy="save-template"]').click();
    cy.get('[data-cy="template-message"]').should('not.exist');
  });

  it('should save template and show success message after confirmation', () => {
    cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', {
      statusCode: 200,
      body: {}
    }).as('saveWcif');

    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    cy.on('window:confirm', () => true);
    cy.get('[data-cy="save-template"]').click();
    cy.wait('@saveWcif');
    cy.get('[data-cy="template-message"]').should('be.visible');
  });

  it('should show error message on save failure', () => {
    cy.intercept('PATCH', '**/api/v0/competitions/*/wcif', {
      statusCode: 403,
      body: { error: 'Forbidden' }
    }).as('saveWcif');

    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.get('.competition').first().click();
    cy.wait('@getWcif');
    cy.get('.comp-interface', { timeout: 10000 }).should('be.visible');

    cy.on('window:confirm', () => true);
    cy.get('[data-cy="save-template"]').click();
    cy.wait('@saveWcif');
    cy.get('[data-cy="template-message"]').should('be.visible');
  });
});

describe('Template Extension - Auth UI', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/IE.json', {
      fixture: 'competitions.json'
    }).as('getIrishCompetitions');

    cy.intercept('GET', '**/speedcubing-ireland/wca-analysis/api/competitions/GB.json', {
      fixture: 'competitions-gb.json'
    }).as('getUKCompetitions');
  });

  it('should show Log In button and login prompt when not logged in', () => {
    window.localStorage.removeItem('wca_access_token');
    cy.visit('/');
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.contains('button', 'Log In (WCA)').should('be.visible');
    cy.contains('Please log in with your WCA account to access competitions').should('be.visible');
    cy.get('.competition').should('not.exist');
  });

  it('should show Log Out button when logged in', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.contains('button', 'Log Out (WCA)').should('be.visible');
  });

  it('should log out when Log Out button is clicked and confirmed', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.on('window:confirm', () => true);
    cy.contains('button', 'Log Out (WCA)').click();
    cy.contains('button', 'Log In (WCA)').should('be.visible');
    cy.window().then(win => {
      expect(win.localStorage.getItem('wca_access_token')).to.be.null;
    });
  });

  it('should not log out when confirm dialog is cancelled', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wca_access_token', 'fake-token');
      }
    });
    cy.wait(['@getIrishCompetitions', '@getUKCompetitions']);
    cy.on('window:confirm', () => false);
    cy.contains('button', 'Log Out (WCA)').click();
    cy.contains('button', 'Log Out (WCA)').should('be.visible');
    cy.window().then(win => {
      expect(win.localStorage.getItem('wca_access_token')).to.equal('fake-token');
    });
  });
});

describe('Template Extension - Callback page', () => {
  it('should write access token to localStorage from URL fragment', () => {
    cy.visit('/callback.html#access_token=test-token-123&token_type=Bearer');
    cy.window().then(win => {
      expect(win.localStorage.getItem('wca_access_token')).to.equal('test-token-123');
    });
  });
});
