// Security-flow interface text. Seller-authored content is never translated here.
const copy = {
  en: {
    resetPassword: "Customers: 8–200 characters. Staff: 15–200 characters. Avoid common or repeated passwords.",
    password: 'Use 15–200 characters. Avoid common or repeated passwords.',
    customerPassword: 'Use 8–200 characters. Avoid common or repeated passwords.',
    passwordError: 'Use a password with 15–200 characters that is not common or repeated.',
    customerPasswordError: 'Use a password with 8–200 characters that is not common or repeated.',
    passwordChangeError: 'Check your current password and use a new password with 15–200 characters that is not common or repeated.',
    customerPasswordChangeError: 'Check your current password and use a new password with 8–200 characters that is not common or repeated.',
    lookupIntro: 'Enter your order number and checkout email. Sign in for an account order. For a guest order, use the checkout browser or your saved private access code.',
    lookupProtection: 'Order details require proof of access as well as matching order and email details.',
    guestAccess: 'Guest order access code (if saved)',
    guestHelp: 'Leave this blank when using the browser where you placed the guest order. Keep access codes private.',
    accessCode: 'Private order access code',
    saveCode: 'Keep this code private. Save it securely to open this guest order on another browser. Anyone with this code and your order details can access the order.'
  },
  kmr: {
    resetPassword: "کڕیاران: ٨–٢٠٠ پیت. کارمەندان: ١٥–٢٠٠ پیت. پەیڤێن نهێنی یێن ناسکری یان دووبارە بکار نەینە.",
    password: '١٥–٢٠٠ پیتان بکاربینە. پەیڤێن نهێنی یێن ناسکری یان دووبارە بکار نەینە.',
    customerPassword: '٨–٢٠٠ پیتان بکاربینە. پەیڤێن نهێنی یێن ناسکری یان دووبارە بکار نەینە.',
    passwordError: 'پەیڤەکا نهێنی یا ١٥–٢٠٠ پیتان بکاربینە کو ناسکری یان دووبارە نەبیت.',
    customerPasswordError: 'پەیڤەکا نهێنی یا ٨–٢٠٠ پیتان بکاربینە کو ناسکری یان دووبارە نەبیت.',
    passwordChangeError: 'پەیڤا نهێنی یا نوکە بپشکنە و پەیڤەکا نهێنی یا نوو ژ ١٥–٢٠٠ پیتان هەلبژێرە کو ناسکری یان دووبارە نەبیت.',
    customerPasswordChangeError: 'پەیڤا نهێنی یا نوکە بپشکنە و پەیڤەکا نهێنی یا نوو ژ ٨–٢٠٠ پیتان هەلبژێرە کو ناسکری یان دووبارە نەبیت.',
    lookupIntro: 'ژمارا داخوازیێ و ئیمەیلا کڕینێ بنڤیسە. بۆ داخوازیا هەژمارا خۆ بچۆ ژوور. بۆ داخوازیا میڤان، وێبگەڕا کڕینێ یان کۆدێ تایبەتێ پاراستی بکاربینە.',
    lookupProtection: 'بۆ دیتنا وردەکارییان، دڤێت ژمارا داخوازیێ، ئیمەیل و مافێ دەستگەهشتنێ بهێنە پشتڕاستکرن.',
    guestAccess: 'کۆدێ دەستگەهشتنا داخوازیا میڤان (ئەگەر تە پاراستیە)',
    guestHelp: 'ئەگەر هەمان وێبگەڕا کڕینێ بکار دئینی، ڤێ خانێ ڤالا بهێلە. کۆدان نهێنی بپارێزە.',
    accessCode: 'کۆدێ تایبەتێ دەستگەهشتنا داخوازیێ',
    saveCode: 'ڤی کۆدی نهێنی بپارێزە و ب سەلامەتی خەزن بکە دا داخوازیا میڤان ل وێبگەڕەکا دی ڤەکەی. هەر کەسێ کۆد و وردەکاریێن داخوازیا تە هەبن، دکاریت داخوازیێ ببینیت.'
  },
  ckb: {
    resetPassword: "کڕیاران: ٨–٢٠٠ پیت. کارمەندان: ١٥–٢٠٠ پیت. وشەی نهێنیی باو یان دووبارەبووەوە بەکارمەهێنە.",
    password: '١٥–٢٠٠ پیت بەکاربهێنە. وشەی نهێنیی باو یان دووبارەبووەوە بەکارمەهێنە.',
    customerPassword: '٨–٢٠٠ پیت بەکاربهێنە. وشەی نهێنیی باو یان دووبارەبووەوە بەکارمەهێنە.',
    passwordError: 'وشەی نهێنییەکی ١٥–٢٠٠ پیتی بەکاربهێنە کە باو یان دووبارەبووەوە نەبێت.',
    customerPasswordError: 'وشەی نهێنییەکی ٨–٢٠٠ پیتی بەکاربهێنە کە باو یان دووبارەبووەوە نەبێت.',
    passwordChangeError: 'وشەی نهێنیی ئێستات بپشکنە و وشەیەکی نوێی ١٥–٢٠٠ پیتی بەکاربهێنە کە باو یان دووبارەبووەوە نەبێت.',
    customerPasswordChangeError: 'وشەی نهێنیی ئێستات بپشکنە و وشەیەکی نوێی ٨–٢٠٠ پیتی بەکاربهێنە کە باو یان دووبارەبووەوە نەبێت.',
    lookupIntro: 'ژمارەی داواکاری و ئیمەیڵی کاتی کڕین بنووسە. بۆ داواکاریی هەژمارەکەت بچۆ ژوورەوە. بۆ داواکاریی میوان، وێبگەڕی کاتی کڕین یان کۆدی تایبەتیی پاشەکەوتکراوت بەکاربهێنە.',
    lookupProtection: 'بۆ بینینی وردەکارییەکان، جگە لە ژمارە و ئیمەیڵی دروست، پێویستە مافی دەستگەیشتن پشتڕاست بکرێتەوە.',
    guestAccess: 'کۆدی دەستگەیشتن بە داواکاریی میوان (ئەگەر پاشەکەوتت کردووە)',
    guestHelp: 'ئەگەر هەمان وێبگەڕی کاتی کڕین بەکاردەهێنیت، ئەمە بە بەتاڵی جێبهێڵە. کۆدەکە نهێنی بپارێزە.',
    accessCode: 'کۆدی تایبەتیی دەستگەیشتن بە داواکاری',
    saveCode: 'ئەم کۆدە نهێنی بپارێزە. بە سەلامەتی پاشەکەوتی بکە بۆ کردنەوەی داواکاریی میوان لە وێبگەڕێکی تر. هەر کەسێک ئەم کۆدە و وردەکاریی داواکارییەکەت هەبێت، دەتوانێت داواکارییەکە ببینێت.'
  },
  ar: {
    resetPassword: "العملاء: 8–200 حرفًا. الموظفون: 15–200 حرفًا. تجنب كلمات المرور الشائعة أو المتكررة.",
    password: 'استخدم 15–200 حرفًا. تجنب كلمات المرور الشائعة أو المتكررة.',
    customerPassword: 'استخدم 8–200 حرفًا. تجنب كلمات المرور الشائعة أو المتكررة.',
    passwordError: 'استخدم كلمة مرور من 15–200 حرفًا غير شائعة أو متكررة.',
    customerPasswordError: 'استخدم كلمة مرور من 8–200 حرفًا غير شائعة أو متكررة.',
    passwordChangeError: 'تحقق من كلمة مرورك الحالية واستخدم كلمة جديدة من 15–200 حرفًا غير شائعة أو متكررة.',
    customerPasswordChangeError: 'تحقق من كلمة مرورك الحالية واستخدم كلمة جديدة من 8–200 حرفًا غير شائعة أو متكررة.',
    lookupIntro: 'أدخل رقم الطلب والبريد المستخدم عند الشراء. سجّل الدخول لطلب حسابك. لطلب ضيف، استخدم متصفح الشراء أو رمز الوصول الخاص المحفوظ.',
    lookupProtection: 'تتطلب تفاصيل الطلب إثبات الوصول إلى جانب تطابق رقم الطلب والبريد الإلكتروني.',
    guestAccess: 'رمز الوصول لطلب الضيف (إن كان محفوظًا)',
    guestHelp: 'اتركه فارغًا إذا كنت تستخدم المتصفح الذي أجريت منه طلب الضيف. حافظ على سرية الرموز.',
    accessCode: 'رمز الوصول الخاص بالطلب',
    saveCode: 'حافظ على سرية هذا الرمز واحفظه بأمان لفتح طلب الضيف في متصفح آخر. يمكن لمن لديه الرمز وتفاصيل طلبك الوصول إلى الطلب.'
  },
  nl: {
    resetPassword: "Klanten: 8–200 tekens. Medewerkers: 15–200 tekens. Vermijd veelgebruikte of herhaalde wachtwoorden.",
    password: 'Gebruik 15–200 tekens. Vermijd veelgebruikte of herhaalde wachtwoorden.',
    customerPassword: 'Gebruik 8–200 tekens. Vermijd veelgebruikte of herhaalde wachtwoorden.',
    passwordError: 'Gebruik een wachtwoord van 15–200 tekens dat niet veelgebruikt of herhaald is.',
    customerPasswordError: 'Gebruik een wachtwoord van 8–200 tekens dat niet veelgebruikt of herhaald is.',
    passwordChangeError: 'Controleer je huidige wachtwoord en gebruik een nieuw wachtwoord van 15–200 tekens dat niet veelgebruikt of herhaald is.',
    customerPasswordChangeError: 'Controleer je huidige wachtwoord en gebruik een nieuw wachtwoord van 8–200 tekens dat niet veelgebruikt of herhaald is.',
    lookupIntro: 'Vul je bestelnummer en het e-mailadres van de aankoop in. Log in voor een accountbestelling. Gebruik voor een gastbestelling de aankoopbrowser of je opgeslagen privétoegangscode.',
    lookupProtection: 'Bestelgegevens vereisen toegangscontrole naast een overeenkomend bestelnummer en e-mailadres.',
    guestAccess: 'Toegangscode voor gastbestelling (indien opgeslagen)',
    guestHelp: 'Laat dit leeg als je de browser gebruikt waarmee je als gast bestelde. Houd toegangscodes privé.',
    accessCode: 'Privétoegangscode voor bestelling',
    saveCode: 'Houd deze code privé. Bewaar hem veilig om de gastbestelling in een andere browser te openen. Iedereen met deze code en je bestelgegevens heeft toegang tot de bestelling.'
  },
  fr: {
    resetPassword: "Clients : 8 à 200 caractères. Personnel : 15 à 200 caractères. Évitez les mots de passe courants ou répétés.",
    password: 'Utilisez 15 à 200 caractères. Évitez les mots de passe courants ou répétés.',
    customerPassword: 'Utilisez 8 à 200 caractères. Évitez les mots de passe courants ou répétés.',
    passwordError: 'Utilisez un mot de passe de 15 à 200 caractères qui ne soit ni courant ni répété.',
    customerPasswordError: 'Utilisez un mot de passe de 8 à 200 caractères qui ne soit ni courant ni répété.',
    passwordChangeError: 'Vérifiez votre mot de passe actuel et choisissez un nouveau mot de passe de 15 à 200 caractères qui ne soit ni courant ni répété.',
    customerPasswordChangeError: 'Vérifiez votre mot de passe actuel et choisissez un nouveau mot de passe de 8 à 200 caractères qui ne soit ni courant ni répété.',
    lookupIntro: 'Saisissez le numéro de commande et l’adresse e-mail utilisée lors de l’achat. Connectez-vous pour une commande de compte. Pour une commande invitée, utilisez le navigateur d’achat ou votre code d’accès privé enregistré.',
    lookupProtection: 'L’accès aux détails nécessite une preuve d’accès en plus du numéro de commande et de l’adresse e-mail correspondants.',
    guestAccess: 'Code d’accès de commande invitée (si enregistré)',
    guestHelp: 'Laissez ce champ vide si vous utilisez le navigateur de votre commande invitée. Gardez les codes confidentiels.',
    accessCode: 'Code d’accès privé à la commande',
    saveCode: 'Gardez ce code confidentiel et conservez-le en lieu sûr pour ouvrir cette commande invitée dans un autre navigateur. Toute personne disposant de ce code et des détails de votre commande peut y accéder.'
  }
};

const englishKeys=new Map(Object.entries(copy.en).map(([key,value])=>[value,key]));
export function authPolicyText(locale,value) {
  const key=englishKeys.get(value);
  return key ? (copy[locale]||copy.en)[key] : undefined;
}

// Registration-specific feedback, including Badini and RTL locales.
const registrationFeedback = {
  "en": {
    "short": "Use at least 8 characters (not counting leading or trailing spaces).",
    "long": "Use no more than 200 characters.",
    "common": "This password is too common. Choose a different, unique password.",
    "repeated": "This password repeats a short pattern. Choose a different password.",
    "valid": "Your password meets the requirements.",
    "mismatch": "The passwords do not match.",
    "match": "The passwords match.",
    "hint": "Use 8–200 characters. Choose a unique password; avoid common passwords and repeated patterns."
  },
  "nl": {
    "short": "Gebruik minstens 8 tekens (spaties aan het begin of einde tellen niet mee).",
    "long": "Gebruik maximaal 200 tekens.",
    "common": "Dit wachtwoord wordt te vaak gebruikt. Kies een ander, uniek wachtwoord.",
    "repeated": "Dit wachtwoord herhaalt een kort patroon. Kies een ander wachtwoord.",
    "valid": "Je wachtwoord voldoet aan de vereisten.",
    "mismatch": "De wachtwoorden komen niet overeen.",
    "match": "De wachtwoorden komen overeen.",
    "hint": "Gebruik 8–200 tekens. Kies een uniek wachtwoord; vermijd veelgebruikte wachtwoorden en herhaalde patronen."
  },
  "fr": {
    "short": "Utilisez au moins 8 caractères (sans compter les espaces au début ou à la fin).",
    "long": "Utilisez au maximum 200 caractères.",
    "common": "Ce mot de passe est trop courant. Choisissez un autre mot de passe unique.",
    "repeated": "Ce mot de passe répète un motif court. Choisissez-en un autre.",
    "valid": "Votre mot de passe respecte les exigences.",
    "mismatch": "Les mots de passe ne correspondent pas.",
    "match": "Les mots de passe correspondent.",
    "hint": "Utilisez 8 à 200 caractères. Choisissez un mot de passe unique et évitez les mots de passe courants ou les motifs répétés."
  },
  "ar": {
    "short": "استخدم 8 أحرف على الأقل (دون احتساب المسافات في البداية أو النهاية).",
    "long": "استخدم 200 حرفًا كحد أقصى.",
    "common": "كلمة المرور هذه شائعة جدًا. اختر كلمة مرور أخرى فريدة.",
    "repeated": "تكرر كلمة المرور هذه نمطًا قصيرًا. اختر كلمة مرور أخرى.",
    "valid": "كلمة مرورك تستوفي المتطلبات.",
    "mismatch": "كلمتا المرور غير متطابقتين.",
    "match": "كلمتا المرور متطابقتان.",
    "hint": "استخدم 8–200 حرفًا. اختر كلمة مرور فريدة وتجنب الكلمات الشائعة والأنماط المتكررة."
  },
  "ckb": {
    "short": "لانیکەم ٨ پیت بەکاربهێنە (بۆشایی سەرەتا و کۆتایی ناژمێردرێن).",
    "long": "زۆرترین ژمارە ٢٠٠ پیتە.",
    "common": "ئەم وشەی نهێنییە زۆر باوە. وشەی نهێنییەکی تایبەتی تر هەڵبژێرە.",
    "repeated": "ئەم وشەی نهێنییە شێوازێکی کورت دووبارە دەکاتەوە. وشەیەکی تر هەڵبژێرە.",
    "valid": "وشەی نهێنییەکەت مەرجەکان جێبەجێ دەکات.",
    "mismatch": "هەردوو وشەی نهێنی یەک ناگرنەوە.",
    "match": "هەردوو وشەی نهێنی یەکن.",
    "hint": "٨–٢٠٠ پیت بەکاربهێنە. وشەی نهێنییەکی تایبەت هەڵبژێرە؛ لە وشەی باو و شێوازی دووبارەبووەوە دووربە."
  },
  "kmr": {
    "short": "کێمترین ٨ پیتان بکاربینە (ڤالاهیێن سەرەتا و دوماهیێ ناهێنە هژمارتن).",
    "long": "پتری ژ ٢٠٠ پیتان بکار نەینە.",
    "common": "ئەڤ پەیڤا نهێنی گەلەک ناسکریە. پەیڤەکا نهێنی یا تایبەت هەلبژێرە.",
    "repeated": "ئەڤ پەیڤا نهێنی شێوازەکێ کورت دووبارە دکەت. پەیڤەکا دی هەلبژێرە.",
    "valid": "پەیڤا نهێنی یا تە مەرجان پڕ دکەت.",
    "mismatch": "هەردوو پەیڤێن نهێنی وەک ئێک نینن.",
    "match": "هەردوو پەیڤێن نهێنی وەک ئێکن.",
    "hint": "٨–٢٠٠ پیتان بکاربینە. پەیڤەکا نهێنی یا تایبەت هەلبژێرە؛ پەیڤێن ناسکری و شێوازێن دووبارە بکار نەینە."
  }
};
export function registrationPasswordFeedback(locale) {
  return registrationFeedback[locale] || registrationFeedback.en;
}
