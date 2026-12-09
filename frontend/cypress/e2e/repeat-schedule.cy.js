import { api, assertIsolatedServer } from '../support/hutFixtures.js';

// Weekly picker buttons are labelled with the full Monday–Sunday range.
const dayLabel = date => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));

function addDaysUtc(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function nextMondayUtc(fromIsoDate) {
  const d = new Date(`${fromIsoDate}T00:00:00Z`);
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon ...
  const diff = (8 - day) % 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function isRangeEmpty(startDate, numDays) {
  const dates = Array.from({ length: numDays }, (_, i) => addDaysUtc(startDate, i));
  return Cypress.Promise.all(
    dates.map(date => api('/slots', { qs: { date } }).then(({ body }) => body.slots.length === 0)),
  ).then(results => results.every(Boolean));
}

// Finds a Monday such that both the source week (+0..+6) and target week (+7..+13) have no slots.
function findFreeTwoWeeks(startCandidate = '2027-03-01', attempts = 30) {
  const monday = nextMondayUtc(startCandidate);
  if (attempts <= 0) {
    throw new Error('No free two-week window found for E2E fixture.');
  }
  return isRangeEmpty(monday, 14).then(free => {
    if (free) return monday;
    return findFreeTwoWeeks(addDaysUtc(monday, 7), attempts - 1);
  });
}

function pickStaffDate(trigger, date) {
  cy.get(trigger).click();
  function pick(monthsLeft = 8) {
    cy.get('.staff-calendar').then(calendar => {
      const day = calendar.find(`button[aria-label="${dayLabel(date)} – ${dayLabel(addDaysUtc(date, 6))}"]`);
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

describe('Mountain Hut - Repeat Weekly Schedule (MH-09)', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('should copy lunch slots from a free source week to the following week', () => {
    const tables = [{ tableIdentifier: 'E2E repeat table 4', seats: 4 }];

    api('/auth/login', {
      method: 'POST',
      body: { email: 'employee@hut.test', password: 'password' },
    });

    findFreeTwoWeeks('2027-03-01').then(sourceMonday => {
      const targetMonday = addDaysUtc(sourceMonday, 7);
      const targetSunday = addDaysUtc(sourceMonday, 13);

      // Monday (+0), Tuesday (+1), Friday (+4) in the source week
      const sourceDates = [
        sourceMonday,
        addDaysUtc(sourceMonday, 1),
        addDaysUtc(sourceMonday, 4),
      ];

      // Corresponding Monday, Tuesday, Friday in the target week
      const targetDates = sourceDates.map(d => addDaysUtc(d, 7));

      const expectedBanner = `3 slots copied successfully to ${dayLabel(targetMonday)} – ${dayLabel(targetSunday)}`;

      sourceDates.forEach(date => {
        api('/slots', {
          method: 'POST',
          body: {
            date,
            meal: 'lunch',
            startTime: '12:00',
            endTime: '13:00',
            tables,
          },
        });
      });

      cy.visit('/staff/slots');
      cy.get('a[href="/staff/slots"]', { timeout: 10000 }).click();
      cy.url().should('include', '/staff/slots');

      cy.get('[aria-controls="staff-operation-weekly"]', { timeout: 10000 }).click();

      pickStaffDate('#staff-source-week', sourceMonday);
      pickStaffDate('#staff-target-week', targetMonday);

      cy.contains('button', 'Review weekly copy', { timeout: 10000 }).should('be.enabled').click();
      cy.get('.modal-footer > .staff-primary-button', { timeout: 10000 }).should('be.visible').click();
      cy.get('.modal', { timeout: 10000 }).should('not.exist');

      cy.get('.fade', { timeout: 10000 })
        .should('be.visible')
        .and('contain.text', expectedBanner);

      targetDates.forEach(date => {
        api('/slots', { qs: { date } })
          .its('body.slots')
          .should(slots => {
            expect(slots).to.have.length(1);
            expect(slots[0]).to.include({
              date,
              meal: 'lunch',
              startTime: '12:00',
              endTime: '13:00',
            });
          });
      });
    });
  });
});