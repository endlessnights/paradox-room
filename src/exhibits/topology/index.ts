import { place } from '../place';
import { Moebius } from './moebius';
import { Eversion } from './eversion';
import { Klein } from './klein';
import { Knots, Links } from './ropes';
import { Boy, Projective } from './projective';
import { Torus } from './torus';
import { Mug } from './mug';
import { HairyBall } from './hairy';
import { HornedSphere } from './horned';
import { Gluing } from './gluing';

export default [
  place(Eversion, -25, 0, 0, 90), place(Moebius, -18.4, 0, 2.5, 90), place(Klein, -18.4, 0, -2.5, 90),
  place(Knots, -31, 0, -6.6, 0), place(Links, -34.6, 0, -3.1, 90), place(Boy, -32.4, 0, 0.5, 90), place(Projective, -31, 0, 6.6, 180),
  place(Torus, -20.4, 0, -6.5, 0), place(Mug, -16, 0, -7.2, 0), place(HairyBall, -16.4, 0, 7, 180), place(HornedSphere, -34.4, 0, 4.2, 90), place(Gluing, -20.6, 0, 6.8, 180),
];
