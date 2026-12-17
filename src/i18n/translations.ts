import { Language } from '../types/incident';

export interface TranslationDictionary {
  brandName: string;
  tagline: string;
  demoNotice: string;
  mewariNoticeTitle: string;
  mewariNoticeBody: string;
  nav: {
    home: string;
    reportIncident: string;
    myReports: string;
    safetyGuide: string;
    overview: string;
    liveIncidents: string;
    incidentMap: string;
    evidenceReports: string;
    history: string;
    settings: string;
    switchToRanger: string;
    switchToCitizen: string;
    citizenPortal: string;
    rangerCommand: string;
  };
  languageNames: {
    en: string;
    hi: string;
    mwr: string;
  };
  citizenHome: {
    regionLabel: string;
    heroHeading: string;
    heroSubheading: string;
    primaryCta: string;
    voiceCtaTitle: string;
    voiceCtaSubtitle: string;
    voiceCtaButton: string;
    quickPhotoCta: string;
    helplineLabel: string;
    helplineNumber: string;
    helplineNote: string;
    safetyTitle: string;
    safetySubtitle: string;
    safetySteps: {
      title: string;
      detail: string;
    }[];
    recentReportsTitle: string;
    recentReportsSubtitle: string;
    viewAllReports: string;
    emergencyInfoTitle: string;
    emergencyContacts: {
      office: string;
      area: string;
      contact: string;
      hours: string;
    }[];
  };
  voiceReport: {
    pageTitle: string;
    prototypeBanner: string;
    modeSosTitle: string;
    modeSosDesc: string;
    modeSightingTitle: string;
    modeSightingDesc: string;
    safetyReminder: string;
    micReady: string;
    micListening: string;
    micProcessing: string;
    micSpeaking: string;
    micCompleted: string;
    startDemoBtn: string;
    replayDemoBtn: string;
    retryBtn: string;
    nextTurnBtn: string;
    endConversationBtn: string;
    transcriptTitle: string;
    locationCardTitle: string;
    locationMandatoryNote: string;
    locationAutoTab: string;
    locationManualTab: string;
    detectLocationBtn: string;
    villageLabel: string;
    landmarkLabel: string;
    confirmLocationBtn: string;
    locationConfirmedLabel: string;
    incidentTypeLabel: string;
    urgencyLabel: string;
    submitReportBtn: string;
    submittedTitle: string;
    submittedBody: string;
    viewInReportsBtn: string;
    viewInRangerBtn: string;
  };
  ranger: {
    headerTitle: string;
    demoTag: string;
    totalIncidents: string;
    urgentIncidents: string;
    pendingVerification: string;
    resolvedIncidents: string;
    mapSectionTitle: string;
    mapSectionSubtitle: string;
    tableTitle: string;
    filterDate: string;
    filterVillage: string;
    filterUrgency: string;
    searchPlaceholder: string;
    resetFilters: string;
    noResults: string;
    openDetails: string;
  };
  incidentDetail: {
    backToCommand: string;
    reportedTime: string;
    villageLocation: string;
    description: string;
    callerInfo: string;
    transcriptTitle: string;
    evidenceTitle: string;
    aiSummaryTitle: string;
    aiDisclaimer: string;
    timelineTitle: string;
    alertCardTitle: string;
    approveAlert: string;
    rejectAlert: string;
    statusControlTitle: string;
  };
  reportsPage: {
    title: string;
    subtitle: string;
    uploadTitle: string;
    uploadHint: string;
    chooseFile: string;
    useSamplePhoto: string;
    removePhoto: string;
    formTitle: string;
    aiPlaceholderTitle: string;
    aiPlaceholderDisclaimer: string;
    compensationTitle: string;
    printPreviewBtn: string;
    downloadDraftBtn: string;
    submitEvidenceBtn: string;
    submittedBanner: string;
  };
  historyPage: {
    title: string;
    subtitle: string;
    exportBtn: string;
    responseChartTitle: string;
    categoryChartTitle: string;
    tableTitle: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    brandName: 'VanVaani',
    tagline: 'Connecting Communities. Protecting Lives.',
    demoNotice: 'Interactive Design Prototype — Demonstration data only (Gogunda & Jhadol, Udaipur). No live calls or external APIs connected.',
    mewariNoticeTitle: 'Mewari Language Content',
    mewariNoticeBody: 'Mewari translations are awaiting community review.',
    nav: {
      home: 'Home',
      reportIncident: 'Report Incident',
      myReports: 'My Reports',
      safetyGuide: 'Safety Guide',
      overview: 'Overview',
      liveIncidents: 'Live Incidents',
      incidentMap: 'Incident Map',
      evidenceReports: 'Evidence & Reports',
      history: 'History',
      settings: 'Settings',
      switchToRanger: 'Ranger View',
      switchToCitizen: 'Citizen View',
      citizenPortal: 'Citizen Portal',
      rangerCommand: 'Ranger Command',
    },
    languageNames: {
      en: 'English',
      hi: 'हिन्दी',
      mwr: 'मेवाड़ी (Draft)',
    },
    citizenHome: {
      regionLabel: 'Udaipur Rural Wildlife Safety Network · Gogunda & Jhadol',
      heroHeading: "Wildlife emergency? We're here to help.",
      heroSubheading:
        'Report a leopard sighting, livestock loss, or animal movement near your village in Hindi or English. Your report reaches the nearest Forest Range Officer immediately.',
      primaryCta: 'Report an Incident',
      voiceCtaTitle: 'Speak with VanVaani Voice Assistant',
      voiceCtaSubtitle: 'Simple guided voice questions — no typing required on mobile.',
      voiceCtaButton: 'Start Voice Report',
      quickPhotoCta: 'Upload Photo or Compensation Draft',
      helplineLabel: '24x7 Forest Emergency Helpline',
      helplineNumber: '1926 (Toll-Free Demo)',
      helplineNote: 'Direct control room line for Udaipur North-West Range',
      safetyTitle: 'Immediate Safety Guidance',
      safetySubtitle: 'Calm, practical steps while the forest response team is on the way.',
      safetySteps: [
        {
          title: '1. Move inside secure shelter',
          detail: 'Bring children and elders indoors. Secure goats and cattle inside a closed stone or thorn enclosure with lights on.',
        },
        {
          title: '2. Keep clear and do not photograph or corner',
          detail: 'Never approach, chase, throw stones, gather a crowd, or attempt to photograph a leopard. Maintain at least 100 meters distance and leave an exit corridor toward the hills.',
        },
        {
          title: '3. Use light and steady sound',
          detail: 'Keep porch lights or a bright torch aimed toward the perimeter and alert neighbours calmly via phone rather than walking dark trails alone.',
        },
      ],
      recentReportsTitle: 'Recent Village Reports Status',
      recentReportsSubtitle: 'Track current verification and patrol dispatch updates.',
      viewAllReports: 'Open Reports & Forms',
      emergencyInfoTitle: 'Local Range & Emergency Contacts (Demo)',
      emergencyContacts: [
        {
          office: 'Gogunda Range Office',
          area: 'Gogunda, Sayra & Bagrunda Gram Panchayats',
          contact: '+91 294 240 XXXX (Demo)',
          hours: '24-Hour Quick Response Team',
        },
        {
          office: 'Jhadol Range Control',
          area: 'Jhadol, Phalasiya & Kotra Forest Belt',
          contact: '+91 2954 22 XXXX (Demo)',
          hours: '24-Hour Patrol Desk',
        },
        {
          office: 'District Veterinary Rescue Unit',
          area: 'Udaipur Division Wildlife Transit Care',
          contact: '1926 · Ext. 2 (Demo)',
          hours: 'On-Call Tranquilization & Rescue',
        },
      ],
    },
    voiceReport: {
      pageTitle: 'Voice Incident Reporting',
      prototypeBanner: 'Visual Voice Prototype — Tap the microphone or run the scripted Hindi/English demo conversation. No live audio or external API is connected.',
      modeSosTitle: 'SOS / Immediate Emergency',
      modeSosDesc: 'Animal near home, livestock enclosure, or human injury risk.',
      modeSightingTitle: 'Normal Wildlife Sighting',
      modeSightingDesc: 'Distant corridor crossing or old pugmarks with no active danger.',
      safetyReminder: 'Stay indoors or at a safe distance. Never approach, chase, or attempt to photograph wild animals.',
      micReady: 'Ready — Tap microphone to test demo states',
      micListening: 'Listening — Capturing caller speech (Demo State)',
      micProcessing: 'Processing — Extracting village, landmark & urgency (Demo State)',
      micSpeaking: 'Speaking — Assistant responding in Hindi / English (Demo State)',
      micCompleted: 'Completed — Demo transcript finished. Confirm location below to submit.',
      startDemoBtn: 'Start Scripted Demo',
      replayDemoBtn: 'Replay Conversation',
      retryBtn: 'Retry / Reset',
      nextTurnBtn: 'Next Turn',
      endConversationBtn: 'End & Submit Report',
      transcriptTitle: 'Conversation Transcript',
      locationCardTitle: 'Location Confirmation (Required)',
      locationMandatoryNote: 'Confirm your village or GPS location below before submitting the report.',
      locationAutoTab: 'Real Device GPS',
      locationManualTab: 'Manual Selection',
      detectLocationBtn: 'Detect My Location',
      villageLabel: 'Village / Tehsil',
      landmarkLabel: 'Nearest Landmark / Bara / Trail',
      confirmLocationBtn: 'Confirm Location',
      locationConfirmedLabel: 'Location Confirmed for Dispatch',
      incidentTypeLabel: 'Incident Type',
      urgencyLabel: 'Urgency Level',
      submitReportBtn: 'Send Report to Range Officer',
      submittedTitle: 'Incident Logged in Demo Queue',
      submittedBody: 'Your demonstration report has been added to the Ranger Command Centre and Citizen status list.',
      viewInReportsBtn: 'Open Evidence & Compensation Form',
      viewInRangerBtn: 'Inspect in Ranger Command',
    },
    ranger: {
      headerTitle: 'Ranger Command Centre',
      demoTag: 'Demonstration Data · Udaipur West Circle',
      totalIncidents: 'Total Incidents',
      urgentIncidents: 'Urgent Incidents',
      pendingVerification: 'Pending Verification',
      resolvedIncidents: 'Resolved Incidents',
      mapSectionTitle: 'Gogunda & Jhadol Corridor Map',
      mapSectionSubtitle: 'Select a marker to inspect village coordinates and incident urgency.',
      tableTitle: 'Incident Dispatch Queue',
      filterDate: 'Date Range',
      filterVillage: 'Village',
      filterUrgency: 'Urgency',
      searchPlaceholder: 'Search ID, village, or caller...',
      resetFilters: 'Reset Filters',
      noResults: 'No demonstration incidents match the selected filters.',
      openDetails: 'Inspect',
    },
    incidentDetail: {
      backToCommand: 'Back to Command Centre',
      reportedTime: 'Reported Time',
      villageLocation: 'Village & Coordinates',
      description: 'Incident Summary',
      callerInfo: 'Caller Information (Demo)',
      transcriptTitle: 'Voice Conversation Transcript',
      evidenceTitle: 'Uploaded Field Evidence',
      aiSummaryTitle: 'Preliminary Observation Summary',
      aiDisclaimer: 'Automated preliminary note for triage only — NOT confirmed wildlife species identification. Field verification by Range Officer required.',
      timelineTitle: 'Response Timeline',
      alertCardTitle: 'Suggested Nearby-Area Community Alert',
      approveAlert: 'Approve Alert Broadcast',
      rejectAlert: 'Reject Alert',
      statusControlTitle: 'Update Response Status',
    },
    reportsPage: {
      title: 'Evidence Upload & Compensation Draft',
      subtitle: 'Attach field photographs, review preliminary observation notes, and generate a Rajasthan Forest Department ex-gratia application preview.',
      uploadTitle: 'Field Evidence Photograph',
      uploadHint: 'Drag and drop a field photo (JPG, PNG) here, or select a file from your device.',
      chooseFile: 'Choose Photo',
      useSamplePhoto: 'Load Sample Field Photo',
      removePhoto: 'Remove',
      formTitle: 'Incident Information',
      aiPlaceholderTitle: 'AI Observation Placeholder',
      aiPlaceholderDisclaimer: 'Placeholder only: Visual notes are not confirmed wildlife identification and do not replace Forest Department panchnama inspection.',
      compensationTitle: 'Compensation Application Draft Preview',
      printPreviewBtn: 'Print / Save PDF',
      downloadDraftBtn: 'Download Draft',
      submitEvidenceBtn: 'Save Report & Update Status',
      submittedBanner: 'Report validated and saved to local demonstration records.',
    },
    historyPage: {
      title: 'Incident History & Analytics',
      subtitle: 'Review historical response times, category patterns, and export demonstration records across Gogunda and Jhadol ranges.',
      exportBtn: 'Export CSV Report',
      responseChartTitle: 'Average Response Time by Village (Minutes)',
      categoryChartTitle: 'Incident Category Distribution',
      tableTitle: 'Historical Incident Log',
    },
  },
  hi: {
    brandName: 'वनवाणी (VanVaani)',
    tagline: 'समुदायों को जोड़ना। जीवन की सुरक्षा करना।',
    demoNotice: 'इंटरैक्टिव डिज़ाइन प्रोटोटाइप — केवल डेमो डेटा (गोगुन्दा व झाड़ोल, उदयपुर)। कोई वास्तविक कॉल या बाहरी API जुड़ा नहीं है।',
    mewariNoticeTitle: 'मेवाड़ी भाषा सामग्री',
    mewariNoticeBody: 'मेवाड़ी अनुवाद सामुदायिक समीक्षा के अधीन है।',
    nav: {
      home: 'होम',
      reportIncident: 'घटना दर्ज करें',
      myReports: 'मेरी रिपोर्ट्स',
      safetyGuide: 'सुरक्षा गाइड',
      overview: 'ओवरव्यू',
      liveIncidents: 'लाइव घटनाएँ',
      incidentMap: 'घटना मानचित्र',
      evidenceReports: 'साक्ष्य व रिपोर्ट',
      history: 'इतिहास',
      settings: 'सेटिंग्स',
      switchToRanger: 'रेंजर व्यू',
      switchToCitizen: 'नागरिक व्यू',
      citizenPortal: 'नागरिक पोर्टल',
      rangerCommand: 'रेंजर कमांड',
    },
    languageNames: {
      en: 'English',
      hi: 'हिन्दी',
      mwr: 'मेवाड़ी (ड्राफ्ट)',
    },
    citizenHome: {
      regionLabel: 'उदयपुर ग्रामीण वन्यजीव सुरक्षा नेटवर्क · गोगुन्दा व झाड़ोल',
      heroHeading: 'वन्यजीव से जुड़ी आपात स्थिति? हम मदद के लिए हैं।',
      heroSubheading:
        'अपने गाँव के पास तेंदुए के दिखने, मवेशी नुकसान या वन्यजीव हलचल की सूचना हिन्दी या अंग्रेज़ी में दें। आपकी रिपोर्ट तुरंत निकटतम वन रेंज अधिकारी तक पहुँचती है।',
      primaryCta: 'घटना की रिपोर्ट करें',
      voiceCtaTitle: 'वनवाणी वॉइस असिस्टेंट से बात करें',
      voiceCtaSubtitle: 'सरल बोलकर सवाल-जवाब — मोबाइल पर टाइप करने की आवश्यकता नहीं।',
      voiceCtaButton: 'वॉइस रिपोर्ट शुरू करें',
      quickPhotoCta: 'फोटो अपलोड व मुआवजा ड्राफ्ट',
      helplineLabel: '24x7 वन आपातकालीन हेल्पलाइन',
      helplineNumber: '1926 (टोल-फ्री डेमो)',
      helplineNote: 'उदयपुर उत्तर-पश्चिम रेंज कंट्रोल रूम',
      safetyTitle: 'तत्काल सुरक्षा निर्देश',
      safetySubtitle: 'वन विभाग की टीम पहुँचने तक शांत और सुरक्षित कदम अपनाएँ।',
      safetySteps: [
        {
          title: '1. सुरक्षित घर या बाड़े के भीतर रहें',
          detail: 'बच्चों और बुजुर्गों को घर के अंदर रखें। बकरियों और मवेशियों को बंद बाड़े में रखें और बाहर रोशनी चालू रखें।',
        },
        {
          title: '2. पास न जाएँ, फ़ोटो न लें और रास्ता न रोकें',
          detail: 'तेंदुए के पास न जाएँ, पीछा न करें, फ़ोटो लेने का प्रयास न करें और भीड़ जमा न करें। कम से कम 100 मीटर की दूरी रखें और पहाड़ी की ओर रास्ता खुला छोड़ें।',
        },
        {
          title: '3. रोशनी और फोन से सतर्क करें',
          detail: 'अंधेरे रास्ते पर अकेले न चलें। टॉर्च जलाएँ और आसपास के पड़ोसियों को फोन द्वारा शांति से सूचित करें।',
        },
      ],
      recentReportsTitle: 'हाल की ग्रामीण रिपोर्ट स्थिति',
      recentReportsSubtitle: 'सत्यापन और गश्ती दल की वर्तमान स्थिति देखें।',
      viewAllReports: 'रिपोर्ट्स और फॉर्म खोलें',
      emergencyInfoTitle: 'स्थानीय रेंज व आपातकालीन संपर्क (डेमो)',
      emergencyContacts: [
        {
          office: 'गोगुन्दा रेंज कार्यालय',
          area: 'गोगुन्दा, सायरा व बगरूंदा ग्राम पंचायत',
          contact: '+91 294 240 XXXX (डेमो)',
          hours: '24 घंटे त्वरित प्रतिक्रिया दल',
        },
        {
          office: 'झाड़ोल रेंज कंट्रोल',
          area: 'झाड़ोल, फलासिया व कोटड़ा वन क्षेत्र',
          contact: '+91 2954 22 XXXX (डेमो)',
          hours: '24 घंटे गश्त डेस्क',
        },
        {
          office: 'जिला पशु चिकित्सा बचाव इकाई',
          area: 'उदयपुर संभाग वन्यजीव ट्रांजिट केयर',
          contact: '1926 · एक्सटेंशन 2 (डेमो)',
          hours: 'ऑन-कॉल रेस्क्यू टीम',
        },
      ],
    },
    voiceReport: {
      pageTitle: 'वॉइस घटना रिपोर्टिंग',
      prototypeBanner: 'विज़ुअल वॉइस प्रोटोटाइप — माइक्रोफोन दबाएँ या हिन्दी/अंग्रेज़ी डेमो बातचीत चलाएँ। वास्तविक माइक या बाहरी API जुड़ा नहीं है।',
      modeSosTitle: 'SOS / तत्काल आपातकाल',
      modeSosDesc: 'घर या बाड़े के पास वन्यजीव, या किसी के घायल होने का खतरा।',
      modeSightingTitle: 'सामान्य वन्यजीव दर्शन',
      modeSightingDesc: 'दूर सड़क पार करते देखना या पुराने पदचिह्न, तत्काल खतरा नहीं।',
      safetyReminder: 'घर के अंदर या सुरक्षित दूरी पर रहें। वन्यजीव के पास न जाएँ और फ़ोटो लेने का प्रयास न करें।',
      micReady: 'तैयार — डेमो स्थिति देखने के लिए माइक दबाएँ',
      micListening: 'सुन रहा है — कॉलर की बात सुनी जा रही है (डेमो स्थिति)',
      micProcessing: 'प्रोसेसिंग — गाँव और तात्कालिकता समझी जा रही है (डेमो स्थिति)',
      micSpeaking: 'बोल रहा है — सहायक हिन्दी / अंग्रेज़ी में उत्तर दे रहा है (डेमो स्थिति)',
      micCompleted: 'पूर्ण — डेमो बातचीत समाप्त। रिपोर्ट भेजने के लिए नीचे स्थान की पुष्टि करें।',
      startDemoBtn: 'डेमो बातचीत शुरू करें',
      replayDemoBtn: 'दोबारा चलाएँ',
      retryBtn: 'रीसेट / पुनः प्रयास',
      nextTurnBtn: 'अगला संवाद',
      endConversationBtn: 'बातचीत समाप्त कर रिपोर्ट भेजें',
      transcriptTitle: 'बातचीत विवरण',
      locationCardTitle: 'स्थान की पुष्टि (अनिवार्य)',
      locationMandatoryNote: 'रिपोर्ट सबमिट करने से पहले कृपया अपना गाँव या GPS स्थान पुष्ट करें।',
      locationAutoTab: 'वास्तविक डिवाइस GPS',
      locationManualTab: 'मैन्युअल चयन',
      detectLocationBtn: 'मेरा स्थान पहचानें',
      villageLabel: 'गाँव / तहसील',
      landmarkLabel: 'निकटतम स्थान / बाड़ा / मार्ग',
      confirmLocationBtn: 'स्थान की पुष्टि करें',
      locationConfirmedLabel: 'डिस्पैच के लिए स्थान पुष्ट',
      incidentTypeLabel: 'घटना का प्रकार',
      urgencyLabel: 'तात्कालिकता स्तर',
      submitReportBtn: 'रेंज अधिकारी को रिपोर्ट भेजें',
      submittedTitle: 'डेमो कतार में रिपोर्ट दर्ज हो गई',
      submittedBody: 'आपकी डेमो रिपोर्ट रेंजर कमांड सेंटर और नागरिक सूची में जोड़ दी गई है।',
      viewInReportsBtn: 'साक्ष्य व मुआवजा फॉर्म खोलें',
      viewInRangerBtn: 'रेंजर कमांड में देखें',
    },
    ranger: {
      headerTitle: 'रेंजर कमांड सेंटर',
      demoTag: 'डेमो डेटा · उदयपुर पश्चिम सर्कल',
      totalIncidents: 'कुल घटनाएँ',
      urgentIncidents: 'अति-आवश्यक घटनाएँ',
      pendingVerification: 'सत्यापन लंबित',
      resolvedIncidents: 'निस्तारित घटनाएँ',
      mapSectionTitle: 'गोगुन्दा व झाड़ोल कॉरिडोर मानचित्र',
      mapSectionSubtitle: 'गाँव के निर्देशांक और तात्कालिकता देखने के लिए किसी बिंदु पर क्लिक करें।',
      tableTitle: 'घटना डिस्पैच कतार',
      filterDate: 'दिनांक अवधि',
      filterVillage: 'गाँव',
      filterUrgency: 'तात्कालिकता',
      searchPlaceholder: 'आईडी, गाँव या कॉलर खोजें...',
      resetFilters: 'फ़िल्टर रीसेट करें',
      noResults: 'चयनित फ़िल्टर से कोई डेमो घटना नहीं मिली।',
      openDetails: 'विवरण देखें',
    },
    incidentDetail: {
      backToCommand: 'कमांड सेंटर पर वापस जाएँ',
      reportedTime: 'रिपोर्ट समय',
      villageLocation: 'गाँव व निर्देशांक',
      description: 'घटना सारांश',
      callerInfo: 'कॉलर जानकारी (डेमो)',
      transcriptTitle: 'वॉइस बातचीत विवरण',
      evidenceTitle: 'अपलोड किए गए क्षेत्रीय साक्ष्य',
      aiSummaryTitle: 'प्रारंभिक अवलोकन सारांश',
      aiDisclaimer: 'केवल प्रारंभिक सहायता हेतु नोट — यह वन्यजीव की पुष्ट पहचान नहीं है। रेंज अधिकारी द्वारा स्थलीय जांच आवश्यक है।',
      timelineTitle: 'प्रतिक्रिया समयरेखा',
      alertCardTitle: 'सुझावित निकटवर्ती ग्राम चेतावनी',
      approveAlert: 'चेतावनी प्रसारित करें (स्वीकृत)',
      rejectAlert: 'चेतावनी अस्वीकार करें',
      statusControlTitle: 'प्रतिक्रिया स्थिति अपडेट करें',
    },
    reportsPage: {
      title: 'साक्ष्य अपलोड व मुआवजा ड्राफ्ट',
      subtitle: 'फ़ील्ड फ़ोटो संलग्न करें, प्रारंभिक अवलोकन नोट देखें, और राजस्थान वन विभाग अनुग्रह सहायता आवेदन का पूर्वावलोकन तैयार करें।',
      uploadTitle: 'फ़ील्ड साक्ष्य फ़ोटो',
      uploadHint: 'फ़ील्ड फ़ोटो (JPG, PNG) यहाँ खींचें या अपने डिवाइस से चुनें।',
      chooseFile: 'फ़ोटो चुनें',
      useSamplePhoto: 'सैंपल फ़ील्ड फ़ोटो लोड करें',
      removePhoto: 'हटाएँ',
      formTitle: 'घटना जानकारी फॉर्म',
      aiPlaceholderTitle: 'AI अवलोकन प्लेसहोल्डर',
      aiPlaceholderDisclaimer: 'केवल प्लेसहोल्डर: दृश्य टिप्पणियाँ वन्यजीव की पुष्ट पहचान नहीं हैं और वन विभाग के पंचनामा का स्थान नहीं लेतीं।',
      compensationTitle: 'मुआवजा आवेदन ड्राफ्ट पूर्वावलोकन',
      printPreviewBtn: 'प्रिंट / PDF सहेजें',
      downloadDraftBtn: 'ड्राफ्ट डाउनलोड करें',
      submitEvidenceBtn: 'रिपोर्ट सहेजें',
      submittedBanner: 'रिपोर्ट सत्यापित होकर स्थानीय डेमो रिकॉर्ड में सहेजी गई।',
    },
    historyPage: {
      title: 'घटना इतिहास व विश्लेषण',
      subtitle: 'गोगुन्दा और झाड़ोल रेंज में ऐतिहासिक प्रतिक्रिया समय, श्रेणी वितरण और डेमो रिकॉर्ड निर्यात देखें।',
      exportBtn: 'CSV रिपोर्ट निर्यात करें',
      responseChartTitle: 'गाँव अनुसार औसत प्रतिक्रिया समय (मिनट)',
      categoryChartTitle: 'घटना श्रेणी वितरण',
      tableTitle: 'ऐतिहासिक घटना लॉग',
    },
  },
  mwr: {
    brandName: 'VanVaani (मेवाड़ी — समीक्षा ड्राफ्ट)',
    tagline: 'Connecting Communities. Protecting Lives. [Mewari Review Placeholder]',
    demoNotice: 'Mewari Language Content Placeholder — Verified Mewari translations will be populated only after community linguistic review.',
    mewariNoticeTitle: 'Mewari Dialect Content Placeholder (Pending Review)',
    mewariNoticeBody:
      'To avoid inaccurate dialect translations, unreviewed Mewari phrasing is not auto-generated. Verified sample greetings are clearly labelled below; remaining labels display English/Hindi review placeholders.',
    nav: {
      home: 'Home [Mewari Review]',
      reportIncident: 'Report Incident [Mewari Review]',
      myReports: 'My Reports [Mewari Review]',
      safetyGuide: 'Safety Guide [Mewari Review]',
      overview: 'Overview [Mewari]',
      liveIncidents: 'Live Incidents',
      incidentMap: 'Incident Map',
      evidenceReports: 'Evidence & Reports',
      history: 'History',
      settings: 'Settings',
      switchToRanger: 'Ranger View',
      switchToCitizen: 'Citizen View',
      citizenPortal: 'Citizen Portal',
      rangerCommand: 'Ranger Command',
    },
    languageNames: {
      en: 'English',
      hi: 'हिन्दी',
      mwr: 'मेवाड़ी (Placeholder)',
    },
    citizenHome: {
      regionLabel: 'Udaipur Rural Network · Mewari Content Placeholder (Pending Review)',
      heroHeading: 'राम-राम सा — [Mewari Hero Headline Placeholder: Wildlife emergency? We are here to help.]',
      heroSubheading:
        '[Pending Mewari Linguistic Review] Sample verified greeting: "राम-राम सा, थारे गाँव के पास कोई वन्यजीव दिखे तो तुरंत बताओ।" Full Mewari guidance is awaiting community review.',
      primaryCta: 'Report an Incident [Mewari Placeholder]',
      voiceCtaTitle: 'VanVaani Voice Assistant [Mewari Placeholder]',
      voiceCtaSubtitle: 'Mewari audio prompts will appear here after community review.',
      voiceCtaButton: 'Start Voice Report',
      quickPhotoCta: 'Upload Photo / Compensation Draft [Placeholder]',
      helplineLabel: '24x7 Helpline [Mewari Placeholder]',
      helplineNumber: '1926 (Demo)',
      helplineNote: 'Udaipur Range Control Room',
      safetyTitle: 'Safety Guidance [Mewari Review Pending]',
      safetySubtitle: 'English/Hindi verified safety steps shown until Mewari review is finalized.',
      safetySteps: [
        {
          title: '1. Stay inside secure shelter [Review Pending]',
          detail: 'Move family and livestock inside enclosed shelter and keep perimeter lights on.',
        },
        {
          title: '2. Keep distance [Review Pending]',
          detail: 'Do not crowd or corner wildlife. Maintain safe distance and keep an exit path clear.',
        },
        {
          title: '3. Alert neighbours safely [Review Pending]',
          detail: 'Use a torch and contact neighbours or Forest Helpline 1926 by phone.',
        },
      ],
      recentReportsTitle: 'Recent Village Reports [Mewari Placeholder]',
      recentReportsSubtitle: 'Status updates shown in reference English/Hindi pending dialect approval.',
      viewAllReports: 'Open Reports & Forms',
      emergencyInfoTitle: 'Local Range Contacts (Demo)',
      emergencyContacts: [
        {
          office: 'Gogunda Range Office',
          area: 'Gogunda, Sayra & Bagrunda',
          contact: '+91 294 240 XXXX (Demo)',
          hours: '24-Hour Quick Response Team',
        },
        {
          office: 'Jhadol Range Control',
          area: 'Jhadol, Phalasiya & Kotra',
          contact: '+91 2954 22 XXXX (Demo)',
          hours: '24-Hour Patrol Desk',
        },
        {
          office: 'District Veterinary Rescue Unit',
          area: 'Udaipur Division Wildlife Transit Care',
          contact: '1926 · Ext. 2 (Demo)',
          hours: 'On-Call Rescue Team',
        },
      ],
    },
    voiceReport: {
      pageTitle: 'Voice Reporting [Mewari Placeholder]',
      prototypeBanner: 'Mewari voice prompts are awaiting linguistic review. Scripted demo transcript uses verified Hindi/English reference lines.',
      modeSosTitle: 'SOS / Immediate Emergency [Placeholder]',
      modeSosDesc: 'Immediate threat near home or enclosure.',
      modeSightingTitle: 'Normal Wildlife Sighting [Placeholder]',
      modeSightingDesc: 'Distant sighting or tracks, no immediate threat.',
      safetyReminder: 'Stay inside safe shelter. Never approach or photograph wild animals.',
      micReady: 'Ready (Mewari audio pending review)',
      micListening: 'Listening (Demo State)',
      micProcessing: 'Processing (Demo State)',
      micSpeaking: 'Speaking reference prompt (Demo State)',
      micCompleted: 'Completed — Confirm location below to submit.',
      startDemoBtn: 'Start Scripted Demo',
      replayDemoBtn: 'Replay Conversation',
      retryBtn: 'Retry / Reset',
      nextTurnBtn: 'Next Turn',
      endConversationBtn: 'End & Submit Report',
      transcriptTitle: 'Transcript (Reference Hindi/English · Mewari Pending)',
      locationCardTitle: 'Location Confirmation (Required)',
      locationMandatoryNote: 'Confirm village or GPS location before submitting.',
      locationAutoTab: 'Real Device GPS',
      locationManualTab: 'Manual Selection',
      detectLocationBtn: 'Detect My Location',
      villageLabel: 'Village / Tehsil',
      landmarkLabel: 'Nearest Landmark',
      confirmLocationBtn: 'Confirm Location',
      locationConfirmedLabel: 'Location Confirmed',
      incidentTypeLabel: 'Incident Type',
      urgencyLabel: 'Urgency Level',
      submitReportBtn: 'Send Report to Range Officer',
      submittedTitle: 'Incident Logged in Demo Queue',
      submittedBody: 'Report saved to demonstration state.',
      viewInReportsBtn: 'Open Evidence & Compensation Form',
      viewInRangerBtn: 'Inspect in Ranger Command',
    },
    ranger: {
      headerTitle: 'Ranger Command Centre',
      demoTag: 'Demonstration Data · Mewari UI Pending Review',
      totalIncidents: 'Total Incidents',
      urgentIncidents: 'Urgent Incidents',
      pendingVerification: 'Pending Verification',
      resolvedIncidents: 'Resolved Incidents',
      mapSectionTitle: 'Gogunda & Jhadol Corridor Map',
      mapSectionSubtitle: 'Select a marker to inspect village coordinates.',
      tableTitle: 'Incident Dispatch Queue',
      filterDate: 'Date Range',
      filterVillage: 'Village',
      filterUrgency: 'Urgency',
      searchPlaceholder: 'Search ID or village...',
      resetFilters: 'Reset Filters',
      noResults: 'No demonstration incidents match the selected filters.',
      openDetails: 'Inspect',
    },
    incidentDetail: {
      backToCommand: 'Back to Command Centre',
      reportedTime: 'Reported Time',
      villageLocation: 'Village & Coordinates',
      description: 'Incident Summary',
      callerInfo: 'Caller Information (Demo)',
      transcriptTitle: 'Conversation Transcript',
      evidenceTitle: 'Uploaded Field Evidence',
      aiSummaryTitle: 'Preliminary Observation Summary',
      aiDisclaimer: 'Automated preliminary note only — NOT confirmed species identification.',
      timelineTitle: 'Response Timeline',
      alertCardTitle: 'Suggested Nearby-Area Alert',
      approveAlert: 'Approve Alert Broadcast',
      rejectAlert: 'Reject Alert',
      statusControlTitle: 'Update Response Status',
    },
    reportsPage: {
      title: 'Evidence & Compensation Draft [Mewari Placeholder]',
      subtitle: 'Reference English/Hindi labels active pending Mewari translation review.',
      uploadTitle: 'Field Evidence Photograph',
      uploadHint: 'Drag and drop a field photo here or browse device.',
      chooseFile: 'Choose Photo',
      useSamplePhoto: 'Load Sample Field Photo',
      removePhoto: 'Remove',
      formTitle: 'Incident Information',
      aiPlaceholderTitle: 'AI Observation Placeholder',
      aiPlaceholderDisclaimer: 'Placeholder only: Not confirmed wildlife identification.',
      compensationTitle: 'Compensation Application Draft Preview',
      printPreviewBtn: 'Print / Save PDF',
      downloadDraftBtn: 'Download Draft',
      submitEvidenceBtn: 'Save Report & Update Status',
      submittedBanner: 'Report saved to demonstration records.',
    },
    historyPage: {
      title: 'Incident History [Mewari Placeholder]',
      subtitle: 'Historical demonstration metrics across Gogunda & Jhadol.',
      exportBtn: 'Export CSV Report',
      responseChartTitle: 'Average Response Time by Village (Minutes)',
      categoryChartTitle: 'Incident Category Distribution',
      tableTitle: 'Historical Incident Log',
    },
  },
};
