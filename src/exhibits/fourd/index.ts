import { place } from '../place';
import { Untie } from './untie';
import { Clifford } from './clifford';
import { Hopf } from './hopf';
import { NetFold } from './netfold';
import { Slicer } from './slicer';
import { Lantern } from './lantern';
import { SixBodies } from './sixBodies';
import { ComplexGraph } from './complexGraph';

export default [
  place(Hopf, -25, 6, -16.2, 0), place(Clifford, -32.4, 6, -11.6, 90), place(Untie, -33.2, 6, -22.6, 0), place(Slicer, -34.6, 6, -17.6, 90), place(SixBodies, -26, 6, -23.1, 0),
  place(ComplexGraph, -16.9, 6, -11.2, -90), place(NetFold, -15.8, 6, -15.6, -90), place(Lantern, -18.4, 6, -22.8, 0),
];
