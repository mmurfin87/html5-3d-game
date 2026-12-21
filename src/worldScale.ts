// Routes and saves retain their original projection. Cells are wider in
// the vehicle models relative to their height, so calibrate the axes separately.
export const mapMetres=1.8;
export const cellMetres=.5;
export const verticalMetres=.9;
export const horizontalScale=mapMetres/cellMetres;
export const verticalScale=mapMetres/verticalMetres;

// Include the camper's fixed steps on both sides and the roof vent.
export const camperSize={body:4.24,width:2*(2.03+.34+.27/2),length:9.2,height:.89+2.08};
