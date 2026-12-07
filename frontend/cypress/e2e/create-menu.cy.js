import { api, assertIsolatedServer } from '../support/hutFixtures.js';

describe('Mountain Hut - Employee Menu Creation Flow (MH-10)', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('should allow an employee to create a new dinner menu from the staff menus page', () => {
    const menuName = 'Winter menu';
    const menuContent = 'Mushroom risotto and dessert';

    api('/auth/login', {
      method: 'POST',
      body: { email: 'employee@hut.test', password: 'password' },
    });

    cy.visit('/staff/slots');
    cy.get('a[href="/staff/menus"]', { timeout: 10000 }).click();
    cy.url().should('include', '/staff/menus');

    cy.get('#menu-name', { timeout: 10000 }).clear().type(menuName);

    cy.get('#menu-meal').then($el => {
      if ($el.is('select')) {
        cy.wrap($el).select('dinner');
      } else {
        cy.wrap($el).click();
        cy.contains('[role="option"]', /dinner/i).click();
      }
    });

    cy.get('textarea').clear().type(menuContent);
    cy.get('button.staff-primary-button').click();

    cy.get('.modal-footer > .staff-primary-button', { timeout: 10000 }).should('be.visible').click();
    cy.get('.modal', { timeout: 10000 }).should('not.exist');

    cy.contains('button.staff-operation-card', 'Menu library', { timeout: 10000 }).then($button => {
      if ($button.attr('aria-expanded') !== 'true') cy.wrap($button).click();
    });
    cy.contains('.staff-menu-library-card h3', menuName, { timeout: 10000 })
      .should('be.visible')
      .and('have.text', menuName);

    api('/menus').then(({ body }) => {
      const list = Array.isArray(body) ? body : body.menus ?? [];
      const created = list.find(m => m.name === menuName);
      expect(created, 'created menu should exist in /api/menus').to.exist;
      expect(created.content).to.include(menuContent);
    });
  });
});