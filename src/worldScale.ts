// Preserve model coordinates, the OSM projection and saved route distances.
export const mapMetres=1.8;

// One cell of a deck or a building is a metre across. Heights have a unit of their
// own: a level of the homeship is 1.9 of them and stands for 2.5 m. People are 1.8 m tall.
// The hospital is compiled to cells, so a change here needs `npm run map`.
export const cellMetres:number=1;
export const verticalMetres=2.5/1.9;
// A length in metres as whole cells, and at least one.
export const cells=(metres:number)=>Math.max(1,Math.round(metres/cellMetres));
export const horizontalScale=mapMetres/cellMetres;
export const verticalScale=mapMetres/verticalMetres;

// The camper and the semi share a cab that is large enough to walk about in, so both are
// drawn larger than life: these are the metres to one of their cells, and to one of
// their units of height. On a road they take up the room of real ones.
export const camperSize={body:4.24,width:2*(2.03+.34+.27/2),length:9.2,height:.89+2.08};
export const roomy={cell:2.12/camperSize.body,tall:2.25/camperSize.height};

// US dry van and Interstate design references, not surveyed clearances.
export const foot=.3048;
export const interstateClearance=16*foot;
export const semiSize={
  height:13.5*foot/roomy.tall,
  width:8.5*foot/roomy.cell,
  trailerLength:53*foot/roomy.cell,
  front:-8,
  trailerFront:6
};
