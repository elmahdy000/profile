export interface EduComparisonCard {
  id: string;
  unitTag: string;
  titleAr: string;
  titleEn: string;
  leftTitleAr: string;
  leftTitleEn: string;
  rightTitleAr: string;
  rightTitleEn: string;
  rows: Array<{
    aspectAr: string;
    aspectEn: string;
    leftAr: string;
    leftEn: string;
    rightAr: string;
    rightEn: string;
  }>;
}

export const EDU_TEXTBOOK_COMPARISONS: EduComparisonCard[] = [
  {
    id: "cloud-vs-edge",
    unitTag: "الوحدة 1",
    titleAr: "الحوسبة السحابية vs الطرفية",
    titleEn: "Cloud vs. Edge Computing",
    leftTitleAr: "السحابية (Cloud)",
    leftTitleEn: "Cloud Computing",
    rightTitleAr: "الطرفية (Edge)",
    rightTitleEn: "Edge Computing",
    rows: [
      {
        aspectAr: "مكان المعالجة",
        aspectEn: "Where processed",
        leftAr: "على خوادم بعيدة عبر الإنترنت",
        leftEn: "Delivered as a service over the Internet",
        rightAr: "على الجهاز نفسه فوراً",
        rightEn: "On the device itself, instantly",
      },
      {
        aspectAr: "الاستجابة",
        aspectEn: "Latency / Use",
        leftAr: "مناسبة للتخزين والخدمات العامة",
        leftEn: "Great for scalable services & storage",
        rightAr: "تقلل التأخير (مهمة للقيادة الذاتية)",
        rightEn: "Avoids cloud delay (time-critical, e.g. autonomous driving)",
      },
    ],
  },
  {
    id: "ar-vs-vr",
    unitTag: "الوحدة 1",
    titleAr: "الواقع المعزز (AR) vs الافتراضي (VR)",
    titleEn: "AR vs. VR",
    leftTitleAr: "الواقع المعزز (AR)",
    leftTitleEn: "Augmented Reality (AR)",
    rightTitleAr: "الواقع الافتراضي (VR)",
    rightTitleEn: "Virtual Reality (VR)",
    rows: [
      {
        aspectAr: "الفكرة",
        aspectEn: "Core idea",
        leftAr: "يضيف معلومات رقمية فوق العالم الحقيقي",
        leftEn: "Overlays digital information on real-world images",
        rightAr: "انغماس كامل في عالم افتراضي يولّده الكمبيوتر",
        rightEn: "Full immersion in a computer-generated virtual space",
      },
    ],
  },
  {
    id: "bit-vs-qubit",
    unitTag: "الوحدة 1",
    titleAr: "البت الكلاسيكي vs الكيوبت",
    titleEn: "Classical Bit vs. Qubit",
    leftTitleAr: "البت الكلاسيكي",
    leftTitleEn: "Classical Bit",
    rightTitleAr: "الكيوبت (Qubit)",
    rightTitleEn: "Qubit",
    rows: [
      {
        aspectAr: "القيمة",
        aspectEn: "State",
        leftAr: "يحمل حالة واحدة فقط (0 أو 1)",
        leftEn: "Holds one state at a time (either 0 or 1)",
        rightAr: "مزيج من 0 و 1 معاً (التراكب الكمومي)",
        rightEn: "Exists as a combination of 0 and 1 (quantum superposition)",
      },
    ],
  },
  {
    id: "sym-vs-pub",
    unitTag: "الوحدة 2",
    titleAr: "التشفير المتماثل vs المفتاح العام",
    titleEn: "Symmetric vs. Public-Key",
    leftTitleAr: "المتماثل (Common-Key)",
    leftTitleEn: "Common-Key (Symmetric)",
    rightTitleAr: "المفتاح العام (Public-Key)",
    rightTitleEn: "Public-Key Cryptography",
    rows: [
      {
        aspectAr: "المفاتيح",
        aspectEn: "Keys used",
        leftAr: "نفس المفتاح للتشفير وفك التشفير",
        leftEn: "Same shared key for encryption & decryption",
        rightAr: "مفتاحان: مفتاح عام ومفتاح خاص",
        rightEn: "Key pair: Public key + Private key",
      },
      {
        aspectAr: "السرعة والميزة",
        aspectEn: "Strength",
        leftAr: "سريع جداً لكن يتطلب مشاركة المفتاح بأمان",
        leftEn: "Fast, but requires secure key sharing",
        rightAr: "يحل مشكلة تسليم المفتاح ويدعم التوقيع الرقمي",
        rightEn: "Solves key distribution & enables digital signatures",
      },
    ],
  },
  {
    id: "perimeter-vs-zerotrust",
    unitTag: "الوحدة 2",
    titleAr: "الأمن المحيطي vs الثقة الصفرية",
    titleEn: "Perimeter vs. Zero Trust",
    leftTitleAr: "الأمن المحيطي",
    leftTitleEn: "Perimeter Security",
    rightTitleAr: "الثقة الصفرية (Zero Trust)",
    rightTitleEn: "Zero Trust",
    rows: [
      {
        aspectAr: "مبدأ الثقة",
        aspectEn: "Trust model",
        leftAr: "يفترض أن ما داخل الشبكة آمن والخارج غير آمن",
        leftEn: "Assumes inside network is trusted, outside is untrusted",
        rightAr: "لا يثق بأي جهاز أو مستخدم ويتحقق من كل طلب دائماً",
        rightEn: "Never trust, always verify every access request",
      },
    ],
  },
  {
    id: "http-vs-https",
    unitTag: "الوحدة 3",
    titleAr: "HTTP vs HTTPS & GET vs POST",
    titleEn: "HTTP vs. HTTPS & GET vs. POST",
    leftTitleAr: "HTTP / GET",
    leftTitleEn: "HTTP / GET",
    rightTitleAr: "HTTPS / POST",
    rightTitleEn: "HTTPS / POST",
    rows: [
      {
        aspectAr: "الأمان",
        aspectEn: "Security",
        leftAr: "HTTP غير مشفّر",
        leftEn: "HTTP is unencrypted",
        rightAr: "HTTPS = HTTP + تشفير TLS آمن",
        rightEn: "HTTPS = HTTP + TLS encryption",
      },
      {
        aspectAr: "الاستخدام",
        aspectEn: "Method role",
        leftAr: "GET لجلب وعرض البيانات",
        leftEn: "GET retrieves/reads data",
        rightAr: "POST لإرسال وإنشاء بيانات (مثل تسجيل الدخول)",
        rightEn: "POST sends/submits data (e.g., forms/login)",
      },
    ],
  },
  {
    id: "three-tier",
    unitTag: "الوحدة 3",
    titleAr: "الواجهة الأمامية vs الخلفية vs قاعدة البيانات",
    titleEn: "Frontend vs. Backend vs. DB",
    leftTitleAr: "الأمامية (Frontend)",
    leftTitleEn: "Frontend",
    rightTitleAr: "الخلفية + القاعدة",
    rightTitleEn: "Backend + Database",
    rows: [
      {
        aspectAr: "الدور",
        aspectEn: "Role",
        leftAr: "ما يراه المستخدم في المتصفح (HTML/CSS/JS)",
        leftEn: "Runs in browser; displays UI & takes input",
        rightAr: "الخلفية تعالج المنطق، والقاعدة تخزّن وتسترجع البيانات",
        rightEn: "Backend processes logic; Database stores & retrieves data",
      },
    ],
  },
  {
    id: "oneway-vs-twoway",
    unitTag: "الوحدة 4",
    titleAr: "الوسائط أحادية vs ثنائية الاتجاه",
    titleEn: "One-Way vs. Two-Way Media",
    leftTitleAr: "أحادية الاتجاه",
    leftTitleEn: "One-Way Media",
    rightTitleAr: "ثنائية الاتجاه",
    rightTitleEn: "Two-Way Media",
    rows: [
      {
        aspectAr: "التفاعل",
        aspectEn: "Interaction",
        leftAr: "من المرسل للمستقبل فقط (تلفزيون، راديو، صحيفة)",
        leftEn: "Sender to receiver only (TV, radio, newspaper)",
        rightAr: "المستخدم يرد ويشارك (SNS، والموقع عبر النماذج والتعليقات)",
        rightEn: "Users respond & share (SNS; websites via forms/comments)",
      },
    ],
  },
  {
    id: "qual-vs-quant",
    unitTag: "الوحدة 4",
    titleAr: "التقييم النوعي vs الكمي",
    titleEn: "Qualitative vs. Quantitative",
    leftTitleAr: "التقييم النوعي (لماذا؟)",
    leftTitleEn: "Qualitative (Why?)",
    rightTitleAr: "التقييم الكمي (كم؟)",
    rightTitleEn: "Quantitative (How much?)",
    rows: [
      {
        aspectAr: "الأدوات",
        aspectEn: "Techniques",
        leftAr: "اختبار قابلية الاستخدام، المقابلات، التقييم الإرشادي",
        leftEn: "Usability testing, Interviews, Heuristic evaluation",
        rightAr: "تحليلات الويب (PV، الارتداد، التحويل) واختبار A/B",
        rightEn: "Web analytics (PV, Bounce rate, CVR) & A/B testing",
      },
    ],
  },
  {
    id: "bounce-vs-cvr",
    unitTag: "الوحدة 4",
    titleAr: "معدل الارتداد vs معدل التحويل (CVR)",
    titleEn: "Bounce Rate vs. CVR",
    leftTitleAr: "معدل الارتداد (Bounce)",
    leftTitleEn: "Bounce Rate",
    rightTitleAr: "معدل التحويل (CVR)",
    rightTitleEn: "Conversion Rate (CVR)",
    rows: [
      {
        aspectAr: "المعنى",
        aspectEn: "Meaning",
        leftAr: "نسبة الزيارات التي خرجت بعد الصفحة الأولى فقط",
        leftEn: "Share of visits ending after viewing only the first page",
        rightAr: "نسبة الزيارات التي حققت الهدف (شراء / تسجيل)",
        rightEn: "Share of visits achieving a target action (purchase/signup)",
      },
    ],
  },
];
