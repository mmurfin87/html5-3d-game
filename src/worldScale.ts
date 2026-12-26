// Preserve model coordinates, the OSM projection and saved route distances.
export const mapMetres=1.8;

// Body width and ground-to-vent height anchor the imported world. The fixed
// steps extend past the body and only affect horizontal collision clearance.
export const camperSize={body:4.24,width:2*(2.03+.34+.27/2),length:9.2,height:.89+2.08};
//
// The scale trial. Change this one number and rebuild the map with
// `node scripts/build-i4.mjs`: 1 or .75 for the two variants with people 1.8 m tall,
// or .5 for the world as it was before the trial.
export const cellMetres:number=1;
export const trial=cellMetres!==.5;
// In the trial a level of the homeship, 1.9 units, is 2.5 m.
export const verticalMetres=trial ? 2.5/1.9 : 2.25/camperSize.height;
// A length in metres as whole cells, and at least one.
export const cells=(metres:number)=>Math.max(1,Math.round(metres/cellMetres));
export const horizontalScale=mapMetres/cellMetres;
export const verticalScale=mapMetres/verticalMetres;

// US dry van and Interstate design references, not surveyed clearances.
export const foot=.3048;
export const interstateClearance=16*foot;
export const semiSize={
  height:13.5*foot/verticalMetres,
  width:8.5*foot/cellMetres,
  trailerLength:53*foot/cellMetres,
  front:-8,
  trailerFront:6
};
