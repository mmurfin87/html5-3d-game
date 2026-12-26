// The hospital at 700 West Oak Street, Kissimmee, drawn by hand. `blueprint.mjs` turns
// this into the cells, walls and stairs that the game is sent with the map.
//
// Everything is in metres, x east and y north, from the south-west extremes of the
// outline that the map has for the building. A room is name, x0, y0, x1, y1,
// department and, if it is not an ordinary room, kind. A desk or an atrium has no
// walls of its own. Whatever stands in the open part of one is listed before it, so
// that it is fitted out first. A stair room has a flight down its middle. A lift is a solid
// shaft, and a block is anything else solid, such as plant on a roof. A void has no
// floor, and is open to the storey below.
export const id = "191638568";
// Its south-west extremes.
export const at = [-81.4101601, 28.2989598];
// These were measured at a little under 98,014 m to a degree east and 110,574 north.
export const survey = [98014, 110574];
export const size = [151, 121];
export const pitch = 3; // From one storey to the next.
export const label = "Hospital";

const outline = [[27.4,119.3],[55.5,119.2],[55.6,113],[56.2,106.6],[60.4,101.9],[71.2,98.8],[112.2,99.3],[119.5,100.8],[124.5,104],[126.9,108.8],[126.9,119.5],[150.2,119.5],[150.3,57.1],[150.3,49.2],[118.8,49.1],[118.8,18.3],[125.6,18.3],[125.6,.1],[95.5,0],[95.5,13.9],[.2,13.7],[0,95.1],[27.5,95.1]];
// Four storeys: a spine running east and west with two wings to the north.
const northBlock = [[34,70],[146,70],[146,87],[116.5,87],[116.5,119.7],[100.2,119.7],[100.2,87],[79.5,87],[79.5,119.7],[63.2,119.7],[63.2,87],[34,87]];
const tower = [[0,13.8],[51,13.8],[51,38],[0,38]];

function row(prefix, first, x0, y0, x1, y1, n, dept) {
  const out = [], across = x1 - x0 > y1 - y0, wide = (x1 - x0) / n, tall = (y1 - y0) / n;
  for (let k = 0; k < n; k++)
    out.push(across ? [prefix + " " + (first + k), x0 + k * wide, y0, x0 + (k + 1) * wide, y1, dept, "bed"]
                    : [prefix + " " + (first + k), x0, y0 + k * tall, x1, y0 + (k + 1) * tall, dept, "bed"]);
  return out;
}

const ground = [
  // Emergency department, under and north of the west tower.
  ...row("Exam", 1, 0, 18.6, 4.8, 54.6, 10, "ed"),
  ...row("Exam", 11, 4.8, 13.8, 33.6, 18.6, 8, "ed"),
  ["Store", 0, 13.8, 4.8, 18.6, "ed"],
  ["Security", 33.6, 13.8, 37, 18.6, "ed"],
  ["Ambulance entry", 37, 13.8, 45, 19, "ed"],
  ["Decontamination", 45, 13.8, 55, 19, "ed"],
  ["Resus 1", 38.5, 21.5, 44, 27.5, "ed"],
  ["Resus 2", 44, 21.5, 49.5, 27.5, "ed"],
  ["Resus 3", 49.5, 21.5, 55, 27.5, "ed"],
  ["Trauma store", 38.5, 27.5, 49.5, 29.5, "ed"],
  ["Medicines", 49.5, 27.5, 55, 29.5, "ed"],
  ["X-ray", 38.5, 29.5, 44, 36, "ed"],
  ["Control", 44, 29.5, 46.5, 36, "ed"],
  ["CT", 46.5, 29.5, 52.5, 36, "ed"],
  ["Control", 52.5, 29.5, 55, 36, "ed"],
  ["Staff room", 38.5, 38.5, 44, 46, "ed"],
  ["Changing room", 44, 38.5, 49.7, 42.2, "ed"],
  ["Changing room", 44, 42.2, 49.7, 46, "ed"],
  ["Department office", 49.7, 38.5, 55, 42.2, "ed"],
  ["Toilet", 49.7, 42.2, 52.3, 46, "ed"],
  ["Toilet", 52.3, 42.2, 55, 46, "ed"],
  // Each isolation room is reached through a lobby of its own, off the north corridor.
  ["Dressings room", 38.5, 53, 42.2, 57.3, "ed"],
  ["Interview room", 38.5, 48.5, 42.2, 53, "ed"],
  ["Isolation lobby 1", 42.2, 55.2, 46.75, 57.3, "ed"],
  ["Isolation lobby 2", 46.75, 55.2, 51.3, 57.3, "ed"],
  ["Isolation 1", 42.2, 51.2, 46.75, 55.2, "ed"],
  ["Isolation 2", 46.75, 51.2, 51.3, 55.2, "ed"],
  ["Soiled", 42.2, 48.5, 46.75, 51.2, "ed"],
  ["Clean supply", 46.75, 48.5, 51.3, 51.2, "ed"],
  ["Procedure 4", 51.3, 53, 55, 57.3, "ed"],
  ["Relatives' room", 51.3, 48.5, 55, 53, "ed"],
  ["Stair TW", 7.3, 23.8, 13.3, 28, "ed", "stair"],
  ["Clean supply", 13.3, 21.5, 18, 28, "ed"],
  ["Lifts T", 18, 23.8, 25, 28, "ed", "lift"],
  ["Soiled", 25, 21.5, 30, 28, "ed"],
  ["Stair TE", 30, 23.8, 36, 28, "ed", "stair"],
  ["Medicines", 7.3, 28, 14, 33.5, "ed"],
  ["Work room", 14, 28, 19, 33.5, "ed"],
  ["Doctors' office", 19, 28, 23.5, 33.5, "ed"],
  ["Linen store", 23.5, 28, 28, 33.5, "ed"],
  ["Equipment", 28, 28, 36, 33.5, "ed"],
  // The middle of the department: a desk at each end, with what the staff need between them.
  ["Nurse station", 8, 40.8, 14.5, 45.8, "ed", "desk"],
  ["Medicines", 14.5, 40.8, 22, 45.8, "ed"],
  ["Doctors' work room", 22, 40.8, 29.5, 45.8, "ed"],
  ["Nurse station", 29.5, 40.8, 36, 45.8, "ed", "desk"],
  ["Clean supply", 8, 37, 12, 40.8, "ed"],
  ["Kitchenette", 12, 37, 15.5, 40.8, "ed"],
  ["Rapid laboratory", 15.5, 37, 20, 40.8, "ed"],
  ["Toilet", 20, 37, 22.2, 40.8, "ed"],
  ["Toilet", 22.2, 37, 24.4, 40.8, "ed"],
  ["Interview room", 24.4, 37, 28.2, 40.8, "ed"],
  ["Doctors' office", 28.2, 37, 32, 40.8, "ed"],
  ["Equipment", 32, 37, 36, 40.8, "ed"],
  ["Procedure 1", 8, 45.8, 12.2, 49.5, "ed"],
  ["Procedure 2", 12.2, 45.8, 16.4, 49.5, "ed"],
  ["Plaster room", 16.4, 45.8, 20.6, 49.5, "ed"],
  ["Procedure 3", 20.6, 45.8, 24.4, 49.5, "ed"],
  ["Soiled", 24.4, 45.8, 27.4, 49.5, "ed"],
  ["Charge nurse's office", 27.4, 45.8, 31.5, 49.5, "ed"],
  ["Relatives' room", 31.5, 45.8, 36, 49.5, "ed"],
  ...row("Exam", 19, 4.8, 52.5, 33.6, 57.3, 8, "ed"),
  ["Registration", 0, 65.5, 4, 70, "ed"],
  ["Police office", 0, 61, 4, 65.5, "ed"],
  ["Emergency waiting", 4, 61, 12, 70, "ed"],
  ["Toilet", 12, 65.5, 14.6, 70, "ed"],
  ["Toilet", 12, 61, 14.6, 65.5, "ed"],
  ["Triage 3", 14.6, 65.5, 18.4, 70, "ed"],
  ["Triage 4", 18.4, 65.5, 22, 70, "ed"],
  ["Triage 1", 22, 65.5, 25.5, 70, "ed"],
  ["Triage 2", 25.5, 65.5, 29, 70, "ed"],
  ["Relatives' room", 14.6, 61, 18.4, 65.5, "ed"],
  ["Interview room", 18.4, 61, 22, 65.5, "ed"],
  ["Equipment", 22, 61, 25.5, 65.5, "ed"],
  ["Eye room", 25.5, 61, 29, 65.5, "ed"],
  ...row("Fast track", 1, 29, 65.2, 47, 70, 5, "ed"),
  ["Fast-track waiting", 32, 60, 38, 62.7, "ed"],
  ["Dressings room", 38, 60, 41.5, 62.7, "ed"],
  ["Plaster room", 41.5, 60, 45, 62.7, "ed"],
  ["Fast-track desk", 47, 65.2, 51.5, 70, "ed", "desk"],
  ["Fast-track office", 51.5, 65.8, 55, 70, "ed"],
  ["Medicines", 51.5, 62, 55, 65.8, "ed"],
  // Children's emergency.
  ...row("Child", 1, 0, 76.5, 4.8, 94.5, 5, "peds"),
  ...row("Child", 6, 4.8, 90.3, 23, 95.1, 5, "peds"),
  ["Toilet", 8.5, 74, 11.2, 78, "peds"],
  ["Toilet", 11.2, 74, 14, 78, "peds"],
  ["Children's waiting", 14, 74, 21.4, 79, "peds"],
  ["Play room", 21.4, 74, 27.4, 79, "peds"],
  ["Nurse station", 8.5, 80.5, 14, 86.5, "peds", "desk"],
  ["Medicines", 14, 80.5, 19, 83.5, "peds"],
  ["Children's office", 14, 83.5, 19, 86.5, "peds"],
  ["Triage", 21.4, 80.5, 27.4, 87, "peds"],
  // Behavioural intake, locked.
  ...row("Secure", 1, 27.4, 114.5, 55.5, 119.3, 6, "bh"),
  ["Sally port", 27.4, 86, 33, 95.1, "bh"],
  ["Seclusion 1", 27.4, 97.5, 32.5, 104, "bh"],
  ["Seclusion 2", 27.4, 106, 32.5, 112, "bh"],
  ["Interview room", 36, 100, 40, 103.8, "bh"],
  ["Interview room", 40, 100, 44, 103.8, "bh"],
  ["Day room", 36, 103.8, 44, 110, "bh"],
  ["Quiet room", 44, 100, 50, 104.5, "bh"],
  ["Group room", 44, 104.5, 50, 110, "bh"],
  ["Medicines", 50, 100, 55.5, 104.5, "bh"],
  ["Staff base", 50, 104.5, 55.5, 110, "bh"],
  // Public rooms around the lobby.
  ["Medical records", 27.4, 74, 35, 80.5, "public"],
  ["Records office", 35, 74, 40, 80.5, "public"],
  ["Chapel", 40, 74, 48.5, 80.5, "public"],
  ["Chaplain's office", 48.5, 74, 52, 80.5, "public"],
  ["Prayer room", 52, 74, 58, 80.5, "public"],
  ["Discharge lounge", 58, 74, 63.2, 80.5, "public"],
  ["Stair NW", 63.2, 74, 69.2, 78.2, "public", "stair"],
  ["Lifts NW", 69.2, 74, 76, 78.2, "public", "lift"],
  ["Pre-admission waiting", 36, 83, 44, 88, "public"],
  ["Pre-admission office", 44, 83, 49.6, 88, "public"],
  ["Toilet", 49.6, 83, 52.3, 88, "public"],
  ["Toilet", 52.3, 83, 55, 88, "public"],
  ["Equipment", 57.5, 83, 61, 88, "public"],
  ...row("Test", 1, 40, 90.3, 61.6, 95.1, 6, "public"),
  // Admitting: a desk and somewhere to wait beside the lobby, and offices behind them.
  ["Admitting", 73, 84, 79.4, 92, "public"],
  ["Admitting waiting", 73, 92, 79.4, 99.6, "public"],
  ["Interview room", 66.9, 84, 70.5, 87.9, "public"],
  ["Interview room", 66.9, 87.9, 70.5, 91.8, "public"],
  ["Insurance office", 66.9, 91.8, 70.5, 95.7, "public"],
  ["Billing office", 66.9, 95.7, 70.5, 99.6, "public"],
  ["Social work office", 63.2, 84, 66.9, 87.9, "public"],
  ["Interpreters' office", 63.2, 87.9, 66.9, 91.8, "public"],
  ["Store", 63.2, 91.8, 66.9, 95.7, "public"],
  ["Toilet", 63.2, 95.7, 66.9, 99.6, "public"],
  // The lobby. Its north part is open to the storey above, with the way from the doors
  // to the desk left clear between two places to sit.
  ["Lobby seating", 80, 89.5, 86, 98, "public", "desk"],
  ["Café seating", 94, 89.5, 99.8, 98, "public", "desk"],
  ["Desk", 86.8, 82, 92.8, 85, "public", "desk"],
  ["Lobby", 79.4, 74, 100.2, 99.3, "public", "atrium"],
  ["Security office", 79.4, 74, 83.9, 78, "public"],
  ["Cashier's office", 79.4, 83, 83.4, 87, "public"],
  ["Reception office", 86.8, 77.6, 92.8, 81.6, "public"],
  ["Toilet", 95.7, 74, 100.2, 76, "public"],
  ["Toilet", 95.7, 76, 100.2, 78, "public"],
  ["Column", 84.8, 79.6, 85.8, 80.6, "public", "block"],
  ["Column", 93.8, 79.6, 94.8, 80.6, "public", "block"],
  ["Column", 84.8, 85.8, 85.8, 86.8, "public", "block"],
  ["Column", 93.8, 85.8, 94.8, 86.8, "public", "block"],
  ["Lifts NE", 103.7, 74, 110.5, 78.2, "public", "lift"],
  ["Stair NE", 110.5, 74, 116.5, 78.2, "public", "stair"],
  ["Gift shop", 100.2, 80.5, 106.4, 87, "public"],
  ["Shop store", 106.4, 80.5, 109.8, 83.7, "public"],
  ["Toilet", 109.8, 80.5, 113.2, 83.7, "public"],
  ["Toilet", 113.2, 80.5, 116.5, 83.7, "public"],
  ["Volunteers' office", 106.4, 83.7, 109.8, 87, "public"],
  ["Consulting room", 109.8, 83.7, 113.2, 87, "public"],
  ["Consulting room", 113.2, 83.7, 116.5, 87, "public"],
  ["Café", 100.2, 89.5, 108.2, 99.6, "public"],
  ["Café kitchen", 108.2, 89.5, 112.5, 95, "public"],
  ["Café store", 108.2, 95, 112.5, 99.6, "public"],
  ["Newsagent", 112.5, 89.5, 116.5, 95, "public"],
  ["Shop store", 112.5, 95, 116.5, 99.6, "public"],
  // Laboratory and pharmacy.
  ["Blood draw waiting", 119, 74, 125, 80.5, "lab"],
  ["Toilet", 125, 74, 129, 76.5, "lab"],
  ["Records office", 125, 76.5, 129, 80.5, "lab"],
  ...row("Blood draw", 1, 119, 80.5, 129, 84, 4, "lab"),
  ["Blood bank", 119, 86, 124.5, 92, "lab"],
  ["Cross-matching", 124.5, 86, 129, 92, "lab"],
  ["Donor room", 119, 92, 124.5, 97, "lab"],
  ["Blood cold store", 124.5, 92, 129, 97, "lab"],
  // The laboratory, either side of a corridor of its own.
  ["Specimen reception", 129, 74, 134.3, 79, "lab"],
  ["Haematology", 134.3, 74, 142.3, 79, "lab"],
  ["Microbiology", 142.3, 74, 150.3, 79, "lab"],
  ["Laboratory", 129, 79, 137, 84, "lab"],
  ["Laboratory store", 137, 79, 141, 84, "lab"],
  ["Chemistry", 141, 79, 150.3, 84, "lab"],
  ["Histology", 129, 86, 136, 92, "lab"],
  ["Virology", 136, 86, 143, 92, "lab"],
  ["Wash-up", 143, 86, 150.3, 92, "lab"],
  ["Pathologists' office", 129, 92, 134, 97, "lab"],
  ["Cold room", 134, 92, 138.5, 99, "lab"],
  ["Staff room", 138.5, 92, 144.5, 99, "lab"],
  ["Autoclaves", 144.5, 92, 150.3, 99, "lab"],
  // The pharmacy. The only way in is by the locked door of the dispensary, whose name
  // is the one in `locks`. The rest is off a passage behind it.
  ["Pharmacy", 126.9, 99, 134, 109, "pharmacy"],
  ["Passage", 126.9, 109, 150.3, 111, "pharmacy"],
  ["Controlled drugs", 134, 99, 138.5, 104, "pharmacy"],
  ["Cold store", 134, 104, 138.5, 109, "pharmacy"],
  ["Medicine store", 138.5, 104, 144.5, 109, "pharmacy"],
  ["Fluids store", 138.5, 99, 144.5, 104, "pharmacy"],
  ["Pharmacists' office", 144.5, 104, 150.3, 109, "pharmacy"],
  ["Records office", 144.5, 99, 150.3, 104, "pharmacy"],
  ["Gowning", 126.9, 111, 133, 113.2, "pharmacy"],
  ["Aseptic preparation", 126.9, 113.2, 133, 119.5, "pharmacy"],
  ["Returns", 133, 111, 138.5, 115.2, "pharmacy"],
  ["Packing store", 133, 115.2, 138.5, 119.5, "pharmacy"],
  ["Gowning", 138.5, 111, 144.5, 113.2, "pharmacy"],
  ["Cytotoxic preparation", 138.5, 113.2, 144.5, 119.5, "pharmacy"],
  ["Staff room", 144.5, 111, 150.3, 116, "pharmacy"],
  ["Toilet", 144.5, 116, 150.3, 119.5, "pharmacy"],
  // Imaging.
  ["Imaging reception", 58, 37, 62, 44, "imaging"],
  ["Imaging waiting", 62, 37, 67, 44, "imaging"],
  ["X-ray 1", 67, 37, 72, 44, "imaging"],
  ["Control", 72, 37, 74.5, 44, "imaging"],
  ["X-ray 2", 74.5, 37, 79.5, 44, "imaging"],
  ["Changing room", 79.5, 37, 82, 44, "imaging"],
  ["Ultrasound", 82, 37, 86.2, 44, "imaging"],
  ["Mammography", 86.2, 37, 91, 44, "imaging"],
  ["Imaging office", 91, 37, 95.5, 44, "imaging"],
  ["CT 1", 58, 27.7, 64.5, 34.5, "imaging"],
  ["CT 2", 64.5, 27.7, 71, 34.5, "imaging"],
  ["Control", 58, 25, 64.5, 27.7, "imaging"],
  ["Scan preparation", 64.5, 25, 71, 27.7, "imaging"],
  ["Fluoroscopy", 71, 27.7, 77.5, 34.5, "imaging"],
  ["Control", 71, 25, 74.7, 27.7, "imaging"],
  ["Toilet", 74.7, 25, 77.5, 27.7, "imaging"],
  ["Angiography", 77.5, 27.7, 84, 34.5, "imaging"],
  ["Control", 77.5, 25, 80.8, 27.7, "imaging"],
  ["Scrub", 80.8, 25, 84, 27.7, "imaging"],
  ["Reading room", 84, 29.8, 89.7, 34.5, "imaging"],
  ["Reading room", 89.7, 29.8, 95.5, 34.5, "imaging"],
  ["Radiologists' office", 84, 25, 89.7, 29.8, "imaging"],
  ["Film store", 89.7, 25, 95.5, 29.8, "imaging"],
  ["MRI", 58, 13.8, 65, 20, "imaging"],
  ["Control", 58, 20, 65, 22.5, "imaging"],
  ["Scan preparation", 65, 18.2, 70, 22.5, "imaging"],
  ["Changing room", 65, 13.8, 70, 18.2, "imaging"],
  ["Radiographers' office", 70, 18.2, 76, 22.5, "imaging"],
  ["MRI plant", 70, 13.8, 76, 18.2, "imaging"],
  ["Nuclear medicine", 76, 16.2, 82.5, 22.5, "imaging"],
  ["Isotope store", 76, 13.8, 82.5, 16.2, "imaging"],
  ["Injection room", 82.5, 18.2, 86, 22.5, "imaging"],
  ["Hot laboratory", 82.5, 13.8, 86, 18.2, "imaging"],
  ["Store", 86, 18.2, 91, 22.5, "imaging"],
  ["Linen store", 91, 18.2, 95.5, 22.5, "imaging"],
  ["Equipment", 86, 13.8, 91, 18.2, "imaging"],
  ["Contrast store", 91, 13.8, 95.5, 18.2, "imaging"],
  // Surgery. The theatres are in pairs, with a preparation room between the two, and
  // scrub and anaesthetic rooms along the corridor behind them.
  ["Theatre 1", 58, 46.5, 64.8, 52.6, "surgery"],
  ["Theatre 2", 68.2, 46.5, 75, 52.6, "surgery"],
  ["Theatre 3", 75, 46.5, 81.8, 52.6, "surgery"],
  ["Theatre 4", 85.2, 46.5, 92, 52.6, "surgery"],
  ["Preparation", 64.8, 46.5, 68.2, 55, "surgery"],
  ["Preparation", 81.8, 46.5, 85.2, 55, "surgery"],
  ["Anaesthetic room 1", 58, 52.6, 61.8, 55, "surgery"],
  ["Scrub", 61.8, 52.6, 64.8, 55, "surgery"],
  ["Scrub", 68.2, 52.6, 71.2, 55, "surgery"],
  ["Anaesthetic room 2", 71.2, 52.6, 75, 55, "surgery"],
  ["Anaesthetic room 3", 75, 52.6, 78.8, 55, "surgery"],
  ["Scrub", 78.8, 52.6, 81.8, 55, "surgery"],
  ["Scrub", 85.2, 52.6, 88.2, 55, "surgery"],
  ["Anaesthetic room 4", 88.2, 52.6, 92, 55, "surgery"],
  ["Instrument wash", 92, 46.5, 97.3, 52.2, "surgery"],
  ["Sterile processing", 97.3, 46.5, 102.7, 52.2, "surgery"],
  ["Autoclaves", 102.7, 46.5, 108, 52.2, "surgery"],
  ["Sterile store", 92, 52.2, 97.3, 58, "surgery"],
  ["Implant store", 97.3, 52.2, 102.7, 58, "surgery"],
  ["Equipment", 102.7, 52.2, 108, 58, "surgery"],
  ["Cath lab", 108, 46.5, 115, 53, "surgery"],
  ["Control", 115, 46.5, 118.8, 53, "surgery"],
  ["Recovery 7", 108, 53, 111.5, 58, "surgery"],
  ["Catheter store", 111.5, 53, 115, 58, "surgery"],
  ["Cardiologists' office", 115, 53, 118.8, 58, "surgery"],
  ["Endoscopy 1", 108, 64, 113.4, 70, "surgery"],
  ["Endoscopy 2", 113.4, 64, 118.8, 70, "surgery"],
  ["Recovery 8", 108, 60.5, 113.4, 64, "surgery"],
  ["Toilet", 108, 58, 113.4, 60.5, "surgery"],
  ["Scope wash", 113.4, 58, 118.8, 64, "surgery"],
  // Bays either side of an aisle, for before an operation and after it.
  ...row("Pre-op", 1, 58, 58, 84, 61.5, 8, "surgery"),
  ...row("Recovery", 1, 58, 64, 67.75, 67.5, 3, "surgery"),
  ["Nurse station", 67.75, 64, 74.25, 67.5, "surgery", "desk"],
  ...row("Recovery", 4, 74.25, 64, 84, 67.5, 3, "surgery"),
  ["Clean supply", 58, 67.5, 63, 70, "surgery"],
  ["Soiled", 63, 67.5, 67.75, 70, "surgery"],
  ["Medicines", 67.75, 67.5, 71, 70, "surgery"],
  ["Ward office", 71, 67.5, 74.25, 70, "surgery"],
  ["Changing room", 74.25, 67.5, 79, 70, "surgery"],
  ["Toilet", 79, 67.5, 81.5, 70, "surgery"],
  ["Toilet", 81.5, 67.5, 84, 70, "surgery"],
  ["Family waiting", 84, 64, 91.6, 70, "surgery"],
  ["Toilet", 91.6, 64, 94.3, 70, "surgery"],
  ["Toilet", 94.3, 64, 97, 70, "surgery"],
  ["Interview room", 86.5, 60.5, 90, 64, "surgery"],
  ["Relatives' room", 90, 60.5, 93.5, 64, "surgery"],
  ["Surgeons' office", 93.5, 60.5, 97, 64, "surgery"],
  ["Staff lockers", 97, 60.5, 102.5, 65.2, "surgery"],
  ["Staff lockers", 102.5, 60.5, 108, 65.2, "surgery"],
  ["Staff room", 97, 65.2, 103, 70, "surgery"],
  ["Showers", 103, 65.2, 108, 70, "surgery"],
  // Kitchen, stores and the works.
  ["Dining room", 121.8, 63, 132, 70, "service"],
  ["Servery", 121.8, 60, 132, 63, "service"],
  ["Staff dining", 132, 65, 137, 70, "service"],
  ["Chair store", 132, 60, 137, 65, "service"],
  // A service passage runs down between these to the kitchen and the dock.
  ["Seminar room", 139.5, 65, 145, 70, "service"],
  ["Seminar room", 145, 65, 150.3, 70, "service"],
  ["Post room", 139.5, 60, 145, 65, "service"],
  ["Stationery store", 145, 60, 150.3, 65, "service"],
  ["Kitchen", 121.8, 52.6, 130, 60, "service"],
  ["Wash-up", 121.8, 49.1, 126, 52.6, "service"],
  ["Chef's office", 126, 49.1, 130, 52.6, "service"],
  ["Food preparation", 130, 49.1, 138, 55, "service"],
  ["Cold store", 130, 55, 134, 60, "service"],
  ["Dry store", 134, 55, 138, 60, "service"],
  ["Receiving and dock", 138, 49.1, 147, 55.5, "service"],
  ["Dock office", 147, 49.1, 150.3, 55.5, "service"],
  ["Goods store", 138, 55.5, 144.5, 60, "service"],
  ["Waste store", 144.5, 55.5, 150.3, 60, "service"],
  ["Housekeeping", 106, 39.7, 111, 44, "service"],
  ["Linen store", 111, 39.7, 116, 44, "service"],
  ["Cleaning store", 106, 35.5, 111, 39.7, "service"],
  ["Laundry", 111, 35.5, 116, 39.7, "service"],
  ["Biomedical workshop", 95.5, 27, 102, 35.5, "service"],
  ["Parts store", 102, 31.2, 106, 35.5, "service"],
  ["Biomedical office", 102, 27, 106, 31.2, "service"],
  ["Morgue", 110, 27, 116, 35.5, "service"],
  ["Post-mortem room", 106, 31.2, 110, 35.5, "service"],
  ["Body store", 106, 27, 110, 31.2, "service"],
  // Engineering, either side of a passage.
  ["Metal workshop", 95.5, 23.5, 103, 27, "service"],
  ["Engineering", 103, 23.5, 109.5, 27, "service"],
  ["Engineers' office", 109.5, 23.5, 116, 27, "service"],
  ["Pump room", 95.5, 18.3, 101, 21.5, "service"],
  ["Plumbing store", 101, 18.3, 106, 21.5, "service"],
  ["Electrical store", 106, 18.3, 111, 21.5, "service"],
  ["Paint store", 111, 18.3, 116, 21.5, "service"],
  ["Chillers", 106, 9.3, 116, 18.3, "service", "plant"],
  ["Boilers", 106, 0, 116, 9.3, "service", "plant"],
  ["Compressors", 119.6, 9.3, 125.6, 14, "service", "plant"],
  ["Plant receiving", 119.6, 0, 125.6, 9.3, "service", "plant"],
  ["Stair P", 119.6, 14, 125.6, 18.3, "service", "stair"],
  ["Breaker room", 95.5, 35.5, 106, 44, "power"],
  ["Generator", 95.5, 0, 106, 9, "power"],
  ["Fuel tank", 95.5, 9, 106, 18.3, "power"],
];

// One nursing floor of a wing, mirrored for the other.
const wing = (x0, dept, base, flip) => {
  const w = [x0, x0 + 6.7], e = [x0 + 9.5, x0 + 16.3], [[a0, a1], [b0, b1]] = flip ? [e, w] : [w, e], a = (a0 + a1) / 2, b = (b0 + b1) / 2;
  return [
    ...row("Bed", base, w[0], 88, w[1], 112, 6, dept),
    ...row("Bed", base + 6, e[0], 88, e[1], 112, 6, dept),
    ["Sun room", x0 + 4.1, 112, x0 + 12.2, 119.7, dept],
    [flip ? "Quiet room" : "Therapy room", x0, 112, x0 + 4.1, 119.7, dept],
    [flip ? "Therapy room" : "Quiet room", x0 + 12.2, 112, x0 + 16.3, 119.7, dept],
    ["Supplies", a0, 84.4, a1, 88, dept],
    ["Medicines", a0, 80.8, a, 84.4, dept],
    ["Soiled", a, 80.8, a1, 84.4, dept],
    ["Nurse station", b0, 80.8, b1, 85, dept, "desk"],
    ["Nurses' office", b0, 85, b, 88, dept],
    ["Ward kitchen", b, 85, b1, 88, dept],
  ];
};
// The spine: rooms either side of one long corridor, with the stairs and lifts on its south side.
const spine = (...middle) => [
  ...row("Bed", 25, 34, 70, 63.2, 78.2, 7, "west"),
  ["Store", 63.2, 70, 76, 74, "west"],
  ["Stair NW", 63.2, 74, 69.2, 78.2, "west", "stair"],
  ["Lifts NW", 69.2, 74, 76, 78.2, "west", "lift"],
  ...row("Bed", 32, 76, 70, 89.85, 78.2, 3, "west"),
  ...row("Bed", 35, 89.85, 70, 103.7, 78.2, 3, "east"),
  ["Store", 103.7, 70, 116.5, 74, "east"],
  ["Lifts NE", 103.7, 74, 110.5, 78.2, "east", "lift"],
  ["Stair NE", 110.5, 74, 116.5, 78.2, "east", "stair"],
  ...row("Bed", 38, 116.5, 70, 146, 78.2, 7, "east"),
  ...row("Bed", 45, 34, 80.8, 63.2, 87, 7, "west"),
  ...row("Bed", 52, 116.5, 80.8, 146, 87, 7, "east"),
  ...middle,
];
const towerFloor = (dept) => [
  ...row("Bed", 1, 0, 13.8, 51, 21.3, 12, dept),
  ...row("Bed", 13, 0, 30.5, 51, 38, 12, dept),
  ["Lounge", 2.5, 23.8, 7.3, 28, dept],
  ["Stair TW", 7.3, 23.8, 13.3, 28, dept, "stair"],
  ["Clean supply", 13.3, 23.8, 18, 28, dept],
  ["Lifts T", 18, 23.8, 25, 28, dept, "lift"],
  ["Nurse station", 25, 23.8, 30, 28, dept, "desk"],
  ["Stair TE", 30, 23.8, 36, 28, dept, "stair"],
  ["Medicines", 36, 23.8, 40, 28, dept],
  ["Soiled", 40, 23.8, 44, 28, dept],
  ["Equipment", 44, 23.8, 48.5, 28, dept],
];
const level2 = [
  ...wing(63.2, "west", 1), ...wing(100.2, "east", 13, true), ...towerFloor("tower"),
  ...spine(["Gallery", 79.5, 80.8, 100.2, 87, "west", "desk"]),
  ["Open to the lobby", 79.5, 87, 100.2, 99.3, "west", "void"],
  ["Cooling towers", 100, 3, 122, 13, "deck", "block"],
  ["Air handlers", 62, 26, 78, 36, "deck", "block"],
  ["Air handlers", 100, 50, 114, 60, "deck", "block"],
  ["Air handler", 10, 76, 20, 88, "deck", "block"],
  ["Stair P", 119.6, 14, 125.6, 18.3, "deck", "stair"],
];
const upper = [...wing(63.2, "west", 1), ...wing(100.2, "east", 13, true), ...towerFloor("tower"),
  ...spine(["Doctors' office", 79.5, 80.8, 82.6, 87, "west"], ["Interview room", 82.6, 80.8, 85.7, 87, "west"], ["Window lounge", 85.7, 80.8, 94, 87, "west"],
    ["Relatives' room", 94, 80.8, 97.1, 87, "west"], ["Ward office", 97.1, 80.8, 100.2, 87, "west"])];
const topFloor = towerFloor("tower");

// Doors from one room into the next, besides the one that every room is given: the
// middle of each, on or near the wall it is in.
const suites = [
  // Emergency.
  [40.5, 27.5], [46.5, 27.5], [52.5, 27.5], [44, 34], [46.5, 31], [52.5, 34], [49.7, 44],
  // Imaging.
  [72, 42], [74.5, 39], [61, 27.7], [68, 27.7], [72.5, 27.7], [79, 27.7], [82.5, 27.7], [61, 20], [65, 16],
  // Each theatre with its anaesthetic, scrub and preparation rooms.
  [60, 52.6], [63.5, 52.6], [64.8, 49], [68.2, 51], [69.5, 52.6], [73, 52.6],
  [77, 52.6], [80.5, 52.6], [81.8, 49], [85.2, 51], [86.5, 52.6], [90, 52.6],
  // From washing the instruments to storing them.
  [97.3, 49], [102.7, 50], [106, 52.2], [102.7, 55], [97.3, 56],
  [115, 50], [110, 53], [116, 64], [104.5, 65.2],
  // Admitting, the shop, the café and the kitchens.
  [75, 92], [106.4, 81.5], [108.2, 91.5], [127, 63], [126, 60], [130, 53.5],
];

// Each storey: where there is floor indoors, where the roof of the storey below can
// be walked on, its rooms, its outside doors as x0, y0, x1, y1 along a wall, and any
// more doors `through` from room to room.
export const levels = [
  { floor: [outline], rooms: ground, through: suites, doors: [
    [87, 99.1, 93, 99.1], // The main entrance, under the canopy between the wings.
    [0, 70.5, 0, 73.5], // West.
    [39.5, 13.8, 42.5, 13.8], // Ambulances.
    [48, 13.8, 49.5, 13.8], // Decontamination.
    [27.4, 104, 27.4, 105.5], // Staff, into the secure unit.
    [140, 49.1, 146, 49.1], // The loading dock.
    [118.8, 30, 118.8, 31.5], // The yard.
    [99, 0, 100.5, 0], // The generator.
    [125.6, 4, 125.6, 8], // The plant's shutter.
  ] },
  // Out onto the roof from the end of the tower's corridor, and from the store behind the north-east stairs.
  { floor: [northBlock, tower], deck: [outline], rooms: level2, doors: [[51, 28.2, 51, 30.2], [105, 70, 107, 70]] },
  { floor: [northBlock, tower], rooms: upper },
  { floor: [northBlock, tower], rooms: upper },
  { floor: [tower], rooms: topFloor },
];
// Stairs by the name of their room, and the storeys they join.
export const stairs = [
  { room: "Stair TW", low: 0, high: 4 },
  { room: "Stair TE", low: 0, high: 4 },
  { room: "Stair NW", low: 0, high: 3 },
  { room: "Stair NE", low: 0, high: 3 },
  { room: "Stair P", low: 0, high: 1 },
];
// Columns under the wings, a metre square, clear of the drive.
export const posts = [];
for (const x0 of [63.2, 100.2]) for (const dx of [1.2, 8.15, 15.1]) for (const y of [112.6, 118.6]) posts.push([x0 + dx, y]);

// Mounted guns: where the gunner stands, the level, and the way the gun faces. These are
// the places suggested with the floor plan, until the scene they are for is worked out.
export const guns = [
  [89.8, 86, 0, "N"], // The lobby desk, covering the main doors.
  [41, 18.4, 0, "S"], // The ambulance entry.
  [5, 72, 0, "W"], // The west entrance.
  [143, 50.5, 0, "S"], // The loading dock.
  [56.5, 40, 0, "N"], // The cross corridor.
  [89.8, 86.6, 1, "N"], [83, 86.6, 1, "N"], [96.6, 86.6, 1, "N"], // The gallery rail, down into the lobby.
  [71.3, 118.5, 1, "N"], [108.3, 118.5, 1, "N"], // Sun room windows over the drive.
  [78.5, 116, 1, "E"], [101.2, 116, 1, "W"], // And over the court between the wings.
  [.6, 55, 1, "W"], // The roof's edge over the west entrance.
  [75, 14.6, 1, "S"], // Over the service road.
  [118, 36, 1, "E"], // Over the yard.
  [149.5, 50, 1, "S"], // Over the dock.
  [25, 14.6, 1, "S"], // A tower window over the helipad.
  [35, 79.5, 1, "W"], [145, 79.5, 1, "E"], // The windows at the ends of the corridor.
  [89.8, 86, 2, "N"], // A tall window over the lobby roof and the main entrance.
  [71.3, 118.5, 2, "N"], [108.3, 118.5, 2, "N"],
  [78.5, 116, 2, "E"], [101.2, 116, 2, "W"],
  [35, 79.5, 2, "W"], [145, 79.5, 2, "E"],
  [1, 26, 2, "W"], [50, 26, 2, "E"], // The windows at the ends of the tower.
  [25, 14.6, 2, "S"],
  [1, 26, 4, "W"], [50, 26, 4, "E"],
  [25, 14.6, 4, "S"], [25, 37.2, 4, "N"], // The top of the tower, over the helipad and over the roofs.
];

// Its own electricity. One generator in the plant, which carries about half of what
// the seven breakers ask for between them. Each breaker feeds the rectangles listed
// under each level. Stairs, corridors and anything else outside them have only the
// emergency lights, which come on with the generator. The doors of the locked rooms
// are held shut until their breaker is live.
const blockWest = [[34, 70, 89.85, 119.7]], blockEast = [[89.85, 70, 146, 119.7]], towerFloors = [[0, 13.8, 51, 38]];
export const power = {
  capacity: 400, standby: 20, hours: 6,
  breakers: [
    ["Emergency", 120, { 0: [[0, 13.8, 55, 70], [0, 70, 27.4, 95.1], [27.4, 86, 33, 95.1], [27.4, 95.1, 55.6, 119.3]] }],
    ["Imaging and surgery", 180, { 0: [[55, 13.8, 95.5, 46.5], [55, 46.5, 118.8, 70]] }],
    ["Lobby and public", 80, { 0: [[27.4, 70, 150.3, 86], [33, 86, 150.3, 95.1], [55.6, 95.1, 150.3, 119.6]] }],
    ["Kitchen and plant", 100, { 0: [[95.5, 0, 125.6, 46.5], [118.8, 49.1, 150.3, 70]] }],
    ["Bed floors west", 70, { 1: blockWest, 2: blockWest, 3: blockWest }],
    ["Bed floors east", 70, { 1: blockEast, 2: blockEast, 3: blockEast }],
    ["South-west tower", 90, { 1: towerFloors, 2: towerFloors, 3: towerFloors, 4: towerFloors }],
  ],
  generator: [97, 4, 0, "W"],
  panel: [97, 40, 0, "W"],
  locks: ["Pharmacy", "Sally port", "Secure"],
};

// Fitted out room by room, with a third of what could be knocked over lying where it fell.
export const furnish = { seed: 700, mess: .33 };
