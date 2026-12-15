// Public registration has the same outcome for new and existing addresses.
// An offline shop can approve a pending customer only after identity verification
// and replacement of the pending password through the Manager workflow.
const notices = {
  en: {
    automaticOffline: "Automatic email verification is temporarily unavailable. Request a new verification message when service is restored. You can continue shopping as a guest. Existing verified accounts can still sign in.",
    email: 'If this email address can be used, check your inbox for the next steps. If you already have an account, you can sign in or reset your password.',
    offline: 'If this email address can be used, contact the store to verify your identity and privately agree a new password before signing in. If you already have an account, you can sign in.'
  },
  nl: {
    automaticOffline: "Automatische e-mailverificatie is tijdelijk niet beschikbaar. Vraag een nieuw verificatiebericht aan zodra de dienst weer werkt. Je kunt verder winkelen als gast. Bestaande geverifieerde accounts kunnen nog steeds inloggen.",
    email: 'Als dit e-mailadres kan worden gebruikt, ontvang je de volgende stappen per e-mail. Heb je al een account, dan kun je inloggen of je wachtwoord herstellen.',
    offline: 'Als dit e-mailadres kan worden gebruikt, neem dan contact op met de winkel om je identiteit te bevestigen en privé een nieuw wachtwoord af te spreken voordat je inlogt. Heb je al een account, dan kun je inloggen.'
  },
  fr: {
    automaticOffline: "La vérification automatique par e-mail est temporairement indisponible. Demandez un nouveau message de vérification lorsque le service sera rétabli. Vous pouvez continuer vos achats en tant qu’invité. Les comptes déjà vérifiés peuvent toujours se connecter.",
    email: 'Si cette adresse e-mail peut être utilisée, consultez votre boîte de réception pour la suite. Si vous avez déjà un compte, vous pouvez vous connecter ou réinitialiser votre mot de passe.',
    offline: 'Si cette adresse e-mail peut être utilisée, contactez la boutique pour vérifier votre identité et convenir en privé d’un nouveau mot de passe avant de vous connecter. Si vous avez déjà un compte, vous pouvez vous connecter.'
  },
  ar: {
    automaticOffline: "التحقق التلقائي من البريد الإلكتروني غير متاح مؤقتًا. اطلب رسالة تحقق جديدة عند استعادة الخدمة. يمكنك متابعة التسوق كضيف. يمكن للحسابات التي تم التحقق منها تسجيل الدخول.",
    email: 'إذا كان بالإمكان استخدام هذا البريد الإلكتروني، فستجد الخطوات التالية في بريدك. إذا كان لديك حساب بالفعل، يمكنك تسجيل الدخول أو إعادة تعيين كلمة المرور.',
    offline: 'إذا كان بالإمكان استخدام هذا البريد الإلكتروني، فاتصل بالمتجر للتحقق من هويتك والاتفاق على كلمة مرور جديدة بشكل خاص قبل تسجيل الدخول. إذا كان لديك حساب بالفعل، يمكنك تسجيل الدخول.'
  },
  kmr: {
    automaticOffline: "Piştrastkirina otomatîk a e-nameyê demkî ne berdest e. Dema ku xizmet vegere, peyameke nû ya piştrastkirinê bixwaze. Tu dikarî wek mêvan kirîna xwe bidomînî. Hesabên piştrastkirî dikarin têkevin.",
    email: 'ئەگەر ئەڤ ناڤونیشانا ئیمەیلێ بکار بهێت، سەندوقا ئیمەیلا خۆ بپشکنە بۆ هەنگاڤێن پاشتر. ئەگەر تە هەژمار هەیە، دکاری بچیتە ژوور یان پەیڤا نهێنی نوو بکەی.',
    offline: 'ئەگەر ئەڤ ناڤونیشانا ئیمەیلێ بکار بهێت، پەیوەندیێ ب فرۆشگەیێ بکە دا ناسناما خۆ پشتڕاست بکەی و ب شێوەیەکێ تایبەت پەیڤەکا نهێنی یا نوو دیار بکەی. ئەگەر تە هەژمار هەیە، دکاری بچیتە ژوور.'
  },
  ckb: {
    automaticOffline: "پشتڕاستکردنەوەی ئۆتۆماتیکی ئیمەیڵ بۆ ماوەیەک بەردەست نییە. کاتێک خزمەتگوزارییەکە گەڕایەوە، داوای نامەی پشتڕاستکردنەوەی نوێ بکە. دەتوانیت وەک میوان بەردەوام بیت لە کڕین. هەژمارە پشتڕاستکراوەکان دەتوانن بچنە ژوورەوە.",
    email: 'ئەگەر ئەم ئیمەیڵە بەکاربهێنرێت، هەنگاوەکانی دواتر لە سندوقی ئیمەیڵەکەت دەبینیت. ئەگەر هەژمارت هەیە، دەتوانیت بچیتە ژوورەوە یان وشەی نهێنی نوێ بکەیتەوە.',
    offline: 'ئەگەر ئەم ئیمەیڵە بەکاربهێنرێت، پەیوەندی بە فرۆشگاوە بکە بۆ پشتڕاستکردنەوەی ناسنامەت و ڕێککەوتن لەسەر وشەی نهێنییەکی نوێ بە نهێنی پێش چوونەژوورەوە. ئەگەر هەژمارت هەیە، دەتوانیت بچیتە ژوورەوە.'
  }
};

export function registrationNotice(locale='en', emailConfigured=false, automaticOnly=false) {
  const language=String(locale||'en').toLowerCase().split('-')[0];
  return (notices[language]||notices.en)[emailConfigured?'email':automaticOnly?'automaticOffline':'offline'];
}
