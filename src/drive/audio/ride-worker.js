import { ride } from './ride.js';
onmessage = ({ data: [kind, contact] }) => { const c = ride(kind, contact); postMessage(c, c.map((x) => x.buffer)); };
