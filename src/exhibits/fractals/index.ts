import { place, type Placement } from '../place';
import { Mandelbulb } from './mandelbulb';
import { Mandelbox } from './mandelbox';
import { MengerSponge } from './menger';
import { Mandelbrot } from './mandelbrot';
import { JuliaMirror } from './julia';
import { Sierpinski } from './sierpinski';
import { KochWindow } from './koch';
import { Herbarium } from './ifs';
import { Apollonian } from './apollonian';
import { FractalTree } from './fractalTree';

export default [
  place(Mandelbulb, 31.2, 6, 11.5, -90),
  place(Mandelbox, 33.2, 6, 4, -90),
  place(MengerSponge, 32, 6, 18.2, -90),
  place(Mandelbrot, 30.2, 6, -7.45, 0),
  place(JuliaMirror, 34.1, 6, -4.7, -48),
  place(Sierpinski, 19.4, 6, 0, 90),
  place(KochWindow, 17.9, 6, -7.43, 0),
  place(Herbarium, 21.0, 6, -7.43, 0),
  place(Apollonian, 19.6, 6, 6.2, 90),
  place(FractalTree, 20, 6, 17.6, 90),
] as Placement[];
