import { Router } from 'express';
import { STAFF_ONLY_MESSAGE, STAFF_ROLES } from '../auth/roles.js';

/** Wraps an async handler so errors reach the error middleware. */
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

/** MH-10 menu library (templates), staff only: /api/menus */
export function createMenuRouter(menuService, requireAuth) {
  const router = Router();
  const staffOnly = requireAuth(STAFF_ROLES, STAFF_ONLY_MESSAGE);

  /** POST /api/menus — create a template ({ meal | mealId, name, content }) */
  router.post('/', staffOnly, handle(async (req, res) => {
    const menu = await menuService.createMenu(req.body);
    res.status(201).set('Location', `/api/menus/${menu.id}`).json(menu);
  }));

  /** GET /api/menus?meal=… — list templates, optionally of one meal */
  router.get('/', staffOnly, handle(async (req, res) => {
    res.json(await menuService.listMenus(req.query));
  }));

  /** GET /api/menus/:id */
  router.get('/:id', staffOnly, handle(async (req, res) => {
    res.json(await menuService.getMenuById(req.params.id));
  }));

  /** PUT /api/menus/:id — edit the template only; slot copies are untouched */
  router.put('/:id', staffOnly, handle(async (req, res) => {
    res.json(await menuService.updateMenu(req.params.id, req.body));
  }));

  /** DELETE /api/menus/:id — always allowed; slots keep their copies */
  router.delete('/:id', staffOnly, handle(async (req, res) => {
    await menuService.deleteMenu(req.params.id);
    res.status(204).end();
  }));

  return router;
}

/** MH-10 menus served in one slot (copies), staff only: /api/slots/:slotId/menus */
export function createSlotMenuRouter(slotMenuService, requireAuth) {
  const router = Router();
  const staffOnly = requireAuth(STAFF_ROLES, STAFF_ONLY_MESSAGE);

  /** GET /api/slots/:slotId/menus */
  router.get('/:slotId/menus', staffOnly, handle(async (req, res) => {
    res.json(await slotMenuService.listSlotMenus(req.params.slotId));
  }));

  /** POST /api/slots/:slotId/menus — { sourceMenuId | fromSlotMenuId, name?, content? } or { name, content } */
  router.post('/:slotId/menus', staffOnly, handle(async (req, res) => {
    const created = await slotMenuService.addSlotMenu(req.params.slotId, req.body);
    res.status(201)
      .set('Location', `/api/slots/${req.params.slotId}/menus/${created.id}`)
      .json(created);
  }));

  /** PUT /api/slots/:slotId/menus/:slotMenuId — edits this slot's copy only */
  router.put('/:slotId/menus/:slotMenuId', staffOnly, handle(async (req, res) => {
    res.json(await slotMenuService.updateSlotMenu(req.params.slotId, req.params.slotMenuId, req.body));
  }));

  /** DELETE /api/slots/:slotId/menus/:slotMenuId */
  router.delete('/:slotId/menus/:slotMenuId', staffOnly, handle(async (req, res) => {
    await slotMenuService.removeSlotMenu(req.params.slotId, req.params.slotMenuId);
    res.status(204).end();
  }));

  return router;
}
