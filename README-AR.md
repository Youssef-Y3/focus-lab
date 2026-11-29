# FOCUS LAB × TAFRA OS — دليل الرفع (للمبتدئين)

الملفات دي جاهزة. محتاج 3 حاجات بس: **Firebase** (تسجيل الدخول وحفظ البيانات) + **GitHub** (مخزن الملفات) + **Cloudflare Pages** (النشر). كلهم مجانيين.

الترتيب المقترح: 1) GitHub → 2) Cloudflare → 3) Firebase → 4) ربط الدومين. (لازم تعرف رابط موقعك قبل ما تكمل Firebase.)

## 1) GitHub
1. اعمل حساب على github.com ثم اضغط **New repository**. الاسم: `focus-tafra`. اختار **Public** (أو Private، الاتنين شغالين). اضغط **Create repository**.
2. اضغط **uploading an existing file**.
3. فك ضغط الـ ZIP على جهازك، افتح المجلد، وحدد **كل اللي جواه** (index.html و assets و content ... إلخ) واسحبهم في الصفحة. مهم: ارفع *محتويات* المجلد مش المجلد نفسه، عشان `index.html` يكون في أول الـ repository.
4. استنى الرفع يخلص، اكتب في Commit message أي كلمة، واضغط **Commit changes**.

## 2) Cloudflare Pages
1. اعمل حساب على cloudflare.com ← من القائمة **Workers & Pages** ← **Create** ← تبويب **Pages** ← **Connect to Git**.
2. اربط حساب GitHub واختار repository اسمه `focus-tafra` ← **Begin setup**.
3. **Project name**: اكتب `focus-tafra` (هيطلع الرابط `https://focus-tafra.pages.dev`). لو الاسم محجوز هيدّيك اسم تاني — اكتبه عندك.
4. **Framework preset**: None. **Build command**: سيبه فاضي. **Build output directory**: اكتب `/` (أو سيبه فاضي).
5. اضغط **Save and Deploy**. بعد دقيقة هتلاقي الموقع شغال على رابط `.pages.dev`.

بعد كده: **أي تعديل تعمله في GitHub بيظهر تلقائيًا خلال دقيقة تقريبًا.** (افتح الملف على GitHub ← أيقونة القلم ← عدّل ← Commit changes.)

## 3) Firebase (تسجيل الدخول بجوجل + حفظ البيانات)
1. ادخل console.firebase.google.com بحساب جوجل ← **Create a project** ← اسمه `focus-tafra` ← كمّل (ممكن تقفل Google Analytics).
2. في الصفحة الرئيسية للمشروع اضغط أيقونة الويب `</>` ← سمّي التطبيق ← **Register app** (من غير Hosting). هتظهر لك قيم `firebaseConfig`.
3. على GitHub افتح ملف **firebase-config.js** ← القلم ← استبدل كل `PASTE_...` بالقيم اللي ظهرت لك (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) ← **Commit changes**.
   - الـ apiKey مش سر، عادي يتنشر. الحماية الحقيقية في Rules (خطوة 6).
4. من القائمة الجانبية: **Build ← Authentication ← Get started ← Sign-in method ← Google ← Enable**، اختار إيميل الدعم ← **Save**.
5. **Build ← Firestore Database ← Create database** ← Production mode ← اختار المنطقة الأقرب (مثلًا `eur3` أو `europe-west`) ← Enable.
6. افتح تبويب **Rules** في Firestore، امسح اللي موجود، والصق محتوى ملف **firestore.rules** كله ← **Publish**. (ده اللي بيخلّي كل مستخدم يشوف بياناته بس.)
7. **Authentication ← Settings ← Authorized domains ← Add domain** وضيف: `focus-tafra.pages.dev` (رابطك الفعلي من Cloudflare، وأي دومين خاص تشتريه بعدين).
8. جرّب: افتح الموقع ← اضغط **احفظ تقدمك** ← سجّل بجوجل. لو ظهرت «تم ربط حسابك» يبقى تمام.

## 4) ظبط الرابط (مرة واحدة)
لو رابطك مختلف عن `focus-tafra.pages.dev`: افتح `index.html` على GitHub، دوّر (Ctrl+F) على `focus-tafra.pages.dev` وبدّله برابطك في 4 أماكن (canonical و og:url و og:image و twitter:image). ده بيأثر بس على شكل الرابط لما يتشارك على فيسبوك/واتساب.

## أشياء مهمة
- **متصفحات التطبيقات** (فيسبوك، إنستجرام، واتساب): جوجل بتمنع تسجيل الدخول جواها. الموقع بيقول للمستخدم يفتح الرابط في Chrome/Safari.
- لو سجّلت دخول وفتحت من جهاز تاني فيه بيانات مختلفة: بيسألك تختار نسخة، وبيحتفظ بنسخة احتياطية من بيانات الجهاز.
- لو نسيت تعمل خطوة 3 (الـ config): الموقع يشتغل عادي لكن زر تسجيل الدخول بيختفي.
- الخصوصية والشروط: `privacy.html` و `terms.html` جاهزين (مراجعتهم القانونية عليك لو هتجمع مستخدمين كتير).
- ملف `_headers` بيضيف حماية أمنية على Cloudflare. لو غيّرت مزوّد تسجيل الدخول أو ضفت خدمة خارجية، ممكن تحتاج تعدّل سطر `Content-Security-Policy` فيه.

## لو في مشكلة
| المشكلة | الحل |
|---|---|
| تسجيل الدخول يقول "unauthorized domain" | ضيف الدومين في Firebase ← Authentication ← Settings ← Authorized domains |
| الموقع بيعرض النسخة القديمة | اعمل Ctrl+F5، أو انتظر دقيقة لحد ما Cloudflare يخلص النشر (تبويب Deployments) |
| البيانات مش بتتحفظ في السحابة | تأكد من نشر firestore.rules، ومن إن Firestore Database اتعملت |
| صفحة 404 | تأكد إن index.html في أول الـ repository مش جوه مجلد |

## تغييراتي عن النسخة القديمة (ملخص)
حجم الصفحة نزل من 3.3MB لـ ~250KB، الشريط العلوي والقائمة مكانوش بيظهروا على الموبايل (اتصلحوا)، صفحة الإعدادات بقت متاحة، السلسلة (streak) كانت مبتزيدش أبدًا، المؤقت بقى دقيق حتى لو الشاشة قفلت، اتشالت بيانات الدفع الوهمية والأرقام المزيفة، الوضع الفاتح اتصلح، والمزامنة السحابية بقت آمنة (مفيش كتابة فوق بيانات من غير ما تختار).
