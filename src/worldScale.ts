// Preserve model coordinates, the OSM projection and saved route distances.
export const mapMetres=1.8;

// Body width and ground-to-vent height anchor the imported world. The fixed
// steps extend past the body and only affect horizontal collision clearance.
export const camperSize={body:4.24,width:2*(2.03+.34+.27/2),length:9.2,height:.89+2.08};
export const cellMetres=2.12/camperSize.body;
export const verticalMetres=2.25/camperSize.height;
export const horizontalScale=mapMetres/cellMetres;
export const verticalScale=mapMetres/verticalMetres;
