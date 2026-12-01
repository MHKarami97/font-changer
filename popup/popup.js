/**
 * popup.js
 * ------------------------------------------------------------------
 * MVC: PopupView (DOM) + PopupController (منطق) + SiteListEditor (Composition).
 * DRY - Don't Repeat Yourself: یک کلاس SiteListEditor برای هر سه لیست
 * (customSites / rtlCustomSites / excludedPaths) استفاده می‌شود.
 * ThemeManager (lib/theme-manager.js) مسئول قالب تاریک/روشن خود پاپ‌آپ است
 * و کاملاً مستقل از تنظیمات فونت/RTL عمل می‌کند.
 */

class PopupView {
  constructor() {
    this.globalToggle = document.getElementById("globalToggle");
    this.fontSelect = document.getElementById("fontSelect");
    this.weightSelect = document.getElementById("weightSelect");
    this.customSitesSection = document.getElementById("customSitesSection");
    this.currentSiteLabel = document.getElementById("currentSiteLabel");
    this.currentSiteToggle = document.getElementById("currentSiteToggle");
    this.scopeRadios = Array.from(
      document.querySelectorAll('input[name="scope"]'),
    );

    this.rtlCustomSitesSection = document.getElementById(
      "rtlCustomSitesSection",
    );
    this.rtlCurrentSiteLabel = document.getElementById("rtlCurrentSiteLabel");
    this.rtlCurrentSiteToggle = document.getElementById("rtlCurrentSiteToggle");
    this.rtlScopeRadios = Array.from(
      document.querySelectorAll('input[name="rtlScope"]'),
    );

    this.dateCustomSitesSection = document.getElementById(
      "dateCustomSitesSection",
    );
    this.dateCurrentSiteLabel = document.getElementById("dateCurrentSiteLabel");
    this.dateCurrentSiteToggle = document.getElementById(
      "dateCurrentSiteToggle",
    );
    this.dateScopeRadios = Array.from(
      document.querySelectorAll('input[name="dateScope"]'),
    );
    this.dateFormatSelect = document.getElementById("dateFormatSelect");
    this.dateDigitsRadios = Array.from(
      document.querySelectorAll('input[name="dateDigits"]'),
    );

    this.tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
    this.tabPanels = Array.from(document.querySelectorAll(".tab-panel"));

    this.themeRadios = Array.from(
      document.querySelectorAll('input[name="theme"]'),
    );
  }

  switchTab(tabName) {
    this.tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    this.tabPanels.forEach((panel) => {
      const isActive = panel.id === `tab-${tabName}`;
      panel.classList.toggle("active", isActive);
      panel.hidden = !isActive;
    });
  }

  populateFontOptions(fonts, selectedFont) {
    this.fontSelect.innerHTML = fonts
      .map(
        (font) =>
          `<option value="${font}" ${selectedFont === font ? "selected" : ""}>${font}</option>`,
      )
      .join("");
  }

  setGlobalToggle(isEnabled) {
    this.globalToggle.checked = Boolean(isEnabled);
  }

  setWeight(weight) {
    this.weightSelect.value = weight;
  }

  setScope(scope) {
    this.scopeRadios.forEach((radio) => {
      radio.checked = radio.value === scope;
    });
    this.customSitesSection.style.display =
      scope === "custom" ? "flex" : "none";
  }

  setRtlScope(scope) {
    this.rtlScopeRadios.forEach((radio) => {
      radio.checked = radio.value === scope;
    });
    this.rtlCustomSitesSection.style.display =
      scope === "custom" ? "flex" : "none";
  }

  setDateScope(scope) {
    this.dateScopeRadios.forEach((radio) => {
      radio.checked = radio.value === scope;
    });
    this.dateCustomSitesSection.style.display =
      scope === "custom" ? "flex" : "none";
  }

  setDateFormat(format) {
    this.dateFormatSelect.value = format || "YYYY/MM/DD";
  }

  setDateDigits(digits) {
    this.dateDigitsRadios.forEach((radio) => {
      radio.checked = radio.value === (digits || "fa");
    });
  }

  /**
   * @param {string} theme "dark" | "light"
   */
  setTheme(theme) {
    this.themeRadios.forEach((radio) => {
      radio.checked = radio.value === theme;
    });
  }

  setCurrentSiteLabel(hostname) {
    var label = hostname || "این صفحه پشتیبانی نمی‌شود";
    this.currentSiteLabel.textContent = label;
    this.rtlCurrentSiteLabel.textContent = label;
    this.dateCurrentSiteLabel.textContent = label;
  }

  setCurrentSiteToggle(isEnabled) {
    this.currentSiteToggle.checked = Boolean(isEnabled);
  }

  setRtlCurrentSiteToggle(isEnabled) {
    this.rtlCurrentSiteToggle.checked = Boolean(isEnabled);
  }

  setDateCurrentSiteToggle(isEnabled) {
    this.dateCurrentSiteToggle.checked = Boolean(isEnabled);
  }

  /**
   * @param {boolean} isExcluded
   */
  setExcludedBanner(isExcluded) {
    this.currentSiteToggle.disabled = isExcluded;
    this.rtlCurrentSiteToggle.disabled = isExcluded;
    this.dateCurrentSiteToggle.disabled = isExcluded;
  }
}

/**
 * SiteListEditor
 * ------------------------------------------------------------------
 * یک لیست عمومی (اضافه/حذف آیتم) که با storage همگام می‌شود.
 * settingsKey تعیین می‌کند کدام آرایه در تنظیمات ویرایش شود
 * (customSites / rtlCustomSites / excludedPaths).
 *
 * @param {SettingsRepository} repository
 * @param {string} settingsKey
 * @param {{inputEl: HTMLInputElement, addBtnEl: HTMLButtonElement, listEl: HTMLUListElement}} elements
 * @param {Function} [onChange]
 */
class SiteListEditor {
  constructor(repository, settingsKey, elements, onChange) {
    this.repository = repository;
    this.settingsKey = settingsKey;
    this.inputEl = elements.inputEl;
    this.addBtnEl = elements.addBtnEl;
    this.listEl = elements.listEl;
    this.onChange = onChange;
  }

  async render() {
    var settings = await this.repository.getSettings();
    var sites = settings[this.settingsKey] || [];

    this.listEl.innerHTML = "";
    sites.forEach((site) => {
      var li = document.createElement("li");
      li.innerHTML = `<span>${site}</span>`;

      var removeBtn = document.createElement("button");
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", () => this.remove(site));

      li.appendChild(removeBtn);
      this.listEl.appendChild(li);
    });
  }

  bindEvents() {
    this.addBtnEl.addEventListener("click", () => this.add());
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        this.add();
      }
    });
  }

  async add() {
    var value = this.inputEl.value.trim().toLowerCase();
    if (!value) {
      return;
    }

    var settings = await this.repository.getSettings();
    var list = settings[this.settingsKey] || [];
    if (list.includes(value)) {
      return;
    }

    await this.repository.updateSettings({
      [this.settingsKey]: [...list, value],
    });

    this.inputEl.value = "";
    await this.render();
    this.onChange?.();
  }

  async remove(site) {
    var settings = await this.repository.getSettings();
    var list = settings[this.settingsKey] || [];

    await this.repository.updateSettings({
      [this.settingsKey]: list.filter((s) => s !== site),
    });

    await this.render();
    this.onChange?.();
  }
}

class PopupController {
  constructor(repository, view) {
    this.repository = repository;
    this.view = view;
    this.themeManager = new ThemeManager(repository);
    this.activeTab = null;
    this.fontSiteEditor = null;
    this.rtlSiteEditor = null;
    this.dateSiteEditor = null;
    this.excludedPathsEditor = null;
  }

  async init() {
    // تم باید همین ابتدا اعمال شود تا با data-theme="dark" پیش‌فرض HTML هم‌خوان بماند.
    var theme = await this.themeManager.applyStoredTheme();
    this.view.setTheme(theme);

    this.activeTab = await this.getActiveTab();
    var settings = await this.repository.getSettings();

    this.view.populateFontOptions(FontsCatalog, settings.selectedFont);
    this.view.setGlobalToggle(settings.isGloballyEnabled);
    this.view.setWeight(settings.fontWeight);
    this.view.setScope(settings.scope);
    this.view.setRtlScope(settings.rtlScope);
    this.view.setDateScope(settings.dateScope);
    this.view.setDateFormat(settings.dateFormat);
    this.view.setDateDigits(settings.dateDigits);

    this.fontSiteEditor = new SiteListEditor(
      this.repository,
      "customSites",
      {
        inputEl: document.getElementById("customSiteInput"),
        addBtnEl: document.getElementById("addSiteBtn"),
        listEl: document.getElementById("customSitesList"),
      },
      this.broadcastUpdate,
    );

    this.rtlSiteEditor = new SiteListEditor(
      this.repository,
      "rtlCustomSites",
      {
        inputEl: document.getElementById("rtlCustomSiteInput"),
        addBtnEl: document.getElementById("rtlAddSiteBtn"),
        listEl: document.getElementById("rtlCustomSitesList"),
      },
      this.broadcastUpdate,
    );

    this.dateSiteEditor = new SiteListEditor(
      this.repository,
      "dateCustomSites",
      {
        inputEl: document.getElementById("dateCustomSiteInput"),
        addBtnEl: document.getElementById("dateAddSiteBtn"),
        listEl: document.getElementById("dateCustomSitesList"),
      },
      this.broadcastUpdate,
    );

    this.excludedPathsEditor = new SiteListEditor(
      this.repository,
      "excludedPaths",
      {
        inputEl: document.getElementById("excludedPathInput"),
        addBtnEl: document.getElementById("excludedPathAddBtn"),
        listEl: document.getElementById("excludedPathsList"),
      },
      this.broadcastUpdate,
    );

    await this.fontSiteEditor.render();
    await this.rtlSiteEditor.render();
    await this.dateSiteEditor.render();
    await this.excludedPathsEditor.render();
    this.fontSiteEditor.bindEvents();
    this.rtlSiteEditor.bindEvents();
    this.dateSiteEditor.bindEvents();
    this.excludedPathsEditor.bindEvents();

    if (this.activeTab?.url) {
      var hostname = this.safeHostname(this.activeTab.url);
      var pathname = this.safePathname(this.activeTab.url);
      this.view.setCurrentSiteLabel(hostname);
      this.view.setCurrentSiteToggle(settings.perSiteOverrides[hostname]);
      this.view.setRtlCurrentSiteToggle(settings.rtlPerSiteOverrides[hostname]);
      this.view.setDateCurrentSiteToggle(
        settings.datePerSiteOverrides[hostname],
      );

      var isExcluded =
        hostname &&
        typeof UrlPatternMatcher !== "undefined" &&
        UrlPatternMatcher.isExcluded(
          hostname,
          pathname || "",
          settings.excludedPaths,
        );
      this.view.setExcludedBanner(Boolean(isExcluded));
    }

    this.bindEvents();
  }

  safeHostname(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return null;
    }
  }

  safePathname(url) {
    try {
      return new URL(url).pathname;
    } catch {
      return null;
    }
  }

  async getActiveTab() {
    var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async notifyContentScript(tabId, message) {
    try {
      await chrome.tabs.sendMessage(tabId, message);
    } catch {
      // content script در این تب موجود نیست (مثلا chrome://) - قابل چشم‌پوشی
    }
  }

  bindEvents() {
    this.view.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.view.switchTab(btn.dataset.tab);
      });
    });

    this.view.globalToggle.addEventListener("change", async (e) => {
      await this.repository.updateSettings({
        isGloballyEnabled: e.target.checked,
      });
      this.broadcastUpdate();
    });

    this.view.fontSelect.addEventListener("change", async (e) => {
      await this.repository.updateSettings({ selectedFont: e.target.value });
      this.broadcastUpdate();
    });

    this.view.weightSelect.addEventListener("change", async (e) => {
      await this.repository.updateSettings({ fontWeight: e.target.value });
      this.broadcastUpdate();
    });

    this.view.scopeRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.repository.updateSettings({ scope: e.target.value });
        this.view.setScope(e.target.value);
        this.broadcastUpdate();
      });
    });

    this.view.rtlScopeRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.repository.updateSettings({ rtlScope: e.target.value });
        this.view.setRtlScope(e.target.value);
        this.broadcastUpdate();
      });
    });

    this.view.dateScopeRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.repository.updateSettings({ dateScope: e.target.value });
        this.view.setDateScope(e.target.value);
        this.broadcastUpdate();
      });
    });

    this.view.dateFormatSelect.addEventListener("change", async (e) => {
      await this.repository.updateSettings({ dateFormat: e.target.value });
      this.broadcastUpdate();
    });

    this.view.dateDigitsRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.repository.updateSettings({ dateDigits: e.target.value });
        this.broadcastUpdate();
      });
    });

    // قالب تاریک/روشن فقط ظاهر خود افزونه است - نیازی به broadcast به content script ندارد.
    this.view.themeRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.themeManager.setTheme(e.target.value);
      });
    });

    this.view.currentSiteToggle.addEventListener("change", async (e) => {
      const hostname = this.safeHostname(this.activeTab?.url);
      if (hostname) {
        await this.repository.setPerSiteOverride(hostname, e.target.checked);
      }
      if (!this.activeTab?.id) return;
      await this.notifyContentScript(this.activeTab.id, {
        type: "SETTINGS_UPDATED",
      });
    });

    this.view.rtlCurrentSiteToggle.addEventListener("change", async (e) => {
      const hostname = this.safeHostname(this.activeTab?.url);
      if (hostname) {
        await this.repository.setRtlPerSiteOverride(hostname, e.target.checked);
      }
      if (!this.activeTab?.id) return;
      await this.notifyContentScript(this.activeTab.id, {
        type: "SETTINGS_UPDATED",
      });
    });

    this.view.dateCurrentSiteToggle.addEventListener("change", async (e) => {
      const hostname = this.safeHostname(this.activeTab?.url);
      if (hostname) {
        await this.repository.setDatePerSiteOverride(
          hostname,
          e.target.checked,
        );
      }
      if (!this.activeTab?.id) return;
      await this.notifyContentScript(this.activeTab.id, {
        type: "SETTINGS_UPDATED",
      });
    });
  }

  broadcastUpdate = async () => {
    var tabs = await chrome.tabs.query({});
    tabs.forEach((tab) => {
      if (tab.id) {
        this.notifyContentScript(tab.id, { type: "SETTINGS_UPDATED" });
      }
    });
  };
}

document.addEventListener("DOMContentLoaded", () => {
  var controller = new PopupController(
    new SettingsRepository(),
    new PopupView(),
  );
  controller.init();
});
