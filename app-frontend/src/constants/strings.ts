import type { LanguageCode } from '../types/reporting';

export interface NaitraStrings {
  common: {
    brand: string;
    highwaySos: string;
    online: string;
    offline: string;
    switchLangLabel: string;
    backToHomeA11y: string;
    version: string;
  };
  home: {
    heading: string;
    subtitle: string;
    sosTitle: string;
    sosDesc: string;
    eyeTitle: string;
    eyeDesc: string;
    eyeResumePrefix: string;
    gpsReady: string;
    gpsDenied: string;
    gpsTapToEnable: string;
    pendingQueueTitle: string;
    pendingQueueAction: string;
    nearbyAlertsTitle: string;
    nearbyAlertsEmpty: string;
    footerNote: string;
  };
  eyewitness: {
    of: string;
    stopReview: string;
    spokenPrompt: string;
    repeat: string;
    tapSpeak: string;
    listening: string;
    liveTranscript: string;
    transcriptIdle: string;
    edit: string;
    quickLabel: string;
    manualLabel: string;
    manualPlaceholder: string;
    next: string;
    prev: string;
    dontKnow: string;
    skip: string;
    reviewHeading: string;
    reviewSub: string;
    reviewEmpty: string;
    optionalNote: string;
    submitFinal: string;
    submittingFinal: string;
    backQuestions: string;
    gpsOk: string;
    gpsDenied: string;
    discardTitle: string;
    discardMessage: string;
    keepEditing: string;
    saveAndExit: string;
    discardAndExit: string;
  };
  sos: {
    heading: string;
    sendSos: string;
    sendingSos: string;
    instantNote: string;
    gpsLocked: string;
    gpsDenied: string;
    gpsHintOk: string;
    gpsHintDenied: string;
    gpsDeniedMsg: string;
    gpsPendingValue: string;
    gpsPendingSub: string;
    kmLabel: string;
    customLocLabel: string;
    customLocPlaceholder: string;
    optHeading: string;
    q1: string;
    q2: string;
    q3: string;
    q3Sub: string;
    q3Placeholder: string;
    yes: string;
    no: string;
    speak: string;
    stop: string;
    discardTitle: string;
    discardMessage: string;
    keepEditing: string;
    saveAndExit: string;
    discardAndExit: string;
  };
  result: {
    submittedHeading: string;
    submittedSub: string;
    queuedHeading: string;
    queuedSub: string;
    failedHeading: string;
    failedSub: string;
    offlineTitle: string;
    retryStatusPrefix: string;
    retryBtn: string;
    retryingBtn: string;
    cardTitle: string;
    lblReportId: string;
    lblIncidentId: string;
    lblSource: string;
    lblTimestamp: string;
    lblLocation: string;
    notAssignedYet: string;
    modeSos: string;
    modeEye: string;
    answeredWord: string;
    returnHome: string;
  };
}

export const STRINGS: Record<LanguageCode, NaitraStrings> = {
  en: {
    common: {
      brand: 'NAITRA',
      highwaySos: 'HIGHWAY SOS',
      online: 'Online',
      offline: 'Offline',
      switchLangLabel: 'हिन्दी',
      backToHomeA11y: 'Back to Emergency Home',
      version: 'NAITRA v1.0',
    },
    home: {
      heading: 'Emergency?',
      subtitle: 'Report a highway incident or request immediate help.',
      sosTitle: 'EMERGENCY SOS',
      sosDesc: 'Injured or trapped • Request help now',
      eyeTitle: 'REPORT AS EYEWITNESS',
      eyeDesc: 'Saw an accident • Guided voice or tap',
      eyeResumePrefix: 'Resume draft',
      gpsReady: 'GPS Ready',
      gpsDenied: 'GPS Unavailable • Tap to Enable',
      gpsTapToEnable: 'Tap GPS pill to refresh location',
      pendingQueueTitle: 'Pending offline submissions',
      pendingQueueAction: 'Retry Queue',
      nearbyAlertsTitle: 'NEARBY INCIDENT ALERTS',
      nearbyAlertsEmpty: 'No nearby incident alerts available yet.',
      footerNote: 'Works offline • Low visibility UI',
    },
    eyewitness: {
      of: 'of',
      stopReview: 'Stop and Review',
      spokenPrompt: 'Spoken Prompt',
      repeat: 'Repeat',
      tapSpeak: 'Tap to Speak',
      listening: 'Voice Standby',
      liveTranscript: 'Live transcript',
      transcriptIdle: 'Tap microphone or choose a quick answer below.',
      edit: 'Edit',
      quickLabel: 'Quick answers',
      manualLabel: 'Or type manually',
      manualPlaceholder: 'Type short answer...',
      next: 'Next',
      prev: 'Previous',
      dontKnow: "Don't Know",
      skip: 'Skip',
      reviewHeading: 'Review Eyewitness Report',
      reviewSub:
        'All questions are optional. Submit what you know to the highway coordination desk.',
      reviewEmpty: 'No questions answered yet (you can still submit now).',
      optionalNote: 'Optional details • Missing answers never block submission',
      submitFinal: 'Submit Eyewitness Report',
      submittingFinal: 'Submitting Report...',
      backQuestions: 'Back to Questions',
      gpsOk: 'GPS Ready',
      gpsDenied: 'GPS Off',
      discardTitle: 'In-progress report',
      discardMessage:
        'You have an eyewitness report in progress. Keep your draft saved or discard it before leaving?',
      keepEditing: 'Keep Editing',
      saveAndExit: 'Save Draft & Exit',
      discardAndExit: 'Discard Report',
    },
    sos: {
      heading: 'Need Immediate Help?',
      sendSos: 'SEND SOS NOW',
      sendingSos: 'SENDING SOS...',
      instantNote: 'Sends immediately without answering any questions below.',
      gpsLocked: 'GPS Locked',
      gpsDenied: 'GPS Unavailable',
      gpsHintOk: 'Tap pill to refresh GPS',
      gpsHintDenied: 'Tap pill to retry GPS',
      gpsDeniedMsg:
        'GPS unavailable or denied. Select nearest KM marker, toll plaza, or enter landmark below:',
      gpsPendingValue: 'Checking device GPS...',
      gpsPendingSub: 'Manual highway marker or landmark optional below',
      kmLabel: 'Highway KM Marker / Toll Plaza (Optional)',
      customLocLabel: 'Highway, KM marker, or nearby landmark (Optional)',
      customLocPlaceholder: 'e.g. NH-48 near Manesar flyover',
      optHeading: 'Optional quick details (tap if able)',
      q1: '1. Are you trapped inside?',
      q2: '2. Is anyone injured?',
      q3: '3. Voice or short note (Optional)',
      q3Sub: 'Type a quick note or tap Speak',
      q3Placeholder: 'Optional short detail...',
      yes: 'Yes',
      no: 'No',
      speak: 'Speak',
      stop: 'Stop',
      discardTitle: 'Leave Quick SOS?',
      discardMessage:
        'You entered optional details. Keep them saved or discard before returning home?',
      keepEditing: 'Keep Editing',
      saveAndExit: 'Save & Exit',
      discardAndExit: 'Discard Details',
    },
    result: {
      submittedHeading: 'Your report has been received.',
      submittedSub:
        'An emergency coordinator will review this incident before dispatching response teams.',
      queuedHeading: 'Report saved locally. Waiting for connection.',
      queuedSub:
        'Your report is queued safely with an idempotency key so retrying will never create duplicates.',
      failedHeading: 'Report could not be sent right now.',
      failedSub:
        'Your details remain saved locally. Please review or retry, or call highway emergency services directly if urgent.',
      offlineTitle: 'Saved locally in offline queue.',
      retryStatusPrefix: 'Attempts',
      retryBtn: 'Retry',
      retryingBtn: 'Retrying...',
      cardTitle: 'Submission Details',
      lblReportId: 'Report ID',
      lblIncidentId: 'Incident ID',
      lblSource: 'Report Type',
      lblTimestamp: 'Timestamp',
      lblLocation: 'Location & Context',
      notAssignedYet: 'Pending server',
      modeSos: 'Quick Victim SOS',
      modeEye: 'Eyewitness Report',
      answeredWord: 'details attached',
      returnHome: 'Return to Emergency Home',
    },
  },
  hi: {
    common: {
      brand: 'NAITRA',
      highwaySos: 'HIGHWAY SOS',
      online: 'ऑनलाइन',
      offline: 'ऑफ़लाइन',
      switchLangLabel: 'EN (IN)',
      backToHomeA11y: 'आपातकालीन होम पर लौटें',
      version: 'NAITRA v1.0',
    },
    home: {
      heading: 'आपातकाल?',
      subtitle: 'राजमार्ग दुर्घटना की रिपोर्ट करें या तुरंत सहायता मांगें।',
      sosTitle: 'आपातकालीन SOS',
      sosDesc: 'घायल या फंसे हुए • तुरंत मदद मांगें',
      eyeTitle: 'प्रत्यक्षदर्शी के रूप में रिपोर्ट करें',
      eyeDesc: 'दुर्घटना देखी • आवाज़ या टैप से बताएं',
      eyeResumePrefix: 'ड्राफ्ट जारी रखें',
      gpsReady: 'GPS सक्रिय',
      gpsDenied: 'GPS उपलब्ध नहीं • चालू करने के लिए टैप करें',
      gpsTapToEnable: 'स्थान अपडेट करने के लिए GPS टैप करें',
      pendingQueueTitle: 'ऑफ़लाइन कतार में रिपोर्ट',
      pendingQueueAction: 'पुनः भेजें',
      nearbyAlertsTitle: 'निकटवर्ती दुर्घटना अलर्ट',
      nearbyAlertsEmpty: 'अभी कोई निकटवर्ती दुर्घटना अलर्ट उपलब्ध नहीं है।',
      footerNote: 'ऑफ़लाइन काम करता है • कम दृश्यता UI',
    },
    eyewitness: {
      of: '/',
      stopReview: 'रोकें और समीक्षा करें',
      spokenPrompt: 'बोला गया प्रश्न',
      repeat: 'दोहराएं',
      tapSpeak: 'बोलने के लिए टैप करें',
      listening: 'वॉयस तैयार',
      liveTranscript: 'लाइव ट्रांसक्रिप्ट',
      transcriptIdle: 'माइक टैप करें या नीचे से त्वरित उत्तर चुनें।',
      edit: 'संपादित करें',
      quickLabel: 'त्वरित उत्तर',
      manualLabel: 'या स्वयं लिखें',
      manualPlaceholder: 'संक्षिप्त उत्तर लिखें...',
      next: 'आगे',
      prev: 'पिछला',
      dontKnow: 'नहीं पता',
      skip: 'छोड़ें',
      reviewHeading: 'प्रत्यक्षदर्शी रिपोर्ट की समीक्षा',
      reviewSub:
        'सभी प्रश्न वैकल्पिक हैं। जो जानकारी उपलब्ध है उसे राजमार्ग समन्वय केंद्र को भेजें।',
      reviewEmpty: 'अभी कोई उत्तर दर्ज नहीं किया गया (आप फिर भी सबमिट कर सकते हैं)।',
      optionalNote: 'वैकल्पिक विवरण • अधूरे उत्तर सबमिशन नहीं रोकते',
      submitFinal: 'रिपोर्ट सबमिट करें',
      submittingFinal: 'रिपोर्ट भेजी जा रही है...',
      backQuestions: 'प्रश्नों पर लौटें',
      gpsOk: 'GPS सक्रिय',
      gpsDenied: 'GPS बंद',
      discardTitle: 'अधूरी रिपोर्ट',
      discardMessage:
        'आपकी प्रत्यक्षदर्शी रिपोर्ट अधूरी है। बाहर जाने से पहले ड्राफ्ट सहेजें या हटाएं?',
      keepEditing: 'जारी रखें',
      saveAndExit: 'सहेजें और बाहर जाएं',
      discardAndExit: 'रिपोर्ट हटाएं',
    },
    sos: {
      heading: 'क्या आपको तुरंत मदद चाहिए?',
      sendSos: 'अभी SOS भेजें',
      sendingSos: 'SOS भेजा जा रहा है...',
      instantNote: 'नीचे कोई भी प्रश्न भरे बिना तुरंत भेजा जाता है।',
      gpsLocked: 'GPS सक्रिय',
      gpsDenied: 'GPS उपलब्ध नहीं',
      gpsHintOk: 'GPS अपडेट करने के लिए टैप करें',
      gpsHintDenied: 'GPS पुनः प्रयास करें',
      gpsDeniedMsg:
        'GPS उपलब्ध नहीं है। नीचे से निकटतम KM, टोल प्लाज़ा चुनें या स्थान लिखें:',
      gpsPendingValue: 'डिवाइस GPS जांचा जा रहा है...',
      gpsPendingSub: 'नीचे से वैकल्पिक हाईवे KM या पहचान लिख सकते हैं',
      kmLabel: 'हाईवे KM या टोल प्लाज़ा (वैकल्पिक)',
      customLocLabel: 'राजमार्ग, KM या पास की पहचान (वैकल्पिक)',
      customLocPlaceholder: 'जैसे NH-48 मानेसर फ्लाईओवर के पास',
      optHeading: 'वैकल्पिक विवरण (यदि संभव हो)',
      q1: '1. क्या आप अंदर फंसे हैं?',
      q2: '2. क्या कोई घायल है?',
      q3: '3. आवाज़ या संक्षिप्त नोट (वैकल्पिक)',
      q3Sub: 'त्वरित नोट लिखें या बोलें टैप करें',
      q3Placeholder: 'वैकल्पिक संक्षिप्त विवरण...',
      yes: 'हाँ',
      no: 'नहीं',
      speak: 'बोलें',
      stop: 'रोकें',
      discardTitle: 'त्वरित SOS छोड़ें?',
      discardMessage:
        'आपने वैकल्पिक विवरण दर्ज किए हैं। होम पर लौटने से पहले इन्हें सहेजें या हटाएं?',
      keepEditing: 'जारी रखें',
      saveAndExit: 'सहेजें और बाहर जाएं',
      discardAndExit: 'विवरण हटाएं',
    },
    result: {
      submittedHeading: 'आपकी रिपोर्ट प्राप्त हो गई है।',
      submittedSub:
        'बचाव दल भेजने से पहले एक आपातकालीन समन्वयक इस घटना की समीक्षा करेगा।',
      queuedHeading: 'रिपोर्ट स्थानीय रूप से सहेजी गई है। नेटवर्क की प्रतीक्षा है।',
      queuedSub:
        'आपकी रिपोर्ट सुरक्षित कतार में है। पुनः प्रयास करने पर डुप्लिकेट रिपोर्ट नहीं बनेगी।',
      failedHeading: 'रिपोर्ट अभी भेजी नहीं जा सकी।',
      failedSub:
        'आपका विवरण स्थानीय रूप से सुरक्षित है। कृपया पुनः प्रयास करें या सीधे आपातकालीन कॉल करें।',
      offlineTitle: 'ऑफ़लाइन कतार में स्थानीय रूप से सहेजा गया।',
      retryStatusPrefix: 'प्रयास',
      retryBtn: 'पुनः प्रयास',
      retryingBtn: 'पुनः प्रयास जारी...',
      cardTitle: 'सबमिशन विवरण',
      lblReportId: 'रिपोर्ट आईडी',
      lblIncidentId: 'घटना आईडी',
      lblSource: 'रिपोर्ट प्रकार',
      lblTimestamp: 'समय',
      lblLocation: 'स्थान और विवरण',
      notAssignedYet: 'सर्वर प्रतीक्षित',
      modeSos: 'त्वरित पीड़ित SOS',
      modeEye: 'प्रत्यक्षदर्शी रिपोर्ट',
      answeredWord: 'विवरण संलग्न',
      returnHome: 'आपातकालीन होम पर लौटें',
    },
  },
};
