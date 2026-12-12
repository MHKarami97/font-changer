/**
 * content.js
 * ------------------------------------------------------------------
 * نقطه ورود Content Script. مسئولیت‌ها بر اساس SRP بین چند کلاس تقسیم شده‌اند:
 *   - GoogleFontLoader      : بارگذاری فونت از Google Fonts
 *   - ShadowDomWalker       : پیمایش بازگشتی Light DOM + Shadow DOM
 *   - IconFontDetector      : تشخیص و محافظت از فونت آیکون‌ها (حتی داخل Shadow DOM)
 *   - PageContext           : تشخیص hostname «مؤثر» (در iframe، hostname صفحه‌ی اصلی)
 *   - ShadowRootWatcher     : کشف Shadow Rootهای تازه‌ساخته‌شده (observer با throttle)
 *   - FontApplier           : اعمال فونت روی سند و تمام Shadow Rootهای باز (CSS Injection + Constructable Stylesheet)
 *   - DirectionApplier      : اجباری‌کردن جهت صفحه به RTL (ویژگی مستقل)
 *   - UrlPatternMatcher     : تشخیص مسیرهای مستثنا (مثل google.com/maps) - lib/url-pattern-matcher.js
 *   - FontChangerController / DirectionController : Orchestrator هرکدام (Facade)
 *
 * قانون اولویت مسیرهای مستثنا:
 * excludedPaths بالاترین اولویت را نسبت به تمام تنظیمات دیگر (scope, perSiteOverrides,
 * rtlScope, rtlPerSiteOverrides) دارد. اگر آدرس جاری (hostname + pathname) با یکی از
 * الگوهای excludedPaths مطابقت داشته باشد، هم تغییر فونت و هم اجبار RTL غیرفعال می‌شوند،
 * حتی اگر کاربر برای همان سایت یک override دستی «فعال» ثبت کرده باشد.
 */

/**
 * اگر true شود، تصمیم کنترلر فونت (فریم اصلی یا iframe، hostname مؤثر، scope، override و ...)
 * در Console همان فریم با پیشوند [font-changer] چاپ می‌شود؛ برای عیب‌یابی سایت‌هایی که فونت روی‌شان اعمال نمی‌شود.
 */
const FONT_CHANGER_DEBUG = false;

class GoogleFontLoader {
  static #LINK_ID = "__font-changer-google-font-link__";

  load(fontFamily, weight = "400") {
    const existing = document.getElementById(GoogleFontLoader.#LINK_ID);
    if (existing) existing.remove();

    const link = document.createElement("link");
    link.id = GoogleFontLoader.#LINK_ID;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontFamily)}:wght@${weight}&display=swap`;
    (document.head || document.documentElement).appendChild(link);
  }

  remove() {
    const existing = document.getElementById(GoogleFontLoader.#LINK_ID);
    if (existing) existing.remove();
  }
}

/**
 * ShadowDomWalker
 * ------------------------------------------------------------------
 * مسئولیت واحد: پیمایش بازگشتی درخت DOM به‌همراه تمام Shadow Root های
 * قابل‌دسترسی (open) داخل آن.
 */
class ShadowDomWalker {
  /**
   * @param {ParentNode} root
   * @param {(element: Element) => void} visit
   */
  static walk(root, visit) {
    if (!root) return;
    const elements = root.querySelectorAll ? root.querySelectorAll("*") : [];
    elements.forEach((el) => {
      visit(el);
      if (el.shadowRoot) {
        ShadowDomWalker.walk(el.shadowRoot, visit);
      }
    });
  }

  /**
   * @param {ParentNode} root
   * @returns {ShadowRoot[]}
   */
  static collectShadowRoots(root) {
    const roots = [];
    ShadowDomWalker.walk(root, (el) => {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    });
    return roots;
  }
}

/**
 * PageContext
 * ------------------------------------------------------------------
 * وقتی Content Script داخل یک iframe اجرا می‌شود (مثل پنل Tasks در Google Calendar)،
 * window.location.hostname مربوط به خود iframe است (مثلاً tasks.google.com) و تنظیمات
 * «این سایت» که بر اساس hostname صفحه‌ی اصلی ذخیره شده‌اند به آن نمی‌رسند.
 * این کلاس در iframe، hostname صفحه‌ی اصلی (آخرین عضو location.ancestorOrigins) را برمی‌گرداند.
 */
class PageContext {
  static get isTopFrame() {
    return window === window.top;
  }

  static get hostname() {
    if (PageContext.isTopFrame) return window.location.hostname;

    const ancestors = window.location.ancestorOrigins;
    if (ancestors && ancestors.length > 0) {
      try {
        return new URL(ancestors[ancestors.length - 1]).hostname;
      } catch {
        // رشته‌ی origin نامعتبر (مثل "null")؛ به hostname خود فریم برمی‌گردیم
      }
    }
    return window.location.hostname;
  }
}

/**
 * ShadowRootWatcher
 * ------------------------------------------------------------------
 * مسئولیت واحد: خبردادن به callback وقتی عناصر تازه به سند یا به هر Shadow Root باز
 * اضافه می‌شوند (احتمال وجود Shadow Root جدید). برای سایت‌های پرتغییر، callback حداکثر
 * یک بار در هر بازه‌ی throttle اجرا می‌شود (نه debounce، تا با تغییرات پیوسته گرسنه نماند).
 */
class ShadowRootWatcher {
  #callback;
  #throttleMs;
  #observers = [];
  #observedRoots = new WeakSet();
  #timer = null;

  /**
   * @param {() => void} callback
   * @param {number} [throttleMs]
   */
  constructor(callback, throttleMs = 300) {
    this.#callback = callback;
    this.#throttleMs = throttleMs;
  }

  start() {
    this.stop();
    this.#observeAll();
  }

  stop() {
    this.#observers.forEach((observer) => observer.disconnect());
    this.#observers = [];
    this.#observedRoots = new WeakSet();
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }

  #observeAll() {
    const documentElement = document.documentElement;
    if (!documentElement) return;

    const attach = (root) => {
      if (this.#observedRoots.has(root)) return;
      this.#observedRoots.add(root);

      const observer = new MutationObserver((records) => {
        if (records.some((record) => record.addedNodes.length > 0)) {
          this.#schedule();
        }
      });
      observer.observe(root, { childList: true, subtree: true });
      this.#observers.push(observer);
    };

    attach(documentElement);
    ShadowDomWalker.collectShadowRoots(documentElement).forEach(attach);
  }

  #schedule() {
    if (this.#timer) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#callback();
      this.#observeAll();
    }, this.#throttleMs);
  }
}

/**
 * IconFontDetector
 * ------------------------------------------------------------------
 * تشخیص المان‌های آیکونی (بر اساس font-family محاسبه‌شده) در سراسر
 * Light DOM و Shadow DOM، و قفل‌کردن فونت اصلی آن‌ها با inline !important
 * تا با تغییر فونت سراسری صفحه دست‌نخورده باقی بمانند.
 */
class IconFontDetector {
  static #MARK_ATTRIBUTE = "data-fc-icon";

  static #ICON_FONT_KEYWORDS = [
    "material icons",
    "material symbols",
    "google symbols",
    "google material icons",
    "font awesome",
    "fontawesome",
    "glyphicons",
    "ionicons",
    "octicons",
    "feather",
    "bootstrap-icons",
    "iconfont",
    "dx-icons",
    "remixicon",
  ];

  #observers = [];
  #debounceTimer = null;

  /**
   * پیمایش کامل (Light DOM + Shadow DOM) و قفل‌کردن فونت اصلی آیکون‌ها.
   * باید پیش از تزریق قانون سراسری فونت اجرا شود.
   * @param {ParentNode} root
   */
  scan(root = document.body) {
    if (!root) return;
    ShadowDomWalker.walk(root, (el) => this.#lockIfIconFont(el));
  }

  /**
   * فعال‌سازی MutationObserver روی سند اصلی و تمام Shadow Root های موجود،
   * به‌همراه debounce برای جلوگیری از افت Performance روی سایت‌های پرتغییر.
   */
  observe(root = document.documentElement) {
    this.disconnect();

    const attach = (targetRoot) => {
      const observer = new MutationObserver(() => this.#scheduleRescan(root));
      observer.observe(targetRoot, { childList: true, subtree: true });
      this.#observers.push(observer);
    };

    attach(root);
    ShadowDomWalker.collectShadowRoots(root).forEach(attach);
  }

  disconnect() {
    this.#observers.forEach((observer) => observer.disconnect());
    this.#observers = [];
    if (this.#debounceTimer) {
      clearTimeout(this.#debounceTimer);
      this.#debounceTimer = null;
    }
  }

  #scheduleRescan(root) {
    if (this.#debounceTimer) clearTimeout(this.#debounceTimer);
    this.#debounceTimer = setTimeout(() => {
      this.scan(root);
      this.observe(root);
    }, 200);
  }

  #lockIfIconFont(element) {
    if (!(element instanceof Element)) return;
    if (element.hasAttribute(IconFontDetector.#MARK_ATTRIBUTE)) return;

    const computedStyle =
      element.ownerDocument?.defaultView?.getComputedStyle(element);
    const computedFamily = computedStyle?.fontFamily?.toLowerCase() || "";
    const isIconFont = IconFontDetector.#ICON_FONT_KEYWORDS.some((keyword) =>
      computedFamily.includes(keyword),
    );

    if (isIconFont) {
      element.style.setProperty(
        "font-family",
        computedStyle.fontFamily,
        "important",
      );
      element.setAttribute(IconFontDetector.#MARK_ATTRIBUTE, "true");
    }
  }
}

/**
 * FontApplier
 * ------------------------------------------------------------------
 * اعمال فونت روی کل صفحه. سه لایه، چون هر کدام یک خلأ را می‌پوشاند:
 *   1) <style> در سند اصلی (مثل قبل).
 *   2) Constructable Stylesheet روی سند: اگر CSP سایت <style> درون‌خطی را بلوکه کند هم کار می‌کند.
 *   3) همان Stylesheet روی تمام Shadow Rootهای باز: قانون‌های سند به داخل Shadow DOM نمی‌رسند
 *      (فقط ویژگی‌های ارث‌بری‌شده می‌رسند و کامپوننتی که font-family خودش را دارد نادیده گرفته می‌شود).
 *      Shadow Rootهای بسته (mode: "closed") برای Content Script قابل‌دسترسی نیستند.
 */
class FontApplier {
  static #STYLE_ID = "__font-changer-style__";

  // کلاس‌های رایج کتابخانه‌های آیکون: این عناصر از قانون فونت مستثنا می‌شوند، چون با
  // افزایش ویژگی (specificity) قانون پایین، آیکون‌های لیگاتوری (مثل "delete") به متن تبدیل می‌شدند.
  static #ICON_CLASS_FRAGMENTS = [
    "material-icons",
    "material-symbols",
    "google-symbols",
    "google-material-icons",
    "glyphicon",
    "ionicon",
    "octicon",
    "bootstrap-icons",
    "remixicon",
    "iconfont",
    "fa-",
  ];
  static #ICON_CLASS_NAMES = ["fa", "fas", "far", "fab", "fal", "fad"];

  /**
   * سلکتور «همه‌ی عناصر» با ویژگی بالا (دو ID فرضی → (2,0,0) + استثناها).
   * قبلاً "html, body, *" ویژگی صفر داشت؛ در رقابت دو قانون !important، ویژگی تعیین‌کننده است،
   * پس هر قاعده‌ی کلاس‌محور !important سایت (مثل font-family در کلاس‌های Google) قانون ما را رد می‌کرد.
   * قانون inline و !important (مثل قفل آیکون‌ها در IconFontDetector) همچنان از این قانون قوی‌تر است.
   */
  static #SELECTOR = (() => {
    const specificityBoost = ":not(#__fc-boost):not(#__fc-boost)";
    const fragments = FontApplier.#ICON_CLASS_FRAGMENTS.map(
      (fragment) => `:not([class*="${fragment}"])`,
    ).join("");
    const names = FontApplier.#ICON_CLASS_NAMES.map(
      (name) => `:not(.${name})`,
    ).join("");
    return `${specificityBoost}${fragments}${names}`;
  })();

  static #SUPPORTS_ADOPTED_SHEETS =
    typeof CSSStyleSheet !== "undefined" &&
    "replaceSync" in CSSStyleSheet.prototype &&
    "adoptedStyleSheets" in Document.prototype;

  #sheet = null;
  #watcher = new ShadowRootWatcher(() => this.#adoptIntoAllRoots());

  apply(fontFamily) {
    // حذف کاراکترهایی که می‌توانند رشته‌ی CSS را بشکنند (تزریق CSS از نام فونت)
    const safeFamily = String(fontFamily).replace(/["\\\r\n]/g, "");
    const css = `
      ${FontApplier.#SELECTOR} {
        font-family: "${safeFamily}", "Vazirmatn", "Tahoma", sans-serif !important;
      }
    `;

    this.#applyStyleTag(css);

    if (FontApplier.#SUPPORTS_ADOPTED_SHEETS) {
      if (!this.#sheet) this.#sheet = new CSSStyleSheet();
      this.#sheet.replaceSync(css);
      this.#adoptIntoAllRoots();
      this.#watcher.start();
    }
  }

  remove() {
    this.#watcher.stop();

    const styleTag = document.getElementById(FontApplier.#STYLE_ID);
    if (styleTag) styleTag.remove();

    if (this.#sheet) {
      this.#forEachRoot((root) => {
        try {
          root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
            (sheet) => sheet !== this.#sheet,
          );
        } catch {
          // root ممکن است در این فاصله از DOM جدا شده باشد
        }
      });
      this.#sheet = null;
    }
  }

  #applyStyleTag(css) {
    let styleTag = document.getElementById(FontApplier.#STYLE_ID);
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = FontApplier.#STYLE_ID;
      (document.head || document.documentElement).appendChild(styleTag);
    }
    styleTag.textContent = css;
  }

  #forEachRoot(action) {
    action(document);
    if (document.documentElement) {
      ShadowDomWalker.collectShadowRoots(document.documentElement).forEach(
        action,
      );
    }
  }

  #adoptIntoAllRoots() {
    if (!this.#sheet) return;

    this.#forEachRoot((root) => {
      try {
        const sheets = root.adoptedStyleSheets;
        if (!sheets.includes(this.#sheet)) {
          root.adoptedStyleSheets = [...sheets, this.#sheet];
        }
      } catch {
        // برخی روت‌ها ممکن است اجازه‌ی adopt ندهند؛ بقیه ادامه پیدا می‌کنند
      }
    });
  }
}

/**
 * DirectionApplier
 * ------------------------------------------------------------------
 * قابلیت مستقل "اجبار جهت راست‌به‌چپ (RTL)".
 */
class DirectionApplier {
  static #STYLE_ID = "__font-changer-rtl-style__";
  static #ORIGINAL_DIR_ATTR = "data-fc-original-dir";
  static #NONE_MARKER = "__none__";

  apply() {
    const html = document.documentElement;

    if (!html.hasAttribute(DirectionApplier.#ORIGINAL_DIR_ATTR)) {
      const originalDir =
        html.getAttribute("dir") || DirectionApplier.#NONE_MARKER;
      html.setAttribute(DirectionApplier.#ORIGINAL_DIR_ATTR, originalDir);
    }

    html.setAttribute("dir", "rtl");

    let styleTag = document.getElementById(DirectionApplier.#STYLE_ID);
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = DirectionApplier.#STYLE_ID;
      (document.head || document.documentElement).appendChild(styleTag);
    }
    styleTag.textContent = `
      html, body {
        direction: rtl !important;
      }
    `;
  }

  remove() {
    const html = document.documentElement;

    if (html.hasAttribute(DirectionApplier.#ORIGINAL_DIR_ATTR)) {
      const originalDir = html.getAttribute(
        DirectionApplier.#ORIGINAL_DIR_ATTR,
      );
      if (originalDir === DirectionApplier.#NONE_MARKER) {
        html.removeAttribute("dir");
      } else {
        html.setAttribute("dir", originalDir);
      }
      html.removeAttribute(DirectionApplier.#ORIGINAL_DIR_ATTR);
    }

    const styleTag = document.getElementById(DirectionApplier.#STYLE_ID);
    if (styleTag) styleTag.remove();
  }
}

/**
 * DateConverterApplier
 * ------------------------------------------------------------------
 * تبدیل خودکار تاریخ‌های میلادی به شمسی در گره‌های متنی DOM (به‌همراه Shadow DOM)
 * و بازگرداندن متن اصلی در صورت غیرفعال‌سازی.
 *
 * فونت تاریخ‌های تبدیل‌شده: Tahoma (بدون بارگذاری فونت؛ در صورت نبود، فونت
 * پیش‌فرض خانواده‌ی sans-serif). چون Text Node استایل ندارد، فونت به‌صورت
 * inline !important روی المان والد اعمال می‌شود و با remove() به مقدار قبلی برمی‌گردد.
 */
class DateConverterApplier {
  static #SKIP_SELECTOR =
    "script, style, noscript, textarea, input, select, code, pre, svg, [contenteditable='true']";

  static #FONT_STACK = "Vazirmatn, Tahoma, sans-serif";

  #originals = new Map();
  #styledElements = new Map();
  #observers = [];
  #debounceTimer = null;
  #lastOptions = { format: "YYYY/MM/DD", digits: "fa" };
  #isApplying = false;

  /**
   * @param {{format?: string, digits?: string}} [options]
   */
  apply(options = {}) {
    this.#pruneDisconnected();

    this.#lastOptions = {
      format: options.format || "YYYY/MM/DD",
      digits: options.digits || "fa",
    };

    if (!document.body) return;

    this.#scanRoot(document.body);
    ShadowDomWalker.collectShadowRoots(document.body).forEach((shadowRoot) => {
      this.#scanRoot(shadowRoot);
    });

    this.#observe();
  }

  remove() {
    this.#disconnect();
    this.#isApplying = true;
    try {
      this.#originals.forEach((originalText, textNode) => {
        if (textNode.isConnected) {
          textNode.nodeValue = originalText;
        }
      });
      this.#originals.clear();

      this.#styledElements.forEach((saved, element) => {
        this.#restoreFont(element, saved);
      });
      this.#styledElements.clear();
    } finally {
      this.#isApplying = false;
    }
  }

  #scanRoot(root) {
    if (!root) return;
    this.#isApplying = true;
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        this.#processTextNode(node);
      }
    } finally {
      this.#isApplying = false;
    }
  }

  #processTextNode(textNode) {
    // متنِ مستقیم داخل Shadow Root (مثل <relative-time>) parentElement ندارد؛ از host استفاده می‌کنیم.
    const parent =
      textNode.parentElement ?? textNode.getRootNode()?.host ?? null;
    if (!parent || parent.closest(DateConverterApplier.#SKIP_SELECTOR)) {
      return;
    }

    const sourceText = this.#originals.has(textNode)
      ? this.#originals.get(textNode)
      : textNode.nodeValue;

    if (!JalaliDateConverter.mightContainDate(sourceText)) {
      return;
    }

    const converted = JalaliDateConverter.convertText(
      sourceText,
      this.#lastOptions,
    );

    if (converted !== sourceText) {
      if (!this.#originals.has(textNode)) {
        this.#originals.set(textNode, sourceText);
      }
      if (textNode.nodeValue !== converted) {
        textNode.nodeValue = converted;
      }
      this.#applyFont(parent);
    } else if (this.#originals.has(textNode)) {
      if (textNode.nodeValue !== sourceText) {
        textNode.nodeValue = sourceText;
      }
      this.#originals.delete(textNode);
    }
  }

  #applyFont(element) {
    if (!element.style) return;

    if (!this.#styledElements.has(element)) {
      this.#styledElements.set(element, {
        value: element.style.getPropertyValue("font-family"),
        priority: element.style.getPropertyPriority("font-family"),
      });
    }
    element.style.setProperty(
      "font-family",
      DateConverterApplier.#FONT_STACK,
      "important",
    );
  }

  #restoreFont(element, { value, priority }) {
    if (!element.style) return;

    if (value) {
      element.style.setProperty("font-family", value, priority);
    } else {
      element.style.removeProperty("font-family");
    }
  }

  /**
   * حذف ارجاع به نودهایی که از DOM خارج شده‌اند (جلوگیری از نشت حافظه در سایت‌های SPA).
   */
  #pruneDisconnected() {
    this.#originals.forEach((_, node) => {
      if (!node.isConnected) this.#originals.delete(node);
    });
    this.#styledElements.forEach((_, element) => {
      if (!element.isConnected) this.#styledElements.delete(element);
    });
  }

  #observe() {
    this.#disconnect();
    const target = document.documentElement || document.body;
    if (!target) return;

    const attach = (root) => {
      const observer = new MutationObserver(() => {
        if (this.#isApplying) return;
        this.#scheduleRescan();
      });
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      this.#observers.push(observer);
    };

    attach(target);
    ShadowDomWalker.collectShadowRoots(target).forEach(attach);
  }

  #disconnect() {
    this.#observers.forEach((observer) => observer.disconnect());
    this.#observers = [];
    if (this.#debounceTimer) {
      clearTimeout(this.#debounceTimer);
      this.#debounceTimer = null;
    }
  }

  #scheduleRescan() {
    if (this.#debounceTimer) clearTimeout(this.#debounceTimer);
    this.#debounceTimer = setTimeout(() => {
      this.apply(this.#lastOptions);
    }, 250);
  }
}

class FontChangerController {
  #settingsRepository;
  #fontLoader;
  #fontApplier;
  #iconDetector;

  constructor(settingsRepository, fontLoader, fontApplier, iconDetector) {
    this.#settingsRepository = settingsRepository;
    this.#fontLoader = fontLoader;
    this.#fontApplier = fontApplier;
    this.#iconDetector = iconDetector;
  }

  /**
   * @param {boolean} isExcluded آیا آدرس جاری در excludedPaths است (بالاترین اولویت)
   */
  async run(isExcluded) {
    const settings = await this.#settingsRepository.getSettings();
    const hostname = PageContext.hostname;

    const perSiteOverride = settings.perSiteOverrides[hostname];
    const strategy = ScopeStrategyFactory.create(settings.scope, "customSites");

    let shouldApply;
    if (isExcluded) {
      shouldApply = false;
    } else if (typeof perSiteOverride === "boolean") {
      shouldApply = perSiteOverride;
    } else {
      shouldApply =
        settings.isGloballyEnabled &&
        strategy.isApplicable(hostname, document, settings);
    }

    if (FONT_CHANGER_DEBUG) {
      console.debug("[font-changer]", {
        frame: PageContext.isTopFrame ? "top" : "iframe",
        ownHostname: window.location.hostname,
        effectiveHostname: hostname,
        path: window.location.pathname,
        isExcluded,
        perSiteOverride,
        isGloballyEnabled: settings.isGloballyEnabled,
        scope: settings.scope,
        scopeApplicable: strategy.isApplicable(hostname, document, settings),
        shouldApply,
      });
    }

    if (shouldApply) {
      // اسکن آیکون‌ها (Light + Shadow DOM) باید پیش از اعمال فونت انجام
      // شود تا Computed Style اصلی (قبل از override) خوانده شود.
      this.#iconDetector.scan(document.body);
      this.#iconDetector.observe(document.documentElement);
      this.#fontLoader.load(settings.selectedFont, settings.fontWeight);
      this.#fontApplier.apply(settings.selectedFont);
    } else {
      this.#iconDetector.disconnect();
      this.#fontLoader.remove();
      this.#fontApplier.remove();
    }
  }
}

class DirectionController {
  #settingsRepository;
  #directionApplier;

  constructor(settingsRepository, directionApplier) {
    this.#settingsRepository = settingsRepository;
    this.#directionApplier = directionApplier;
  }

  /**
   * @param {boolean} isExcluded آیا آدرس جاری در excludedPaths است (بالاترین اولویت)
   */
  async run(isExcluded) {
    const settings = await this.#settingsRepository.getSettings();
    const hostname = PageContext.hostname;

    const perSiteOverride = settings.rtlPerSiteOverrides[hostname];
    const strategy = ScopeStrategyFactory.create(
      settings.rtlScope,
      "rtlCustomSites",
    );

    let shouldApply;
    if (isExcluded) {
      shouldApply = false;
    } else if (typeof perSiteOverride === "boolean") {
      shouldApply = perSiteOverride;
    } else {
      shouldApply = strategy.isApplicable(hostname, document, settings);
    }

    if (shouldApply) {
      this.#directionApplier.apply();
    } else {
      this.#directionApplier.remove();
    }
  }
}

class DateConverterController {
  #settingsRepository;
  #dateApplier;

  constructor(settingsRepository, dateApplier) {
    this.#settingsRepository = settingsRepository;
    this.#dateApplier = dateApplier;
  }

  /**
   * @param {boolean} isExcluded آیا آدرس جاری در excludedPaths است (بالاترین اولویت)
   */
  async run(isExcluded) {
    const settings = await this.#settingsRepository.getSettings();
    const hostname = PageContext.hostname;

    const perSiteOverride = settings.datePerSiteOverrides[hostname];
    const strategy = ScopeStrategyFactory.create(
      settings.dateScope,
      "dateCustomSites",
    );

    let shouldApply;
    if (isExcluded) {
      shouldApply = false;
    } else if (typeof perSiteOverride === "boolean") {
      shouldApply = perSiteOverride;
    } else {
      shouldApply = strategy.isApplicable(hostname, document, settings);
    }

    if (shouldApply) {
      this.#dateApplier.apply({
        format: settings.dateFormat,
        digits: settings.dateDigits,
      });
    } else {
      this.#dateApplier.remove();
    }
  }
}

(function bootstrap() {
  const settingsRepository = new SettingsRepository();

  const fontController = new FontChangerController(
    settingsRepository,
    new GoogleFontLoader(),
    new FontApplier(),
    new IconFontDetector(),
  );

  const directionController = new DirectionController(
    settingsRepository,
    new DirectionApplier(),
  );

  const dateController = new DateConverterController(
    settingsRepository,
    new DateConverterApplier(),
  );

  /**
   * محاسبه‌ی وضعیت مستثنا بودن آدرس جاری صفحه بر اساس excludedPaths.
   * این تابع در ابتدای هر runAll (و روی هر تغییر مسیر SPA) دوباره اجرا می‌شود
   * چون hostname ثابت است ولی pathname می‌تواند در اپ‌های تک‌صفحه‌ای تغییر کند.
   */
  const computeIsExcluded = async () => {
    const settings = await settingsRepository.getSettings();
    const hostname = PageContext.hostname;
    const pathname = window.location.pathname;
    return UrlPatternMatcher.isExcluded(
      hostname,
      pathname,
      settings.excludedPaths,
    );
  };

  const runAll = async () => {
    const isExcluded = await computeIsExcluded();
    await fontController.run(isExcluded);
    await directionController.run(isExcluded);
    await dateController.run(isExcluded);
  };

  const start = () => {
    runAll();

    settingsRepository.onChange(() => {
      runAll();
    });

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "TOGGLE_CURRENT_SITE") {
        // popup پیام را به تمام فریم‌ها می‌فرستد؛ فقط فریم اصلی پاسخ می‌دهد و
        // تغییر تنظیمات از طریق onChange به بقیه‌ی فریم‌ها می‌رسد.
        if (!PageContext.isTopFrame) return false;

        const { feature, isEnabled } = message.payload;
        const hostname = PageContext.hostname;

        let overrideUpdate;
        if (feature === "rtl") {
          overrideUpdate = settingsRepository.setRtlPerSiteOverride(
            hostname,
            isEnabled,
          );
        } else if (feature === "date") {
          overrideUpdate = settingsRepository.setDatePerSiteOverride(
            hostname,
            isEnabled,
          );
        } else {
          overrideUpdate = settingsRepository.setPerSiteOverride(
            hostname,
            isEnabled,
          );
        }

        overrideUpdate.then(runAll).then(() => sendResponse({ ok: true }));
        return true; // async response
      }

      if (message?.type === "SETTINGS_UPDATED") {
        runAll();
      }
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  // اپ‌های تک‌صفحه‌ای (SPA) مثل Google Maps بدون رفرش کامل صفحه، pathname را
  // تغییر می‌دهند. با پایش دوره‌ای pathname، exclude/scope دوباره ارزیابی می‌شود.
  var lastPathname = window.location.pathname;
  setInterval(function () {
    if (window.location.pathname !== lastPathname) {
      lastPathname = window.location.pathname;
      runAll();
    }
  }, 500);
})();