// Street View spots for the BITM campus.
// Each spot = a place on campus with a photo the guard sees when an SOS is near it.
//
// HOW TO FILL THIS IN (all from your desk):
// 1. Open Google Maps, right-click the exact spot on the BITM campus, click the numbers
//    (lat, lon) to copy them, and paste them below.
// 2. Save a photo of that place into streetview/photos/ with the file name given here
//    (from the BITM website gallery, Google Maps photos, or a friend's phone photo).
// 3. bearing = the direction the camera should face in ground view
//    (0 = north, 90 = east, 180 = south, 270 = west).
//
// The coordinates below are PLACEHOLDERS around the campus centre (15.1668, 76.8503).
// Replace them with the real ones.

window.SPOTS = [
  { id: 'gate',    name: 'Main Gate',            lat: 15.16480, lon: 76.85030, bearing: 0,   photo: 'streetview/photos/gate.jpg' },
  { id: 'eblock',  name: 'E Block (EEE/Mech)',   lat: 15.16690, lon: 76.84960, bearing: 300, photo: 'streetview/photos/eblock.jpg' },
  { id: 'cse',     name: 'CSE & IT Block',       lat: 15.16710, lon: 76.85090, bearing: 30,  photo: 'streetview/photos/cse.jpg' },
  { id: 'library', name: 'Library',              lat: 15.16600, lon: 76.85010, bearing: 200, photo: 'streetview/photos/library.jpg' },
  { id: 'hostel',  name: 'Boys Hostel path',     lat: 15.16580, lon: 76.85150, bearing: 120, photo: 'streetview/photos/hostel.jpg' },
  { id: 'cafe',    name: 'Cafeteria',            lat: 15.16580, lon: 76.84900, bearing: 250, photo: 'streetview/photos/cafeteria.jpg' },
  { id: 'parking', name: 'Parking area',         lat: 15.16520, lon: 76.84960, bearing: 180, photo: 'streetview/photos/parking.jpg' }
];

// Campus centre, used for the Google Street View button when no SOS is active.
window.CAMPUS_CENTRE = { lat: 15.1668, lon: 76.8503 };
