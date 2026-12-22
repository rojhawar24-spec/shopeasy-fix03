const copies={
  nl:{
    action:'Herstelcode aanmaken', prompt:'Bewaar een herstelcode voor als je je wachtwoord vergeet.',
    title:'Je herstelcode', before:'Bevestig je huidige wachtwoord. Een nieuwe herstelcode vervangt de vorige.',
    saved:'Bewaar deze eenmalige code in je wachtwoordmanager of op papier. Je ziet hem alleen nu. Deel hem nooit, ook niet met de winkel.',
    expires:'Geldig voor 365 dagen. Als je je wachtwoord verandert of een andere code maakt, vervalt deze code.',
    copied:'Gekopieerd', copy:'Code kopiëren', manual:'Selecteer en kopieer de code hierboven.',
    use:'Gebruik een bewaarde herstelcode', label:'Herstelcode', enter:'Vul de code in die je eerder onder Accountbeveiliging hebt aangemaakt. Kies daarna een nieuw wachtwoord.',
    missing:'Nog geen code? Als je nog kunt inloggen, maak er dan een aan onder Accountbeveiliging.',
    invalid:'Controleer het e-mailadres en de herstelcode. Een verlopen of gebruikte code werkt niet meer.',
    current:'Controleer je huidige wachtwoord en probeer opnieuw.', done:'Je wachtwoord is gewijzigd. Je bent overal uitgelogd. Bewaar je nieuwe herstelcode en log opnieuw in.',
    failed:'Herstel is nu niet gelukt. Controleer je verbinding en probeer het later opnieuw.',
    renewed:'Maak na een wachtwoordwijziging een nieuwe herstelcode aan.', other:'Andere herstelopties'
  },
  en:{
    action:'Create recovery code',prompt:'Save a recovery code in case you forget your password.',
    title:'Your recovery code',before:'Confirm your current password. A new recovery code replaces the previous one.',
    saved:'Keep this single-use code in your password manager or on paper. It is shown only once. Never share it, even with the store.',
    expires:'Valid for 365 days. Changing your password or creating a new code cancels this one.',
    copied:'Copied',copy:'Copy code',manual:'Select and copy the code above.',
    use:'Use a saved recovery code',label:'Recovery code',enter:'Enter the code you created earlier in Account security. Then choose a new password.',
    missing:'No code yet? If you can still sign in, create one in Account security.',
    invalid:'Check your email address and recovery code. A used or expired code cannot be used again.',
    current:'Check your current password and try again.',done:'Password changed. All sessions have ended. Save your new recovery code and sign in again.',
    failed:'Recovery could not be completed. Check your connection and try again later.',
    renewed:'Create a new recovery code after changing your password.',other:'Other recovery options'
  },
  fr:{
    action:'Créer un code de secours',prompt:'Gardez un code de secours en cas d’oubli de votre mot de passe.',
    title:'Votre code de secours',before:'Confirmez votre mot de passe actuel. Le nouveau code remplace le précédent.',
    saved:'Notez ce code à usage unique sur papier ou dans votre gestionnaire de mots de passe. Il ne sera affiché qu’une fois. Ne le partagez avec personne, même pas avec la boutique.',
    expires:'Valable 365 jours. Un changement de mot de passe ou la création d’un autre code annule celui-ci.',
    copied:'Copié',copy:'Copier le code',manual:'Sélectionnez et copiez le code ci-dessus.',
    use:'Utiliser un code de secours enregistré',label:'Code de secours',enter:'Saisissez le code créé dans la rubrique Sécurité du compte, puis choisissez un nouveau mot de passe.',
    missing:'Pas de code ? Si vous pouvez encore vous connecter, créez-en un dans la rubrique Sécurité du compte.',
    invalid:'Vérifiez votre adresse e-mail et votre code. Un code utilisé ou expiré ne fonctionne plus.',
    current:'Vérifiez votre mot de passe actuel et réessayez.',done:'Mot de passe modifié. Toutes les sessions sont fermées. Enregistrez le nouveau code et reconnectez-vous.',
    failed:'La récupération a échoué. Vérifiez votre connexion et réessayez plus tard.',
    renewed:'Créez un nouveau code de secours après tout changement de mot de passe.',other:'Autres options de récupération'
  },
  ar:{
    action:'إنشاء رمز استرداد',prompt:'احفظ رمز استرداد لاستخدامه إذا نسيت كلمة المرور.',
    title:'رمز الاسترداد الخاص بك',before:'أكّد كلمة مرورك الحالية. سيحل الرمز الجديد محل الرمز السابق.',
    saved:'احفظ هذا الرمز في مدير كلمات المرور أو على ورقة. سيظهر مرة واحدة فقط ويُستخدم مرة واحدة. لا تشاركه مع أي شخص، حتى المتجر.',
    expires:'صالح لمدة 365 يومًا. تنتهي صلاحيته عند تغيير كلمة المرور أو إنشاء رمز جديد.',
    copied:'تم النسخ',copy:'نسخ الرمز',manual:'حدد الرمز أعلاه وانسخه.',
    use:'استخدام رمز استرداد محفوظ',label:'رمز الاسترداد',enter:'أدخل الرمز الذي أنشأته سابقًا في أمان الحساب ثم اختر كلمة مرور جديدة.',
    missing:'لا تملك رمزًا؟ إذا كنت تستطيع تسجيل الدخول، أنشئ رمزًا من أمان الحساب.',
    invalid:'تحقق من عنوان بريدك الإلكتروني ورمز الاسترداد. لا يمكن استخدام رمز منتهي الصلاحية أو مستخدم سابقًا.',
    current:'تحقق من كلمة مرورك الحالية وحاول مجددًا.',done:'تم تغيير كلمة المرور وإنهاء جميع الجلسات. احفظ رمز الاسترداد الجديد ثم سجّل الدخول مجددًا.',
    failed:'تعذّر إكمال الاسترداد. تحقق من اتصالك وحاول لاحقًا.',
    renewed:'أنشئ رمز استرداد جديدًا بعد تغيير كلمة المرور.',other:'خيارات الاسترداد الأخرى'
  },
  ckb:{
    action:'دروستکردنی کۆدی گەڕاندنەوە',prompt:'کۆدێکی گەڕاندنەوە هەڵبگرە بۆ کاتێک وشەی نهێنیت لەبیر دەچێت.',
    title:'کۆدی گەڕاندنەوەکەت',before:'وشەی نهێنیی ئێستات پشتڕاست بکەرەوە. کۆدی نوێ جێگەی کۆدە کۆنەکە دەگرێتەوە.',
    saved:'ئەم کۆدەی یەکجار بەکارهێنان لە بەڕێوەبەری وشە نهێنییەکان یان لەسەر کاغەز هەڵبگرە. تەنها ئەمجارە پیشان دەدرێت. بە کەسی مەدە، تەنانەت بە فرۆشگاکەش.',
    expires:'بۆ 365 ڕۆژ بەکاردێت. بە گۆڕینی وشەی نهێنی یان دروستکردنی کۆدێکی تر بەسەر دەچێت.',
    copied:'کۆپی کرا',copy:'کۆپیکردنی کۆد',manual:'کۆدی سەرەوە دیاری و کۆپی بکە.',
    use:'کۆدێکی هەڵگیراو بەکاربهێنە',label:'کۆدی گەڕاندنەوە',enter:'ئەو کۆدە بنووسە کە پێشتر لە ئاسایشی هەژمار دروستت کردووە. پاشان وشەیەکی نهێنیی نوێ هەڵبژێرە.',
    missing:'کۆدت نییە؟ ئەگەر هێشتا دەتوانیت بچیتە ژوورەوە، لە ئاسایشی هەژمار کۆدێک دروست بکە.',
    invalid:'ئیمەیڵ و کۆدەکەت بپشکنە. کۆدی بەسەرچوو یان بەکارهاتوو کار ناکات.',
    current:'وشەی نهێنیی ئێستات بپشکنە و دووبارە هەوڵ بدە.',done:'وشەی نهێنی گۆڕدرا و لە هەموو ئامێرەکان چوویتە دەرەوە. کۆدی نوێ هەڵبگرە و دووبارە بچۆ ژوورەوە.',
    failed:'گەڕاندنەوە تەواو نەبوو. پەیوەندییەکەت بپشکنە و دواتر هەوڵ بدەوە.',
    renewed:'دوای گۆڕینی وشەی نهێنی کۆدێکی نوێ دروست بکە.',other:'ڕێگاکانی تری گەڕاندنەوە'
  },
  kmr:{
    action:'چێکرنا کۆدا ڤەگەڕاندنێ',prompt:'کۆدەکێ هەلگرە بۆ دەمێ پەیڤا نهێنی ژ بیر تە دچیت.',
    title:'کۆدا ڤەگەڕاندنا تە',before:'پەیڤا نهێنی یا نوکە پشتڕاست بکە. کۆدا نوی جهێ کۆدا کەڤن دگریت.',
    saved:'ڤێ کۆدا ئێکجارێ د بەڕێڤەبەرا پەیڤێن نهێنی دا یان ل سەر کاغەزێ هەلگرە. بتنێ ڤێ جارێ دهێتە نیشاندان. نەدە کەسێ، هەتا فرۆشگەهێ ژی.',
    expires:'بۆ 365 ڕۆژان بکاردهێت. ب گوهۆڕینا پەیڤا نهێنی یان چێکرنا کۆدەکا نوی ب دوماهیک دهێت.',
    copied:'هاتە کۆپیکرن',copy:'کۆپیکرنا کۆدێ',manual:'کۆدا ل سەری هەلبژێرە و کۆپی بکە.',
    use:'کۆدەکا هەلگرتی بکاربینە',label:'کۆدا ڤەگەڕاندنێ',enter:'وێ کۆدێ بنڤیسە یا تە بەری نوکە د ئێمناهیا هەژمارێ دا چێکری. پاشی پەیڤەکا نهێنی یا نوی هەلبژێرە.',
    missing:'کۆد نینە؟ ئەگەر دشێی بچیە ژوور، د ئێمناهیا هەژمارێ دا کۆدەکێ چێکە.',
    invalid:'ئیمەیل و کۆدا خۆ بپشکنە. کۆدا ب دوماهیک هاتی یان بکارئینای کار ناکەت.',
    current:'پەیڤا نهێنی یا نوکە بپشکنە و دووبارە هەول بدە.',done:'پەیڤا نهێنی هاتە گوهۆڕین و تو ژ هەمی ئامیران دەرکەفتی. کۆدا نوی هەلگرە و دووبارە بچۆ ژوور.',
    failed:'ڤەگەڕاندن تەمام نەبوو. پەیوەندیا خۆ بپشکنە و پاشی هەول بدە.',
    renewed:'پشتی گوهۆڕینا پەیڤا نهێنی کۆدەکا نوی چێکە.',other:'ڕێکێن دی یێن ڤەگەڕاندنێ'
  }
};
export function recoveryCopyFor(locale) {
  return Object.hasOwn(copies,locale)?copies[locale]:copies.en;
}
