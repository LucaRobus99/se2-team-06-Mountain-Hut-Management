import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHikeRouter } from '../../../../src/routes/hikeRoutes.js';
import { HIKER_HIKE_MESSAGE } from '../../../../src/auth/roles.js';

function routesOf(router) {
  return router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      handlers: layer.route.stack.map((s) => s.handle),
    }));
}

function appWithUser(path, router, user = { id: 7, role: 'hiker' }) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.use(path, router);
  app.use((err, _req, res, _next) => res.status(599).json({ message: err.message }));
  return app;
}

describe('hikeRoutes - White-Box Tests', () => {
  let guard;
  let requireAuth;
  let hikeService;

  beforeEach(() => {
    guard = vi.fn((_req, _res, next) => next());
    requireAuth = vi.fn(() => guard);
    hikeService = {
      registerHike: vi.fn().mockResolvedValue({ id: 42, destination: 'Rifugio Gastaldi' }),
      listMyHikes: vi.fn().mockResolvedValue([{ id: 42 }]),
      listCatalogue: vi.fn().mockResolvedValue([{ id: 'cat-1' }]),
      getHike: vi.fn().mockResolvedValue({ id: 42 }),
    };
  });

  it('registers hiker guard first on every route and /catalogue before /:id', () => {
    const routes = routesOf(createHikeRouter(hikeService, requireAuth));

    expect(requireAuth).toHaveBeenCalledWith(['hiker'], HIKER_HIKE_MESSAGE);
    expect(routes.map(({ path, methods }) => `${methods[0]} ${path}`)).toEqual([
      'post /',
      'get /',
      'get /catalogue',
      'get /:id',
      'patch /:id/complete',
    ]);

    const catalogueIndex = routes.findIndex((r) => r.path === '/catalogue');
    const idIndex = routes.findIndex((r) => r.path === '/:id');
    expect(catalogueIndex).toBeGreaterThan(-1);
    expect(idIndex).toBeGreaterThan(-1);
    expect(catalogueIndex).toBeLessThan(idIndex);

    for (const route of routes) {
      expect(route.handlers[0]).toBe(guard);
    }
  });

  it('maps each route to hikeService with expected arguments, status, and Location header', async () => {
    const user = { id: 11, role: 'hiker' };
    const app = appWithUser('/api/hikes', createHikeRouter(hikeService, requireAuth), user);

    const payload = { destination: 'Rifugio Gastaldi', route: 'Sentiero 215' };
    const created = await request(app).post('/api/hikes').send(payload);
    expect(created.status).toBe(201);
    expect(created.headers.location).toBe('/api/hikes/42');
    expect(created.body).toEqual({ id: 42, destination: 'Rifugio Gastaldi' });
    expect(hikeService.registerHike).toHaveBeenCalledWith(user, payload);

    const mine = await request(app).get('/api/hikes');
    expect(mine.status).toBe(200);
    expect(mine.body).toEqual([{ id: 42 }]);
    expect(hikeService.listMyHikes).toHaveBeenCalledWith(user);

    const catalogue = await request(app).get('/api/hikes/catalogue');
    expect(catalogue.status).toBe(200);
    expect(catalogue.body).toEqual([{ id: 'cat-1' }]);
    expect(hikeService.listCatalogue).toHaveBeenCalledTimes(1);
    expect(hikeService.getHike).not.toHaveBeenCalled();

    const single = await request(app).get('/api/hikes/42');
    expect(single.status).toBe(200);
    expect(single.body).toEqual({ id: 42 });
    expect(hikeService.getHike).toHaveBeenCalledWith(user, '42');
  });

  it('forwards service errors to error middleware and skips service when guard rejects', async () => {
    const app = appWithUser('/api/hikes', createHikeRouter(hikeService, requireAuth));

    hikeService.registerHike.mockRejectedValueOnce(new Error('overlap'));
    expect((await request(app).post('/api/hikes').send({})).status).toBe(599);

    hikeService.listMyHikes.mockRejectedValueOnce(new Error('list fail'));
    expect((await request(app).get('/api/hikes')).status).toBe(599);

    hikeService.listCatalogue.mockRejectedValueOnce(new Error('cat fail'));
    expect((await request(app).get('/api/hikes/catalogue')).status).toBe(599);

    hikeService.getHike.mockRejectedValueOnce(new Error('not found'));
    expect((await request(app).get('/api/hikes/99')).status).toBe(599);

    guard.mockImplementationOnce((_req, _res, next) => next(new Error('forbidden')));
    const blocked = await request(app).get('/api/hikes/catalogue');
    expect(blocked.status).toBe(599);
    expect(blocked.body.message).toBe('forbidden');
    expect(hikeService.listCatalogue).toHaveBeenCalledTimes(1);
  });
});