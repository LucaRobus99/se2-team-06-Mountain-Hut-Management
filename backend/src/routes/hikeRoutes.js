import { Router } from 'express';
import { HIKER_HIKE_MESSAGE } from '../auth/roles.js';

/** Wraps an async handler so errors reach the error middleware. */
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

/**
 * MH-20: planned-hike registrations, hiker accounts only.
 * `catalogue` is registered before `:id` so the literal path is not
 * captured as a hike identifier.
 */
export function createHikeRouter(hikeService, requireAuth) {
  const router = Router();
  const hikerOnly = requireAuth(['hiker'], HIKER_HIKE_MESSAGE);

  /** POST /api/hikes — register a planned hike (destination, route, passages). */
  router.post('/', hikerOnly, handle(async (req, res) => {
    const created = await hikeService.registerHike(req.user, req.body);
    res.status(201).set('Location', `/api/hikes/${created.id}`).json(created);
  }));

  /** GET /api/hikes — the current hiker's registrations, newest first. */
  router.get('/', hikerOnly, handle(async (req, res) => {
    res.json(await hikeService.listMyHikes(req.user));
  }));

  /** GET /api/hikes/catalogue — predefined hikes (read-only, no CRUD). */
  router.get('/catalogue', hikerOnly, handle(async (req, res) => {
    res.json(await hikeService.listCatalogue());
  }));

  /** GET /api/hikes/:id — one registration; foreign ids read as 404. */
  router.get('/:id', hikerOnly, handle(async (req, res) => {
    res.json(await hikeService.getHike(req.user, req.params.id));
  }));

  /** PATCH /api/hikes/:id/complete — mark the hike as complete/cancelled. */
  router.patch('/:id/complete', hikerOnly, handle(async (req, res) => {
    const completed = await hikeService.completeHike(req.user, req.params.id);
    res.json(completed);
  }));

  return router;
}
