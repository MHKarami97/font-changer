/**
 * JalaliDateConverter
 * ------------------------------------------------------------------
 * تبدیل دقیق تاریخ میلادی به شمسی (جلالی) و شناسایی فرمت‌های مختلف تاریخ در متن.
 * کاملاً مستقل از کتابخانه‌های خارجی.
 *
 * فرمت‌های پشتیبانی‌شده:
 *   - فقط تاریخ: "Nov 11, 2026"، "11 Nov 2026"، "2026-11-11"، "11/30/2026"، ...
 *   - تاریخ بدون سال (سال جاری فرض می‌شود و در خروجی نمایش داده می‌شود): "Nov 30"، "5 Dec"
 *   - تاریخ + ساعت (تبدیل به وقت ایران، ۲۴ساعته):
 *       "Nov 30, 2:11 PM GMT+3:30"، "2026-11-30T14:30:00Z"، "2026-11-30T14:30:00+03:30"،
 *       "30/11/2026 14:30"، "Mon, 30 Nov 2026 14:30:00 GMT"،
 *       "Mon Nov 30 2026 14:30:00 GMT+0330 (Iran Standard Time)"
 *
 *   - فقط ساعت (مثل "Resets at 8:42 PM") ← ساعت ۲۴ساعته‌ی وقت ایران؛ فقط وقتی AM/PM یا GMT/UTC
 *       در متن باشد تا زمان‌های عادی مثل مدت ویدیو ("1:30") تغییر نکنند
 *   - روز + ساعت: "Today at 13:10"، "Yesterday at 2:11 PM" ← «امروز ساعت ۱۳:۱۰»، «دیروز ساعت ۱۴:۱۱»
 *   - ماه + سال: "Oct 2025" ← "مهر تا آبان ۱۴۰۴" (یک ماه میلادی معمولاً روی دو ماه شمسی می‌افتد)
 *   - زمان نسبی: "1 hour ago"، "an hour ago"، "about 2 hours ago"، "5m ago"،
 *       "in 3 days"، "a few seconds ago"، "just now"، "yesterday"، "last week"، ...
 *
 * محافظت‌ها برای جلوگیری از تبدیل اشتباه:
 *   - آدرس‌ها، ایمیل‌ها، دامنه‌ها (today.io)، مسیرها و رشته‌های کلید=مقدار (?date=20/10/2026) هرگز تبدیل نمی‌شوند.
 *   - کلمات نسبی (today، yesterday، ago، last week، in 3 days ...) فقط در متن‌های کوتاه (برچسب زمان) تبدیل می‌شوند، نه پاراگراف‌ها.
 *   - «Now» فقط وقتی کل متن همین یک کلمه باشد تبدیل می‌شود (تا "Buy Now" دست نخورد).
 *
 * محدوده‌ی سال میلادی: 1600 تا 2199.
 */
class JalaliDateConverter {
  static PERSIAN_MONTHS = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
  ];

  // کلید: مخفف سه‌حرفی انگلیسی روز هفته (خروجی Intl با weekday: "short")
  static #PERSIAN_WEEKDAYS = {
    Sat: "شنبه",
    Sun: "یک\u200cشنبه",
    Mon: "دوشنبه",
    Tue: "سه\u200cشنبه",
    Wed: "چهار\u200cشنبه",
    Thu: "پنج\u200cشنبه",
    Fri: "جمعه",
  };

  static #ENGLISH_MONTHS = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
  };

  static #MIN_GREGORIAN_YEAR = 1600;
  static #MAX_GREGORIAN_YEAR = 2199;

  static #MONTH_NAMES_PATTERN =
    "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";

  static #WEEKDAY_NAMES_PATTERN =
    "Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:r(?:s(?:day)?)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?";

  // سال چهاررقمی 1600..2199 و سال ۲ یا ۴ رقمی (با پیشوند اختیاری)
  static #YEAR4 = "(?:1[6-9]|2[01])\\d{2}";
  static #YEAR_OPT = "(?:1[6-9]|2[01])?\\d{2}";

  // الگوهای ترکیبی به ترتیب اولویت (طولانی‌ترین و صریح‌ترین اول)
  static #DATE_REGEX = new RegExp(
    [
      // 1) YYYY MMM DD  (e.g. 2026 Nov 11, 2026-Nov-11)
      `(?<![\\d./-])(${JalaliDateConverter.#YEAR4})[\\s./-]+(${JalaliDateConverter.#MONTH_NAMES_PATTERN})[\\s./-]+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
      // 2) MMM DD, YYYY or MMM DD, YY  (e.g. Nov 11, 2026 / November 11th, 2026 / Nov 11, 26)
      `\\b(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(${JalaliDateConverter.#YEAR_OPT})(?![\\d./:-])`,
      // 3) DD MMM YYYY or DD MMM YY  (e.g. 11 Nov 2026 / 11-Nov-2026 / 11 Nov 26)
      `(?<![\\d./-])(\\d{1,2})(?:st|nd|rd|th)?[\\s./-]+(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?[\\s./-]+(${JalaliDateConverter.#YEAR_OPT})(?![\\d./:-])`,
      // 4) YYYY/MM/DD or YYYY-MM-DD or YYYY.MM.DD
      `(?<![\\d./-])(${JalaliDateConverter.#YEAR4})(?<sep4>[/\\-.])(\\d{1,2})\\k<sep4>(\\d{1,2})(?![\\d./-])`,
      // 5) DD/MM/YYYY or MM/DD/YYYY (with /, -, .)
      `(?<![\\d./-])(\\d{1,2})(?<sep5>[/\\-.])(\\d{1,2})\\k<sep5>(${JalaliDateConverter.#YEAR4})(?![\\d./-])`,
      // 6) YY/MM/DD or DD/MM/YY (e.g. 26-11-11, 26/11/11, 11-11-26)
      `(?<![\\d./-])(\\d{2})(?<sep6>[/\\-.])(\\d{1,2})\\k<sep6>(\\d{2})(?![\\d./-])`,
    ].join("|"),
    "gi",
  );

  // تاریخ‌های بدون سال (مثل GitHub: "Nov 30" یا "5 Dec").
  // عمداً Case-Sensitive است (بدون فلگ i) تا کلمه‌ی عادی "may 5" تبدیل نشود.
  // lookaheadهای انتهایی از تبدیل ناقص تاریخ‌های سال‌دار (که پاس اول نپذیرفته) جلوگیری می‌کنند.
  static #DATE_NO_YEAR_REGEX = new RegExp(
    [
      // 1) MMM DD  (e.g. Nov 30, Dec 5th)
      `\\b(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:/-])(?!\\.\\d)(?!,?\\s+\\d{4}(?![\\d:]))`,
      // 2) DD MMM  (e.g. 30 Nov)
      `(?<![\\d./:-])(\\d{1,2})(?:st|nd|rd|th)?\\s+(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\b(?!\\.?,?\\s+\\d{4}\\b)`,
    ].join("|"),
    "g",
  );

  // ساعت: 2:11 PM / 14:30 / 14:30:05 / 14:30:05.123
  static #TIME_PATTERN =
    "(?<h>\\d{1,2}):(?<min>\\d{2})(?::(?<sec>\\d{2})(?:[.,]\\d+)?)?(?:\\s*(?<ap>[AaPp])\\.?[Mm]\\b\\.?)?";

  // منطقه‌ی زمانی، یکی از:
  //   Z                      (ISO، یعنی UTC)
  //   +03:30 / +0330 / -05   (آفست خام ISO، چسبیده به ساعت)
  //   GMT / UTC با آفست اختیاری، و توضیح داخل پرانتز مثل (Iran Standard Time)
  static #TIMEZONE_PATTERN =
    "(?:(?<zulu>Z)(?![A-Za-z])" +
    "|(?<sign2>[+-])(?<tzh2>\\d{2})(?::?(?<tzm2>\\d{2}))?(?![\\d:])" +
    "|\\s*(?<kw>GMT|UTC)(?:(?<sign>[+-])(?<tzh>\\d{1,2})(?::?(?<tzm>\\d{2}))?)?(?:\\s*\\([A-Za-z ]+\\))?)?";

  // منطقه‌ی زمانی برای ساعتِ بدون تاریخ: فقط GMT/UTC (آفست خام مجاز نیست تا
  // بازه‌هایی مثل "10:00 AM-11:00 AM" اشتباه خوانده نشوند)
  static #TIMEZONE_KEYWORD_PATTERN =
    "(?:\\s*(?<kw>GMT|UTC)(?:(?<sign>[+-])(?<tzh>\\d{1,2})(?::?(?<tzm>\\d{2}))?)?(?:\\s*\\([A-Za-z ]+\\))?)?";

  // ساعتِ تنهای همراه با AM/PM یا GMT/UTC ("8:42 PM"، "14:30 GMT").
  // مخفف‌های پشتیبانی‌نشده (مثل EST) رد می‌شوند تا ساعتِ نادرست تبدیل نشود.
  static #TIME_ONLY_REGEX = new RegExp(
    `(?<![\\d:.])` +
      JalaliDateConverter.#TIME_PATTERN +
      JalaliDateConverter.#TIMEZONE_KEYWORD_PATTERN +
      `(?![\\d:])(?!\\s*[A-Z]{2,5}\\b)`,
    "g",
  );

  // تاریخ + ساعت. چهار شکل تاریخ، با نام گروه‌های یکتا:
  //   mon1/day1/year1  : MMM DD [YYYY]
  //   day2/mon2/year2  : DD MMM [YYYY]
  //   year3/month3/day3: YYYY-MM-DD (ISO)
  //   n1/n2/year4      : DD/MM/YYYY یا MM/DD/YYYY
  // روز هفته‌ی ابتدای عبارت (اختیاری) با نام فارسی جایگزین می‌شود.
  // اگر بعد از ساعت مخفف منطقه‌ی زمانی پشتیبانی‌نشده (مثل EST) باشد، تطبیق رد می‌شود
  // تا ساعتِ نادرست به وقت ایران تبدیل نشود.
  static #DATE_TIME_REGEX = new RegExp(
    `(?:\\b(?<wd>${JalaliDateConverter.#WEEKDAY_NAMES_PATTERN})\\.?,?\\s+)?` +
      `(?:` +
      `\\b(?<mon1>${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?\\s+(?<day1>\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(?<year1>${JalaliDateConverter.#YEAR4}))?` +
      `|(?<![\\d./:-])(?<day2>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<mon2>${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?(?:,?\\s+(?<year2>${JalaliDateConverter.#YEAR4}))?` +
      `|(?<![\\d./:-])(?<year3>${JalaliDateConverter.#YEAR4})(?<sep3>[/\\-.])(?<month3>\\d{1,2})\\k<sep3>(?<day3>\\d{1,2})` +
      `|(?<![\\d./:-])(?<n1>\\d{1,2})(?<sep4>[/\\-.])(?<n2>\\d{1,2})\\k<sep4>(?<year4>${JalaliDateConverter.#YEAR4})` +
      `)` +
      `(?:T|,?\\s+(?:at\\s+)?)` +
      JalaliDateConverter.#TIME_PATTERN +
      JalaliDateConverter.#TIMEZONE_PATTERN +
      `(?![\\d:])(?!\\s*[A-Z]{2,5}\\b)`,
    "g",
  );

  // Formatter ساخته‌شده یک‌بار (ساخت Intl.DateTimeFormat پرهزینه است).
  // hourCycle: "h23" تا نیمه‌شب «00» نمایش داده شود، نه «24».
  static #TEHRAN_FORMATTER = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  // ماه + سال (مثل "Oct 2025" یا "October, 2025")؛ ماه باید با حرف بزرگ شروع شود.
  static #MONTH_YEAR_REGEX = new RegExp(
    `\\b(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?,?\\s+(${JalaliDateConverter.#YEAR4})(?![\\d:/-])`,
    "g",
  );

  // --- زمان نسبی ---
  static #RELATIVE_MODIFIER = "about|around|over|almost|nearly|less than|more than";
  static #RELATIVE_AMOUNT = "\\d+|a\\s+few|an?|one|few|several";
  static #RELATIVE_UNIT =
    "seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|mos?|years?|yrs?";

  // "2 hours ago"، "about an hour ago"، "a few seconds ago"
  static #RELATIVE_PAST_REGEX = new RegExp(
    `\\b(?:(?<mod>${JalaliDateConverter.#RELATIVE_MODIFIER})\\s+)?(?<num>${JalaliDateConverter.#RELATIVE_AMOUNT})\\s+(?<unit>${JalaliDateConverter.#RELATIVE_UNIT})\\s+ago\\b`,
    "gi",
  );

  // "5m ago"، "3h ago"، "2d ago" (فرم فشرده؛ «ago» الزامی است تا با متن عادی اشتباه نشود)
  static #RELATIVE_COMPACT_REGEX = /\b(?<num>\d+)(?<unit>mo|[smhdwy])\s+ago\b/gi;

  // "in 3 days"، "in about 2 hours"
  static #RELATIVE_FUTURE_REGEX = new RegExp(
    `\\bin\\s+(?:(?<mod>${JalaliDateConverter.#RELATIVE_MODIFIER})\\s+)?(?<num>${JalaliDateConverter.#RELATIVE_AMOUNT})\\s+(?<unit>${JalaliDateConverter.#RELATIVE_UNIT})\\b`,
    "gi",
  );

  // مرزهای اطراف کلمه مانع تبدیل در دامنه/شناسه می‌شوند (today.io، today's، yesterday-news)
  static #RELATIVE_PHRASE_REGEX =
    /(?<![\w@/#.\-])(just now|today|yesterday|tomorrow|(?:last|next)\s+(?:week|month|year))(?![\w@/#'’\-]|\.\w)/gi;

  static #RELATIVE_PHRASES_FA = {
    "just now": "همین الان",
    today: "امروز",
    yesterday: "دیروز",
    tomorrow: "فردا",
    "last week": "هفته گذشته",
    "last month": "ماه گذشته",
    "last year": "سال گذشته",
    "next week": "هفته آینده",
    "next month": "ماه آینده",
    "next year": "سال آینده",
  };

  static #RELATIVE_UNITS_FA = {
    second: "ثانیه",
    sec: "ثانیه",
    minute: "دقیقه",
    min: "دقیقه",
    hour: "ساعت",
    hr: "ساعت",
    day: "روز",
    week: "هفته",
    wk: "هفته",
    month: "ماه",
    mo: "ماه",
    year: "سال",
    yr: "سال",
    s: "ثانیه",
    m: "دقیقه",
    h: "ساعت",
    d: "روز",
    w: "هفته",
    y: "سال",
  };

  static #RELATIVE_MODIFIERS_FA = {
    about: "حدود",
    around: "حدود",
    over: "بیش از",
    "more than": "بیش از",
    almost: "نزدیک به",
    nearly: "نزدیک به",
    "less than": "کمتر از",
  };

  // متن‌های بلندتر از این (پاراگراف‌ها) برای کلمات نسبی (today/ago/...) بررسی نمی‌شوند
  static #MAX_RELATIVE_TEXT_LENGTH = 80;

  // رشته‌هایی که هرگز نباید تبدیل شوند: URL، ایمیل، کلید=مقدار (query string)، هش،
  // مسیر (/blog/2026/10/20) و دامنه‌ی خالی (today.io، tomorrow.io/path)
  static #PROTECTED_TOKEN_REGEX = new RegExp(
    [
      "(?:[a-z][a-z0-9+.-]*:\\/\\/|www\\.|mailto:)\\S+",
      "[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+",
      "[\\w.%+?&-]*=\\S+",
      "[^\\s#]+#\\S+",
      "(?<![^\\s(\\[])\\.{0,2}\\/[\\w.~%+-]+(?:\\/\\S*)?",
      "(?<![\\w@.-])[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,24}(?::\\d+)?(?:\\/\\S*)?(?![\\w-])",
    ].join("|"),
    "gi",
  );

  // "Today at 13:10"، "Yesterday at 2:11 PM"، "Tomorrow, 09:00 GMT"
  static #DAY_TIME_REGEX = new RegExp(
    `(?<![\\w@/#.\\-])(?<day>[Tt]oday|[Yy]esterday|[Tt]omorrow),?\\s+(?:[Aa]t\\s+)?` +
      JalaliDateConverter.#TIME_PATTERN +
      JalaliDateConverter.#TIMEZONE_KEYWORD_PATTERN +
      `(?![\\d:])(?!\\s*[A-Z]{2,5}\\b)`,
    "g",
  );

  // جدول چرخه‌های ۳۳ساله‌ی الگوریتم Borkowski (همان جدول jalaali-js)
  static #JALAALI_BREAKS = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
    2192, 2262, 2324, 2394, 2456, 3178,
  ];

  /**
   * @param {number} gy
   * @returns {boolean}
   */
  static isGregorianLeapYear(gy) {
    return (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  }

  /**
   * @param {number} gy
   * @param {number} gm
   * @param {number} gd
   * @returns {boolean}
   */
  static isValidGregorian(gy, gm, gd) {
    if (!Number.isInteger(gy) || !Number.isInteger(gm) || !Number.isInteger(gd)) {
      return false;
    }
    if (
      gy < JalaliDateConverter.#MIN_GREGORIAN_YEAR ||
      gy > JalaliDateConverter.#MAX_GREGORIAN_YEAR ||
      gm < 1 ||
      gm > 12 ||
      gd < 1
    ) {
      return false;
    }
    const daysInMonth = [
      31,
      JalaliDateConverter.isGregorianLeapYear(gy) ? 29 : 28,
      31,
      30,
      31,
      30,
      31,
      31,
      30,
      31,
      30,
      31,
    ];
    return gd <= daysInMonth[gm - 1];
  }

  // تقسیم صحیح و باقیمانده به همان سبک الگوریتم مرجع (برش به سمت صفر)
  static #div(a, b) {
    return Math.trunc(a / b);
  }

  static #mod(a, b) {
    return a - Math.trunc(a / b) * b;
  }

  /**
   * تاریخ میلادی → شماره‌ی روز ژولیانی (JDN).
   */
  static #gregorianToJdn(gy, gm, gd) {
    const div = JalaliDateConverter.#div;
    const mod = JalaliDateConverter.#mod;
    let d =
      div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
      div(153 * mod(gm + 9, 12) + 2, 5) +
      gd -
      34840408;
    d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }

  /**
   * شماره‌ی روز ژولیانی → سال میلادی.
   */
  static #jdnToGregorianYear(jdn) {
    const div = JalaliDateConverter.#div;
    const mod = JalaliDateConverter.#mod;
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gm = mod(div(i, 153), 12) + 1;
    return div(j, 1461) - 100100 + div(8 - gm, 6);
  }

  /**
   * محاسبه‌ی وضعیت سال شمسی: سال میلادی شروع آن، روز فروردین ۱ در ماه مارس،
   * و فاصله‌ی سال تا آخرین سال کبیسه (۰ یعنی کبیسه).
   */
  static #jalaaliYearInfo(jy) {
    const div = JalaliDateConverter.#div;
    const mod = JalaliDateConverter.#mod;
    const breaks = JalaliDateConverter.#JALAALI_BREAKS;

    const gy = jy + 621;
    let leapJ = -14;
    let jp = breaks[0];
    let jump = 0;

    for (let i = 1; i < breaks.length; i += 1) {
      const jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }

    const n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;

    let adjusted = n;
    if (jump - n < 6) adjusted = n - jump + div(jump + 4, 33) * 33;
    let leap = mod(mod(adjusted + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;

    return { gy, march, leap };
  }

  /**
   * تبدیل تاریخ میلادی به شمسی با الگوریتم Borkowski
   * («The Persian calendar for 3000 years»، ۱۹۹۶؛ پیاده‌سازی مرجع: jalaali-js).
   * @param {number} gy سال میلادی (1600..2199)
   * @param {number} gm ماه میلادی (1..12)
   * @param {number} gd روز میلادی (1..31)
   * @returns {{jy: number, jm: number, jd: number}}
   */
  static toJalali(gy, gm, gd) {
    const div = JalaliDateConverter.#div;
    const mod = JalaliDateConverter.#mod;

    const jdn = JalaliDateConverter.#gregorianToJdn(gy, gm, gd);
    let jy = JalaliDateConverter.#jdnToGregorianYear(jdn) - 621;
    const info = JalaliDateConverter.#jalaaliYearInfo(jy);
    const firstOfYearJdn = JalaliDateConverter.#gregorianToJdn(
      info.gy,
      3,
      info.march,
    );

    let k = jdn - firstOfYearJdn;
    if (k >= 0) {
      if (k <= 185) {
        return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
      }
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (info.leap === 1) k += 1;
    }

    return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
  }

  /**
   * @param {string} yearStr
   * @returns {number}
   */
  static #parseYear(yearStr) {
    const num = Number.parseInt(yearStr, 10);
    if (yearStr.length === 4) return num;
    return num <= 49 ? 2000 + num : 1900 + num;
  }

  /**
   * @param {string} str
   * @returns {string}
   */
  static toPersianDigits(str) {
    const persian = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
    return String(str).replace(/\d/g, (d) => persian[Number(d)]);
  }

  /**
   * @param {{jy: number, jm: number, jd: number}} jalali
   * @param {{format?: string, digits?: string}} [options]
   * @returns {string}
   */
  static formatJalali({ jy, jm, jd }, options = {}) {
    const format = options.format || "YYYY/MM/DD";
    const digits = options.digits || "fa";
    const pad = (n) => String(n).padStart(2, "0");

    let formatted;
    if (format === "named") {
      const monthName = JalaliDateConverter.PERSIAN_MONTHS[jm - 1] || String(jm);
      formatted = `${jd} ${monthName} ${jy}`;
    } else if (format === "YYYY-MM-DD") {
      formatted = `${jy}-${pad(jm)}-${pad(jd)}`;
    } else {
      formatted = `${jy}/${pad(jm)}/${pad(jd)}`;
    }

    return digits === "fa"
      ? JalaliDateConverter.toPersianDigits(formatted)
      : formatted;
  }

  /**
   * تمام تاریخ‌های میلادی معتبر داخل یک رشته را به شمسی تبدیل می‌کند.
   * ترتیب پاس‌ها: ۱) تاریخ + ساعت (وقت ایران) ۲) تاریخ سال‌دار ۳) تاریخ بدون سال.
   * @param {string} text
   * @param {{format?: string, digits?: string}} [options]
   * @returns {string}
   */
  static convertText(text, options = {}) {
    if (!text || typeof text !== "string") return text;
    if (!JalaliDateConverter.mightContainDate(text)) return text;

    // «Now» فقط وقتی کل متن همین یک کلمه باشد (تا "Buy Now" یا "Now available" دست نخورد)
    if (/^\s*now\s*$/i.test(text)) {
      return text.replace(/now/i, JalaliDateConverter.#isolateRtl("اکنون"));
    }

    // آدرس، ایمیل، دامنه، مسیر و کلید=مقدار دست‌نخورده می‌مانند؛ بقیه‌ی بخش‌ها تبدیل می‌شوند
    let result = "";
    let lastIndex = 0;
    for (const match of text.matchAll(JalaliDateConverter.#PROTECTED_TOKEN_REGEX)) {
      result += JalaliDateConverter.#convertSegment(
        text.slice(lastIndex, match.index),
        options,
      );
      result += match[0];
      lastIndex = match.index + match[0].length;
    }
    return (
      result +
      JalaliDateConverter.#convertSegment(text.slice(lastIndex), options)
    );
  }

  /**
   * پایپ‌لاین تبدیل روی یک بخش از متن که شبیه آدرس/دامنه نیست.
   * @param {string} text
   * @param {{format?: string, digits?: string}} [options]
   * @returns {string}
   */
  static #convertSegment(text, options = {}) {
    if (!text) return text;

    // پیش‌شرط سریع برای جلوگیری از اجرای regexهای سنگین روی متن‌های بی‌ربط
    if (!JalaliDateConverter.mightContainDate(text)) return text;

    // تاریخ‌های همراه با ساعت باید پیش از بقیه پردازش شوند تا ساعت هم
    // به وقت ایران (۲۴ ساعته) تبدیل شود و در پاس‌های بعدی ناقص تبدیل نشود.
    const withTime = text.includes(":")
      ? JalaliDateConverter.#convertTimeOnly(
          JalaliDateConverter.#convertDayTime(
            JalaliDateConverter.#convertDateTime(text, options),
            options,
          ),
          options,
        )
      : text;

    JalaliDateConverter.#DATE_REGEX.lastIndex = 0;
    const converted = withTime.replace(JalaliDateConverter.#DATE_REGEX, (...args) => {
      const match = args[0];
      let gy;
      let gm;
      let gd;

      if (args[1]) {
        // 1) YYYY MMM DD
        gy = Number.parseInt(args[1], 10);
        gm = JalaliDateConverter.#ENGLISH_MONTHS[args[2].toLowerCase()];
        gd = Number.parseInt(args[3], 10);
      } else if (args[4]) {
        // 2) MMM DD, YYYY(YY)
        gm = JalaliDateConverter.#ENGLISH_MONTHS[args[4].toLowerCase()];
        gd = Number.parseInt(args[5], 10);
        gy = JalaliDateConverter.#parseYear(args[6]);
      } else if (args[7]) {
        // 3) DD MMM YYYY(YY)
        gd = Number.parseInt(args[7], 10);
        gm = JalaliDateConverter.#ENGLISH_MONTHS[args[8].toLowerCase()];
        gy = JalaliDateConverter.#parseYear(args[9]);
      } else if (args[10]) {
        // 4) YYYY/MM/DD
        gy = Number.parseInt(args[10], 10);
        gm = Number.parseInt(args[12], 10);
        gd = Number.parseInt(args[13], 10);
      } else if (args[14]) {
        // 5) DD/MM/YYYY or MM/DD/YYYY
        const a = Number.parseInt(args[14], 10);
        const b = Number.parseInt(args[16], 10);
        gy = Number.parseInt(args[17], 10);
        if (a > 12 && b <= 12) {
          gd = a;
          gm = b;
        } else if (b > 12 && a <= 12) {
          gm = a;
          gd = b;
        } else {
          gd = a;
          gm = b;
        }
      } else if (args[18]) {
        // 6) YY-MM-DD or DD-MM-YY
        const a = Number.parseInt(args[18], 10);
        const b = Number.parseInt(args[20], 10);
        const c = Number.parseInt(args[21], 10);

        if (a > 31) {
          gy = 1900 + a;
          gm = b;
          gd = c;
        } else if (c > 31) {
          gd = a;
          gm = b;
          gy = 1900 + c;
        } else if (a >= 15 && a <= 39 && b >= 1 && b <= 12 && c >= 1 && c <= 31) {
          // فرمت YY-MM-DD مثل 26-11-11
          gy = 2000 + a;
          gm = b;
          gd = c;
        } else if (b >= 1 && b <= 12 && a >= 1 && a <= 31) {
          // فرمت DD-MM-YY
          gd = a;
          gm = b;
          gy = JalaliDateConverter.#parseYear(args[21]);
        } else {
          // فرمت MM-DD-YY
          gm = a;
          gd = b;
          gy = JalaliDateConverter.#parseYear(args[21]);
        }
      }

      if (!JalaliDateConverter.isValidGregorian(gy, gm, gd)) {
        return match;
      }

      const jalali = JalaliDateConverter.toJalali(gy, gm, gd);
      return JalaliDateConverter.#isolateRtl(
        JalaliDateConverter.formatJalali(jalali, options),
      );
    });

    const withYear = JalaliDateConverter.#convertYearless(converted, options);
    const withMonthYear = JalaliDateConverter.#convertMonthYear(withYear, options);
    return JalaliDateConverter.#convertRelative(withMonthYear, options);
  }

  /**
   * خروجی‌هایی که کلمه‌ی فارسی دارند را داخل یک «ایزوله‌ی راست‌به‌چپ» (RLI … PDI، استاندارد
   * Unicode UAX #9) می‌گذارد. در صفحه‌های LTR بدون این کار، عدد ابتدای عبارت
   * (مثل «۱ ساعت پیش») با کلمه‌های RTL جابه‌جا و در سمت چپ نمایش داده می‌شود.
   * ایزوله بودن باعث می‌شود متن انگلیسی اطراف هم ترتیب عبارت را به‌هم نزند.
   * خروجی‌های فقط‌عددی (مثل ۱۴۰۵/۰۹/۰۹) بدون تغییر می‌مانند.
   * @param {string} text
   * @returns {string}
   */
  static #isolateRtl(text) {
    return /[\u0621-\u06CC]/.test(text) ? `\u2067${text}\u2069` : text;
  }

  /**
   * پیش‌شرط سریع: آیا متن ممکن است تاریخ یا زمان نسبی داشته باشد؟
   * (عدد، یا کلماتی مثل ago / just now / yesterday / last week / in a ...)
   * @param {string} text
   * @returns {boolean}
   */
  static mightContainDate(text) {
    return (
      typeof text === "string" &&
      /\d|\bago\b|\bjust now\b|\btoday\b|\bnow\b|\byesterday\b|\btomorrow\b|\b(?:last|next)\s+(?:week|month|year)\b|\bin\s+(?:an?|one|few|several)\b/i.test(
        text,
      )
    );
  }

  /**
   * آفست منطقه‌ی زمانی را به دقیقه برمی‌گرداند. بدون علامت یعنی صفر (GMT/UTC/Z).
   * برای آفست نامعتبر (ساعت > 14 یا دقیقه > 59) NaN برمی‌گرداند.
   * @param {string|undefined} sign
   * @param {string|undefined} hours
   * @param {string|undefined} minutes
   * @returns {number}
   */
  static #parseOffsetMinutes(sign, hours, minutes) {
    if (!sign) return 0;
    const h = Number.parseInt(hours, 10);
    const m = minutes ? Number.parseInt(minutes, 10) : 0;
    if (h > 14 || m > 59) return Number.NaN;
    const total = h * 60 + m;
    return sign === "-" ? -total : total;
  }

  /**
   * تاریخ‌های همراه با ساعت را به تاریخ شمسی + ساعت ۲۴ساعته‌ی وقت ایران تبدیل می‌کند.
   * - اگر منطقه‌ی زمانی در متن باشد (Z، آفست ISO، GMT/UTC) همان مبنا قرار می‌گیرد؛
   *   در غیر این صورت ساعت محلی مرورگر فرض می‌شود (مطابق استاندارد ISO 8601 / ECMAScript).
   * - تبدیل با پایگاه‌داده‌ی IANA (Asia/Tehran) انجام می‌شود، پس آفست تاریخ‌های
   *   قدیمی‌تر (دوران ساعت تابستانی) هم درست محاسبه می‌شود و روز ممکن است جابه‌جا شود.
   * - اگر سال در متن نباشد، سال جاری فرض می‌شود و تاریخ کامل (با سال) نمایش داده می‌شود.
   * - اگر روز هفته در متن باشد، با نام فارسی روز هفته‌ی (وقت ایران) جایگزین می‌شود.
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertDateTime(text, options) {
    const currentYear = new Date().getFullYear();

    return text.replace(JalaliDateConverter.#DATE_TIME_REGEX, (...args) => {
      const match = args[0];
      const g = args[args.length - 1];

      let gy;
      let gm;
      let gd;

      if (g.mon1) {
        gm = JalaliDateConverter.#ENGLISH_MONTHS[g.mon1.toLowerCase()];
        gd = Number.parseInt(g.day1, 10);
        gy = g.year1 ? Number.parseInt(g.year1, 10) : currentYear;
      } else if (g.mon2) {
        gm = JalaliDateConverter.#ENGLISH_MONTHS[g.mon2.toLowerCase()];
        gd = Number.parseInt(g.day2, 10);
        gy = g.year2 ? Number.parseInt(g.year2, 10) : currentYear;
      } else if (g.year3) {
        gy = Number.parseInt(g.year3, 10);
        gm = Number.parseInt(g.month3, 10);
        gd = Number.parseInt(g.day3, 10);
      } else {
        const a = Number.parseInt(g.n1, 10);
        const b = Number.parseInt(g.n2, 10);
        gy = Number.parseInt(g.year4, 10);
        if (b > 12 && a <= 12) {
          gm = a;
          gd = b;
        } else {
          gd = a;
          gm = b;
        }
      }

      let hour = Number.parseInt(g.h, 10);
      const minute = Number.parseInt(g.min, 10);
      const second = g.sec ? Number.parseInt(g.sec, 10) : 0;
      const meridiem = g.ap?.toLowerCase();

      if (meridiem) {
        if (hour < 1 || hour > 12) return match;
        hour = (hour % 12) + (meridiem === "p" ? 12 : 0);
      } else if (hour > 23) {
        return match;
      }

      if (minute > 59 || second > 59) return match;
      if (!JalaliDateConverter.isValidGregorian(gy, gm, gd)) return match;

      // null = ساعت محلی مرورگر
      let offsetMinutes = null;
      if (g.zulu) {
        offsetMinutes = 0;
      } else if (g.sign2) {
        // آفست خام (مثل +03:30) فقط در قالب ISO معتبر است؛ در بقیه ممکن است بازه‌ی زمانی باشد (10:00-11:00)
        if (!g.year3) return match;
        offsetMinutes = JalaliDateConverter.#parseOffsetMinutes(
          g.sign2,
          g.tzh2,
          g.tzm2,
        );
      } else if (g.kw) {
        offsetMinutes = JalaliDateConverter.#parseOffsetMinutes(
          g.sign,
          g.tzh,
          g.tzm,
        );
      }
      if (Number.isNaN(offsetMinutes)) return match;

      const instant =
        offsetMinutes === null
          ? new Date(gy, gm - 1, gd, hour, minute, second)
          : new Date(
              Date.UTC(gy, gm - 1, gd, hour, minute, second) -
                offsetMinutes * 60000,
            );

      const parts = {};
      for (const { type, value } of JalaliDateConverter.#TEHRAN_FORMATTER.formatToParts(
        instant,
      )) {
        parts[type] = value;
      }

      const jalali = JalaliDateConverter.toJalali(
        Number.parseInt(parts.year, 10),
        Number.parseInt(parts.month, 10),
        Number.parseInt(parts.day, 10),
      );

      const pad = (value) => String(value).padStart(2, "0");
      let time = `${pad(parts.hour)}:${pad(parts.minute)}`;
      if (g.sec) time += `:${pad(parts.second)}`;
      if ((options.digits || "fa") === "fa") {
        time = JalaliDateConverter.toPersianDigits(time);
      }

      const date = JalaliDateConverter.formatJalali(jalali, options);

      const weekday = g.wd
        ? `${JalaliDateConverter.#PERSIAN_WEEKDAYS[parts.weekday]}، `
        : "";

      return JalaliDateConverter.#isolateRtl(`${weekday}${date}، ${time}`);
    });
  }

  /**
   * @param {Date} date
   * @returns {Record<string, string>} اجزای تاریخ/ساعت به وقت تهران
   */
  static #tehranParts(date) {
    const parts = {};
    for (const { type, value } of JalaliDateConverter.#TEHRAN_FORMATTER.formatToParts(
      date,
    )) {
      parts[type] = value;
    }
    return parts;
  }

  /**
   * "Today at 13:10" ← «امروز ساعت ۱۳:۱۰»، "Yesterday at 2:11 PM" ← «دیروز ساعت ۱۴:۱۱».
   * ساعت (بدون GMT/UTC: محلی مرورگر) به وقت ایران تبدیل می‌شود و برچسب روز بر اساس
   * «تاریخ ایران» انتخاب می‌شود؛ پس اگر تبدیل ساعت روز را جابه‌جا کند، برچسب هم تغییر می‌کند.
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertDayTime(text, options) {
    const dayShifts = { today: 0, yesterday: -1, tomorrow: 1 };
    const dayLabels = new Map([
      [-1, "دیروز"],
      [0, "امروز"],
      [1, "فردا"],
    ]);

    return text.replace(JalaliDateConverter.#DAY_TIME_REGEX, (...args) => {
      const match = args[0];
      const g = args[args.length - 1];

      let hour = Number.parseInt(g.h, 10);
      const minute = Number.parseInt(g.min, 10);
      const second = g.sec ? Number.parseInt(g.sec, 10) : 0;
      const meridiem = g.ap?.toLowerCase();

      if (meridiem) {
        if (hour < 1 || hour > 12) return match;
        hour = (hour % 12) + (meridiem === "p" ? 12 : 0);
      } else if (hour > 23) {
        return match;
      }
      if (minute > 59 || second > 59) return match;

      const shift = dayShifts[g.day.toLowerCase()];
      const now = new Date();
      let instant;
      if (g.kw) {
        const offsetMinutes = JalaliDateConverter.#parseOffsetMinutes(
          g.sign,
          g.tzh,
          g.tzm,
        );
        if (Number.isNaN(offsetMinutes)) return match;
        instant = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() + shift,
            hour,
            minute,
            second,
          ) -
            offsetMinutes * 60000,
        );
      } else {
        instant = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + shift,
          hour,
          minute,
          second,
        );
      }

      const target = JalaliDateConverter.#tehranParts(instant);
      const today = JalaliDateConverter.#tehranParts(now);
      const toDayNumber = (parts) =>
        Date.UTC(
          Number.parseInt(parts.year, 10),
          Number.parseInt(parts.month, 10) - 1,
          Number.parseInt(parts.day, 10),
        ) / 86400000;
      const dayDifference = Math.round(toDayNumber(target) - toDayNumber(today));

      const label =
        dayLabels.get(dayDifference) ??
        JalaliDateConverter.formatJalali(
          JalaliDateConverter.toJalali(
            Number.parseInt(target.year, 10),
            Number.parseInt(target.month, 10),
            Number.parseInt(target.day, 10),
          ),
          options,
        );

      const pad = (value) => String(value).padStart(2, "0");
      let time = `${pad(target.hour)}:${pad(target.minute)}`;
      if (g.sec) time += `:${pad(target.second)}`;
      if ((options.digits || "fa") === "fa") {
        time = JalaliDateConverter.toPersianDigits(time);
      }

      return JalaliDateConverter.#isolateRtl(`${label} ساعت ${time}`);
    });
  }

  /**
   * ساعتِ بدون تاریخ را به ساعت ۲۴ساعته‌ی وقت ایران تبدیل می‌کند:
   * "Resets at 8:42 PM" ← «Resets at ۲۰:۴۲».
   * - بدون AM/PM و بدون GMT/UTC دست نمی‌خورد (ممکن است مدت زمان باشد، مثل 1:30).
   * - اگر GMT/UTC نباشد، ساعت محلی مرورگر فرض می‌شود.
   * - برای محاسبه‌ی آفست از تاریخ «امروز» استفاده می‌شود؛ چون تاریخی نمایش داده
   *   نمی‌شود، جابه‌جایی احتمالی روز در خروجی دیده نمی‌شود.
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertTimeOnly(text, options) {
    return text.replace(JalaliDateConverter.#TIME_ONLY_REGEX, (...args) => {
      const match = args[0];
      const g = args[args.length - 1];

      if (!g.ap && !g.kw) return match;

      let hour = Number.parseInt(g.h, 10);
      const minute = Number.parseInt(g.min, 10);
      const second = g.sec ? Number.parseInt(g.sec, 10) : 0;
      const meridiem = g.ap?.toLowerCase();

      if (meridiem) {
        if (hour < 1 || hour > 12) return match;
        hour = (hour % 12) + (meridiem === "p" ? 12 : 0);
      } else if (hour > 23) {
        return match;
      }
      if (minute > 59 || second > 59) return match;

      const now = new Date();
      let instant;
      if (g.kw) {
        const offsetMinutes = JalaliDateConverter.#parseOffsetMinutes(
          g.sign,
          g.tzh,
          g.tzm,
        );
        if (Number.isNaN(offsetMinutes)) return match;
        instant = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate(),
            hour,
            minute,
            second,
          ) -
            offsetMinutes * 60000,
        );
      } else {
        instant = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          hour,
          minute,
          second,
        );
      }

      const parts = {};
      for (const { type, value } of JalaliDateConverter.#TEHRAN_FORMATTER.formatToParts(
        instant,
      )) {
        parts[type] = value;
      }

      const pad = (value) => String(value).padStart(2, "0");
      let time = `${pad(parts.hour)}:${pad(parts.minute)}`;
      if (g.sec) time += `:${pad(parts.second)}`;

      return (options.digits || "fa") === "fa"
        ? JalaliDateConverter.toPersianDigits(time)
        : time;
    });
  }

  /**
   * "Oct 2025" ← بازه‌ی ماه‌های شمسی که آن ماه میلادی را می‌پوشانند.
   * نام ماه‌ها همیشه فارسی است (قالب عددی برای ماه+سال معنا ندارد).
   * مثال: Oct 2025 ← «مهر تا آبان ۱۴۰۴»، Mar 2025 ← «اسفند ۱۴۰۳ تا فروردین ۱۴۰۴».
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertMonthYear(text, options) {
    const useFarsiDigits = (options.digits || "fa") === "fa";
    const localize = (value) =>
      useFarsiDigits ? JalaliDateConverter.toPersianDigits(value) : String(value);

    return text.replace(JalaliDateConverter.#MONTH_YEAR_REGEX, (match, monthName, yearStr) => {
      const gm = JalaliDateConverter.#ENGLISH_MONTHS[monthName.toLowerCase()];
      const gy = Number.parseInt(yearStr, 10);

      if (!JalaliDateConverter.isValidGregorian(gy, gm, 1)) return match;

      const lastDay = new Date(Date.UTC(gy, gm, 0)).getUTCDate();
      const first = JalaliDateConverter.toJalali(gy, gm, 1);
      const last = JalaliDateConverter.toJalali(gy, gm, lastDay);
      const names = JalaliDateConverter.PERSIAN_MONTHS;

      if (first.jy === last.jy && first.jm === last.jm) {
        return JalaliDateConverter.#isolateRtl(
          `${names[first.jm - 1]} ${localize(first.jy)}`,
        );
      }
      if (first.jy === last.jy) {
        return JalaliDateConverter.#isolateRtl(
          `${names[first.jm - 1]} تا ${names[last.jm - 1]} ${localize(first.jy)}`,
        );
      }
      return JalaliDateConverter.#isolateRtl(
        `${names[first.jm - 1]} ${localize(first.jy)} تا ${names[last.jm - 1]} ${localize(last.jy)}`,
      );
    });
  }

  /**
   * زمان‌های نسبی انگلیسی را به فارسی برمی‌گرداند:
   * "1 hour ago" ← «۱ ساعت پیش»، "in 3 days" ← «۳ روز دیگر»، "yesterday" ← «دیروز».
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertRelative(text, options) {
    const useFarsiDigits = (options.digits || "fa") === "fa";

    // کلمات نسبی فقط در متن‌های کوتاه (برچسب زمان) تبدیل می‌شوند، نه در پاراگراف‌ها
    if (text.length > JalaliDateConverter.#MAX_RELATIVE_TEXT_LENGTH) return text;

    const toAmount = (raw) => {
      const value = raw.toLowerCase().replace(/\s+/g, " ");
      if (/^\d+$/.test(value)) {
        return useFarsiDigits ? JalaliDateConverter.toPersianDigits(value) : value;
      }
      if (value === "a" || value === "an" || value === "one") return "یک";
      return "چند";
    };

    const toUnit = (raw) => {
      let key = raw.toLowerCase();
      if (key.length > 1 && key.endsWith("s")) key = key.slice(0, -1);
      return JalaliDateConverter.#RELATIVE_UNITS_FA[key];
    };

    const toModifier = (raw) =>
      raw
        ? `${JalaliDateConverter.#RELATIVE_MODIFIERS_FA[raw.toLowerCase().replace(/\s+/g, " ")]} `
        : "";

    const build = (g, suffix, match) => {
      const unit = toUnit(g.unit);
      return unit
        ? JalaliDateConverter.#isolateRtl(
            `${toModifier(g.mod)}${toAmount(g.num)} ${unit} ${suffix}`,
          )
        : match;
    };

    let result = text.replace(JalaliDateConverter.#RELATIVE_PAST_REGEX, (...args) =>
      build(args[args.length - 1], "پیش", args[0]),
    );
    result = result.replace(JalaliDateConverter.#RELATIVE_COMPACT_REGEX, (...args) =>
      build(args[args.length - 1], "پیش", args[0]),
    );
    result = result.replace(JalaliDateConverter.#RELATIVE_FUTURE_REGEX, (...args) =>
      build(args[args.length - 1], "دیگر", args[0]),
    );
    return result.replace(
      JalaliDateConverter.#RELATIVE_PHRASE_REGEX,
      (match, phrase) => {
        const persian =
          JalaliDateConverter.#RELATIVE_PHRASES_FA[phrase.toLowerCase().replace(/\s+/g, " ")];
        return persian ? JalaliDateConverter.#isolateRtl(persian) : match;
      },
    );
  }

  /**
   * تاریخ‌های بدون سال (مثل "Nov 30" یا "5 Dec") را با فرض «سال جاری» به
   * تاریخ شمسی کامل (همراه با سال) تبدیل می‌کند.
   * @param {string} text
   * @param {{format?: string, digits?: string}} options
   * @returns {string}
   */
  static #convertYearless(text, options) {
    const currentYear = new Date().getFullYear();

    return text.replace(
      JalaliDateConverter.#DATE_NO_YEAR_REGEX,
      (match, monthA, dayA, dayB, monthB) => {
        const gm =
          JalaliDateConverter.#ENGLISH_MONTHS[(monthA ?? monthB).toLowerCase()];
        const gd = Number.parseInt(dayA ?? dayB, 10);

        if (!JalaliDateConverter.isValidGregorian(currentYear, gm, gd)) {
          return match;
        }

        const jalali = JalaliDateConverter.toJalali(currentYear, gm, gd);
        return JalaliDateConverter.#isolateRtl(
          JalaliDateConverter.formatJalali(jalali, options),
        );
      },
    );
  }
}

if (typeof globalThis !== "undefined") {
  globalThis.JalaliDateConverter = JalaliDateConverter;
}
