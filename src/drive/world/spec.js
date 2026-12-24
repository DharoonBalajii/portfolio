// What both pages know about the car: where its wheels sit and the paints it comes in.
// Wheels: [mesh, caliper, metres ahead of the middle, axle height, metres to the side]
export const WHEELS = [['wheelF', 'calF', 1.38, 0.345, 0.824], ['wheelR', 'calR', -1.32, 0.365, 0.838]];
export const PAINTS = {
  pearl: { name: 'Pearl', base: [0.80, 0.78, 0.74], tint: [0.95, 0.62, 0.55], tint2: [0.45, 0.78, 0.80], metal: 0.0 },
  coral: { name: 'Coral', base: [0.62, 0.085, 0.045], tint: [0.95, 0.30, 0.12], tint2: [0.45, 0.02, 0.06], metal: 0.35 },
  lagoon: { name: 'Lagoon', base: [0.015, 0.15, 0.17], tint: [0.05, 0.42, 0.42], tint2: [0.02, 0.08, 0.22], metal: 0.45 },
  night: { name: 'Night', base: [0.012, 0.014, 0.018], tint: [0.10, 0.12, 0.16], tint2: [0.05, 0.03, 0.09], metal: 0.5 },
};
