export interface EyewitnessQuestion {
  id: string;
  en: string;
  hi: string;
  chipsEn: [string, string, string];
  chipsHi: [string, string, string];
  voiceHintEn: string;
  voiceHintHi: string;
}

export const EYEWITNESS_QUESTIONS: readonly EyewitnessQuestion[] = [
  {
    id: 'safe-spot',
    en: 'Are you currently in a safe spot off the road?',
    hi: 'क्या आप अभी सड़क से दूर सुरक्षित स्थान पर हैं?',
    chipsEn: ['Yes, I am safe', 'Moving to shoulder', "I don't know"],
    chipsHi: ['हाँ, मैं सुरक्षित हूँ', 'किनारे जा रहा हूँ', 'मुझे नहीं पता'],
    voiceHintEn: 'Yes, I pulled over to the service lane.',
    voiceHintHi: 'हाँ, मैं सर्विस लेन में सुरक्षित खड़ा हूँ।',
  },
  {
    id: 'highway-name',
    en: 'Which highway or expressway are you on?',
    hi: 'आप किस राजमार्ग या एक्सप्रेसवे पर हैं?',
    chipsEn: ['NH-48 (Delhi-Jaipur)', 'Yamuna Expressway', "I don't know"],
    chipsHi: ['NH-48 (दिल्ली-जयपुर)', 'यमुना एक्सप्रेसवे', 'मुझे नहीं पता'],
    voiceHintEn: 'I am on NH-48 heading towards Jaipur.',
    voiceHintHi: 'मैं जयपुर की ओर जाने वाले NH-48 पर हूँ।',
  },
  {
    id: 'location-spot',
    en: 'Where did the accident happen?',
    hi: 'दुर्घटना कहाँ हुई है?',
    chipsEn: ['Near a toll plaza', 'Near a highway milestone', "I don't know"],
    chipsHi: ['टोल प्लाज़ा के पास', 'हाईवे माइलस्टोन के पास', 'मुझे नहीं पता'],
    voiceHintEn: 'Near the Kherki Daula toll plaza, about 500 meters ahead.',
    voiceHintHi: 'खेरकी दौला टोल प्लाज़ा के पास, लगभग 500 मीटर आगे।',
  },
  {
    id: 'traffic-direction',
    en: 'Which direction of traffic is affected?',
    hi: 'यातायात की कौन सी दिशा प्रभावित है?',
    chipsEn: ['Northbound / Towards City', 'Southbound / Outbound', 'Both directions'],
    chipsHi: ['शहर की ओर', 'बाहर जाने वाली लेन', 'दोनों दिशाएँ'],
    voiceHintEn: 'The outbound lanes towards Manesar are blocked.',
    voiceHintHi: 'मानेसर की ओर जाने वाली लेन बंद है।',
  },
  {
    id: 'vehicle-count',
    en: 'How many vehicles are involved?',
    hi: 'कितने वाहन शामिल हैं?',
    chipsEn: ['1 vehicle', '2 vehicles', '3 or more vehicles'],
    chipsHi: ['1 वाहन', '2 वाहन', '3 या अधिक वाहन'],
    voiceHintEn: 'Two trucks and one passenger car.',
    voiceHintHi: 'दो ट्रक और एक कार शामिल हैं।',
  },
  {
    id: 'vehicle-types',
    en: 'What types of vehicles are involved?',
    hi: 'किस प्रकार के वाहन दुर्घटनाग्रस्त हुए हैं?',
    chipsEn: ['Car / SUV', 'Truck / Bus', 'Two-wheeler'],
    chipsHi: ['कार / SUV', 'ट्रक / बस', 'दोपहिया वाहन'],
    voiceHintEn: 'A commercial truck and a white sedan.',
    voiceHintHi: 'एक ट्रक और एक सफेद कार।',
  },
  {
    id: 'injuries-trapped',
    en: 'Do you see anyone injured or trapped?',
    hi: 'क्या कोई घायल या वाहन में फंसा हुआ दिख रहा है?',
    chipsEn: ['Yes, trapped inside', 'Yes, visible injuries', 'No / Unsure'],
    chipsHi: ['हाँ, अंदर फंसे हैं', 'हाँ, चोट लगी है', 'नहीं / पक्का नहीं'],
    voiceHintEn: 'The driver in the car appears trapped.',
    voiceHintHi: 'कार का चालक अंदर फंसा हुआ लग रहा है।',
  },
  {
    id: 'fire-fuel',
    en: 'Is there any fire, smoke, or fuel leak?',
    hi: 'क्या आग, धुआँ या ईंधन रिसाव दिखाई दे रहा है?',
    chipsEn: ['Smoke / Fire visible', 'Fuel leaking', 'None visible'],
    chipsHi: ['धुआँ / आग दिख रही है', 'ईंधन रिस रहा है', 'कोई नहीं'],
    voiceHintEn: 'White smoke is coming from the engine.',
    voiceHintHi: 'इंजन से सफेद धुआँ निकल रहा है।',
  },
  {
    id: 'visibility-fog',
    en: 'What are the visibility and fog conditions?',
    hi: 'कोहरे और दृश्यता की स्थिति कैसी है?',
    chipsEn: ['Dense fog (< 20m)', 'Moderate fog / Rain', 'Clear visibility'],
    chipsHi: ['घना कोहरा (< 20m)', 'हल्का कोहरा / बारिश', 'साफ दृश्यता'],
    voiceHintEn: 'Very dense fog, visibility is under 15 meters.',
    voiceHintHi: 'बहुत घना कोहरा है, 15 मीटर से कम दिखाई दे रहा है।',
  },
  {
    id: 'lanes-blocked',
    en: 'Are highway lanes blocked right now?',
    hi: 'क्या अभी राजमार्ग की लेन अवरुद्ध हैं?',
    chipsEn: ['All lanes blocked', 'One lane blocked', 'Shoulder only'],
    chipsHi: ['सभी लेन बंद', 'एक लेन बंद', 'केवल किनारा'],
    voiceHintEn: 'Two lanes are completely blocked.',
    voiceHintHi: 'दो लेन पूरी तरह बंद हैं।',
  },
  {
    id: 'warning-signs',
    en: 'Are hazard lights or warning cones placed?',
    hi: 'क्या चेतावनी लाइट या कोन लगाए गए हैं?',
    chipsEn: ['Yes, lights on', 'No warning signs', "I don't know"],
    chipsHi: ['हाँ, लाइट चालू हैं', 'कोई संकेत नहीं', 'मुझे नहीं पता'],
    voiceHintEn: 'No warning cones yet, fog makes it hard to see.',
    voiceHintHi: 'अभी कोई चेतावनी संकेत नहीं है।',
  },
  {
    id: 'landmark-detail',
    en: 'Any additional landmark or detail for responders?',
    hi: 'बचाव दल के लिए कोई अतिरिक्त पहचान या विवरण?',
    chipsEn: ['Near flyover / bridge', 'Near petrol pump', 'Nothing else'],
    chipsHi: ['फ्लाईओवर / पुल के पास', 'पेट्रोल पंप के पास', 'कुछ और नहीं'],
    voiceHintEn: 'Right before the Manesar flyover exit.',
    voiceHintHi: 'मानेसर फ्लाईओवर निकास से ठीक पहले।',
  },
];

export const SOS_MANUAL_LOCATION_CHIPS = {
  kmMarkers: ['KM 140', 'KM 142', 'KM 145'] as const,
  tollPlazas: ['Kherki Daula Toll', 'Manesar Toll'] as const,
};
