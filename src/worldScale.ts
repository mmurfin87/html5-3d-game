// Preserve model coordinates, the OSM projection and saved route distances.
export const mapMetres=1.8;

// Body width and ground-to-vent height anchor the imported world. The fixed
// steps extend past the body and only affect horizontal collision clearance.
export const camperSize={body:4.24,width:2*(2.03+.34+.27/2),length:9.2,height:.89+2.08};
export const cellMetres=2.12/camperSize.body;
export const verticalMetres=2.25/camperSize.height;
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
  trailerFront:5
};
