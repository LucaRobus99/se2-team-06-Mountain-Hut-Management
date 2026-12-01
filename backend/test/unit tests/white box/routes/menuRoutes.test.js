import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createMenuRouter, createSlotMenuRouter } from '../../../../src/routes/menuRoutes.js';
import { STAFF_ONLY_MESSAGE, STAFF_ROLES } from '../../../../src/auth/roles.js';

function routesOf(router) {
  return router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      handlers: layer.route.stack.map((s) => s.handle),
    }));
}

function appWith(path, router) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use((err, _req, res, _next) => res.status(599).json({ message: err.message }));
  return app;
}

describe('menuRoutes - White-Box Tests', () => {
  let guard;
  let requireAuth;

  beforeEach(() => {
    guard = vi.fn((_req, _res, next) => next());
    requireAuth = vi.fn(() => guard);
  });

  describe('createMenuRouter (library)', () => {
    let menuService;

    beforeEach(() => {
      menuService = {
        createMenu: vi.fn().mockResolvedValue({ id: 3, name: 'A' }),
        listMenus: vi.fn().mockResolvedValue([]),
        getMenuById: vi.fn().mockResolvedValue({ id: 3 }),
        updateMenu: vi.fn().mockResolvedValue({ id: 3 }),
        deleteMenu: vi.fn().mockResolvedValue(undefined),
      };
    });

    it('puts the staff guard first on every route', () => {
      const routes = routesOf(createMenuRouter(menuService, requireAuth));
      expect(requireAuth).toHaveBeenCalledWith(STAFF_ROLES, STAFF_ONLY_MESSAGE);
      expect(routes.map(({ path, methods }) => `${methods[0]} ${path}`)).toEqual([
        'post /', 'get /', 'get /:id', 'put /:id', 'delete /:id',
      ]);
      for (const route of routes) expect(route.handlers[0]).toBe(guard);
    });

    it('maps each route to the service with the right status', async () => {
      const app = appWith('/api/menus', createMenuRouter(menuService, requireAuth));

      const created = await request(app).post('/api/menus').send({ name: 'A' });
      expect(created.status).toBe(201);
      expect(created.headers.location).toBe('/api/menus/3');
      expect(menuService.createMenu).toHaveBeenCalledWith({ name: 'A' });

      expect((await request(app).get('/api/menus?meal=lunch')).status).toBe(200);
      expect(menuService.listMenus).toHaveBeenCalledWith({ meal: 'lunch' });
      expect((await request(app).get('/api/menus/3')).status).toBe(200);
      expect(menuService.getMenuById).toHaveBeenCalledWith('3');
      expect((await request(app).put('/api/menus/3').send({ content: 'x' })).status).toBe(200);
      expect(menuService.updateMenu).toHaveBeenCalledWith('3', { content: 'x' });
      expect((await request(app).delete('/api/menus/3')).status).toBe(204);
      expect(menuService.deleteMenu).toHaveBeenCalledWith('3');
    });

    it('forwards service errors to the error middleware', async () => {
      menuService.createMenu.mockRejectedValueOnce(new Error('boom'));
      const app = appWith('/api/menus', createMenuRouter(menuService, requireAuth));
      const res = await request(app).post('/api/menus').send({});
      expect(res.status).toBe(599);
      expect(res.body.message).toBe('boom');
    });

    it('forwards errors from read, update and delete routes, and skips service when guard rejects', async () => {
      const app = appWith('/api/menus', createMenuRouter(menuService, requireAuth));

      menuService.listMenus.mockRejectedValueOnce(new Error('list err'));
      expect((await request(app).get('/api/menus')).status).toBe(599);

      menuService.getMenuById.mockRejectedValueOnce(new Error('get err'));
      expect((await request(app).get('/api/menus/3')).status).toBe(599);

      menuService.updateMenu.mockRejectedValueOnce(new Error('put err'));
      expect((await request(app).put('/api/menus/3').send({})).status).toBe(599);

      menuService.deleteMenu.mockRejectedValueOnce(new Error('del err'));
      expect((await request(app).delete('/api/menus/3')).status).toBe(599);

      guard.mockImplementationOnce((_req, _res, next) => next(new Error('forbidden')));
      const blocked = await request(app).get('/api/menus');
      expect(blocked.status).toBe(599);
      expect(blocked.body.message).toBe('forbidden');
      expect(menuService.listMenus).toHaveBeenCalledTimes(1);
    });
  });

  describe('createSlotMenuRouter (slot copies)', () => {
    let slotMenuService;

    beforeEach(() => {
      slotMenuService = {
        listSlotMenus: vi.fn().mockResolvedValue({ slotId: 5, menus: [] }),
        addSlotMenu: vi.fn().mockResolvedValue({ id: 30 }),
        updateSlotMenu: vi.fn().mockResolvedValue({ id: 30 }),
        removeSlotMenu: vi.fn().mockResolvedValue(undefined),
      };
    });

    it('puts the staff guard first on every route', () => {
      const routes = routesOf(createSlotMenuRouter(slotMenuService, requireAuth));
      expect(routes.map(({ path, methods }) => `${methods[0]} ${path}`)).toEqual([
        'get /:slotId/menus', 'post /:slotId/menus', 'put /:slotId/menus/:slotMenuId', 'delete /:slotId/menus/:slotMenuId',
      ]);
      for (const route of routes) expect(route.handlers[0]).toBe(guard);
    });

    it('maps each route to the service with the right status', async () => {
      const app = appWith('/api/slots', createSlotMenuRouter(slotMenuService, requireAuth));

      expect((await request(app).get('/api/slots/5/menus')).body).toEqual({ slotId: 5, menus: [] });
      const created = await request(app).post('/api/slots/5/menus').send({ sourceMenuId: 7 });
      expect(created.status).toBe(201);
      expect(created.headers.location).toBe('/api/slots/5/menus/30');
      expect(slotMenuService.addSlotMenu).toHaveBeenCalledWith('5', { sourceMenuId: 7 });
      expect((await request(app).put('/api/slots/5/menus/30').send({ content: 'x' })).status).toBe(200);
      expect(slotMenuService.updateSlotMenu).toHaveBeenCalledWith('5', '30', { content: 'x' });
      expect((await request(app).delete('/api/slots/5/menus/30')).status).toBe(204);
      expect(slotMenuService.removeSlotMenu).toHaveBeenCalledWith('5', '30');
    });

    it('forwards service errors to the error middleware', async () => {
      slotMenuService.removeSlotMenu.mockRejectedValueOnce(new Error('started'));
      const app = appWith('/api/slots', createSlotMenuRouter(slotMenuService, requireAuth));
      expect((await request(app).delete('/api/slots/5/menus/30')).status).toBe(599);
    });

    it('forwards errors from list, add and update routes on slot menus', async () => {
      const app = appWith('/api/slots', createSlotMenuRouter(slotMenuService, requireAuth));

      slotMenuService.listSlotMenus.mockRejectedValueOnce(new Error('slot list err'));
      expect((await request(app).get('/api/slots/5/menus')).status).toBe(599);

      slotMenuService.addSlotMenu.mockRejectedValueOnce(new Error('slot add err'));
      expect((await request(app).post('/api/slots/5/menus').send({})).status).toBe(599);

      slotMenuService.updateSlotMenu.mockRejectedValueOnce(new Error('slot put err'));
      expect((await request(app).put('/api/slots/5/menus/30').send({})).status).toBe(599);
    });
  });
});