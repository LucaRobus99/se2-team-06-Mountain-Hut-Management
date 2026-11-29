import { Router } from 'express';

/** Public availability (MH-01 slot choice, MH-04) and slot menus (MH-10): no login required. */
export function createAvailabilityRouter(slotService, slotMenuService) {
  const router = Router();

  /** GET /api/availability/menus?date=…&meal=… */
  router.get('/menus', async (req, res, next) => {
    try {
      const result = await slotMenuService.publicMenusByDate(req.query);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/availability/:slotId/menus */
  router.get('/:slotId/menus', async (req, res, next) => {
    try {
      const result = await slotMenuService.publicSlotMenus(req.params.slotId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/availability?date=…&meal=…&partySize=… */
  router.get('/', async (req, res, next) => {
    try {
      const result = await slotService.listAvailableSlots(req.query);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/availability/:slotId/seating?partySize=… */
  router.get('/:slotId/seating', async (req, res, next) => {
    try {
      const result = await slotService.getSeating(req.params.slotId, req.query);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
