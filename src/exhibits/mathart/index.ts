import { place } from '../place';
import { Solids } from './solids';
import { Voronoi } from './voronoi';
import { Penrose } from './penrose';
import { Spirograph } from './spirograph';
import { Harmonograph } from './harmonograph';
import { Epicycles } from './epicycles';
import { Harmonics } from './harmonics';
import { MinimalSurfaces } from './minimalSurfaces';
import { Gyroid } from './gyroid';
import { Quasicrystal } from './quasicrystal';
import { GabrielHorn } from './gabrielHorn';
import { HilbertHotel } from './hilbertHotel';
import { GaltonBoard } from './galtonBoard';
import { Brachistochrone } from './brachistochrone';

export default [
  place(Solids, -31.8, 6, -7.25, 0),
  place(Voronoi, -28.6, 6, 15.5, 90),
  place(Penrose, -34.9, 6, 0, 90),
  place(Spirograph, -28.6, 6, 20, 90),
  place(Harmonograph, -20, 6, -1, -90),
  place(Epicycles, -34.9, 6, 8, 90),
  place(Harmonics, -28.8, 6, -1.4, 90),
  place(Gyroid, -28.8, 6, 3.8, 90),
  place(MinimalSurfaces, -28.8, 6, 8.2, 90),
  place(Quasicrystal, -34.9, 6, 14.8, 90),
  place(GabrielHorn, -19.6, 6, 5.4, -90),
  place(HilbertHotel, -18.6, 6, -7.25, 0),
  place(GaltonBoard, -19.4, 6, 20.2, -90),
  place(Brachistochrone, -19.6, 6, 15.4, -90),
];
