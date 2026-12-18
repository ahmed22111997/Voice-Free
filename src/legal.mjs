// Content of the Privacy Policy and Terms of Use pages (rendered by scripts/build.mjs).
// It describes what this site actually does; update it if the site changes.
// To show a contact address on both pages, set CONTACT_EMAIL in Netlify's environment variables.

export const UPDATED = '2026-12-18';

export const legal = {
  ar: {
    privacy: {
      title: 'سياسة الخصوصية',
      intro: 'Voice free أداة مجانية لتحويل النص إلى كلام. الصفحة دي بتشرح إيه البيانات اللي بتتعامل معاها الأداة وإزاي.',
      sections: [
        ['ملخص سريع', '<ul><li>تقدر تستخدم الموقع من غير حساب. الحساب اختياري.</li><li>مفيش كوكيز للتتبع ولا إعلانات.</li><li>من غير حساب: النص بيتبعت عشان يتحول لصوت بس ومش بنخزنه، والملفات بتتحفظ على جهازك.</li><li>بحساب: مشاريعك (النص والصوت والإعدادات) بتتحفظ في حسابك عشان تفتحها من أي جهاز.</li></ul>'],
        ['الحساب ومشاريعك', 'لو عملت حساب، بنحفظ إيميلك (وكلمة السر متشفرة، أو حساب جوجل لو دخلت بيه)، وخطتك. وكل صوت بتولّده وإنت مسجّل دخول بيتحفظ في حسابك: النص، والصوت المختار، والإعدادات، والترجمة، وملف الصوت. محدش غيرك يقدر يشوف مشاريعك. تقدر تمسح أي مشروع في أي وقت من "مشاريعي"، وتقدر تمسح حسابك كله بكل مشاريعه وملفاته نهائياً من "إعدادات الحساب".'],
        ['النص اللي بتكتبه', 'لما تضغط "توليد الصوت" أو "معاينة"، النص بيتبعت لسيرفر الموقع (على Netlify)، واللي بيبعته لخدمة الأصوات من Microsoft عشان تولّد الصوت، وبعدين بيرجع لك. إحنا مش بنحفظ النص ولا الصوت على السيرفر. ممكن Microsoft تعالج النص حسب سياساتها الخاصة، فمتكتبش معلومات حساسة.'],
        ['البيانات المحفوظة على جهازك', 'إعداداتك (الصوت، السرعة، قاموس النطق، أصوات الشخصيات، والوضع الليلي) وآخر نص كتبته بتتحفظ في متصفحك (localStorage). وآخر 30 ملف صوتي بتتحفظ برضه في متصفحك (IndexedDB). البيانات دي مش بتوصل لنا، وتقدر تمسحها من زرار "مسح النتائج" أو بمسح بيانات الموقع من المتصفح. ملفات PDF وWord والموسيقى بتتقري جوه متصفحك ومش بتترفع لأي سيرفر.'],
        ['إحصائيات الاستخدام', 'بنعد استخدام الموقع بشكل مجهول تماماً: اسم الحدث (زي "فتح الصفحة" أو "توليد صوت" أو "استخدام وضع الحوار") والتاريخ بس. مفيش عنوان IP، ولا كوكيز، ولا أي معرّف ليك أو لجهازك، فمش ممكن نعرف مين عمل إيه.'],
        ['عنوان IP والحماية', 'عشان نحمي الخدمة من الإساءة، السيرفر بيستخدم عنوان IP بتاعك مؤقتاً في الذاكرة عشان يحدد عدد الطلبات في الدقيقة، ومش بيتسجل. شركة الاستضافة Netlify ممكن تحتفظ بسجلات تقنية عادية حسب سياستها.'],
        ['الخدمات الخارجية', '<ul><li><strong>Netlify:</strong> استضافة الموقع وتشغيل السيرفر.</li><li><strong>Microsoft:</strong> خدمة توليد الأصوات.</li><li><strong>Supabase:</strong> تسجيل الدخول وتخزين الحسابات والمشاريع (للي عنده حساب بس).</li><li><strong>Google:</strong> لو اخترت الدخول بحساب جوجل.</li></ul>'],
        ['التغييرات', 'ممكن نحدّث السياسة دي لو الموقع اتغير، وتاريخ آخر تحديث مكتوب تحت.'],
      ],
    },
    terms: {
      title: 'شروط الاستخدام',
      intro: 'باستخدامك لـ Voice free إنت موافق على الشروط دي.',
      sections: [
        ['الخدمة', 'Voice free أداة مجانية لتحويل النص إلى كلام، بتتقدم "كما هي" من غير أي ضمان. الأصوات جاية من خدمة خارجية (Microsoft)، وممكن تتغير أو تتوقف أو يتشال منها أصوات في أي وقت من غير إشعار.'],
        ['الاستخدام المقبول', 'ممنوع تستخدم الموقع في:<ul><li>أي حاجة مخالفة للقانون.</li><li>انتحال شخصية شخص حقيقي أو خداع الناس بأصوات مولّدة على إنها كلام حقيقي.</li><li>التحرش أو التهديد أو خطاب الكراهية أو الرسائل المزعجة (سبام).</li><li>إرسال طلبات آلية بكميات كبيرة أو محاولة تعطيل الخدمة.</li></ul>'],
        ['حدود الاستخدام', 'عشان الخدمة تفضل متاحة للكل، فيه حد لعدد الطلبات في الدقيقة، وممكن نرفض الطلبات اللي بتيجي من خارج الموقع.'],
        ['المحتوى والحقوق', 'إنت مسؤول عن النص اللي بتكتبه وعن أي موسيقى بتضيفها، ولازم يكون معاك حق استخدامهم. الاستخدام الشخصي والتعليمي مسموح؛ للاستخدام التجاري راجع شروط مزود خدمة الأصوات واتأكد إنك ملتزم بيها.'],
        ['المسؤولية', 'مش بنتحمل مسؤولية أي خسارة أو ضرر ناتج عن استخدام الموقع أو عدم القدرة على استخدامه، ولا عن دقة النطق. حمّل ملفاتك المهمة واحتفظ بنسخة منها.'],
        ['التغييرات', 'ممكن نغيّر الشروط دي أو نوقف الخدمة في أي وقت. استمرارك في استخدام الموقع بعد التغيير معناه موافقتك عليه.'],
      ],
    },
    updated: 'آخر تحديث', contact: 'للتواصل', back: 'الرجوع للأداة',
  },
  en: {
    privacy: {
      title: 'Privacy Policy',
      intro: 'Voice free is a free text-to-speech tool. This page explains what data the tool handles and how.',
      sections: [
        ['In short', '<ul><li>You can use the site without an account. Accounts are optional.</li><li>No tracking cookies and no ads.</li><li>Without an account: your text is sent only to turn it into speech and is not stored, and files are saved on your device.</li><li>With an account: your projects (text, audio and settings) are saved to your account so you can open them on any device.</li></ul>'],
        ['Your account and projects', 'If you create an account, we store your email (and your password in encrypted form, or your Google account if you sign in with it) and your plan. Every audio you generate while logged in is saved to your account: the text, the chosen voice, the settings, the subtitles and the audio file. Nobody else can see your projects. You can delete any project at any time from "My projects"; you can delete your whole account, with all its projects and files, for good from "Account settings".'],
        ['The text you enter', 'When you click "Generate Audio" or "Preview", your text is sent to the site\'s server (on Netlify), which sends it to Microsoft\'s speech service to produce the audio and returns it to you. We do not store your text or audio on the server. Microsoft may process the text under its own policies, so do not enter sensitive information.'],
        ['Data stored on your device', 'Your settings (voice, speed, pronunciation dictionary, character voices, dark mode) and your last text are kept in your browser (localStorage). Your last 30 audio files are also kept in your browser (IndexedDB). This data never reaches us; you can delete it with "Clear Results" or by clearing this site\'s data in your browser. PDF, Word and music files are read inside your browser and are never uploaded.'],
        ['Usage statistics', 'We count usage completely anonymously: only the event name (such as "page opened", "audio generated" or "dialogue mode used") and the date. No IP address, no cookies, and no identifier for you or your device, so we cannot tell who did what.'],
        ['IP address and protection', 'To protect the service from abuse, the server briefly uses your IP address in memory to limit requests per minute; it is not recorded. Our host, Netlify, may keep ordinary technical logs under its own policy.'],
        ['Third-party services', '<ul><li><strong>Netlify:</strong> hosts the site and runs the server.</li><li><strong>Microsoft:</strong> the speech service that generates the voices.</li><li><strong>Supabase:</strong> sign-in and storage of accounts and projects (only if you have an account).</li><li><strong>Google:</strong> if you choose to sign in with Google.</li></ul>'],
        ['Changes', 'We may update this policy if the site changes; the date of the last update is shown below.'],
      ],
    },
    terms: {
      title: 'Terms of Use',
      intro: 'By using Voice free you agree to these terms.',
      sections: [
        ['The service', 'Voice free is a free text-to-speech tool provided "as is", without any warranty. Voices come from an external service (Microsoft) and may change, stop, or be removed at any time without notice.'],
        ['Acceptable use', 'Do not use the site for:<ul><li>Anything illegal.</li><li>Impersonating a real person, or deceiving people by presenting generated speech as real.</li><li>Harassment, threats, hate speech or spam.</li><li>Sending automated requests in bulk or trying to disrupt the service.</li></ul>'],
        ['Usage limits', 'To keep the service available for everyone, requests per minute are limited, and requests that do not come from the site itself may be refused.'],
        ['Content and rights', 'You are responsible for the text you enter and any music you add, and you must have the right to use them. Personal and educational use is fine; for commercial use, check the voice provider\'s terms and make sure you comply.'],
        ['Liability', 'We are not liable for any loss or damage from using, or being unable to use, the site, nor for pronunciation accuracy. Download your important files and keep a copy.'],
        ['Changes', 'We may change these terms or stop the service at any time. Continuing to use the site after a change means you accept it.'],
      ],
    },
    updated: 'Last updated', contact: 'Contact', back: 'Back to the tool',
  },
};
