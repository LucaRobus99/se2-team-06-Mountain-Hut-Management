import { api, assertIsolatedServer, findFreeDate, pickCalendarDate } from '../support/hutFixtures.js';

// Staff date picker buttons are labelled like "14 Mar 2027".
const dayLabel = date => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));

function pickStaffDate(trigger, date) {
  cy.get(trigger).click();
  function pick(monthsLeft = 4) {
    cy.get('.staff-calendar').then(calendar => {
      const day = calendar.find(`button[aria-label="${dayLabel(date)}"]`);
      if (day.length) {
        cy.wrap(day).click();
      } else {
        if (!monthsLeft) throw new Error(`Date ${date} not present in staff calendar.`);
        cy.get('.staff-calendar button[aria-label="Next month"]').click();
        pick(monthsLeft - 1);
      }
    });
  }
  pick();
}

function pickTime(trigger, label, hour, minute) {
  cy.get(trigger).click();
  cy.get(`[role="dialog"][aria-label="${label} picker"]`).within(() => {
    cy.get('[aria-label="Hours"]').contains('[role="option"]', hour).click();
    cy.get('[aria-label="Minutes"]').contains('[role="option"]', minute).click();
    cy.contains('button', 'Done').click();
  });
}

describe('Mountain Hut - Employee Slot Creation Flow (MH-02)', () => {
  it('should allow an employee to create a new slot with a newly defined table', () => {
    assertIsolatedServer();
    const tableName = `E2E terrace ${Date.now()}`;
    api('/auth/login', { method: 'POST', body: { email: 'employee@hut.test', password: 'password' } });

    findFreeDate().then(date => {
      cy.visit('/staff/slots');
      cy.contains('button', 'Create a new slot').click();
      pickStaffDate('#slot-date', date);
      pickTime('#slot-start', 'Start time', '13', '00');
      pickTime('#slot-end', 'End time', '14', '00');

      cy.contains('button', /Next step/i).click();
      // Fixed table catalog: define a new 6-seat table; it is selected for the slot.
      cy.contains('button', '+ Define a new table').click();
      cy.get('#new-table-name').type(tableName);
      cy.get('#new-table-seats').clear().type('6');
      cy.contains('.staff-new-table button', 'Create table').click();
      cy.get(`input[aria-label="${tableName} 6 seats"]`, { timeout: 10000 }).should('be.checked');

      cy.contains('button', /Next step/i).click();
      cy.contains('button', /Review without menus/i).click();
      cy.get('.modal-footer').contains('button', 'Confirm and create slot').click();

      cy.get('.staff-created', { timeout: 10000 }).should('be.visible').and('contain.text', '13:00');
      api('/slots', { qs: { date } }).its('body.slots').should(slots => {
        expect(slots).to.have.length(1);
        expect(slots[0]).to.include({ startTime: '13:00', endTime: '14:00' });
        expect(slots[0].tables.some(t => t.tableIdentifier === tableName && t.seats === 6)).to.equal(true);
      });
    });
  });

  it('assigns a reusable menu in the wizard and publishes it for visitors (MH-10)', () => {
    assertIsolatedServer();
    const menuName = `E2E alpine lunch ${Date.now()}`;
    const dish = 'Polenta with mushrooms - EUR 18';
    api('/auth/login', { method: 'POST', body: { email: 'employee@hut.test', password: 'password' } });
    api('/menus', { method: 'POST', body: { meal: 'lunch', name: menuName, content: `<p>${dish}</p>` } })
      .then(({ body: template }) => {
        findFreeDate().then(date => {
          cy.visit('/staff/slots');
          cy.contains('button', 'Create a new slot').click();
          pickStaffDate('#slot-date', date);
          cy.contains('button', /Next step/i).click();
          cy.get('.staff-catalog-grid input[type="checkbox"]').first().check();
          cy.contains('button', /Next step/i).click();
          cy.get('input[aria-label="Search compatible menus"]').type(menuName);
          cy.contains('.staff-choice-card', menuName).within(() => {
            cy.contains('button', '+ Add').click();
          });
          cy.get('.staff-assignment-selected').should('contain.text', menuName);
          cy.contains('button', /Review slot/i).click();
          cy.get('.modal-body').should('contain.text', menuName);
          cy.get('.modal-footer').contains('button', 'Cancel').click();
          cy.get('.modal').should('not.exist');
          api('/slots', { qs: { date } }).its('body.slots').should('have.length', 0);
          cy.contains('button', /Review slot/i).click();
          cy.get('.modal-footer').contains('button', 'Confirm and create slot').click();
          cy.get('.staff-created').should('contain.text', 'Slot created successfully');
          api('/slots', { qs: { date } }).its('body.slots').should('have.length', 1).then(slots => {
            api(`/slots/${slots[0].id}/menus`).its('body.menus').should(menus => {
              expect(menus).to.have.length(1);
              expect(menus[0]).to.include({ sourceMenuId: template.id, name: menuName });
            });
          });
          api('/auth/logout', { method: 'POST' });
          cy.visit('/menu');
          pickCalendarDate('#menu-date', date);
          cy.contains('.pm-service-cards button', /12:00.*13:00/).should('have.attr', 'aria-expanded', 'false');
          cy.get('.pm-options').should('not.exist');
          cy.contains('.pm-service-cards button', /12:00.*13:00/).click();
          cy.contains('.pm-options button', menuName).click();
          cy.get('.pm-paper').should('contain.text', dish);
          cy.contains('.pm-options button', menuName).click();
          cy.get('.pm-paper').should('not.exist');
          cy.contains('.pm-service-cards button', /12:00.*13:00/).click();
          cy.get('.pm-options').should('not.exist');
        });
      });
  });
});
