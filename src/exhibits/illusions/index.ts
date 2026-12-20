import { place } from '../place';
import { PenroseTriangle } from './penroseTriangle';
import { PenroseStairs } from './penroseStairs';
import { ImpossibleCrate } from './impossibleCrate';
import { AmesRoom } from './amesRoom';
import { ForcedPerspective } from './forcedPerspective';
import { HollowMask } from './hollowMask';
import { Anamorphosis } from './anamorphosis';
import { InfiniteCorridor } from './infiniteCorridor';
import { SpinningSilhouette } from './spinningSilhouette';
import { MotionColour } from './motionColour';
import { AmbiguousObjects } from './ambiguousObjects';
import { ShadowSculpture } from './shadowSculpture';
import { StereogramLab } from './stereogramLab';

export default [
  place(PenroseTriangle, 25, 0, 15.4, 180),
  place(PenroseStairs, 30, 0, 15, 180),
  place(ImpossibleCrate, 20.4, 0, 15.9, 180),
  place(AmesRoom, 33.9, 0, 20, -90),
  place(ForcedPerspective, 22, 0, 21.85, 180),
  place(HollowMask, 15.3, 0, 18.2, 90),
  place(Anamorphosis, 27.6, 0, 20.6, 180),
  place(InfiniteCorridor, 17.2, 0, 8.75, 0),
  place(SpinningSilhouette, 20.7, 0, 9.9, 0),
  place(MotionColour, 31.9, 0, 8.55, 0),
  place(AmbiguousObjects, 34.9, 0, 14, -90),
  place(ShadowSculpture, 15.6, 0, 22.4, 135),
  place(StereogramLab, 14.5, 0, 14.4, 90),
];
