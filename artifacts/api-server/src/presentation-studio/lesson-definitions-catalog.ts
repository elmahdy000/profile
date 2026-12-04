/**
 * Audited Official Ministry Textbook Supplement Catalog (Units 1–4, Lessons 1-1 to 4-4)
 * Strictly isolated to Presentation Studio (does NOT modify live student tables).
 * Every term, objective, and exam tip is sourced strictly from the official
 * Programming & Artificial Intelligence Part 1 Ministry Textbook (pp. 4–101).
 */

export interface CatalogDefinition {
  termAr: string;
  meaningAr: string;
  termEn: string;
  meaningEn: string;
  page: string;
}

export interface LessonCatalogEntry {
  code: string;
  learningObjectivesAr: string[];
  learningObjectivesEn: string[];
  extraDefinitions: CatalogDefinition[];
  examTipsAr: string[];
  examTipsEn: string[];
}

export const LESSON_DEFINITIONS_CATALOG: Record<string, LessonCatalogEntry> = {
  "1-1": {
    code: "1-1",
    learningObjectivesAr: [
      "شرح المراحل الرئيسية لتطور تكنولوجيا المعلومات وتأثيرها في المجتمع.",
      "تقديم أمثلة على التحولات الاجتماعية والتقنيات الناشئة الناتجة عن تكنولوجيا المعلومات، وشرح خصائصها.",
    ],
    learningObjectivesEn: [
      "Explain the major stages in the development of information technology and their impact on society.",
      "Give examples of social changes and emerging technologies brought about by information technology, and explain their characteristics.",
    ],
    extraDefinitions: [
      {
        termAr: "الحد الفيزيائي لقانون مور (حد تصغير الترانزستورات)",
        meaningAr:
          "اقتراب تصغير الترانزستورات في الدوائر المتكاملة في السنوات الأخيرة من حد فيزيائي، حيث تؤدي محاولة التصغير الإضافي إلى مشكلات مثل ظاهرة النفق الكمومي وتيارات التسرب، مما يصعّب تحقيق أداء أعلى واستهلاك طاقة أقل في الوقت نفسه، ويدفع إلى اتجاهات بديلة مثل المعالجة المتوازية والحوسبة الكمومية.",
        termEn: "Physical limit of Moore's Law (miniaturization limit)",
        meaningEn:
          "In recent years, the miniaturization of transistors has been approaching a physical limit; making circuits any smaller causes problems such as the quantum tunneling effect and leakage current, making it difficult to achieve both higher performance and lower power consumption at the same time, and prompting new directions like parallel processing and quantum computing.",
        page: "p.6",
      },
    ],
    examTipsAr: [
      "الترتيب الزمني للمراحل الخمس لتطور تكنولوجيا المعلومات: الأربعينيات–الستينيات (ظهور الحاسوب مثل ENIAC بالصمامات المفرغة للحسابات العسكرية والعلمية) ← السبعينيات–الثمانينيات (انتشار الحواسيب الشخصية PCs وبداية الاستخدام الفردي) ← التسعينيات (إتاحة الإنترنت تجاريًا وظهور الويب، عولمة المعلومات والبريد الإلكتروني) ← الألفينيات (ظهور الهواتف الذكية مثل iPhone والانتشار السريع للإنترنت المحمول) ← 2010 فصاعدًا (انتشار الحوسبة السحابية، وتحليل البيانات الضخمة والذكاء الاصطناعي، ومفهوم «تكنولوجيا المعلومات كخدمة»).",
      "قانون مور ملاحظة تجريبية تشير إلى تضاعف عدد الترانزستورات على الدائرة المتكاملة تقريبًا كل عامين، وقد اقترب مؤخرًا من حد فيزيائي بسبب ظاهرة النفق الكمومي وتيارات التسرب، ما أدى إلى التوجه نحو المعالجة المتوازية متعددة الأنوية والحوسبة الكمومية.",
      "في القيادة الذاتية، قد يؤدي تأخير قدره 0.1 ثانية فقط إلى حادث؛ لذلك تُستخدم الحوسبة الطرفية لمعالجة بيانات الكاميرات والمستشعرات فورًا داخل المركبة نفسها بدلًا من إرسالها إلى السحابة وانتظار القرار.",
      "فخاخ امتحانية شائعة: التجارة الإلكترونية (EC) تعني البيع والشراء عبر الإنترنت (مثل Amazon وeBay) وليس الشراء نقدًا في المتاجر الفعلية؛ والواقع المعزز (AR) يضيف معلومات رقمية فوق العالم الحقيقي بينما يغمر الواقع الافتراضي (VR) المستخدم في بيئة افتراضية.",
      "في سؤال التحليل حول انتشار الحوسبة السحابية (منذ 2010 فصاعدًا)، يجب الإشارة صراحةً إلى ثلاثة محاور: تحليل البيانات الضخمة، والذكاء الاصطناعي، ومفهوم «تكنولوجيا المعلومات كخدمة» المقدَّمة عبر الإنترنت.",
    ],
    examTipsEn: [
      "Memorize the exact chronological order of the five IT stages: 1940s–60s (ENIAC, vacuum tubes) → 1970s–80s (PCs) → 1990s (commercial Internet & Web) → 2000s (smartphones & mobile Internet) → 2010s onward (cloud computing, big data, AI, 'IT as a service').",
      "Moore's Law (transistors roughly double every two years) is approaching a physical limit due to the quantum tunneling effect and leakage current, prompting parallel processing with multi-core processors and quantum computers.",
      "In autonomous driving, even a 0.1-second delay can cause an accident; edge computing processes camera and sensor data immediately inside the vehicle rather than waiting on the cloud.",
      "Common traps: E-commerce (EC) means buying/selling online (NOT cash in physical stores); AR overlays digital info on the real world while VR immerses users in a virtual space (VR is NOT for faster computation—that is quantum computing).",
      "For cloud computing analysis (2010s onward), cite all three elements: large-scale data analysis, AI, and 'IT as a service'.",
    ],
  },

  "1-2": {
    code: "1-2",
    learningObjectivesAr: [
      "شرح ماهية الذكاء الاصطناعي (AI).",
      "توضيح موقع الذكاء الاصطناعي التوليدي ضمن تقنيات الذكاء الاصطناعي.",
    ],
    learningObjectivesEn: [
      "Explain what AI is.",
      "Explain how generative AI is positioned within AI technologies.",
    ],
    extraDefinitions: [
      {
        termAr: "التسلسل الهرمي لتقنيات الذكاء الاصطناعي (الفئات المتداخلة)",
        meaningAr:
          "العلاقة التراتبية المتداخلة بين تقنيات الذكاء الاصطناعي من الأوسع إلى الأكثر تخصصًا: الذكاء الاصطناعي (AI) يشمل التعلم الآلي (Machine Learning)، وداخل التعلم الآلي يوجد التعلم العميق (Deep Learning)، وداخل التعلم العميق يقع الذكاء الاصطناعي التوليدي (Generative AI) — أي: AI > التعلم الآلي > التعلم العميق > الذكاء الاصطناعي التوليدي.",
        termEn: "Hierarchy of AI Technologies (Nested Categories)",
        meaningEn:
          "The nested relationship among AI technologies from broadest to most specialized: within AI there is machine learning, within machine learning there is deep learning, and within deep learning there is generative AI (AI > Machine Learning > Deep Learning > Generative AI), rather than four separate or parallel technologies.",
        page: "p.13–14",
      },
    ],
    examTipsAr: [
      "احفظ الترتيب المتداخل بدقة من الأعم إلى الأخص: الذكاء الاصطناعي (AI) > التعلم الآلي > التعلم العميق > الذكاء الاصطناعي التوليدي (ليست تقنيات منفصلة أو متوازية).",
      "احفظ مثالًا من الكتاب لكل مستوى: الذكاء الاصطناعي (التعرف على الكلام والصور والترجمة)، التعلم الآلي (مرشحات البريد المزعج وتوصيات المنتجات)، التعلم العميق (تحليل الصور في القيادة الذاتية كتمييز المشاة وتوليف الكلام)، الذكاء الاصطناعي التوليدي (ChatGPT وتوليد الصور والصوت والنصوص والبرمجيات).",
      "فخ امتحاني متكرر: مرشح البريد المزعج (Spam filter) مثال على التعلم الآلي وليس الذكاء الاصطناعي التوليدي؛ أما الذكاء الاصطناعي التوليدي فيستخدم التعلم العميق لتوليد بيانات جديدة.",
      "يعتمد التعلم العميق على بيانات واسعة النطاق لتعلم الأنماط المعقدة؛ لذا قد يخطئ الذكاء الاصطناعي في الحالات النادرة التي لم يرها كثيرًا في بيانات التدريب.",
      "الذكاء الاصطناعي اليوم ضيق النطاق (Narrow AI) وقد ينتج الذكاء الاصطناعي التوليدي «هلوسة» (معلومات مقنعة ظاهريًا لكنها غير صحيحة واقعيًا)؛ لذا يجب دائمًا التحقق من المصادر الموثوقة.",
    ],
    examTipsEn: [
      "Memorize the strict nested hierarchy: AI > Machine Learning > Deep Learning > Generative AI (NOT separate or identical technologies).",
      "Textbook examples per level: AI (speech/image recognition, translation), Machine Learning (spam filters, product recommendations), Deep Learning (autonomous-driving image analysis, speech synthesis), Generative AI (ChatGPT, image/audio/text/code generation).",
      "Frequent trap: a spam filter is Machine Learning, NOT Generative AI; Generative AI uses deep learning to generate new data.",
      "Deep learning needs large-scale data to learn complex patterns and can fail on rare cases sparsely seen during training.",
      "Today's AI is Narrow AI and Generative AI can hallucinate plausible-sounding falsehoods — always verify against reliable sources.",
    ],
  },

  "1-3": {
    code: "1-3",
    learningObjectivesAr: [
      "تقديم أمثلة على استخدام الذكاء الاصطناعي في الحياة اليومية ومختلف الصناعات.",
      "شرح المجالات التي يُجيدها الذكاء الاصطناعي والمجالات التي تتطلب الحذر عند استخدامه.",
    ],
    learningObjectivesEn: [
      "Give examples of how AI is used in daily life and various industries.",
      "Explain what AI is good at and what requires caution when using AI.",
    ],
    extraDefinitions: [
      {
        termAr: "قدرات الذكاء الاصطناعي (ما يُجيده الذكاء الاصطناعي)",
        meaningAr:
          "المهام التي يتفوق فيها الذكاء الاصطناعي، وتشمل: اكتشاف الأنماط وتصنيفها في البيانات المعقدة مثل الصور والنصوص، والتعرف على الصور والصوت والنصوص وتوليدها، والاستدلال الاحتمالي والتنبؤ بناءً على البيانات.",
        termEn: "What AI is good at (Strengths of AI)",
        meaningEn:
          "Tasks in which AI excels: finding and classifying patterns in complex data such as images and text, recognizing and generating images, audio, and text, and performing probabilistic reasoning and prediction based on data.",
        page: "p.21",
      },
      {
        termAr: "ما يتطلب الحذر عند استخدام الذكاء الاصطناعي",
        meaningAr:
          "الجوانب التي تستوجب الحذر وتدخل الحكم البشري عند استخدام الذكاء الاصطناعي، وتشمل: الأحكام الأخلاقية (خشية التمييز أو التحيز)، والأحكام المتعلقة بالمعلومات الشخصية أو الخصوصية، واتخاذ القرار النهائي (تحديد المسؤول عن النتيجة)، ودقة الأحكام عند تحيز بيانات التدريب، والهلوسة، وحقوق المؤلف في بيانات التدريب، ومشكلة الصندوق الأسود.",
        termEn: "What requires caution when using AI",
        meaningEn:
          "Areas requiring caution and human oversight when using AI: ethical judgments (risk of discrimination or prejudice), judgments involving personal information or privacy, final decision-making (responsibility), accuracy when training data is biased, hallucination, copyrighted works in training data, and the black-box problem.",
        page: "p.21",
      },
      {
        termAr: "الاستدلال الاحتمالي والتنبؤ بناءً على البيانات",
        meaningAr:
          "إحدى نقاط القوة الأساسية للذكاء الاصطناعي، وتعني استنتاج النتائج المرجَّحة وإجراء التنبؤات اعتمادًا على الأنماط المستخلصة من البيانات.",
        termEn: "Probabilistic reasoning and prediction based on data",
        meaningEn:
          "One of AI's core strengths, involving inferring likely outcomes and making predictions based on patterns learned from data.",
        page: "p.21",
      },
      {
        termAr: "اتخاذ القرار النهائي والحكم البشري",
        meaningAr:
          "مبدأ يؤكد أن القرارات النهائية (مثل التشخيص الطبي النهائي من صور الأشعة السينية) لا يجوز تركها للذكاء الاصطناعي وحده بل يجب تأكيدها من قِبل إنسان مختص، لأن الذكاء الاصطناعي لا يتحمل المسؤولية عن النتائج.",
        termEn: "Final decision-making and human judgment",
        meaningEn:
          "The principle that final decisions (such as confirming a medical diagnosis from X-ray images) require human judgment rather than being left to AI alone, because human responsibility is needed where ethics, privacy, fairness, and accountability for outcomes are involved.",
        page: "p.21, p.25",
      },
      {
        termAr: "تأثير تحيز بيانات التدريب على دقة الأحكام",
        meaningAr:
          "محدودية تتطلب الحذر عند استخدام الذكاء الاصطناعي، إذ إن وجود تحيز في بيانات التدريب يؤثر سلبًا في دقة أحكام الذكاء الاصطناعي وقد يؤدي إلى نتائج غير دقيقة أو غير عادلة.",
        termEn: "Accuracy of judgments when training data is biased",
        meaningEn:
          "A key caution when using AI: when the training data is biased, the accuracy of AI judgments can become unreliable and lead to incorrect or unfair results.",
        page: "p.21–22",
      },
    ],
    examTipsAr: [
      "الخدمات اليومية الأربع وأمثلتها: أنظمة التوصية (YouTube وAmazon وSpotify)، المساعدات الصوتية (Siri وGoogle Assistant)، الترجمة الآلية (Google Translate وDeepL)، والتعرف على الوجه (فتح قفل الهاتف).",
      "الصناعات الأربع وأمثلتها: الرعاية الصحية (التشخيص بالصور من الأشعة السينية والمقطعية، ودعم اكتشاف الأدوية)، الزراعة (توقع موعد الحصاد واكتشاف الآفات والأمراض)، التصنيع (أتمتة فحص جودة المنتجات والصيانة التنبؤية)، والخدمات اللوجستية (تحسين مسارات التوصيل).",
      "فرّق بدقة بين ما يُجيده الذكاء الاصطناعي (اكتشاف الأنماط، التعرف والتوليد، الاستدلال الاحتمالي والتنبؤ، المعالجة السريعة للبيانات الضخمة) وما يتطلب الحذر (الأحكام الأخلاقية، الخصوصية، القرار النهائي، تحيز البيانات، الهلوسة، حقوق المؤلف، الصندوق الأسود).",
      "يجب تأكيد الطبيب البشري للتشخيص بالصور لأن الذكاء الاصطناعي قد يخطئ ولا يتحمل المسؤولية القانونية أو الأخلاقية عن النتيجة.",
    ],
    examTipsEn: [
      "Four everyday AI services: Recommendation systems (YouTube, Amazon, Spotify), Voice assistants (Siri, Google Assistant), Machine translation (Google Translate, DeepL), Face recognition (smartphone unlocking).",
      "Four industries: Healthcare (X-ray/CT image diagnosis, drug discovery), Agriculture (harvest timing, pest/disease detection), Manufacturing (automated quality inspection, predictive maintenance), Logistics (delivery route optimization).",
      "Distinguish AI strengths (pattern discovery/classification, image/audio/text recognition & generation, probabilistic prediction, high-speed large-data processing) from cautions (ethics, privacy, final decisions, biased training data, hallucination, copyright, black-box problem).",
      "A human doctor must confirm medical image-diagnosis AI because AI can make mistakes and cannot bear legal or ethical responsibility.",
    ],
  },

  "1-4": {
    code: "1-4",
    learningObjectivesAr: [
      "شرح ماهية التحيز الخوارزمي ووصف أسبابه الرئيسية.",
      "ربط المبادئ الأساسية لأخلاقيات الذكاء الاصطناعي (العدالة، والشفافية، وحماية الخصوصية، والمساءلة) بمواقف محددة.",
    ],
    learningObjectivesEn: [
      "Explain what algorithmic bias is and describe its main causes.",
      "Connect the basic principles of AI ethics (fairness, transparency, privacy protection, and accountability) to specific situations.",
    ],
    extraDefinitions: [
      {
        termAr: "الأسباب الرئيسية للتحيز الخوارزمي",
        meaningAr:
          "ينشأ التحيز الخوارزمي من مصدرين رئيسيين: (1) تحيز بيانات التدريب، مثل نقص البيانات الخاصة بسمات معينة أو انعكاس الاتجاهات التمييزية السابقة في البيانات؛ (2) طريقة بناء النظام نفسه، مثل الاختيار غير المناسب للمتغيرات، أو استخدام متغير بديل يمثل بصورة غير مباشرة سمة محمية، أو تصميم النموذج نفسه.",
        termEn: "Main causes of algorithmic bias",
        meaningEn:
          "Algorithmic bias arises from two main sources: (1) biased training data — such as insufficient data on certain attributes or past discriminatory tendencies reflected in the data; and (2) how the system is built — such as an inappropriate choice of variables, a proxy variable that indirectly stands in for a protected attribute, or the design of the model itself.",
        page: "p.27",
      },
      {
        termAr: "السمة المحمية",
        meaningAr:
          "صفة شخصية حساسة (مثل النوع الاجتماعي أو المجموعة العرقية) لا يجوز التمييز ضد أصحابها ظلمًا، وقد يتسرب التحيز ضدها بشكل غير مباشر عبر متغير بديل أثناء بناء نموذج الذكاء الاصطناعي.",
        termEn: "Protected attribute",
        meaningEn:
          "A personal characteristic (such as gender or ethnic group) that should not be unfairly discriminated against, for which a proxy variable may indirectly stand in during AI system design.",
        page: "p.27",
      },
    ],
    examTipsAr: [
      "سببا التحيز الخوارزمي: (1) تحيز بيانات التدريب (نقص البيانات أو تمييز سابق)، (2) طريقة بناء النظام (اختيار متغيرات غير مناسب، متغير بديل لسمة محمية، أو تصميم النموذج). فخ شائع: بطء معالجة الحاسوب ليس سببًا للتحيز الخوارزمي!",
      "فخ الصندوق الأسود: حتى لو بدت النتيجة صحيحة، يظل غموض عملية اتخاذ القرار مشكلة لأنه يصعّب التحقق من صحتها واكتشاف الأخطاء؛ لذا يُبحث في الذكاء الاصطناعي القابل للتفسير (XAI).",
      "فخ المسؤولية: عند وقوع خطأ في حكم الذكاء الاصطناعي لم يُحدَّد بعد معيار واضح لمن يتحمل المسؤولية (المطور أم المشغّل أم المستخدم).",
      "اربط المبادئ الأربعة لأخلاقيات الذكاء الاصطناعي بمواقف محددة: العدالة (عدم التمييز)، الشفافية (إظهار آلية القرار)، حماية الخصوصية (عدم إساءة استخدام البيانات الشخصية)، المساءلة (تحمل الإجابة عند الخطأ).",
      "قضيتا الخصوصية الأساسيتان: المراقبة بالتعرف على الوجه في الأماكن العامة، والجمع المكثف لبيانات السلوك عبر الإنترنت.",
    ],
    examTipsEn: [
      "Two main causes of algorithmic bias: (1) biased/insufficient training data or historical discrimination, (2) system design (inappropriate variables, proxy variable for a protected attribute, model design). Trap: slow computer processing speed is NEVER a cause.",
      "Black-box trap: even if a result looks correct, an opaque decision process is still a problem because it prevents verification — hence Explainable AI (XAI).",
      "Responsibility trap: no clear universal standard yet defines whether developer, operator, or user bears responsibility when AI errs.",
      "Match the 4 AI ethics principles: Fairness (no unjust discrimination), Transparency (clear decision process), Privacy protection (proper handling of personal data), Accountability (being answerable when wrong).",
      "Two textbook privacy issues: surveillance via face recognition in public spaces, and mass collection/analysis of online behavior data.",
    ],
  },

  "2-1": {
    code: "2-1",
    learningObjectivesAr: [
      "شرح كيفية تأمين بروتوكول HTTPS للاتصال: كيف تستخدم مصافحة TLS التشفير بالمفتاح العام لمشاركة مفتاح بأمان، وكيف يحمي التشفير بالمفتاح المشترك البيانات التي تلي ذلك.",
      "وصف كيفية استخدام المصادقة، بما في ذلك المصادقة متعددة العوامل، في الخدمات الواقعية، وتوضيح سبب الجمع بين تقنيات الأمان.",
    ],
    learningObjectivesEn: [
      "Explain how HTTPS secures communication: how the TLS handshake uses public-key cryptography to share a key safely, and how common-key cryptography then protects the data that follows.",
      "Describe how authentication, including multi-factor authentication, is used in real services, and explain why security technologies are combined.",
    ],
    extraDefinitions: [
      {
        termAr: "تقسيم الأدوار في تشفير HTTPS (الجمع بين التشفير بالمفتاح العام والمشترك)",
        meaningAr:
          "استخدام التشفير بالمفتاح العام لمشاركة المفتاح بأمان، ثم استخدام التشفير بالمفتاح المشترك لتبادل كميات كبيرة من البيانات بسرعة؛ مما يحقق الأمان وسرعة الاتصال معًا.",
        termEn: "Role division of cryptography in HTTPS",
        meaningEn:
          "Using public-key cryptography to share keys safely and common-key cryptography to exchange large amounts of data quickly, achieving both security and communication speed.",
        page: "p.35",
      },
      {
        termAr: "التنصت (Eavesdropping)",
        meaningAr:
          "تهديد أمني يتمثل في اعتراض محتوى الاتصال أو قراءته من قِبل أطراف ثالثة أثناء النقل، وتمنعه تقنية التشفير في اتصال HTTPS.",
        termEn: "Eavesdropping",
        meaningEn:
          "A threat in which communication content is intercepted or read by unauthorized third parties during transmission; prevented by encryption (HTTPS).",
        page: "p.34",
      },
      {
        termAr: "التلاعب بالبيانات أثناء الاتصال (Tampering)",
        meaningAr:
          "تهديد أمني يتمثل في تغيير البيانات أو تعديلها أثناء نقلها عبر الشبكة، ويكشفه التوقيع الرقمي وتوفره حماية HTTPS.",
        termEn: "Tampering (during communication)",
        meaningEn:
          "A threat in which data is altered during transmission; detected by digital signatures and addressed by HTTPS.",
        page: "p.34",
      },
      {
        termAr: "انتحال الشخصية (Impersonation)",
        meaningAr:
          "تهديد أمني يتمثل في تظاهر جهة ما بأنها موقع حقيقي (موقع مزيف) أو مُرسِل شرعي؛ وتُواجَه هذه المخاطر بالشهادات الرقمية للتحقق من أصالة الطرف الآخر وبالتوقيع الرقمي للتحقق من المُرسِل.",
        termEn: "Impersonation",
        meaningEn:
          "A threat in which an attacker pretends to be a genuine website (fake website) or legitimate sender; countered by digital certificates (partner authenticity) and digital signatures (sender authenticity).",
        page: "p.34",
      },
      {
        termAr: "تسجيل الدخول غير المصرح به (Unauthorized login)",
        meaningAr:
          "تهديد أمني يتيح لشخص غير مخوَّل الوصول إلى الحساب عند تسرّب عامل مصادقة واحد مثل كلمة المرور، وتمنعه المصادقة متعددة العوامل.",
        termEn: "Unauthorized login",
        meaningEn:
          "A threat in which an unauthorized party gains account access if a single factor (such as a password) is leaked; prevented by multi-factor authentication.",
        page: "p.35",
      },
      {
        termAr: "أمثلة المصادقة متعددة العوامل في الخدمات الواقعية",
        meaningAr:
          "تطبيقات عملية تجمع بين عاملين مختلفين، مثل: الخدمات المصرفية عبر الإنترنت (كلمة مرور + كلمة مرور لمرة واحدة)، وتسجيل الدخول إلى شبكات التواصل الاجتماعي (كلمة مرور + مصادقة عبر رسائل SMS)، والتسوق عبر الإنترنت (كلمة مرور + رمز لمرة واحدة من 3-D Secure)، وتسجيل الدخول إلى حاسوب الشركة المحمول (بطاقة ذكية + بصمة الإصبع).",
        termEn: "Multi-factor authentication in real services",
        meaningEn:
          "Real-world combinations of different authentication factors: online banking (password + one-time password), SNS login (password + SMS authentication), online shopping (password + one-time code from 3-D Secure), and company laptop login (smart card + fingerprint authentication).",
        page: "p.35",
      },
      {
        termAr: "خدمة 3-D Secure",
        meaningAr:
          "آلية مصادقة تُستخدم في التسوق عبر الإنترنت لتوفير رمز لمرة واحدة (عامل حيازة) يُجمع مع كلمة المرور (عامل معرفة) لتأمين عمليات الشراء.",
        termEn: "3-D Secure",
        meaningEn:
          "A security mechanism used in online shopping that provides a one-time code (possession factor) combined with a password (knowledge factor) for multi-factor authentication.",
        page: "p.35",
      },
      {
        termAr: "الجمع بين تقنيات الأمان (حماية الخدمات عبر الإنترنت)",
        meaningAr:
          "تحقيق أمان الاتصالات والخدمات بدمج عدة تقنيات معًا لا بتقنية واحدة، كما في التسوق عبر الإنترنت: التشفير (HTTPS) لمنع التنصت، والشهادة الرقمية للتحقق من أصالة الموقع، والمصادقة متعددة العوامل لمنع الدخول غير المصرح به، والتوقيع الرقمي لاكتشاف التلاعب ببيانات الطلب.",
        termEn: "Combining security technologies",
        meaningEn:
          "Achieving safe communication and services by layering multiple technologies together rather than relying on one—such as in online shopping: encryption (HTTPS), digital certificates, multi-factor authentication, and digital signatures—to counter eavesdropping, tampering, impersonation, and unauthorized login simultaneously.",
        page: "p.36",
      },
      {
        termAr: "المصادقة على خطوتين باستخدام العامل نفسه (Two-step authentication using the same factor)",
        meaningAr:
          "استخدام وسيلتين من فئة المصادقة نفسها، مثل تعيين كلمتي مرور أو كلمة مرور مع سؤال سري (كلاهما من عامل المعرفة)، وهي لا تُعد مصادقة متعددة العوامل.",
        termEn: "Two-step authentication (using the same factor)",
        meaningEn:
          "Using two checks from the same authentication category—such as setting two passwords or a password plus a secret question (both knowledge factors)—which does not constitute multi-factor authentication.",
        page: "p.37",
      },
    ],
    examTipsAr: [
      "لماذا يجمع HTTPS بين نوعي التشفير؟ التشفير بالمفتاح العام لمشاركة المفتاح المشترك بأمان، والتشفير بالمفتاح المشترك لتبادل البيانات بسرعة (لأن المفتاح العام وحده بطيء).",
      "اتجاه المفتاحين: في التشفير بالمفتاح العام يقفل المفتاح العام ويفتح الخاص؛ وفي التوقيع الرقمي ينعكس الاتجاه: يوقّع المُرسِل بالمفتاح الخاص ويتحقق المُستقبِل بالمفتاح العام.",
      "فخ شائع: كلمتا مرور أو كلمة مرور + سؤال سري ليستا مصادقة متعددة العوامل لأنهما من عامل المعرفة نفسه (مصادقة على خطوتين بالعامل نفسه).",
      "اربط كل تهديد بتقنيته: التنصت ← التشفير؛ التلاعب وعدم الإنكار ← التوقيع الرقمي؛ الموقع المزيف ← الشهادة الرقمية (عبر CA)؛ الدخول غير المصرح به ← المصادقة متعددة العوامل.",
      "احفظ مراحل مصافحة TLS بالترتيب (الاتصال ← تبادل المفاتيح ← نقل البيانات)، وتذكر استخدام اتفاق Diffie-Hellman في الإصدارات الحديثة.",
    ],
    examTipsEn: [
      "Why HTTPS combines both: public-key cryptography shares the common key safely; common-key cryptography exchanges bulk data quickly (public-key alone would be slow).",
      "Key direction: Public-key encryption locks with Public Key and unlocks with Private Key; Digital Signature reverses it — signs with Private Key and verifies with Public Key.",
      "Common trap: Two passwords or password + secret question are NOT MFA (both are knowledge factors — two-step authentication using the same factor).",
      "Threat-to-control map: Eavesdropping → Encryption; Tampering/Non-repudiation → Digital signature; Fake site → Digital certificate (via CA); Unauthorized login → MFA.",
      "TLS handshake order: Connection → Key exchange (Diffie-Hellman in modern TLS) → Data communication.",
    ],
  },

  "2-2": {
    code: "2-2",
    learningObjectivesAr: [
      "شرح أدوار جدران الحماية، والشبكات الافتراضية الخاصة (VPN)، والمناطق المعزولة (DMZ) في حماية الشبكة.",
      "وصف مفهومَي الدفاع في العمق وانعدام الثقة، وتوضيح سبب كون الوصول متعدد الطبقات والمُتحقَّق منه أقوى من الاعتماد على حاجز واحد.",
    ],
    learningObjectivesEn: [
      "Explain the roles of firewalls, VPNs, and DMZs in protecting a network.",
      "Describe defense in depth and zero trust, and explain why layered, verified access is stronger than a single barrier.",
    ],
    extraDefinitions: [
      {
        termAr: "مثال قواعد جدار الحماية (خادم الويب مقابل خادم قواعد البيانات)",
        meaningAr:
          "تطبيق قواعد مسبقة تسمح بالوصول الخارجي إلى خادم الويب، بينما تمنع الوصول الخارجي المباشر إلى خادم قواعد البيانات الداخلي.",
        termEn: "Firewall rule example (web server vs. database server)",
        meaningEn:
          "Applying preset rules that allow external access to a web server while denying direct external access to the internal database server.",
        page: "p.42",
      },
      {
        termAr: "حماية VPN على شبكات Wi-Fi العامة",
        meaningAr:
          "تشفير محتوى الاتصال عبر الشبكة الافتراضية الخاصة (VPN) مما يقلل خطر التنصت حتى عند استخدام شبكات Wi-Fi العامة.",
        termEn: "VPN protection on public Wi-Fi",
        meaningEn:
          "Because VPN encrypts communication content, it reduces the risk of eavesdropping even when connecting over public Wi-Fi.",
        page: "p.42",
      },
      {
        termAr: "الهدف الوقائي للمنطقة المعزولة (DMZ)",
        meaningAr:
          "منع وصول الضرر إلى الشبكة الداخلية حتى في حال تعرّض أحد الخوادم المعرّضة للخارج (مثل خادم الويب أو البريد) لهجوم، وهي لا تهدف إلى تعريض جميع الخوادم للخارج.",
        termEn: "Protective purpose of a DMZ",
        meaningEn:
          "By isolating public-facing servers in a DMZ, damage to the internal network can be prevented even if a public-facing server is attacked (it does not expose all servers to the outside).",
        page: "p.42",
      },
      {
        termAr: "التحقق المستمر في نهج انعدام الثقة (الهوية وصلاحيات الوصول)",
        meaningAr:
          "إجراء التحقق من الهوية وفحص صلاحيات الوصول في كل مرة يُطلب فيها الوصول، حتى لو كان الاتصال صادرًا من داخل شبكة المؤسسة.",
        termEn: "Continuous verification in Zero Trust",
        meaningEn:
          "Performing identity verification and access permission checks every single time access is requested, even when the request comes from inside the organization's network.",
        page: "p.43",
      },
      {
        termAr: "تكامل الدفاع في العمق مع انعدام الثقة",
        meaningAr:
          "الجمع بين تعدد طبقات الحماية (جدار الحماية، VPN، DMZ، حماية الأجهزة الطرفية) ومبدأ انعدام الثقة (التحقق من كل طلب وصول دون ثقة تلقائية) لضمان بقاء الشبكة محمية حتى إذا فشلت إحدى وسائل الحماية.",
        termEn: "Combining defense in depth and zero trust",
        meaningEn:
          "Layering network defenses (firewall, VPN, DMZ, endpoints) together with zero trust (verifying every access request with no automatic trust) so that one breach is far less likely to expose the entire network.",
        page: "p.46",
      },
    ],
    examTipsAr: [
      "الدفاع في العمق أقوى من الاكتفاء بجدار حماية واحد لأن اختراق حاجز وحيد يكشف الشبكة كلها، بينما تعدد الطبقات يضمن حماية الطبقة التالية.",
      "الطبقات الأربع للدفاع في العمق بالترتيب: 1) مدخل الشبكة (جدار الحماية) ← 2) مسار الاتصال (VPN) ← 3) موضع الخوادم (DMZ) ← 4) الأجهزة الطرفية (مكافحة الفيروسات وتحديث نظام التشغيل).",
      "فخ DMZ: تعزل الخوادم المعرّضة للخارج لمنع وصول الضرر للشبكة الداخلية — لا تكشف جميع الخوادم ولا تسرّع الاتصال ولا تحذف الفيروسات.",
      "فخ VPN: يُستخدم للعمل عن بُعد وربط الفروع والتشفير على Wi-Fi العامة، ولا يحذف الملفات المصابة بالفيروسات.",
      "انعدام الثقة مقابل أمن المحيط: السحابة والعمل عن بُعد أزالا حدود «الداخل والخارج»، لذا لا ثقة تلقائية حتى في الاتصالات الداخلية بل تحقق دائم من كل طلب.",
    ],
    examTipsEn: [
      "Defense in depth beats a single firewall because if one barrier is breached, the next layer still protects the network.",
      "Four defense-in-depth layers: Layer 1 Network entry (Firewall) → Layer 2 Communication path (VPN) → Layer 3 Server placement (DMZ) → Layer 4 Endpoints (Antivirus & OS updates).",
      "DMZ trap: isolates public-facing servers to protect the internal network — does NOT expose all servers, speed up connections, or delete viruses.",
      "VPN trap: used for remote work, connecting branches, and encrypting public Wi-Fi — NOT for automatically deleting virus-infected files.",
      "Zero trust vs. perimeter: cloud services and remote work blurred inside/outside boundaries, so every access request (even internal) is verified.",
    ],
  },

  "2-3": {
    code: "2-3",
    learningObjectivesAr: [
      "شرح ماهية الحادث الأمني ووصف مراحل الاستجابة للحوادث بالترتيب الصحيح.",
      "تطبيق مفهوم تقييم المخاطر من خلال ترتيب المخاطر حسب الأولوية وفقًا لتأثيرها واحتماليتها.",
    ],
    learningObjectivesEn: [
      "Explain what a security incident is and describe the stages of incident response in the correct order.",
      "Apply the idea of risk assessment by prioritizing risks according to their impact and likelihood.",
    ],
    extraDefinitions: [
      {
        termAr: "أهمية الالتزام بترتيب مراحل الاستجابة للحوادث",
        meaningAr:
          "ضرورة تنفيذ مراحل الاستجابة الست بتتابع ثابت؛ فالاحتواء يسبق إزالة التهديد لمنع انتشار الضرر، وإزالة التهديد تسبق التعافي، إذ إن الاستعادة قبل تحديد السبب وإزالته قد تؤدي إلى تكرار الحادث نفسه.",
        termEn: "Importance of ordered incident response",
        meaningEn:
          "Executing the six incident response stages strictly in sequence—containment before eradication to stop damage from spreading, and eradication before recovery because recovering without removing the cause allows the same incident to recur.",
        page: "p.50",
      },
      {
        termAr: "عزل الجهاز المصاب (مثال عملي للاحتواء)",
        meaningAr:
          "فصل الحاسوب المصاب ببرمجية خبيثة عن الشبكة لمنع انتشار الضرر إلى أجهزة أخرى قبل البدء بإزالة السبب.",
        termEn: "Isolating an infected machine (containment example)",
        meaningEn:
          "Disconnecting a malware-infected computer from the network during the containment stage to prevent damage from spreading further before removing the cause.",
        page: "p.51",
      },
      {
        termAr: "الاستعادة من نسخة احتياطية سليمة (مثال عملي للتعافي)",
        meaningAr:
          "استعادة نظام سليم من نسخة احتياطية لإعادة الأنظمة والخدمات إلى حالتها الطبيعية بعد التأكد من إزالة سبب الحادث.",
        termEn: "Restoring a clean system from backup (recovery example)",
        meaningEn:
          "Restoring a clean system from backup during the recovery stage to return systems and services to normal operation after the cause has been eradicated.",
        page: "p.50",
      },
      {
        termAr: "الإصابة ببرمجيات الفدية (كمثال على حادث أمني)",
        meaningAr:
          "مثال على حادث أمني يحدث فيه ضرر فعلي حيث تُشفَّر الملفات والبيانات ويُمنع المستخدمون من تسجيل الدخول، بخلاف التحديث البرمجي المخطَّط لإضافة ميزات جديدة الذي لا يُعد حادثًا أمنيًا.",
        termEn: "Ransomware infection (security incident example)",
        meaningEn:
          "An example of a security incident in which malware encrypts data/files and locks users out of a system (contrasted with a routine software update to add new features, which is not a security incident).",
        page: "p.52",
      },
      {
        termAr: "الترتيب الرقمي لأولويات المخاطر (التأثير × الاحتمالية)",
        meaningAr:
          "استخدام درجات رقمية للتأثير (صغير 1، متوسط 2، كبير 3) والاحتمالية (منخفضة 1، متوسطة 2، مرتفعة 3) وحساب حاصل ضربهما لترتيب المخاطر منهجيًا من الأعلى أولوية إلى الأدنى أولوية؛ لصعوبة معالجة جميع المخاطر في وقت واحد.",
        termEn: "Numerical risk prioritization (Impact × Likelihood scoring)",
        meaningEn:
          "Scoring risks systematically by multiplying numerical levels of Impact (small = 1, medium = 2, large = 3) and Likelihood (low = 1, medium = 2, high = 3) to rank risks from highest to lowest priority, since not all risks can be addressed simultaneously.",
        page: "p.54",
      },
    ],
    examTipsAr: [
      "المراحل الست للاستجابة بالترتيب: 1) التحضير ← 2) الاكتشاف ← 3) الاحتواء ← 4) إزالة التهديد (الاستئصال) ← 5) الاستعادة (التعافي) ← 6) منع التكرار (الدروس المستفادة).",
      "يجب تنفيذ إزالة التهديد قبل الاستعادة؛ لأن الاستعادة من نسخة احتياطية قبل حذف السبب تُعيد تكرار الحادث نفسه.",
      "الاحتواء (فصل الجهاز المصاب عن الشبكة لمنع الانتشار) يسبق الاستئصال (حذف البرمجية الخبيثة وإزالة السبب).",
      "تسريب البيانات والتلاعب بها وانقطاع الخدمة وبرمجيات الفدية حوادث أمنية، بينما التحديث البرمجي لإضافة ميزات جديدة ليس حادثًا أمنيًا.",
      "حجم الخطر = التأثير × الاحتمالية؛ تُعالج أولًا المخاطر ذات التأثير الكبير والاحتمالية المرتفعة (مثل 3×3=9 قبل 3×2=6 قبل 1×3=3 قبل 1×1=1).",
    ],
    examTipsEn: [
      "Six incident response stages in exact order: 1) Preparation → 2) Detection → 3) Containment → 4) Eradication → 5) Recovery → 6) Prevention of recurrence.",
      "Eradication must precede Recovery; restoring from backup before removing the malware lets the same incident recur.",
      "Containment (disconnecting an infected machine to stop spread) precedes Eradication (removing the malware/root cause).",
      "Leaks, tampering, outages, and ransomware are security incidents; routine software updates adding features are NOT.",
      "Risk size = Impact × Likelihood; prioritize high-impact, high-likelihood risks first (e.g., 3×3=9 > 3×2=6 > 1×3=3 > 1×1=1).",
    ],
  },

  "3-1": {
    code: "3-1",
    learningObjectivesAr: [
      "توضيح المقصود بتطبيق الويب ووصف أدوار طبقاته الثلاث: الواجهة الأمامية، والواجهة الخلفية، وقاعدة البيانات.",
      "تتبّع كيفية تعاون الطبقات الثلاث لتحويل إجراء المستخدم إلى نتيجة، باستخدام خدمات مألوفة كأمثلة.",
    ],
    learningObjectivesEn: [
      "Explain what a web application is and describe the roles of its three tiers: frontend, backend, and database.",
      "Trace how the three tiers cooperate to turn a user's action into a result, using familiar services as examples.",
    ],
    extraDefinitions: [
      {
        termAr: "أمثلة على تطبيقات الويب",
        meaningAr:
          "من الأمثلة المألوفة على تطبيقات الويب التي تُستخدم عبر المتصفح دون الحاجة إلى تثبيت برنامج مخصص: YouTube وAmazon وGmail وGoogle Maps.",
        termEn: "Examples of web applications",
        meaningEn:
          "Familiar applications used through a web browser without installing dedicated software, such as YouTube, Amazon, Gmail, and Google Maps.",
        page: "p.56",
      },
      {
        termAr: "الطبقات الثلاث: العرض، والمنطق، والبيانات (طبقة البيانات)",
        meaningAr:
          "توصيف آخر لطبقات تطبيق الويب الثلاث: العرض (الواجهة الأمامية)، والمنطق (الواجهة الخلفية)، والبيانات (قاعدة البيانات؛ حيث تقوم طبقة البيانات بتخزين السجلات وتقديمها عند الحاجة).",
        termEn: "Three tiers: presentation, logic, and data (data tier)",
        meaningEn:
          "The three tiers of a web application described by function: presentation (frontend), logic (backend), and data (database, where the data tier stores and serves the records).",
        page: "p.56",
      },
      {
        termAr: "أمثلة على الواجهة الأمامية",
        meaningAr:
          "من أمثلة مكوّنات الواجهة الأمامية في تطبيقات الويب: شاشة البحث، وصفحات قوائم المنتجات، ونماذج الإدخال، وغيرها.",
        termEn: "Frontend — examples",
        meaningEn:
          "Examples of frontend screen components that users see and interact with directly: search screen, product listing pages, input forms, etc.",
        page: "p.56",
      },
      {
        termAr: "أمثلة على الواجهة الخلفية",
        meaningAr:
          "من أمثلة مهام الواجهة الخلفية على جانب الخادم: البحث عن المنتجات المطابقة لمعايير البحث، والمصادقة عند تسجيل الدخول (التحقق من تسجيل الدخول)، وغيرها.",
        termEn: "Backend — examples",
        meaningEn:
          "Examples of hidden server-side backend processing: searching for products that match search criteria, login authentication, etc.",
        page: "p.56",
      },
      {
        termAr: "أمثلة على قاعدة البيانات",
        meaningAr:
          "من أمثلة البيانات التي تنظمها قاعدة البيانات وتخزنها وتديرها: معلومات المنتجات، ومعلومات المستخدمين، وسجل الطلبات، وغيرها.",
        termEn: "Database — examples",
        meaningEn:
          "Examples of data organized, stored, retrieved, and recorded by a database: product information, user information, order history, etc.",
        page: "p.56",
      },
      {
        termAr: "تدفق الطلب والرد عبر الطبقات الثلاث",
        meaningAr:
          "عند تفاعل المستخدم، يتدفق الطلب نزولًا عبر الطبقات (الواجهة الأمامية ← الواجهة الخلفية ← قاعدة البيانات)، ثم يعود الرد صعودًا بالنتائج المنظمة (قاعدة البيانات ← الواجهة الخلفية ← الواجهة الأمامية) لعرضها على الشاشة.",
        termEn: "Request and reply flow across the three tiers",
        meaningEn:
          "When a user performs an action, a request flows down the tiers (frontend → backend → database) and a reply returns back up (database → backend → frontend) to display the result.",
        page: "p.57",
      },
    ],
    examTipsAr: [
      "القاعدة المختصرة: الواجهة الأمامية تعرض وتجمع الإدخال (تعمل في المتصفح)، والواجهة الخلفية تقرر وتعالج (تعمل على الخادم)، وقاعدة البيانات تخزن وتسترجع.",
      "فخاخ شائعة: الواجهة الخلفية لا تعمل على المتصفح بل على الخادم، وتطبيق الويب لا يعمل بالواجهة الأمامية وحدها بل بتعاون الطبقات الثلاث معًا.",
      "الواجهة الأمامية لا تبحث في قاعدة البيانات مباشرة بل ترسل الطلب للواجهة الخلفية التي تستعلم من قاعدة البيانات وتنظم النتيجة وتعيدها للواجهة الأمامية.",
      "في تشخيص الأعطال: إذا فُتحت الصفحة طبيعيًا على الشاشة دون ظهور البيانات، فالواجهة الأمامية تعمل والعطل غالبًا في الواجهة الخلفية أو قاعدة البيانات.",
    ],
    examTipsEn: [
      "Core rule: Frontend shows & collects (browser), Backend decides & processes (server), Database stores & retrieves.",
      "Traps: Backend runs on the server (NOT browser), and a web app needs all three tiers cooperating together.",
      "The frontend never queries the database directly — requests go Frontend → Backend → Database and return Database → Backend → Frontend.",
      "Fault diagnosis: if a page renders normally but shows no records, the frontend works and the fault is likely in the backend or database.",
    ],
  },

  "3-2": {
    code: "3-2",
    learningObjectivesAr: [
      "شرح نموذج العميل والخادم والفرق بين بروتوكولي HTTP وHTTPS.",
      "وصف كيفية عمل طلبات واستجابات HTTP، وتوضيح دور واجهة برمجة التطبيقات (API) في تبادل البيانات.",
    ],
    learningObjectivesEn: [
      "Explain the client and server model and the difference between HTTP and HTTPS.",
      "Describe how HTTP requests and responses work, and explain the role of an API in exchanging data.",
    ],
    extraDefinitions: [
      {
        termAr: "البروتوكول (بروتوكول الاتصال)",
        meaningAr:
          "قواعد مشتركة تحكم كيفية تبادل الطلبات والاستجابات والبيانات بين العميل والخادم في تطبيقات الويب (مثل HTTP وHTTPS).",
        termEn: "Protocol (Communication protocol)",
        meaningEn:
          "Shared rules governing how clients and servers exchange requests, responses, and data in web applications (such as HTTP and HTTPS).",
        page: "p.63",
      },
      {
        termAr: "العلاقة بين العملاء والخادم (متعدد إلى واحد)",
        meaningAr:
          "نموذج اتصال يرسل فيه العديد من العملاء (مثل متصفحات الويب وتطبيقات الهواتف) طلبات، بينما يستقبلها الخادم ويعالجها ويعيد الاستجابات.",
        termEn: "Many-to-one client-server relationship",
        meaningEn:
          "The client-server pattern in which many clients send requests and one server processes them and returns responses.",
        page: "p.63",
      },
      {
        termAr: "التعرّف على اتصال HTTPS عبر عنوان URL (بادئة https://)",
        meaningAr: "المواقع الإلكترونية التي تبدأ عناوين URL الخاصة بها بـ «https://» تستخدم اتصال HTTPS المشفّر.",
        termEn: "Identifying HTTPS by URL prefix (https://)",
        meaningEn: "Websites whose URLs begin with “https://” use encrypted HTTPS communication.",
        page: "p.63",
      },
      {
        termAr: "تشفير SSL/TLS في بروتوكول HTTPS",
        meaningAr:
          "التشفير الذي يضيفه بروتوكول HTTPS إلى HTTP لحماية محتوى الاتصال أثناء النقل، مما يقلل خطر اعتراضه أو قراءته من قِبل أطراف ثالثة (خاصة عند إرسال بيانات حساسة مثل كلمات المرور في صفحات تسجيل الدخول).",
        termEn: "SSL/TLS encryption in HTTPS",
        meaningEn:
          "The encryption that HTTPS adds to HTTP so communication content is encrypted, reducing the risk of being intercepted or read by third parties (essential for login pages and passwords).",
        page: "p.63, p.65",
      },
      {
        termAr: "طلب HTTP واستجابة HTTP (تبادل واحد لواحد)",
        meaningAr:
          "يقابل كل طلب HTTP واحد يرسله العميل إلى الخادم (ويتضمن طريقة HTTP لتحديد العملية المطلوبة) استجابة HTTP واحدة مطابقة يعيدها الخادم إلى العميل (وتتضمن رمز حالة يوضح نتيجة المعالجة).",
        termEn: "HTTP request and matching HTTP response",
        meaningEn:
          "Each single HTTP request sent from a client to a server (carrying an HTTP method stating what operation is desired) receives one matching HTTP response from the server (carrying a status code reporting the result).",
        page: "p.63–64",
      },
      {
        termAr: "واجهة برمجة التطبيقات (API) كعقد ثابت لتبادل البيانات",
        meaningAr:
          "تعمل واجهة برمجة التطبيقات كعقد ثابت لتبادل البيانات بين برامج مختلفة، مثل تواصل الواجهة الأمامية مع الخلفية أو طلب بيانات من نظام خارجي آخر (كخدمة طقس أو نظام مدرسي آخر).",
        termEn: "API as a fixed contract for exchanging data",
        meaningEn:
          "An API serves as a fixed contract for exchanging data between different pieces of software, such as between a frontend and backend or between separate systems (e.g., another school system or a weather service).",
        page: "p.64, p.66",
      },
      {
        termAr: "ميزة صيغة JSON (سهولة القراءة للبشر والمعالجة للحاسوب)",
        meaningAr:
          "صيغة بيانات تُستخدم كثيرًا لتبادل البيانات عبر واجهات برمجة التطبيقات (API)، وتتميز بأنها سهلة القراءة للبشر وسهلة المعالجة للحواسيب في الوقت نفسه.",
        termEn: "Advantage of JSON (human-readable and computer-processable)",
        meaningEn:
          "A key advantage of JSON when exchanging data through an API is that it is both easy for humans to read and easy for computers to process.",
        page: "p.64, p.66",
      },
    ],
    examTipsAr: [
      "HTTPS يضيف تشفير SSL/TLS إلى HTTP وتبدأ عناوينه بـ https://، وهو ضروري لصفحات تسجيل الدخول لحماية كلمات المرور من الاعتراض.",
      "GET لاسترجاع البيانات من الخادم (عرض صفحة، نتائج بحث، سجل الدرجات، الطقس)، بينما POST لإرسال البيانات إلى الخادم (تسجيل الدخول، إرسال نموذج).",
      "رموز الحالة: 200 نجاح الطلب، 404 الصفحة غير موجودة، 500 خطأ من جانب الخادم (انتبه لفخ ربط 500 بالنجاح!).",
      "API نظام لتبادل البيانات بين برامج مختلفة وغالبًا بصيغة JSON لسهولة قراءتها للبشر ومعالجتها للحاسوب.",
    ],
    examTipsEn: [
      "HTTPS adds SSL/TLS encryption to HTTP (URLs start with https://) and protects login passwords from interception.",
      "GET retrieves data from the server (pages, search results, grades, weather); POST sends data to the server (login, form submission).",
      "Status codes: 200 = Success, 404 = Page not found, 500 = Server error (do not confuse 500 with success).",
      "An API exchanges data between different software systems (not styling or encryption), typically using JSON because it is human-readable and computer-processable.",
    ],
  },

  "3-3": {
    code: "3-3",
    learningObjectivesAr: [
      "توضيح الأدوار المميزة لكل من HTML وCSS وJavaScript في بناء صفحة الويب.",
      "وصف كيف تسهم لغة HTML الدلالية والتصميم المتجاوب وأطر العمل في تحسين الواجهة الأمامية الحديثة.",
    ],
    learningObjectivesEn: [
      "Explain the distinct roles of HTML, CSS, and JavaScript in building a web page.",
      "Describe how semantic HTML, responsive design, and frameworks improve a modern frontend.",
    ],
    extraDefinitions: [
      {
        termAr: "تشبيه HTML بالمبنى (هيكل / إطار المبنى)",
        meaningAr:
          "تُشبَّه لغة HTML بإطار المبنى (هيكله)، لأنها تحدد البنية الأساسية لصفحة الويب مثل العناوين والفقرات والصور والروابط.",
        termEn: "Building analogy for HTML (frame of a building)",
        meaningEn:
          "HTML is compared to the frame of a building because it defines the structural skeleton of a web page (headings, paragraphs, images, and links).",
        page: "p.69",
      },
      {
        termAr: "تشبيه CSS بالمبنى (التصميم الداخلي والخارجي)",
        meaningAr:
          "تُشبَّه لغة CSS بالتصميم الداخلي والخارجي للمبنى، لأنها تحدد المظهر المرئي لصفحة الويب مثل الألوان والتخطيط والحجم والخطوط ولون خلفية الصفحة.",
        termEn: "Building analogy for CSS (interior and exterior of a building)",
        meaningEn:
          "CSS is compared to the interior and exterior of a building because it specifies the visual appearance of a web page (colors, layout, size, fonts, and page background color).",
        page: "p.69, p.74",
      },
      {
        termAr: "تشبيه JavaScript بالمبنى (أنظمة الكهرباء والسباكة)",
        meaningAr:
          "تُشبَّه لغة JavaScript بأنظمة الكهرباء والسباكة في المبنى، لأنها تضيف السلوك والتفاعلية إلى صفحة الويب مثل الاستجابة عند الضغط على الأزرار وتحديث جزء فقط من الشاشة.",
        termEn: "Building analogy for JavaScript (electrical and plumbing systems)",
        meaningEn:
          "JavaScript is compared to the electrical and plumbing systems of a building because it adds behavior and interactivity to a web page (responding to button clicks and updating only part of the screen).",
        page: "p.69",
      },
      {
        termAr: "تكامل الأدوار المستقلة لكل من HTML وCSS وJavaScript",
        meaningAr:
          "لكل تقنية من التقنيات الثلاث دور مستقل عن الأخرى، وتُنشأ صفحة الويب باستخدامها معًا بالتكامل (البنية والمظهر والسلوك).",
        termEn: "Independent roles of HTML, CSS, and JavaScript used in combination",
        meaningEn:
          "HTML, CSS, and JavaScript each have independent roles (structure, appearance, behavior), and a web page is created by using all three in combination.",
        page: "p.69, p.73",
      },
      {
        termAr: "التحقق من صحة مدخلات النموذج (دور لـ JavaScript)",
        meaningAr:
          "من مهام لغة JavaScript في الواجهة الأمامية التحقق من صحة المحتوى المُدخل في النماذج (إضافةً إلى تحديث جزء من الشاشة عند الضغط على زر أو تصفية النتائج أثناء الكتابة).",
        termEn: "Validating form contents (a JavaScript role)",
        meaningEn:
          "Validating the contents entered into a form is an interactive behavior achieved using JavaScript (alongside updating part of the screen on button clicks or filtering results as the user types).",
        page: "p.71, p.74",
      },
      {
        termAr: "برامج قراءة الشاشة والمستخدمون ذوو الإعاقات البصرية",
        meaningAr:
          "برمجيات مساعدة تقرأ محتوى صفحة الويب وبنيتها للمستخدمين ذوي الإعاقات البصرية؛ ويساعد استخدام وسوم HTML الدلالية (<header> و<nav> و<main> و<footer>) هذه البرامج على فهم بنية الصفحة بشكل صحيح وتسهيل نقل المعلومات.",
        termEn: "Screen reader software and users with visual impairments",
        meaningEn:
          "Assistive software that interprets web page structure for users with visual impairments; using semantic HTML tags (<header>, <nav>, <main>, <footer>) allows screen readers to understand the page structure correctly and convey information more easily.",
        page: "p.70–71",
      },
      {
        termAr: "تحقيق العرض المناسب لجميع الأجهزة بصفحة ويب واحدة (التصميم المتجاوب)",
        meaningAr:
          "يتيح التصميم المتجاوب، من خلال صفحة ويب واحدة فقط، تحقيق عرض يسهل تصفحه ومشاهدته من أي جهاز (حاسوب شخصي أو هاتف ذكي أو جهاز لوحي).",
        termEn: "Single web page adaptable to any device (responsive design benefit)",
        meaningEn:
          "Through responsive design, a single web page can achieve a display that is easy to view from any device such as PCs, smartphones, and tablets.",
        page: "p.70",
      },
      {
        termAr: "سبب الحاجة الواسعة للتصميم المتجاوب (انتشار التصفح بالهواتف في 2026)",
        meaningAr:
          "اعتبارًا من عام 2026، يُكثر المستخدمون من الوصول إلى المواقع الإلكترونية عبر أجهزة متنوعة ولا سيما الهواتف الذكية، مما جعل دعم التصميم المتجاوب ونهج «الهاتف أولًا» مطلوبًا ومنتشرًا على نطاق واسع.",
        termEn: "Why responsive design is widely required (2026 multi-device smartphone access)",
        meaningEn:
          "As of 2026, websites are accessed from various devices—especially smartphones—making support for responsive design and the mobile-first approach widely required.",
        page: "p.70, p.74",
      },
      {
        termAr: "فائدة استخدام إطار العمل (تجنب كتابة كل الشيفرة من الصفر)",
        meaningAr:
          "عند استخدام إطار العمل، لا يحتاج المطورون إلى كتابة جميع الشيفرات البرمجية من الصفر، بل يجمعون الصفحات باستخدام وظائف ومكوّنات جاهزة مسبقًا مما يجعل التطوير أكثر كفاءة.",
        termEn: "Benefit of using a framework (avoiding writing all code from scratch)",
        meaningEn:
          "By using a framework, developers do not need to write all code from scratch and can assemble web pages efficiently from ready-made functions and components.",
        page: "p.70–71",
      },
    ],
    examTipsAr: [
      "الأدوار الثلاثة وتشبيه المبنى: HTML البنية (إطار المبنى)، CSS المظهر (التصميم الداخلي والخارجي)، JavaScript السلوك والتفاعلية (الكهرباء والسباكة، والتحقق من النماذج). فخ: CSS لا تضيف سلوكًا!",
      "فخ HTML الدلالي: يحسّن إمكانية الوصول (قارئات الشاشة) وSEO، ولا يسرّع عرض الصفحة بالضرورة.",
      "فخ التصميم المتجاوب: مطلوب لتعدد الأجهزة (حواسيب وهواتف وأجهزة لوحية)، وليس لتسريع العرض أو رفع الترتيب في البحث.",
      "خصائص الأطر الثلاثة: React (من Meta، يحدّث جزءًا من الشاشة بكفاءة، للتطبيقات الكبيرة)، Vue (بنية بسيطة، يبني تدريجيًا من ميزات صغيرة)، Next.js (يضيف آليات تسريع العرض فوق React).",
    ],
    examTipsEn: [
      "Three roles & building analogy: HTML = structure (frame), CSS = appearance (interior/exterior), JavaScript = behavior & interactivity (electrical/plumbing, form validation). Trap: CSS does NOT add behavior.",
      "Semantic HTML trap: improves Accessibility (screen readers) and SEO — does NOT necessarily increase display speed.",
      "Responsive design trap: needed for multi-device access (PCs, smartphones, tablets) — NOT for faster loading or search ranking.",
      "Three frameworks: React (Meta; updates part of screen efficiently; large apps), Vue (simple structure; incremental), Next.js (React + page display speedup).",
    ],
  },

  "4-1": {
    code: "4-1",
    learningObjectivesAr: [
      "مقارنة خصائص الوسائط المختلفة، وشرح نقاط قوة المواقع الإلكترونية وقيودها.",
      "اختيار الوسائط المناسبة لغرض محدد وجمهور مستهدف، وتبرير هذا الاختيار.",
    ],
    learningObjectivesEn: [
      "Compare the characteristics of different media, and explain the strengths and constraints of websites.",
      "Choose suitable media for a given purpose and audience, and justify the choice.",
    ],
    extraDefinitions: [
      {
        termAr: "طبيعة الاتصال في الموقع الإلكتروني (أحادي الأساس مع إمكانية الثنائي)",
        meaningAr:
          "الموقع الإلكتروني في الأصل وسيط اتصال أحادي الاتجاه، لكن يمكن تحقيق التفاعل ثنائي الاتجاه فيه أيضًا عبر النماذج والتعليقات وغيرها (على عكس وسائل التواصل الاجتماعي ثنائية الاتجاه بطبيعتها).",
        termEn: "Website Interaction Nature (Basically One-Way with Optional Two-Way)",
        meaningEn:
          "A website is basically one-way, but two-way interaction is also possible through forms, comments, etc. (unlike SNS, which is inherently two-way).",
        page: "p.76",
      },
      {
        termAr: "استثناء الصفحة المخزنة مؤقتًا (Cached Page)",
        meaningAr:
          "يتطلب الموقع الإلكتروني عادةً اتصالاً بالإنترنت لعرضه، باستثناء حالة كون الصفحة مخزنة مؤقتًا (Cached) على الجهاز.",
        termEn: "Cached Page Exception (Website Offline Constraint)",
        meaningEn:
          "A website normally requires an Internet connection to view, unless the page is cached.",
        page: "p.77",
      },
      {
        termAr: "اختيار الوسيلة وفق الغرض (الأغراض الأربعة الأساسية)",
        meaningAr:
          "1) إبلاغ عدد كبير في آنٍ واحد ← التلفزيون وإعلانات SNS (نطاق وصول واسع)، 2) تقديم معلومات تفصيلية ← الموقع الإلكتروني (بلا حد لحجم المعلومات وإمكانية الاطلاع في أي وقت)، 3) إيصال المعلومات مباشرة لأشخاص محددين ← البريد الإلكتروني والرسائل المباشرة (توصيل فردي)، 4) النشر عبر التناقل الشفهي ← SNS (مشاركة ونشر طوعي من المستخدمين).",
        termEn: "Choosing Media by Purpose (Four Core Purposes)",
        meaningEn:
          "1) Inform many people at once → TV, SNS ads (wide reach); 2) Provide detailed information → Website (no limit on information volume; viewable at any time); 3) Deliver directly to specific people → Email, direct messages (individual delivery); 4) Spread by word of mouth → SNS (users voluntarily share and spread information).",
        page: "p.77",
      },
      {
        termAr: "إعلانات وسائل التواصل الاجتماعي (SNS Ads)",
        meaningAr:
          "أداة إعلامية تُستخدم مع التلفزيون لإبلاغ عدد كبير من الناس في آنٍ واحد نظرًا لنطاق وصولها الواسع.",
        termEn: "SNS Ads",
        meaningEn: "A medium paired with TV for informing many people at once due to its wide reach.",
        page: "p.77",
      },
      {
        termAr: "الجمع بين الوسائط المتعددة (Combining Media)",
        meaningAr:
          "توظيف أكثر من وسيلة إعلامية معًا بحيث تؤدي كل وسيلة دورها الأفضل؛ مثل إعلان تلفزيوني (وصول واسع) يوجّه المشاهدين إلى موقع إلكتروني (عمق وتفاصيل كاملة) يشجّع بدوره على نشر الخبر عبر SNS (تناقل شفهي).",
        termEn: "Combining Multiple Media",
        meaningEn:
          "Using multiple media together in practice so each does what it does best—for example, a TV commercial (wide reach) directs viewers to a website (full detail/depth), which encourages spreading information through SNS (word of mouth).",
        page: "p.77",
      },
    ],
    examTipsAr: [
      "فخاخ صواب/خطأ: التلفزيون أحادي الاتجاه (وليس ثنائيًا)، الراديو ينقل الصوت فقط (لا فيديو)، والصحف لا تتميز بالانتشار السريع (بل SNS).",
      "قيود الموقع: لا تصل معلوماته للمستخدمين تلقائيًا بل يجب أن يبادروا بزيارته، ويتطلب عادةً اتصالًا بالإنترنت (إلا إذا كانت الصفحة مخزنة مؤقتًا).",
      "الجمع بين الوسائط: التلفزيون (وصول واسع) + الموقع الإلكتروني (عمق وتفاصيل بلا حد وفي أي وقت) + SNS (نشر وتناقل شفهي).",
    ],
    examTipsEn: [
      "T/F traps: TV is one-way (NOT two-way); radio is audio-only; newspapers are NOT for rapid spreading (SNS is).",
      "Website constraints: users must actively visit (info does not push itself), and an Internet connection is normally required (unless cached).",
      "Combining media: TV (wide reach) + Website (unlimited depth anytime) + SNS (word-of-mouth spreading).",
    ],
  },

  "4-2": {
    code: "4-2",
    learningObjectivesAr: [
      "شرح كيفية استخدام شخصيات المستخدمين (Personas) والمخططات الهيكلية (Wireframes) لتخطيط الموقع الإلكتروني قبل تصميم مظهره.",
      "تطبيق مبادئ التصميم الأربعة (التباين، التكرار، المحاذاة، التقارب) وشرح مفهوم التصميم المتمحور حول المستخدم (UCD).",
    ],
    learningObjectivesEn: [
      "Explain how personas and wireframes are used to plan a website before designing its appearance.",
      "Apply the four principles of design (contrast, repetition, alignment, proximity) and explain the idea of user-centered design.",
    ],
    extraDefinitions: [
      {
        termAr: "عناصر وفائدة شخصية المستخدم (Persona Details & Purpose)",
        meaningAr:
          "تتضمن سمات محددة للمستخدم مثل العمر والمهنة والغرض والتحديات (ولا تشمل مواصفات تقنية كأداء الخادم)، وتساعد المصممين على التفكير المحدد في «ما يحتاجه هذا المستخدم» وتقلل احتمال انحراف اتجاه التصميم، وتُعد ممارسة عملية للتصميم المتمحور حول المستخدم (UCD).",
        termEn: "Persona Details & Purpose",
        meaningEn:
          "Selects concrete user attributes—age, occupation, purpose, and challenges (NOT technical specs like server performance)—so designers focus specifically on 'what this user needs,' prevent design direction from drifting, and put User-Centered Design (UCD) into practice.",
        page: "p.82",
      },
      {
        termAr: "أهمية إنشاء المخطط الهيكلي قبل الألوان والخطوط (Wireframe Before Visual Design)",
        meaningAr:
          "يفصل تحديد «أي معلومة توضع أين» عن التصميم البصري؛ لأن اختيار الألوان والخطوط أولاً يدفع النقاش للانحراف نحو التفضيلات الشخصية في المظهر، بينما تثبيت مواضع المعلومات وأولويتها أولاً يسهّل توصل أصحاب المصلحة إلى اتفاق.",
        termEn: "Why Create a Wireframe Before Colors and Fonts",
        meaningEn:
          "Separates deciding 'what information to place where' from visual decoration; deciding colors and fonts first causes discussions to drift toward personal appearance preferences, whereas finalizing information placement and priority first makes it easier for stakeholders to reach agreement.",
        page: "p.82",
      },
      {
        termAr: "التقنيات والأمثلة التطبيقية لمبادئ التصميم الأربعة (CRAP)",
        meaningAr:
          "التباين: تكبير العناوين وتغميقها ولون بارز لأزرار مهمة كزر الشراء. التكرار: توحيد لون وحجم وخط العناوين بكل صفحة وشكل أيقونات النقاط. المحاذاة: محاذاة الحواف اليسرى للنصوص والصور بدقة واعتماد قاعدة ثابتة. التقارب: تجميع صورة المنتج واسمه وسعره معًا وترك مسافات مناسبة بين العناصر.",
        termEn: "Specific Techniques & Examples of the Four Design Principles (CRAP)",
        meaningEn:
          "Contrast: large bold headings vs. body text, accent color on key buttons (e.g., purchase). Repetition: uniform heading color/size/font across pages and matching bullet icons. Alignment: precisely aligned edges and consistent alignment rules. Proximity: grouping product image, name, and price together with clear margins.",
        page: "p.83",
      },
      {
        termAr: "هدفا ونقطة انطلاق التصميم المتمحور حول المستخدم (UCD Goals & Starting Point)",
        meaningAr:
          "يبدأ التصميم في UCD من «ما يحتاجه المستخدم» و«في أي موقف سيُستخدم الموقع» بدلاً من راحة المنشئ، ويهدف أساسًا إلى تحسين قابلية الاستخدام (Usability) وإمكانية الوصول (Accessibility) لطيف واسع من المستخدمين.",
        termEn: "Starting Point and Core Goals of UCD",
        meaningEn:
          "UCD starts from 'what the user needs' and 'in what situation it will be used' rather than creator convenience, aiming primarily to improve usability and accessibility for a wide range of users.",
        page: "p.84",
      },
      {
        termAr: "تسلسل تخطيط الموقع الإلكتروني (من المستخدم إلى الداخل)",
        meaningAr:
          "شخصية المستخدم (من هو المستخدم؟) ← المخطط الهيكلي (أين توضع المعلومات؟) ← مبادئ CRAP (جعل الصفحة واضحة) ← التصميم المتمحور حول المستخدم UCD (اتخاذ القرار لصالح المستخدم).",
        termEn: "Website Planning Flow (Designing from the User Inward)",
        meaningEn: "Persona (who) → Wireframe (where) → CRAP (make it clear) → UCD (decide for the user).",
        page: "p.87",
      },
    ],
    examTipsAr: [
      "تسلسل تخطيط الموقع: شخصية المستخدم (من؟) ← المخطط الهيكلي (أين؟) ← مبادئ CRAP (الوضوح) ← UCD (منظور المستخدم).",
      "فخ Persona: تضم العمر والمهنة والغرض والتحديات فقط — لا تضم مواصفات تقنية مثل أداء الخادم.",
      "فخ Wireframe: مخطط أولي بلا ألوان أو زخارف يُنشأ قبل التصميم البصري لمنع الانحراف للأذواق الشخصية وتسهيل اتفاق أصحاب المصلحة.",
      "تمييز CRAP السريع: إبراز الأولوية = التباين، التوحيد عبر الصفحات = التكرار، خط أساس واحد = المحاذاة، تجميع المترابط = التقارب.",
    ],
    examTipsEn: [
      "Planning sequence: Persona (who) → Wireframe (where) → CRAP (make it clear) → UCD (user perspective).",
      "Persona trap: includes age, occupation, purpose, and challenges — NOT server performance.",
      "Wireframe trap: rough blueprint without colors/decoration created before visual styling to avoid personal taste debates and aid stakeholder agreement.",
      "CRAP check: highlight priority = Contrast; unify across pages = Repetition; align to baseline = Alignment; group related items = Proximity.",
    ],
  },

  "4-3": {
    code: "4-3",
    learningObjectivesAr: [
      "التمييز بين التقييم النوعي والتقييم الكمي، وشرح المؤشرات الرئيسة المستخدمة في تحليلات الويب.",
      "شرح كيفية عمل التقييم الإرشادي (Heuristic Evaluation)، ولماذا يعطي الجمع بين النهجين صورة أوضح عن الموقع الإلكتروني.",
    ],
    learningObjectivesEn: [
      "Distinguish qualitative from quantitative evaluation, and explain the major indicators used in web analytics.",
      "Explain how heuristic evaluation works, and why combining both approaches gives a clearer picture of a website.",
    ],
    extraDefinitions: [
      {
        termAr: "اختبار A/B (كأسلوب تقييم كمي)",
        meaningAr:
          "أسلوب من أساليب التقييم الكمي يقارن بين خيارين باستخدام البيانات للتحقق من أيهما يؤدي إلى نتائج أفضل (إلى جانب تحليلات الويب التي تحلل مؤشرات مثل عدد PV ومدة البقاء).",
        termEn: "A/B Testing (as a Quantitative Evaluation Method)",
        meaningEn:
          "A quantitative evaluation technique that compares two options with data to verify which leads to better results (alongside web analytics, which analyzes metrics such as PV count and time spent).",
        page: "p.89",
      },
      {
        termAr: "الجمع بين التقييم الكمي والتقييم النوعي",
        meaningAr:
          "التقييم الكمي يبيّن «كم؟» (الاتجاه العام للاستخدام عبر الأرقام)، بينما يفسّر التقييم النوعي «لماذا؟» (أسباب صعوبة الاستخدام عبر أصوات المستخدمين وفحوصات الخبراء)؛ والجمع بينهما يحقق التقييم الأدق وأوضح مسار للتحسين.",
        termEn: "Combining Quantitative and Qualitative Evaluation",
        meaningEn:
          "Quantitative evaluation grasps the overall trend of 'how much' via numbers, while qualitative evaluation explores 'why' via user voices, observation, and expert checks; combining both yields the most accurate evaluation.",
        page: "p.89",
      },
      {
        termAr: "دلالة مؤشرات تحليلات الويب الثلاثة (PV، معدل الارتداد، CVR)",
        meaningAr:
          "1) PV (مشاهدات الصفحة): يقيس مدى انتشار الموقع وحجم تعرضه. 2) معدل الارتداد: يدل على مطابقة الصفحة لتوقعات المستخدم وتحفيزه على خطوات تالية. 3) معدل التحويل (CVR): يقيس مدى مساهمة الموقع في نتائج الأعمال عبر تحقيق إجراء مستهدف كالشراء أو تسجيل العضوية.",
        termEn: "Significance of the Three Major Web Analytics Indicators (PV, Bounce Rate, CVR)",
        meaningEn:
          "1) PV: measures exposure/reach. 2) Bounce rate: indicates whether page content matched expectations and prompted further actions. 3) CVR: measures business contribution via target actions like purchase or registration.",
        page: "p.90",
      },
      {
        termAr: "واجهة المستخدم (UI) والقواعد الإرشادية (Heuristics)",
        meaningAr:
          "واجهة المستخدم (UI) هي الواجهة التي يراجعها الخبراء في التقييم الإرشادي بالاعتماد على قواعد الخبرة العملية (Heuristics)؛ ويُعد التقييم الإرشادي تقييمًا نوعيًا يُستخدم مع اختبار قابلية الاستخدام لاستقصاء أسباب المشكلات.",
        termEn: "UI (User Interface) and Heuristics (Rules of Thumb)",
        meaningEn:
          "UI (User Interface) is the website interface inspected by experts in heuristic evaluation using rules of thumb (heuristics); heuristic evaluation is a qualitative method paired with usability testing.",
        page: "p.90",
      },
      {
        termAr: "دلالة ارتفاع مشاهدات الصفحة (PV) مع انخفاض معدل التحويل (CVR)",
        meaningAr:
          "تعني أن كثيرًا من الزوار يصلون إلى الموقع لكنهم لا يكملون الإجراء المستهدف؛ وتكشف الأرقام مكان المشكلة فقط، بينما نحتاج لأسلوب نوعي (اختبار قابلية استخدام أو مقابلة) لمعرفة السبب الخفي.",
        termEn: "High PV with Low CVR Signal",
        meaningEn:
          "Means many visitors reach the site without completing the target action; numbers show where to look, while a qualitative method (usability test or interview) uncovers why.",
        page: "p.92",
      },
    ],
    examTipsAr: [
      "تصنيف الأساليب: التقييم النوعي («لماذا؟») = اختبار قابلية الاستخدام + المقابلات + التقييم الإرشادي؛ التقييم الكمي («كم؟») = تحليلات الويب + اختبار A/B.",
      "لا تخلط بين المؤشرات الثلاثة: PV (مشاهدات الصفحة)، معدل الارتداد (مغادرة من الصفحة الأولى فقط)، CVR (تحقيق الإجراء المستهدف كالشراء أو التسجيل).",
      "التقييم الإرشادي ينفذه خبراء بقواعد عملية (الاتساق، منع الأخطاء، وضوح حالة النظام) وهو تقييم نوعي.",
      "ارتفاع PV مع انخفاض CVR يحدد وجود مشكلة، والاختبار النوعي يكشف سببها.",
    ],
    examTipsEn: [
      "Categories: Qualitative ('why') = usability testing, interviews, heuristic evaluation; Quantitative ('how much') = web analytics & A/B testing.",
      "Three indicators: PV = page views; Bounce rate = visits ending after page 1; CVR = visits completing target action (purchase/registration).",
      "Heuristic evaluation is expert-led qualitative inspection using Consistency, Error prevention, and Visibility of system status.",
      "High PV + low CVR flags a drop-off quantitatively; qualitative testing reveals why.",
    ],
  },

  "4-4": {
    code: "4-4",
    learningObjectivesAr: [
      "شرح دورة PDCA وخطوات التفكير التصميمي بوصفهما طريقتين لتحسين المواقع الإلكترونية.",
      "وصف كيفية مقارنة اختبار A/B بين خيارين باستخدام بيانات حقيقية، وشرح سبب تكرار التحسين في دورات.",
    ],
    learningObjectivesEn: [
      "Explain the PDCA cycle and the steps of design thinking as ways of improving a website.",
      "Describe how A/B testing compares two options using real data, and explain why improvement is repeated in cycles.",
    ],
    extraDefinitions: [
      {
        termAr: "التكرار التحسيني (Iterate)",
        meaningAr:
          "تكرار دورة التقييم والتحسين باستمرار لتحسين الموقع تدريجيًا، لأن النسخة الأولى مجرد تقدير مبدئي ولا يكتمل التحسين في جولة واحدة.",
        termEn: "Iterate",
        meaningEn:
          "Repeat the loop to improve continuously, since a first version is only a best guess and improvement is gradual through repetition rather than complete in one round.",
        page: "p.100",
      },
      {
        termAr: "التعاطف (Empathize — المرحلة 1 في التفكير التصميمي)",
        meaningAr: "وضع نفسك مكان المستخدم لفهم تحدياته واحتياجاته من منظوره.",
        termEn: "Empathize (Design Thinking Step 1)",
        meaningEn: "Put yourself in the user's position and understand their challenges and needs.",
        page: "p.97",
      },
      {
        termAr: "التعريف (Define — المرحلة 2 في التفكير التصميمي)",
        meaningAr: "توضيح المشكلة المطلوب حلها استنادًا إلى المعلومات المستخلصة من مرحلة التعاطف.",
        termEn: "Define (Design Thinking Step 2)",
        meaningEn: "Based on the information gleaned from empathy, clarify the problem to be solved.",
        page: "p.97",
      },
      {
        termAr: "توليد الأفكار (Ideate — المرحلة 3 في التفكير التصميمي)",
        meaningAr: "توليد العديد من الأفكار لحل المشكلة المحددة.",
        termEn: "Ideate (Design Thinking Step 3)",
        meaningEn: "Generate many ideas to solve the problem.",
        page: "p.97",
      },
      {
        termAr: "الاختبار (Test — المرحلة 5 في التفكير التصميمي)",
        meaningAr:
          "إتاحة النموذج الأولي للمستخدمين لتجربته والحصول على ملاحظاتهم، وقد تقود نتائج الاختبار إلى الرجوع لمرحلة التعاطف أو التعريف؛ فالتحسين يسير ذهابًا وإيابًا وليس باتجاه واحد.",
        termEn: "Test (Design Thinking Step 5)",
        meaningEn:
          "Have users try the prototype and obtain feedback from them; based on test results, one may go back to the Empathize or Define stage because improvement proceeds back and forth, not one-way.",
        page: "p.97",
      },
      {
        termAr: "شرط جمع قدر كافٍ من البيانات في اختبار A/B (ومثال زر الشراء)",
        meaningAr:
          "عدم اتخاذ القرار في اختبار A/B إلا بعد جمع قدر كافٍ من بيانات المستخدمين الفعليين (إلى جانب تغيير عنصر واحد فقط في المرة الواحدة، مثل مقارنة زر شراء أحمر مقابل أزرق لمعرفة أيهما يحصد نقرات أكثر).",
        termEn: "Sufficient Data Rule in A/B Testing (and Purchase Button Example)",
        meaningEn:
          "In A/B testing, decisions must be made only after collecting a sufficient amount of real user data—alongside changing only one element at a time (e.g., red vs. blue purchase button).",
        page: "p.97",
      },
      {
        termAr: "نطاق استخدام دورة PDCA ومبدؤها الأساسي",
        meaningAr:
          "تُستخدم دورة PDCA على نطاق واسع في مجالات مثل تحسين الأعمال وإدارة الجودة (وليس المواقع فقط)، وتكمن أهميتها في التحسين التدريجي عبر التكرار لا السعي للاكتمال في جولة واحدة.",
        termEn: "Scope and Core Principle of the PDCA Cycle",
        meaningEn:
          "The PDCA cycle is used widely in business improvement and quality management—not just websites—and its key point is gradual improvement through repetition rather than completion in one round.",
        page: "p.96",
      },
    ],
    examTipsAr: [
      "ترتيب PDCA: Plan (وضع هدف كخفض الارتداد 10% وتخطيط التعديل) ← Do (تنفيذ التعديل) ← Check (قياس الارتداد) ← Act (الاستمرار أو التعديل التالي).",
      "ترتيب التفكير التصميمي الخمس: 1) التعاطف ← 2) التعريف ← 3) توليد الأفكار ← 4) النموذج الأولي ← 5) الاختبار (تسير ذهابًا وإيابًا من منظور المستخدم).",
      "قاعدتا اختبار A/B: (1) تغيير عنصر واحد فقط في المرة الواحدة، (2) عدم اتخاذ القرار إلا بعد جمع قدر كافٍ من بيانات المستخدمين الفعليين.",
      "فخ: دورة PDCA لا تنتهي بعد جولة واحدة، ولا يكتمل الموقع في إصداره الأول بل يتحسن بالتكرار.",
    ],
    examTipsEn: [
      "PDCA order: Plan (goal e.g. cut bounce rate 10% & redesign plan) → Do (implement) → Check (measure) → Act (continue or revise next).",
      "5 Design Thinking steps: 1) Empathize → 2) Define → 3) Ideate → 4) Prototype → 5) Test (iterative back-and-forth from user perspective).",
      "Two A/B testing rules: (1) change only ONE element at a time; (2) decide only after collecting SUFFICIENT real user data.",
      "Trap: PDCA never finishes in a single round; websites improve gradually through iteration.",
    ],
  },
};

/**
 * Deterministically maps any `lesson_kholasa_materials` row (AR or EN, Units 1–4)
 * to its canonical lesson code ("1-1" .. "4-4").
 */
export function resolveLessonCodeFromMaterial(unit: string, lesson: string): string | null {
  const l = (lesson || "").trim();
  const u = (unit || "").trim();

  // Direct match for English track ("Lesson 1-1: ...", "Lesson 4-4: ...")
  const enMatch = l.match(/\b([1-4]-[1-4])\b/);
  if (enMatch) return enMatch[1];

  // Arabic track: determine unit number (1–4) + lesson ordinal (1–4)
  let uNum = 0;
  if (u.includes("الأولى") || u.includes("Unit 1")) uNum = 1;
  else if (u.includes("الثانية") || u.includes("Unit 2")) uNum = 2;
  else if (u.includes("الثالثة") || u.includes("Unit 3")) uNum = 3;
  else if (u.includes("الرابعة") || u.includes("Unit 4")) uNum = 4;

  let lNum = 0;
  if (l.includes("الدرس الأول") || l.includes("تطور تكنولوجيا") || l.includes("التشفير والمصادقة") || l.includes("البنية العامة") || l.includes("أنواع الوسائط")) {
    lNum = 1;
  } else if (l.includes("الدرس الثاني") || l.includes("كيف يعمل") || l.includes("تصميم أمن") || l.includes("طرق الاتصال") || l.includes("تصميم المعلومات")) {
    lNum = 2;
  } else if (l.includes("الدرس الثالث") || l.includes("حياتنا اليومية") || l.includes("الاستجابة للحوادث") || l.includes("الواجهة الأمامية") || l.includes("أساليب تقييم")) {
    lNum = 3;
  } else if (l.includes("الدرس الرابع") || l.includes("القضايا الأخلاقية") || l.includes("التحسين التكراري")) {
    lNum = 4;
  }

  if (uNum >= 1 && uNum <= 4 && lNum >= 1 && lNum <= 4) {
    const code = `${uNum}-${lNum}`;
    if (LESSON_DEFINITIONS_CATALOG[code]) return code;
  }
  return null;
}
