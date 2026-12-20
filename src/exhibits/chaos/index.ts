import { place } from '../place';
import { AutomatonLoom } from './automatonLoom';
import { Bifurcation } from './bifurcation';
import { Butterfly } from './butterfly';
import { CoupledPendulums } from './coupledPendulums';
import { DoublePendulum } from './doublePendulum';
import { GameOfLife } from './gameOfLife';
import { Lorenz } from './lorenz';
import { MagneticPendulum } from './magneticPendulum';
import { NewtonCradle } from './newtonCradle';
import { ReactionVase } from './reactionVase';
import { Rossler } from './rossler';
import { Shoal } from './shoal';
import { ThreeBody } from './threeBody';
import { TriplePendulum } from './triplePendulum';

export default [
  place(DoublePendulum, 21.8, 0, -2.9, 0),
  place(TriplePendulum, 21.25, 0, -7.22, 0),
  place(NewtonCradle, 18, 0, 2.7, 180),
  place(CoupledPendulums, 29.6, 0, -6.55, 0),
  place(MagneticPendulum, 17.9, 0, -2.7, 0),
  place(GameOfLife, 28.8, 0, 2.8, 180),
  place(AutomatonLoom, 29.6, 0, 7.25, 180),
  place(Lorenz, 33.6, 0, 0, -90),
  place(ReactionVase, 21.8, 0, 2.7, 180),
  place(Rossler, 33.9, 0, 5.4, -135),
  place(ThreeBody, 28.7, 0, -2.6, 0),
  place(Shoal, 33.6, 0, -5.1, -45),
  place(Bifurcation, 17.75, 0, -7.55, 0),
  place(Butterfly, 18.6, 0, 7.2, 180),
];
