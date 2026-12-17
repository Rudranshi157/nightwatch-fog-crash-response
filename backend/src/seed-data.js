// Hand-made demo highway. ~0.009 deg latitude per km. Replace with real posts if you like.
const kmToLat = (km) => +(28.6 + (km - 38) * 0.009).toFixed(5);

const responders = [
  { unitId: "AMB-KM35-02",  type: "AMBULANCE", name: "Ambulance Post KM 35",  kmMarker: 35,  lat: kmToLat(35),  lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
  { unitId: "AMB-KM150-01", type: "AMBULANCE", name: "Ambulance Post KM 150", kmMarker: 150, lat: kmToLat(150), lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
  { unitId: "POL-KM40-01",  type: "POLICE",    name: "Highway Chowki KM 40",  kmMarker: 40,  lat: kmToLat(40),  lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
  { unitId: "POL-KM30-01",  type: "POLICE",    name: "Highway Chowki KM 30",  kmMarker: 30,  lat: kmToLat(30),  lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
  { unitId: "TOL-KM36-01",  type: "TOLL",      name: "Pari Toll Plaza",       kmMarker: 36,  lat: kmToLat(36),  lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
  { unitId: "TOL-KM60-01",  type: "TOLL",      name: "Sector 60 Toll Plaza",  kmMarker: 60,  lat: kmToLat(60),  lon: 77.2, direction: "BOTH", status: "AVAILABLE" },
];

const fog = [
  { segmentId: "SEG-30-50", kmStart: 30, kmEnd: 50, visibilityMeters: 20 },
  { segmentId: "SEG-50-80", kmStart: 50, kmEnd: 80, visibilityMeters: 120 },
];

module.exports = { kmToLat, responders, fog };
