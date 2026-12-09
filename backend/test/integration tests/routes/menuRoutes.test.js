import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../src/app.js';
import { createTestDb } from '../helpers/dbHelper.js';

// Fixed clock: 2026-11-29 10:00 in Europe/Rome.
const NOW = new Date('2026-11-29T09:00:00.000Z');

describe('MH-10 menu library and slot menus - Integration Tests', () => {
  let db;
  let app;
  let staff;
  let futureLunchA;
  let futureLunchB;
  let pastLunch;
  let futureDinner;

  async function insertSlot(mealId, date, start, end) {
    const { rows } = await db.query(
      `INSERT INTO slots (meal_id, date, start_time, end_time, status)
       VALUES ($1, $2, $3, $4, 'available') RETURNING id`,
      [mealId, date, start, end]
    );
    return rows[0].id;
  }

  async function createTemplate(body = {}) {
    const res = await staff.post('/api/menus').send({
      meal: 'lunch', name: 'Alpine lunch', content: '<ul><li>Venison stew</li></ul>', ...body,
    });
    expect(res.status).toBe(201);
    return res.body;
  }

  beforeEach(async () => {
    db = createTestDb();
    app = createApp({ db, now: () => NOW });
    staff = request.agent(app);
    futureLunchA = await insertSlot(2, '2027-06-12', '12:00', '13:00');
    futureLunchB = await insertSlot(2, '2027-06-13', '12:00', '13:00');
    pastLunch = await insertSlot(2, '2026-11-20', '12:00', '13:00');
    futureDinner = await insertSlot(4, '2027-06-12', '19:00', '20:00');
    const login = await staff.post('/api/auth/login').send({ email: 'employee@hut.test', password: 'password' });
    expect(login.status).toBe(200);
  });

  afterEach(async () => {
    await db.close();
  });

  describe('authentication and roles', () => {
    it('rejects anonymous requests with 401 on every staff menu endpoint', async () => {
      const anon = request(app);
      expect((await anon.get('/api/menus')).status).toBe(401);
      expect((await anon.post('/api/menus')).status).toBe(401);
      expect((await anon.get('/api/menus/1')).status).toBe(401);
      expect((await anon.put('/api/menus/1')).status).toBe(401);
      expect((await anon.delete('/api/menus/1')).status).toBe(401);
      expect((await anon.get(`/api/slots/${futureLunchA}/menus`)).status).toBe(401);
      expect((await anon.post(`/api/slots/${futureLunchA}/menus`)).status).toBe(401);
      expect((await anon.put(`/api/slots/${futureLunchA}/menus/1`)).status).toBe(401);
      expect((await anon.delete(`/api/slots/${futureLunchA}/menus/1`)).status).toBe(401);
    });

    it('rejects hikers with 403', async () => {
      const hiker = request.agent(app);
      await hiker.post('/api/auth/login').send({ email: 'hiker@hut.test', password: 'password' });
      expect((await hiker.get('/api/menus')).status).toBe(403);
      expect((await hiker.post(`/api/slots/${futureLunchA}/menus`).send({ name: 'x', content: 'y' })).status).toBe(403);
    });
  });

  describe('library CRUD /api/menus', () => {
    it('creates, lists, reads, updates and deletes a template', async () => {
      const created = await createTemplate();
      expect(created).toMatchObject({ mealId: 2, meal: 'lunch', name: 'Alpine lunch', content: '<ul><li>Venison stew</li></ul>' });

      const list = await staff.get('/api/menus?meal=lunch');
      expect(list.status).toBe(200);
      expect(list.body.map((m) => m.name)).toContain('Alpine lunch');

      expect((await staff.get(`/api/menus/${created.id}`)).body.name).toBe('Alpine lunch');

      const updated = await staff.put(`/api/menus/${created.id}`).send({ content: '<p>Beef</p>' });
      expect(updated.status).toBe(200);
      expect(updated.body).toMatchObject({ name: 'Alpine lunch', content: '<p>Beef</p>' });

      expect((await staff.delete(`/api/menus/${created.id}`)).status).toBe(204);
      expect((await staff.get(`/api/menus/${created.id}`)).status).toBe(404);
      expect((await staff.delete(`/api/menus/${created.id}`)).status).toBe(404);
    });

    it('rejects duplicate library names even across meals, ignoring case and spaces', async () => {
      const first = await createTemplate();
      const twin = await staff.post('/api/menus').send({ meal: 'dinner', name: ' ALPINE LUNCH ', content: 'x' });
      expect(twin.status).toBe(409);
      expect(twin.body.error.code).toBe('MENU_CONFLICT');

      const other = await createTemplate({ name: 'Other' });
      const rename = await staff.put(`/api/menus/${other.id}`).send({ name: 'Alpine lunch' });
      expect(rename.status).toBe(409);
      expect(rename.body.error.code).toBe('MENU_CONFLICT');
      expect((await staff.get(`/api/menus/${first.id}`)).body.content).toBe('<ul><li>Venison stew</li></ul>');
    });

    it('validates ids, meal and content, and strips unsafe HTML', async () => {
      expect((await staff.get('/api/menus/abc')).status).toBe(400);
      expect((await staff.post('/api/menus').send({ meal: 'brunch', name: 'x', content: 'y' })).status).toBe(400);
      expect((await staff.post('/api/menus').send({ meal: 99, name: 'x', content: 'y' })).status).toBe(404);
      expect((await staff.post('/api/menus').send({ meal: 'lunch', name: '', content: '' })).status).toBe(400);

      const res = await staff.post('/api/menus').send({
        meal: 'lunch',
        name: 'Unsafe',
        content: '<p onclick="x()">Soup<script>alert(1)</script></p><a href="javascript:alert(1)">link</a><img src=x onerror=alert(1)>',
      });
      expect(res.status).toBe(201);
      expect(res.body.content).toBe('<p>Soup</p>link');
    });
  });

  describe('slot menus /api/slots/:slotId/menus', () => {
    it('copies a template to a slot, refuses a second menu, and lists the single menu', async () => {
      const empty = await staff.get(`/api/slots/${futureLunchA}/menus`);
      expect(empty.status).toBe(200);
      expect(empty.body).toMatchObject({ slotId: futureLunchA, meal: 'lunch', status: 'available', menus: [], editable: true });

      const template = await createTemplate();
      const copy = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ sourceMenuId: template.id });
      expect(copy.status).toBe(201);
      expect(copy.headers.location).toBe(`/api/slots/${futureLunchA}/menus/${copy.body.id}`);
      expect(copy.body).toMatchObject({ sourceMenuId: template.id, name: 'Alpine lunch', position: 0 });

      // A slot serves at most one menu, so a second assignment is refused.
      const second = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ name: 'Veggie', content: 'Soup' });
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('SLOT_MENU_LIMIT');

      const list = await staff.get(`/api/slots/${futureLunchA}/menus`);
      expect(list.body.menus.map((m) => m.name)).toEqual(['Alpine lunch']);
    });

    it('lets the content change under the same name and marks the copy as modified', async () => {
      const template = await createTemplate();
      const copy = await staff.post(`/api/slots/${futureLunchA}/menus`).send({sourceMenuId:template.id});
      expect(copy.status).toBe(201);
      expect((await staff.post(`/api/slots/${futureLunchB}/menus`).send({name:'Alpine lunch',content:'Soup'})).status).toBe(201);

      const edit = await staff.put(`/api/slots/${futureLunchA}/menus/${copy.body.id}`).send({content:'Soup'});
      expect(edit.status).toBe(200);
      expect(edit.body).toMatchObject({ id: copy.body.id, name: 'Alpine lunch', content: 'Soup' });

      const result = await staff.get(`/api/slots/${futureLunchA}/menus`);
      expect(result.body.menus[0]).toMatchObject({ id: copy.body.id, name: 'Alpine lunch', variant: true });
      expect(result.body.menus[0]).not.toHaveProperty('displayName');
    });

    it('refuses a second menu in a slot and leaves the copy unchanged after a reusable-name conflict', async () => {
      const template = await createTemplate();
      const copy = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ sourceMenuId: template.id });
      expect(copy.status).toBe(201);
      const path = `/api/slots/${futureLunchA}/menus`;
      // A slot serves at most one menu: any second assignment is refused.
      const second = await staff.post(path).send({ name: 'Soup', content: 'Original' });
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('SLOT_MENU_LIMIT');
      // Re-saving the single copy as a template still trips the reusable-name rule.
      const failedSave = await staff.put(`${path}/${copy.body.id}`).send({ content: 'Changed', saveAsTemplate: true });
      expect(failedSave.status).toBe(409);
      expect(failedSave.body.error.code).toBe('MENU_CONFLICT');
      const menus = (await staff.get(path)).body.menus;
      expect(menus).toHaveLength(1);
      expect(menus.find(m => m.id === copy.body.id).content).toBe('<ul><li>Venison stew</li></ul>');
    });

    it('reuses and changes a template in one step without touching the template', async () => {
      const template = await createTemplate();
      const res = await staff.post(`/api/slots/${futureLunchA}/menus`)
        .send({ sourceMenuId: template.id, name:'Alpine special', content: '<p>Braised beef</p>' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ name: 'Alpine special', content: '<p>Braised beef</p>', sourceMenuId: template.id });
      expect((await staff.get(`/api/menus/${template.id}`)).body.content).toBe('<ul><li>Venison stew</li></ul>');
    });

    it('editing one slot copy changes only that slot (PO rule: same menu in many slots)', async () => {
      const template = await createTemplate();
      const a = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ sourceMenuId: template.id });
      await staff.post(`/api/slots/${futureLunchB}/menus`).send({ sourceMenuId: template.id });

      const edit = await staff.put(`/api/slots/${futureLunchA}/menus/${a.body.id}`).send({ name:'Alpine special', content: '<p>Braised beef</p>' });
      expect(edit.status).toBe(200);
      expect(edit.body.content).toBe('<p>Braised beef</p>');

      expect((await staff.get(`/api/slots/${futureLunchA}/menus`)).body.menus[0].content).toBe('<p>Braised beef</p>');
      expect((await staff.get(`/api/slots/${futureLunchB}/menus`)).body.menus[0].content).toBe('<ul><li>Venison stew</li></ul>');
      expect((await staff.get(`/api/menus/${template.id}`)).body.content).toBe('<ul><li>Venison stew</li></ul>');
    });

    it('editing or deleting a template never changes slot copies, past or future', async () => {
      const template = await createTemplate();
      await staff.post(`/api/slots/${futureLunchA}/menus`).send({ sourceMenuId: template.id });
      await db.query(
        `INSERT INTO slot_menus (slot_id, source_menu_id, name, content) VALUES ($1, $2, 'Alpine lunch', '<ul><li>Venison stew</li></ul>')`,
        [pastLunch, template.id]
      );

      expect((await staff.put(`/api/menus/${template.id}`).send({ content: '<p>Changed</p>' })).status).toBe(200);
      expect((await staff.delete(`/api/menus/${template.id}`)).status).toBe(204);

      const { rows } = await db.query(
        'SELECT slot_id, source_menu_id, content FROM slot_menus WHERE slot_id = ANY($1::int[]) ORDER BY slot_id',
        [[futureLunchA, pastLunch]]
      );
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.content).toBe('<ul><li>Venison stew</li></ul>');
        expect(row.source_menu_id).toBeNull();
      }
    });

    it('refuses add, edit and remove with 422 once the slot has started', async () => {
      const { rows } = await db.query(
        `INSERT INTO slot_menus (slot_id, name, content) VALUES ($1, 'Served', 'Soup') RETURNING id`,
        [pastLunch]
      );
      const id = rows[0].id;

      const view = await staff.get(`/api/slots/${pastLunch}/menus`);
      expect(view.body.editable).toBe(false);

      for (const res of [
        await staff.post(`/api/slots/${pastLunch}/menus`).send({ name: 'New', content: 'x' }),
        await staff.put(`/api/slots/${pastLunch}/menus/${id}`).send({ content: 'x' }),
        await staff.delete(`/api/slots/${pastLunch}/menus/${id}`),
      ]) {
        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('SLOT_STARTED');
      }
      const { rows: after } = await db.query('SELECT content FROM slot_menus WHERE id = $1', [id]);
      expect(after[0].content).toBe('Soup');
    });

    it('removes a menu from one future slot only and allows leaving the slot with no menu', async () => {
      const template = await createTemplate();
      const a = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ sourceMenuId: template.id });
      await staff.post(`/api/slots/${futureLunchB}/menus`).send({ sourceMenuId: template.id });

      expect((await staff.delete(`/api/slots/${futureLunchA}/menus/${a.body.id}`)).status).toBe(204);
      expect((await staff.get(`/api/slots/${futureLunchA}/menus`)).body.menus).toEqual([]);
      expect((await staff.get(`/api/slots/${futureLunchB}/menus`)).body.menus).toHaveLength(1);
    });

    it('reuses (and changes) a menu served in a past slot without changing it', async () => {
      const { rows } = await db.query(
        `INSERT INTO slot_menus (slot_id, name, content) VALUES ($1, 'Last week lunch', '<p>Gnocchi</p>') RETURNING id`,
        [pastLunch]
      );
      const res = await staff.post(`/api/slots/${futureLunchA}/menus`)
        .send({ fromSlotMenuId: rows[0].id, name:'Last week special', content: '<p>Gnocchi al burro</p>' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ name: 'Last week special', content: '<p>Gnocchi al burro</p>' });

      const { rows: past } = await db.query('SELECT content FROM slot_menus WHERE id = $1', [rows[0].id]);
      expect(past[0].content).toBe('<p>Gnocchi</p>');

      const dinner = await staff.post(`/api/slots/${futureDinner}/menus`).send({ fromSlotMenuId: rows[0].id });
      expect(dinner.status).toBe(422);
      expect((await staff.post(`/api/slots/${futureLunchA}/menus`).send({ fromSlotMenuId: 99999 })).status).toBe(404);
    });

    it('staff still see and manage menus of a switched-off slot', async () => {
      await db.query("UPDATE slots SET status = 'off' WHERE id = $1", [futureLunchB]);
      expect((await staff.post(`/api/slots/${futureLunchB}/menus`).send({ name: 'x', content: 'y' })).status).toBe(201);
      expect((await staff.get(`/api/slots/${futureLunchB}/menus`)).body).toMatchObject({ status: 'off', editable: true });
    });

    it('rejects a template of another meal with 422 MEAL_MISMATCH', async () => {
      const template = await createTemplate();
      const res = await staff.post(`/api/slots/${futureDinner}/menus`).send({ sourceMenuId: template.id });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('MEAL_MISMATCH');
    });

    it('saveAsTemplate stores the slot menu in the library as a new template', async () => {
      const existing = await createTemplate();
      const sameName = await staff.post(`/api/slots/${futureLunchA}/menus`)
        .send({ name: 'Alpine lunch', content: '<p>Variant</p>', saveAsTemplate: true });
      expect(sameName.status).toBe(409);
      expect(sameName.body.error.code).toBe('MENU_CONFLICT');
      expect((await staff.get(`/api/slots/${futureLunchA}/menus`)).body.menus).toEqual([]);
      expect((await staff.get(`/api/menus/${existing.id}`)).body.name).toBe('Alpine lunch');
      const res = await staff.post(`/api/slots/${futureLunchA}/menus`)
        .send({ name: 'Alpine special', content: '<p>Variant</p>', saveAsTemplate: true });
      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Alpine special');
      const saved = await staff.get(`/api/menus/${res.body.sourceMenuId}`);
      expect(saved.body).toMatchObject({ name: 'Alpine special', content: '<p>Variant</p>' });

      const edit = await staff.put(`/api/slots/${futureLunchA}/menus/${res.body.id}`)
        .send({ name: 'Weekend lunch', saveAsTemplate: true });
      expect(edit.status).toBe(200);
      expect((await staff.get(`/api/menus/${edit.body.sourceMenuId}`)).body.name).toBe('Weekend lunch');
    });

    it('returns 404 for unknown or archived slots and for a menu of another slot', async () => {
      expect((await staff.get('/api/slots/99999/menus')).status).toBe(404);

      await db.query("UPDATE slots SET archived_at = '2026-11-01T00:00:00.000Z' WHERE id = $1", [futureLunchB]);
      expect((await staff.post(`/api/slots/${futureLunchB}/menus`).send({ name: 'x', content: 'y' })).status).toBe(404);

      const a = await staff.post(`/api/slots/${futureLunchA}/menus`).send({ name: 'x', content: 'y' });
      const wrongSlot = await staff.put(`/api/slots/${futureDinner}/menus/${a.body.id}`).send({ content: 'z' });
      expect(wrongSlot.status).toBe(404);
      expect(wrongSlot.body.error.code).toBe('SLOT_MENU_NOT_FOUND');
    });

    it('validates the request body', async () => {
      const path = `/api/slots/${futureLunchA}/menus`;
      expect((await staff.post(path).send({})).status).toBe(400);
      expect((await staff.post(path).send({ name: 'x' })).status).toBe(400);
      expect((await staff.post(path).send({ sourceMenuId: 'abc' })).status).toBe(400);
      expect((await staff.post(path).send({ name: 'x', content: 'y', saveAsTemplate: 'yes' })).status).toBe(400);
      expect((await staff.post(path).send({ name: 'x', content: 'y', extra: 1 })).status).toBe(400);
      expect((await staff.post(path).send({ sourceMenuId: 99999 })).status).toBe(404);
      expect((await staff.put(`${path}/abc`).send({ name: 'x' })).status).toBe(400);
      const a = await staff.post(path).send({ name: 'x', content: 'y' });
      expect((await staff.put(`${path}/${a.body.id}`).send({})).status).toBe(400);
    });
  });

  it('allows warden role and validates query/path params on GET, PUT and DELETE', async () => {
      const warden = request.agent(app);
      const wardenLogin = await warden.post('/api/auth/login').send({
        email: 'warden@hut.test',
        password: 'password',
      });
      expect(wardenLogin.status).toBe(200);
      expect((await warden.get('/api/menus')).status).toBe(200);

      expect((await staff.get('/api/menus')).status).toBe(200);
      expect((await staff.get('/api/menus?meal=brunch')).status).toBe(400);
      expect((await staff.put('/api/menus/abc').send({ name: 'x' })).status).toBe(400);
      expect((await staff.delete('/api/menus/abc')).status).toBe(400);

      expect((await staff.get('/api/slots/abc/menus')).status).toBe(400);
      expect((await staff.delete(`/api/slots/${futureLunchA}/menus/abc`)).status).toBe(400);

      const created = await createTemplate();
      const slotMenu = await staff
        .post(`/api/slots/${futureLunchA}/menus`)
        .send({ sourceMenuId: created.id });
      expect((await staff.delete(`/api/slots/${futureDinner}/menus/${slotMenu.body.id}`)).status).toBe(404);
    });
    
});
