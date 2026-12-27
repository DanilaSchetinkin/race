import { CARS } from './cars.js';

// Release roster only. The original CARS records/physics data remain intact
// for legacy sessions; no retired car can be selected in the local garage.
export const ACTIVE_CAR_IDS=Object.freeze(['aoyama','rx7','kaze','s15']);
export const ACTIVE_CARS=Object.freeze(ACTIVE_CAR_IDS.map(id=>CARS.find(car=>car.id===id)));
export function isActiveCar(id) { return ACTIVE_CAR_IDS.includes(id); }
