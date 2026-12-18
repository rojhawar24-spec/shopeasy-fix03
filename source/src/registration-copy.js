// Pending/legacy registration and duplicate-address fallback use neutral notices.
// A newly created hosted customer is signed in directly via a credential-bound session.
// An offline shop can approve a pending customer only after identity verification
// and replacement of the pending password through the Manager workflow.
const notices = {
  en: {
    passwordSignup: "If this address can be used, you can now sign in with your password. No registration email is required. If you already have an account, sign in or request a password reset.",
    email: 'If this email address can be used, check your inbox for the next steps. If you already have an account, you can sign in or reset your password.',
    offline: 'If this email address can be used, contact the store to verify your identity and privately agree a new password before signing in. If you already have an account, you can sign in.'
  },
  nl: {
    passwordSignup: "Als dit e-mailadres kan worden gebruikt, kun je nu inloggen met je wachtwoord. Er is geen registratie-e-mail nodig. Heb je al een account? Log in of vraag wachtwoordherstel aan.",
    email: 'Als dit e-mailadres kan worden gebruikt, ontvang je de volgende stappen per e-mail. Heb je al een account, dan kun je inloggen of je wachtwoord herstellen.',
    offline: 'Als dit e-mailadres kan worden gebruikt, neem dan contact op met de winkel om je identiteit te bevestigen en privé een nieuw wachtwoord af te spreken voordat je inlogt. Heb je al een account, dan kun je inloggen.'
  },
  fr: {
    passwordSignup: "Si cette adresse peut être utilisée, vous pouvez maintenant vous connecter avec votre mot de passe. Aucun e-mail d'inscription n'est requis. Si vous avez déjà un compte, connectez-vous ou demandez une réinitialisation.",
    email: 'Si cette adresse e-mail peut être utilisée, consultez votre boîte de réception pour la suite. Si vous avez déjà un compte, vous pouvez vous connecter ou réinitialiser votre mot de passe.',
    offline: 'Si cette adresse e-mail peut être utilisée, contactez la boutique pour vérifier votre identité et convenir en privé d’un nouveau mot de passe avant de vous connecter. Si vous avez déjà un compte, vous pouvez vous connecter.'
  },
  ar: {
    passwordSignup: "إذا كان هذا العنوان قابلاً للاستخدام، يمكنك الآن تسجيل الدخول بكلمة المرور. لا يلزم بريد إلكتروني للتسجيل. إذا كان لديك حساب بالفعل، سجّل الدخول أو اطلب إعادة تعيين كلمة المرور.",
    email: 'إذا كان بالإمكان استخدام هذا البريد الإلكتروني، فستجد الخطوات التالية في بريدك. إذا كان لديك حساب بالفعل، يمكنك تسجيل الدخول أو إعادة تعيين كلمة المرور.',
    offline: 'إذا كان بالإمكان استخدام هذا البريد الإلكتروني، فاتصل بالمتجر للتحقق من هويتك والاتفاق على كلمة مرور جديدة بشكل خاص قبل تسجيل الدخول. إذا كان لديك حساب بالفعل، يمكنك تسجيل الدخول.'
  },
  kmr: {
    passwordSignup: "ئەگەر ئەڤ ئیمەیلە بهێتە بکارئینان، نوک دشێی ب پەیڤا نهێنی یا خۆ بچیە ژوور. بۆ تۆمارکرنێ پێدڤی ب ئیمەیلێ نینە. ئەگەر هەژمارا تە هەیە، بچۆ ژوور یان داخوازا نووکرنا پەیڤا نهێنی بکە.",
    email: 'ئەگەر ئەڤ ناڤونیشانا ئیمەیلێ بکار بهێت، سەندوقا ئیمەیلا خۆ بپشکنە بۆ هەنگاڤێن پاشتر. ئەگەر تە هەژمار هەیە، دکاری بچیتە ژوور یان پەیڤا نهێنی نوو بکەی.',
    offline: 'ئەگەر ئەڤ ناڤونیشانا ئیمەیلێ بکار بهێت، پەیوەندیێ ب فرۆشگەیێ بکە دا ناسناما خۆ پشتڕاست بکەی و ب شێوەیەکێ تایبەت پەیڤەکا نهێنی یا نوو دیار بکەی. ئەگەر تە هەژمار هەیە، دکاری بچیتە ژوور.'
  },
  ckb: {
    passwordSignup: "ئەگەر ئەم ئیمەیڵە بەکاربهێنرێت، ئێستا دەتوانیت بە وشەی نهێنی بچیتە ژوورەوە. هیچ ئیمەیڵێکی تۆماربوون پێویست نییە. ئەگەر هەژمارت هەیە، بچۆ ژوورەوە یان داوای نوێکردنەوەی وشەی نهێنی بکە.",
    email: 'ئەگەر ئەم ئیمەیڵە بەکاربهێنرێت، هەنگاوەکانی دواتر لە سندوقی ئیمەیڵەکەت دەبینیت. ئەگەر هەژمارت هەیە، دەتوانیت بچیتە ژوورەوە یان وشەی نهێنی نوێ بکەیتەوە.',
    offline: 'ئەگەر ئەم ئیمەیڵە بەکاربهێنرێت، پەیوەندی بە فرۆشگاوە بکە بۆ پشتڕاستکردنەوەی ناسنامەت و ڕێککەوتن لەسەر وشەی نهێنییەکی نوێ بە نهێنی پێش چوونەژوورەوە. ئەگەر هەژمارت هەیە، دەتوانیت بچیتە ژوورەوە.'
  }
};

export function registrationNotice(locale='en', emailConfigured=false, hostedSignup=false) {
  const language=String(locale||'en').toLowerCase().split('-')[0];
  return (notices[language]||notices.en)[hostedSignup?'passwordSignup':emailConfigured?'email':'offline'];
}

const accessCopy = {
  en: {
    action: 'Create account or sign in',
    hint: 'Already registered? Use your current password to sign in. Your account details will stay the same.',
    retry: 'You are not signed in yet. Check your email address and use your current password if you already have an account.',
    cookies: 'Your browser cannot save your session. Open this page in Safari or Chrome, allow cookies for this site and try again.'
  },
  nl: {
    action: 'Account aanmaken of inloggen',
    hint: 'Al geregistreerd? Gebruik je huidige wachtwoord om in te loggen. Je accountgegevens blijven ongewijzigd.',
    retry: 'Je bent nog niet ingelogd. Controleer je e-mailadres. Heb je al een account? Gebruik dan je huidige wachtwoord.',
    cookies: 'Je browser kan je sessie niet bewaren. Open deze pagina in Safari of Chrome, sta cookies voor deze site toe en probeer opnieuw.'
  },
  fr: {
    action: 'Créer un compte ou se connecter',
    hint: 'Déjà inscrit ? Utilisez votre mot de passe actuel pour vous connecter. Vos données resteront inchangées.',
    retry: 'La connexion a échoué. Vérifiez votre adresse e-mail. Si vous avez déjà un compte, utilisez votre mot de passe actuel.',
    cookies: 'Votre navigateur ne conserve pas votre session. Ouvrez cette page dans Safari ou Chrome, autorisez les cookies pour ce site et réessayez.'
  },
  ar: {
    action: 'إنشاء حساب أو تسجيل الدخول',
    hint: 'لديك حساب؟ استخدم كلمة مرورك الحالية لتسجيل الدخول. لن تتغير بيانات حسابك.',
    retry: 'لم يتم تسجيل الدخول. تحقق من بريدك الإلكتروني واستخدم كلمة مرورك الحالية إذا كان لديك حساب.',
    cookies: 'تعذّر على المتصفح حفظ جلستك. افتح الصفحة في سفاري أو كروم واسمح بملفات تعريف الارتباط لهذا الموقع ثم حاول مجددًا.'
  },
  ckb: {
    action: 'دروستکردنی هەژمار یان چوونەژوورەوە',
    hint: 'هەژمارت هەیە؟ بە وشەی نهێنیی ئێستات بچۆ ژوورەوە. زانیارییەکانی هەژمارەکەت ناگۆڕێن.',
    retry: 'هێشتا نەچوویتە ژوورەوە. ئیمەیڵەکەت بپشکنە. ئەگەر هەژمارت هەیە وشەی نهێنیی ئێستات بەکاربهێنە.',
    cookies: 'وێبگەڕەکەت ناتوانێت دانیشتنەکەت هەڵبگرێت. پەڕەکە لە سەفاری یان کرۆم بکەرەوە، ڕێگە بە کووکییەکانی ئەم ماڵپەڕە بدە و دووبارە هەوڵ بدە.'
  },
  kmr: {
    action: 'چێکرنا هەژمارێ یان چوونە ژوور',
    hint: 'هەژمارا تە هەیە؟ ب پەیڤا نهێنی یا نوکە بچۆ ژوور. پێزانینێن هەژمارا تە ناهێنە گوهۆڕین.',
    retry: 'تو هێشتا نەچوویە ژوور. ئیمەیلا خۆ بپشکنە. ئەگەر هەژمارا تە هەیە پەیڤا نهێنی یا نوکە بکاربینە.',
    cookies: 'وێبگەڕ نکاریت دانیشتنا تە هەلگریت. ڤێ پەڕێ د سەفاری یان کرۆم دا ڤەکە، ڕێکێ بدە کوکییێن ڤی مالپەڕی و دووبارە هەول بدە.'
  }
};

export function accountAccessCopy(locale='en') {
  const language=String(locale).toLowerCase().split('-')[0];
  return Object.hasOwn(accessCopy,language)?accessCopy[language]:accessCopy.en;
}
