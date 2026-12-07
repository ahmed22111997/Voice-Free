# Voice free: نسخة Netlify

موقع مجاني لتحويل النص إلى كلام: 315 صوت في 142 لغة ولهجة، وتحميل MP3 وWAV، وترجمة SRT وVTT.

## ⚠️ مهم: متستخدمش السحب والإفلات (Drag & Drop)
الموقع فيه **Netlify Function** (ملف `netlify/functions/tts/tts.mjs`) بتولّد الصوت، وطريقة السحب والإفلات بترفع الملفات الثابتة بس، فالصوت **مش هيشتغل**.
ارفعه بطريقة من دول:

### الطريقة 1: من GitHub (الأسهل)
1. فك الضغط عن الملف، وارفع محتواه على repo جديد في GitHub.
2. في Netlify: **Add new site ← Import an existing project ← GitHub**، واختار الـ repo.
3. سيب الإعدادات زي ما هي (هي متظبطة في `netlify.toml`)، واضغط **Deploy**.

### الطريقة 2: من الكمبيوتر بـ Netlify CLI
```bash
npm install -g netlify-cli
cd voicefree-netlify
npm install
netlify login
netlify deploy --prod
```

## التجربة على جهازك
```bash
npm install
npx netlify dev
```
وافتح http://localhost:8888

## الملفات
```
public/               الواجهة (HTML/CSS/JS)
  index.html
  app.js              منطق الموقع: تقسيم النص، الوقفات، الترجمة، تحويل WAV
  i18n.js             النصوص عربي وإنجليزي
  style.css
  voices.json         قائمة الأصوات
  logo.svg
netlify/functions/tts/
  tts.mjs             الـ API: ‏POST /api/tts
  drm.mjs             توليد التوكن المطلوب لخدمة الأصوات
  drm-consts.mjs
netlify.toml          إعدادات Netlify
package.json
```

## إزاي بيشتغل
- المتصفح بيقسم النص لأجزاء (حوالي 500 حرف للجزء) ويبعت 3 أجزاء في نفس الوقت، عشان يفضل تحت حد الـ 10 ثواني بتاع Netlify Functions في الخطة المجانية.
- الأجزاء بتتجمع في ملف MP3 واحد، والوقفات `[break:...]` بتتضاف كفريمات صامتة، والترجمة بتتظبط على التوقيت الكلي.
- WAV بيتعمل جوه المتصفح، من غير أي سيرفر.

## ملاحظات
- الأصوات جاية من خدمة Microsoft Edge للقراءة بصوت عالٍ (نفس طريقة مكتبة edge-tts). دي خدمة مش رسمية للاستخدام ده، ومايكروسوفت ممكن تغيرها أو تقفلها في أي وقت.
- لو التوليد وقف فجأة بعد فترة، غالباً مايكروسوفت غيرت نسخة المتصفح أو التوكن. ساعتها حدّث `CHROMIUM_FULL_VERSION` في `tts.mjs` و`drm.mjs` من آخر إصدار لمكتبة edge-tts.
- لو عايز تحدّث قائمة الأصوات، استبدل `public/voices.json`.
