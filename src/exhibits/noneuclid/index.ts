import { place } from '../place';
import { RightCorners } from './rightCorners';
import { TwoDoors } from './twoDoors';
import { EndlessFall } from './endlessFall';
import { Drum } from './drum';
import { Wardrobe } from './wardrobe';
import { HyperbolicTable } from './tableau';
import { Porthole } from './porthole';
import { GeodesicTable } from './geodesicTable';
import { ThreeTriangles } from './threeTriangles';

export default [
  place(RightCorners, 15.5, 6, -18.4, 90), place(TwoDoors, 25, 6, -12.6, 180), place(EndlessFall, 31.4, 6, -17.2, -90),
  place(Wardrobe, 14.85, 6, -12.4, 90), place(HyperbolicTable, 32.2, 6, -22.0, -20), place(Porthole, 35.62, 6, -11.6, -90), 
  place(GeodesicTable, 18.6, 6, -22.3, 0), place(ThreeTriangles, 31.4, 6, -8.85, 180), place(Drum, 25, 6, -21.2, 0),
];
