import { api, assertIsolatedServer, logInViaForm } from '../support/hutFixtures.js';

function findFreeHikeDate(offset = 7) {
  if (offset > 60) throw new Error('No free date found for E2E hike.');
  const date = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  return api('/hikes').then(({ body }) => {
    const hikes = Array.isArray(body) ? body : body.hikes ?? [];
    const hasHikeOnDate = hikes.some(h =>
      String(h.departureDate ?? h.departure_date ?? '').startsWith(date) ||
      String(h.returnDate ?? h.return_date ?? '').startsWith(date),
    );
    return hasHikeOnDate ? findFreeHikeDate(offset + 1) : date;
  });
}

function pickEaCalendarDate(trigger, date) {
  const label = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

  cy.get(trigger, { timeout: 10000 }).scrollIntoView().should('be.visible').click();
  cy.get('.ea-calendar-popover:visible', { timeout: 10000 }).should('be.visible');

  function pick(monthsLeft = 6) {
    cy.get('.ea-calendar-popover:visible').then($popover => {
      const $day = $popover.find(`button[aria-label="${label}"]`).not(':disabled');
      if ($day.length) {
        const $target = $day.first().children().length ? $day.first().children().first() : $day.first();
        cy.wrap($target).click({ force: true });
      } else {
        if (!monthsLeft) throw new Error(`Date ${date} (${label}) not found in calendar.`);
        cy.wrap($popover).find('button[aria-label="Next month"]').click();
        pick(monthsLeft - 1);
      }
    });
  }

  pick();
  cy.get(trigger, { timeout: 10000 }).should('not.contain.text', 'Choose a date');
}

function setTimeField(selector, time24) {
  const [hour, minute] = time24.split(':');
  cy.get(selector).then($el => {
    const typeAttr = ($el.attr('type') || '').toLowerCase();
    if ($el.is('input') && typeAttr === 'time') {
      cy.wrap($el).clear().type(time24);
    } else {
      cy.wrap($el).click();
      cy.get('[role="dialog"]:visible').within(() => {
        cy.get('[aria-label="Hours"]').contains('[role="option"]', hour).click();
        cy.get('[aria-label="Minutes"]').contains('[role="option"]', minute).click();
        cy.contains('button', 'Done').click();
      });
    }
  });
}

describe('Mountain Hut - Hiker Journey Registration Flow', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('should allow a hiker to register a predefined hike on /my-hikes', () => {
    logInViaForm('hiker@hut.test');

    findFreeHikeDate().then(date => {
      cy.get('.eh-nav-toggle', { timeout: 10000 }).click();
      cy.get('a[href="/my-hikes"]', { timeout: 10000 }).click();
      cy.url().should('include', '/my-hikes');

      cy.get('.eh-journey-toolbar > .eh-button', { timeout: 10000 }).click();
      cy.get('.eh-hike-browse-actions > .eh-hike-secondary', { timeout: 10000 }).click();

      let selectedHikeTitle = '';
      cy.get(':nth-child(1) > .eh-hike-secondary', { timeout: 10000 })
        .parent()
        .then($card => {
          selectedHikeTitle =
            $card.find('h1, h2, h3, h4, .eh-hike-title').first().text().trim() ||
            $card.text().split('\n')[0].trim();
        });

      cy.get(':nth-child(1) > .eh-hike-secondary', { timeout: 10000 }).click();

      cy.get('#hike-departureLocation').should('not.exist');
      cy.get('.eh-hike-timeline-end').first().should('contain.text', 'Edelweiss Hut');
      cy.get('.eh-hike-timeline-end').first().should('contain.text', 'Streda Mastlè 64');

      pickEaCalendarDate('#hike-departureDate', date);
      setTimeField('#hike-departureTime', '09:00');
      pickEaCalendarDate('#hike-returnDate', date);
      setTimeField('#hike-returnTime', '12:00');

      cy.get('.eh-hike-actions > .eh-button', { timeout: 10000 }).should('not.be.disabled').click();

      cy.get('.eh-booking-actions > .eh-button--green', { timeout: 10000 }).click();

      cy.get('.eh-manage-booking', { timeout: 10000 })
        .should('be.visible')
        .and($el => {
          if (selectedHikeTitle) {
            expect($el.text()).to.include(selectedHikeTitle);
          }
        });

      api('/hikes').then(({ body }) => {
        const hikes = Array.isArray(body) ? body : body.hikes ?? [];
        const created = hikes.find(h =>
          String(h.departureDate ?? h.departure_date ?? '').startsWith(date),
        );
        expect(created, `hike on ${date} should be registered`).to.exist;
        expect(created.departureLocation).to.equal('Edelweiss Hut');
      });
    });
  });
});