import { place, type Placement } from '../place';
import { RippleTank } from './rippleTank';
import { Ferrofluid } from './ferrofluid';
import { Chladni } from './chladni';
import { FlowTunnel } from './flowTunnel';
import { Convection } from './convection';
import { PendulumWave } from './pendulumWave';
import { StringLab } from './string';
import { Acoustic } from './acoustic';
import { Doppler } from './doppler';
import { Capillary } from './capillary';
import { MagneticField } from './magneticField';
import { ElectricField } from './electricField';
import { EmWave } from './emWave';
import { VortexRing } from './vortexRing';

export default [
  place(RippleTank, 19.2, 0, -12.7, 180),
  place(Ferrofluid, 25, 0, -18.9, 0),
  place(Chladni, 21.2, 0, -9.0, 180),
  place(FlowTunnel, 16.9, 0, -23.25, 0),
  place(Convection, 28.9, 0, -9.0, 180),
  place(PendulumWave, 29.7, 0, -16.5, -90),
  place(StringLab, 21.8, 0, -23.35, 0),
  place(Acoustic, 29.5, 0, -23.25, 0),
  place(Doppler, 17.0, 0, -8.9, 180),
  place(Capillary, 14.75, 0, -11.9, 90),
  place(MagneticField, 15.0, 0, -20.3, 90),
  place(ElectricField, 33.5, 0, -10.0, -135),
  place(EmWave, 19.7, 0, -19.75, 0),
  place(VortexRing, 35.05, 0, -20.0, -90),
] as Placement[];
