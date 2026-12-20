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

// Clearly labelled simulated citizen devices for local demonstration & radius/consent testing.
// Consent is never silently granted at runtime; these demo records explicitly declare their consent flag.
const simulatedCitizens = [
  {
    deviceId: "DEV-SIM-KM41",
    ownerUserId: "SIM-USR-KM41",
    label: "Simulated Citizen (KM 41 • ~1 km)",
    platform: "android",
    appVersion: "1.0.0-sim",
    pushAlertsEnabled: true,
    smsAlertsEnabled: false,
    simulated: true,
    location: {
      latitude: kmToLat(41),
      longitude: 77.2,
      accuracyMeters: 15,
      consent: true,
    },
  },
  {
    deviceId: "DEV-SIM-KM44",
    ownerUserId: "SIM-USR-KM44",
    label: "Simulated Citizen (KM 44 • ~2 km)",
    platform: "android",
    appVersion: "1.0.0-sim",
    pushAlertsEnabled: true,
    smsAlertsEnabled: false,
    simulated: true,
    location: {
      latitude: kmToLat(44),
      longitude: 77.2,
      accuracyMeters: 18,
      consent: true,
    },
  },
  {
    deviceId: "DEV-SIM-KM60",
    ownerUserId: "SIM-USR-KM60",
    label: "Simulated Citizen (KM 60 • Outside 10 km)",
    platform: "android",
    appVersion: "1.0.0-sim",
    pushAlertsEnabled: true,
    smsAlertsEnabled: false,
    simulated: true,
    location: {
      latitude: kmToLat(60),
      longitude: 77.2,
      accuracyMeters: 20,
      consent: true,
    },
  },
  {
    deviceId: "DEV-SIM-NOCONSENT",
    ownerUserId: "SIM-USR-NOCONSENT",
    label: "Simulated Citizen (KM 42 • Consent Off)",
    platform: "android",
    appVersion: "1.0.0-sim",
    pushAlertsEnabled: true,
    smsAlertsEnabled: false,
    simulated: true,
    location: {
      latitude: kmToLat(42),
      longitude: 77.2,
      accuracyMeters: 12,
      consent: false,
    },
  },
];

module.exports = { kmToLat, responders, fog, simulatedCitizens };
