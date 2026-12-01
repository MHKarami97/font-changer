/**
 * JalaliDateConverter
 * ------------------------------------------------------------------
 * تبدیل دقیق تاریخ میلادی به شمسی (جلالی) و شناسایی فرمت‌های مختلف تاریخ در متن.
 * کاملاً مستقل از کتابخانه‌های خارجی.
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

  static #MONTH_NAMES_PATTERN =
    "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";

  // الگوهای ترکیبی به ترتیب اولویت (طولانی‌ترین و صریح‌ترین اول)
  static #DATE_REGEX = new RegExp(
    [
      // 1) YYYY MMM DD  (e.g. 2026 Nov 11, 2026-Nov-11)
      `(?<![\\d./-])((?:19|20)\\d{2})[\\s./-]+(${JalaliDateConverter.#MONTH_NAMES_PATTERN})[\\s./-]+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
      // 2) MMM DD, YYYY or MMM DD, YY  (e.g. Nov 11, 2026 / November 11th, 2026 / Nov 11, 26)
      `\\b(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:19|20)?\\d{2})(?![\\d./-])`,
      // 3) DD MMM YYYY or DD MMM YY  (e.g. 11 Nov 2026 / 11-Nov-2026 / 11 Nov 26)
      `(?<![\\d./-])(\\d{1,2})(?:st|nd|rd|th)?[\\s./-]+(${JalaliDateConverter.#MONTH_NAMES_PATTERN})\\.?[\\s./-]+((?:19|20)?\\d{2})(?![\\d./-])`,
      // 4) YYYY/MM/DD or YYYY-MM-DD or YYYY.MM.DD (supports ISO prefix like 2026-11-11T14:30:00)
      `(?<![\\d./-])((?:19|20)\\d{2})(?<sep4>[/\\-.])(\\d{1,2})\\k<sep4>(\\d{1,2})(?![\\d./-])`,
      // 5) DD/MM/YYYY or MM/DD/YYYY (with /, -, .)
      `(?<![\\d./-])(\\d{1,2})(?<sep5>[/\\-.])(\\d{1,2})\\k<sep5>((?:19|20)\\d{2})(?![\\d./-])`,
      // 6) YY/MM/DD or DD/MM/YY (e.g. 26-11-11, 26/11/11, 11-11-26)
      `(?<![\\d./-])(\\d{2})(?<sep6>[/\\-.])(\\d{1,2})\\k<sep6>(\\d{2})(?![\\d./-])`,
    ].join("|"),
    "gi",
  );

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
    if (gy < 1900 || gy > 2099 || gm < 1 || gm > 12 || gd < 1) {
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

  /**
   * تبدیل تاریخ میلادی به شمسی با الگوریتم استاندارد Borkowski.
   * @param {number} gy سال میلادی (1900..2099)
   * @param {number} gm ماه میلادی (1..12)
   * @param {number} gd روز میلادی (1..31)
   * @returns {{jy: number, jm: number, jd: number}}
   */
  static toJalali(gy, gm, gd) {
    const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    const gy2 = gm > 2 ? gy + 1 : gy;
    let days =
      355666 +
      365 * gy +
      Math.floor((gy2 + 3) / 4) -
      Math.floor((gy2 + 99) / 100) +
      Math.floor((gy2 + 399) / 400) +
      gd +
      gdm[gm - 1];

    let jy = -1595 + 33 * Math.floor(days / 12053);
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
      jy += Math.floor((days - 1) / 365);
      days = (days - 1) % 365;
    }

    const jm =
      days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
    const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);

    return { jy, jm, jd };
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
   * @param {string} text
   * @param {{format?: string, digits?: string}} [options]
   * @returns {string}
   */
  static convertText(text, options = {}) {
    if (!text || typeof text !== "string") return text;

    // پیش‌شرط سریع برای جلوگیری از اجرای regex روی متن‌های بدون عدد
    if (!/\d/.test(text)) return text;

    JalaliDateConverter.#DATE_REGEX.lastIndex = 0;
    return text.replace(JalaliDateConverter.#DATE_REGEX, (...args) => {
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
  }
}

if (typeof globalThis !== "undefined") {
  globalThis.JalaliDateConverter = JalaliDateConverter;
}
