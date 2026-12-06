/**
 * JalaliDateConverter
 * ------------------------------------------------------------------
 * تبدیل دقیق تاریخ میلادی به شمسی (جلالی) و شناسایی فرمت‌های مختلف تاریخ در متن.
 * کاملاً مستقل از کتابخانه‌های خارجی.
 *
 * فرمت‌های پشتیبانی‌شده:
 *   - فقط تاریخ: "Nov 11, 2026"، "11 Nov 2026"، "2026-11-11"، "11/30/2026"، ...
 *   - تاریخ بدون سال (سال جاری): "Nov 30"، "5 Dec"
 *   - تاریخ + ساعت (تبدیل به وقت ایران، ۲۴ساعته):
 *       "Nov 30, 2:11 PM GMT+3:30"، "2026-11-30T14:30:00Z"، "2026-11-30T14:30:00+03:30"،
 *       "30/11/2026 14:30"، "Mon, 30 Nov 2026 14:30:00 GMT"،
 *       "Mon Nov 30 2026 14:30:00 GMT+0330 (Iran Standard Time)"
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
   * @param {{format?: string, digits?: string, omitYear?: boolean}} [options]
   * @returns {string}
   */
  static formatJalali({ jy, jm, jd }, options = {}) {
    const format = options.format || "YYYY/MM/DD";
    const digits = options.digits || "fa";
    const omitYear = options.omitYear === true;
    const pad = (n) => String(n).padStart(2, "0");

    let formatted;
    if (format === "named") {
      const monthName = JalaliDateConverter.PERSIAN_MONTHS[jm - 1] || String(jm);
      formatted = omitYear ? `${jd} ${monthName}` : `${jd} ${monthName} ${jy}`;
    } else if (format === "YYYY-MM-DD") {
      formatted = omitYear
        ? `${pad(jm)}-${pad(jd)}`
        : `${jy}-${pad(jm)}-${pad(jd)}`;
    } else {
      formatted = omitYear
        ? `${pad(jm)}/${pad(jd)}`
        : `${jy}/${pad(jm)}/${pad(jd)}`;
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

    // پیش‌شرط سریع برای جلوگیری از اجرای regex روی متن‌های بدون عدد
    if (!/\d/.test(text)) return text;

    // تاریخ‌های همراه با ساعت باید پیش از بقیه پردازش شوند تا ساعت هم
    // به وقت ایران (۲۴ ساعته) تبدیل شود و در پاس‌های بعدی ناقص تبدیل نشود.
    const withTime = text.includes(":")
      ? JalaliDateConverter.#convertDateTime(text, options)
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
      return JalaliDateConverter.formatJalali(jalali, options);
    });

    return JalaliDateConverter.#convertYearless(converted, options);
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
   * - اگر سال در متن نباشد، سال جاری فرض می‌شود و سال در خروجی نمایش داده نمی‌شود.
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
      let hasYear = true;

      if (g.mon1) {
        gm = JalaliDateConverter.#ENGLISH_MONTHS[g.mon1.toLowerCase()];
        gd = Number.parseInt(g.day1, 10);
        hasYear = Boolean(g.year1);
        gy = hasYear ? Number.parseInt(g.year1, 10) : currentYear;
      } else if (g.mon2) {
        gm = JalaliDateConverter.#ENGLISH_MONTHS[g.mon2.toLowerCase()];
        gd = Number.parseInt(g.day2, 10);
        hasYear = Boolean(g.year2);
        gy = hasYear ? Number.parseInt(g.year2, 10) : currentYear;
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

      const date = JalaliDateConverter.formatJalali(jalali, {
        ...options,
        omitYear: !hasYear,
      });

      const weekday = g.wd
        ? `${JalaliDateConverter.#PERSIAN_WEEKDAYS[parts.weekday]}، `
        : "";

      return `${weekday}${date}، ${time}`;
    });
  }

  /**
   * تاریخ‌های بدون سال (مثل "Nov 30" یا "5 Dec") را با فرض «سال جاری» تبدیل می‌کند.
   * چون سال شمسی در خروجی نمایش داده نمی‌شود، فرض سال جاری فقط در مرز سال‌ها
   * می‌تواند روی روز اثر بگذارد.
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
        return JalaliDateConverter.formatJalali(jalali, {
          ...options,
          omitYear: true,
        });
      },
    );
  }
}

if (typeof globalThis !== "undefined") {
  globalThis.JalaliDateConverter = JalaliDateConverter;
}