import { place, type Placement } from '../place';
import { OpticalBench } from './bench';
import { Michelson } from './michelson';
import { Diffraction } from './diffraction';
import { WaveTable } from './wavetable';
import { Polarisation } from './polarisation';
import { Vanishing } from './vanishing';
import { CameraObscura } from './obscura';
import { Caustics } from './caustics';
import { LightFountain } from './fountain';

export default [
  place(OpticalBench, -25, 0, 16.2, 180),
  place(Michelson, -27.6, 0, 22.1, 180),
  place(Diffraction, -21.4, 0, 21.8, 200),
  place(WaveTable, -33.2, 0, 12.2, 90),
  place(Polarisation, -33.9, 0, 16.8, 90),
  place(Vanishing, -30.2, 0, 10.0, 0),
  place(CameraObscura, -33.5, 0, 21.3, 122),
  place(Caustics, -16.9, 0, 20.5, -135),
  place(LightFountain, -15.6, 0, 14.9, -90),
] as Placement[];
