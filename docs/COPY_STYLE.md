# Arabic copy style (UI and API messages)

Owner request 2026-10-11: no Egyptian colloquial anywhere in the system, and no
stiff classical prose either. Every user-visible Arabic string reads as clear,
respectful Modern Standard Arabic, the register of a well-localized modern app
(Google, Apple, Microsoft Arabic UIs). Short sentences, plain words.

Exceptions, all the owner's own choice (2026-12-24), on the landing page only: the
hero slogan; the title and line of «المنصة دي لمين؟» (`Stages.tsx`); the title
«آخر محاضرات نزلت» (`Latest.tsx`); the title «كل اللي هتحتاجه في مكان واحد» and the
four steps beside the lecture demo (`Inside.tsx`); the title «الأوائل بتوعنا»
(`TopStudents.tsx`, 2026-12-28); the titles «مواعيد المستر» and «تلاقي المستر فين؟»
and the line «أقرب ميعاد ...» (`Schedule.tsx`, `Centers.tsx`, 2026-12-29). These are
light Egyptian colloquial on purpose; do not "correct" them. A counted «كورس» takes no tanween:
«20 كورس», never «كورسًا».

## 1. Colloquial to standard

| Colloquial | Standard |
|---|---|
| دي / ده / دول | هذه / هذا / هؤلاء (or restructure to drop it) |
| اللي | الذي / التي / الذين (or restructure) |
| عايز / عاوز | تريد |
| إزاي | كيف |
| فين | أين |
| ليه | لماذا |
| إيه | ما / ماذا |
| مفيش | لا يوجد / لا توجد |
| لسه | لم ... بعد / حتى الآن |
| دلوقتي | الآن |
| كده | هكذا / بهذا الشكل |
| عشان / علشان | لـ / لكي / لأن |
| بس | فقط / لكن |
| كمان / برضو | أيضًا |
| تاني | مرة أخرى / مجددًا |
| حاجة / حاجات | شيء / أشياء, or the specific noun (عنصر، محتوى، إشعار) |
| بتاع / بتاعتك | الخاص بك, or a suffix (محاضرتك) |
| هـ + verb (هيظهر، هتلاقيها) | سـ + verb (سيظهر، ستجدها) |
| بـ + verb (بيفتح، بتشتغل) | plain present (يفتح، تعمل) |
| اتـ passive (اتفعّلت، اتمسح) | تم + verbal noun (تم التفعيل، تم الحذف) |
| مش | ليس / لا / غير |
| خلّي | اجعل / اترك (or restructure) |
| اختار (as an imperative) | اختر |
| ادخل على | افتح / ادخل إلى |
| شوف | اعرض / اطّلع على |
| أهلاً يا X | مرحبًا X |
| عندك | لديك |
| أول ما | بمجرد |
| زي | مثل |
| كتير | كثير |
| خد | احصل على |
| جرّب تاني | حاول مرة أخرى |
| يلا، حلو، أوي، خالص | remove, or use تمامًا / إطلاقًا |

## 2. Not too formal

- Avoid: يُرجى التكرم، نحيطكم علمًا، حيث إنّ، لعلّ، ريثما، إذ.
- No case endings, and no tashkeel beyond what is already there (a shadda such as تعذّر is fine).
- Prefer a direct imperative («أدخل الكود») over «يُرجى إدخال الكود». Use «يُرجى» rarely.

## 3. Cut the filler

- Delete any sentence that states the obvious, cheerleads or chats.
  - Example the owner hated: «الحصة دي بتاعتك. ادخل وكمّل مذاكرتها.» Delete it; the «دخول» button already says it.
- Keep only hints that carry real information:
  - a rule or a limit;
  - a consequence;
  - the next step, when that step isn't obvious.
- When deleted text was the only content of an element, remove that element and any wrapper left empty, so no blank box or stray gap remains.

## 4. Consistency

- **Address:** second person, masculine singular, as the app already does. Never «حضرتك».
- **Toasts after an action:** «تم + verbal noun», e.g. «تم الحفظ», «تم حذف الكورس».
- **Errors:** «تعذّر ...».
- **Empty states:** «لا توجد ... بعد».
- **Domain terms stay exactly as they are:** كورس، محاضرة، حصة، كود، سنتر، أونلاين، عرض، امتحان / اختبار (keep each file's own term), الإشعارات. Do not rename features.
- **Stats page:** «إحصائياتي» becomes «الإحصائيات» wherever it names that page (nav label, short label, page title, links).
- **Digits:** Latin only (0-9), never Arabic-Indic.
- **Dashes:** no em or en dashes (— –) in Arabic text; use a comma, a colon or «·».
- **Quotes:** «» for quoting names.

## 5. Never change

- Identifiers, keys, routes, CSS classes, logic.
- Data stored in the database, e.g. signup field labels typed by staff.
- An exact string that both the server and the web match on: change both together, or neither.
