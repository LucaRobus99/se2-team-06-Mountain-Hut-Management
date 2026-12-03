// Demo catalogue defaults: Mountain Hut is the fictional common starting point.
// Durations are illustrative estimates, not verified route timings.
const known = [
  { destination: 'Colle delle Traversette', seedDescription: 'via the Buco di Viso tunnel', seedPoints: ['Pian del Re'], departureLocation: 'Mountain Hut', estimatedDuration: '5 hours', routeDescription: 'Start from Mountain Hut and follow the alpine trail through Pian Armoine, Pian Mait and Casermette. Reach Colle delle Traversette, enjoy the panoramic mountain views and return to Mountain Hut along the same route.', points: ['Pian Armoine', 'Pian Mait', 'Casermette'] },
  { destination: 'Lago Grande di Viso', seedDescription: 'loop from the hut', seedPoints: [], departureLocation: 'Mountain Hut', estimatedDuration: '15 minutes', routeDescription: 'Start from Mountain Hut and follow the scenic path directly to Lago Grande di Viso. Enjoy the peaceful lakeside scenery before returning to Mountain Hut along the same path.', points: [] },
  { destination: 'Monviso summit', seedDescription: 'via the Chiaretto lake', seedPoints: ['Viso Mozzo'], departureLocation: 'Mountain Hut', estimatedDuration: '9 hours', routeDescription: 'Start from Mountain Hut and ascend towards Monviso, passing through Passo delle Sagnette and Bivacco Andreotti. Reach the summit of Monviso and return to Mountain Hut. This challenging mountaineering route requires appropriate experience and equipment.', points: ['Passo delle Sagnette', 'Bivacco Andreotti'] },
  { destination: 'Rifugio Quintino Sella', seedDescription: 'from Pian del Re, standard path', seedPoints: ['Lago Fiorenza', 'Lago Chiaretto'], departureLocation: 'Mountain Hut', estimatedDuration: '4 hours 30 minutes', routeDescription: 'Start from Mountain Hut and follow the alpine trail past Lago Fiorenza and Lago Chiaretto. Reach Rifugio Quintino Sella, enjoy a break surrounded by mountain scenery and return to Mountain Hut along the same route.', points: ['Lago Fiorenza', 'Lago Chiaretto'] },
];

export function withCatalogueMetadata(item) {
  const match = known.find(entry => entry.destination === item.destination &&
    entry.seedDescription === item.routeDescription &&
    JSON.stringify(entry.seedPoints) === JSON.stringify(item.passages.map(p => p.name)));
  return match ? { ...item, departureLocation: match.departureLocation,
    estimatedDuration: match.estimatedDuration, routeDescription: match.routeDescription,
    passages: match.points.map(name => ({ name })) } : item;
}
