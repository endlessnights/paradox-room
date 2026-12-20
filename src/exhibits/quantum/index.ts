import { place, type Placement } from '../place';
import { DoubleSlit } from './doubleSlit';
import { OnePhoton } from './onePhoton';
import { Eraser } from './eraser';
import { Tunnelling } from './tunnelling';
import { Bloch } from './bloch';
import { Entanglement } from './entanglement';
import { SternGerlach } from './sternGerlach';
import { Well } from './well';
import { Oscillator } from './oscillator';
import { Orbitals } from './orbitals';
import { Cat } from './cat';

export default [
  place(DoubleSlit, -25, 0, -20.9, 0),
  place(OnePhoton, -29.9, 0, -22.7, 0),
  place(Eraser, -34.0, 0, -21.6, 45),
  place(Tunnelling, -16.6, 0, -22.6, 0),
  place(Bloch, -20.6, 0, -22.4, 0),
  place(Entanglement, -34.8, 0, -15.4, 90),
  place(SternGerlach, -33.0, 0, -8.95, 180),
  place(Well, -28.6, 0, -8.75, 180),
  place(Oscillator, -30.2, 0, -15.6, 90),
  place(Orbitals, -20.2, 0, -9.3, 180),
  place(Cat, -15.6, 0, -9.9, -135),
] as Placement[];
