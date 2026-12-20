import { place } from '../place';
import { Planetarium } from './planetarium';
import { BlackHole } from './blackHole';
import { PhotonSphere } from './photonSphere';
import { EinsteinRing } from './einsteinRing';
import { Spacetime } from './spacetime';
import { TimeDilation } from './timeDilation';
import { Orrery } from './orrery';
import { PlanetSystem } from './planetSystem';
import { StarDrive } from './starDrive';
import { Twins } from './twins';

export default [
  place(BlackHole, 0, 0, -20.9, 0),
  place(EinsteinRing, 11.3, 0, -22.4, 0),
  place(PhotonSphere, 7, 0, -11.9, 180),
  place(Spacetime, 11.3, 0, -11.1, 180),
  place(TimeDilation, -7, 0, -11.0, 180),
  place(Orrery, 6.3, 0, -20.6, 0),
  place(PlanetSystem, -6.2, 0, -20.7, 0),
  place(StarDrive, -11.35, 0, -22.1, 0),
  place(Twins, -11.7, 0, -11.1, 180),
  place(Planetarium, 0, 0, -17, 0),
];
