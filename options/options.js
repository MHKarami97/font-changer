/**
 * options.js
 * ------------------------------------------------------------------
 * MVC-style controller for the Options page.
 * - SiteListTableEditor: یک ادیتور عمومی جدول‌محور که با هر settingsKey
 *   (customSites / rtlCustomSites / dateCustomSites / excludedPaths) کار می‌کند (DRY).
 * - OptionsController: هماهنگ‌کننده‌ی تب‌ها، ادیتورها، تنظیمات تاریخ، قالب (تم) و دکمه‌ی ریست.
 */

class SiteListTableEditor {
  constructor(repository, settingsKey, tableBodySelector, inputId, onChange) {
    this.repository = repository;
    this.settingsKey = settingsKey;
    this.tableBody = document.querySelector(tableBodySelector);
    this.inputEl = document.getElementById(inputId);
    this.onChange = onChange;
  }

  async render() {
    var settings = await this.repository.getSettings();
    var sites = settings[this.settingsKey] || [];

    this.tableBody.innerHTML = "";
    sites.forEach((site) => {
      var tr = document.createElement("tr");
      tr.innerHTML = `<td>${site}</td><td></td>`;

      var btn = document.createElement("button");
      btn.textContent = "حذف";
      btn.addEventListener("click", () => this.remove(site));

      tr.lastElementChild.appendChild(btn);
      this.tableBody.appendChild(tr);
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

class OptionsController {
  constructor(repository) {
    this.repository = repository;
    this.themeManager = new ThemeManager(repository);

    this.fontEditor = new SiteListTableEditor(
      repository,
      "customSites",
      "#sitesTable tbody",
      "siteInput",
      this.broadcastUpdate,
    );

    this.rtlEditor = new SiteListTableEditor(
      repository,
      "rtlCustomSites",
      "#rtlSitesTable tbody",
      "rtlSiteInput",
      this.broadcastUpdate,
    );

    this.dateEditor = new SiteListTableEditor(
      repository,
      "dateCustomSites",
      "#dateSitesTable tbody",
      "dateSiteInput",
      this.broadcastUpdate,
    );

    this.excludedPathsEditor = new SiteListTableEditor(
      repository,
      "excludedPaths",
      "#excludedPathsTable tbody",
      "excludedPathInput",
      this.broadcastUpdate,
    );

    this.tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
    this.tabPanels = Array.from(document.querySelectorAll(".tab-panel"));
    this.themeRadios = Array.from(
      document.querySelectorAll('input[name="theme"]'),
    );
    this.dateFormatSelect = document.getElementById("dateFormatSelect");
    this.dateDigitsRadios = Array.from(
      document.querySelectorAll('input[name="dateDigits"]'),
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

  async init() {
    var theme = await this.themeManager.applyStoredTheme();
    this.setThemeRadios(theme);

    var settings = await this.repository.getSettings();
    this.setDateFormat(settings.dateFormat);
    this.setDateDigits(settings.dateDigits);

    await this.fontEditor.render();
    await this.rtlEditor.render();
    await this.dateEditor.render();
    await this.excludedPathsEditor.render();

    this.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.switchTab(btn.dataset.tab);
      });
    });

    this.#bindListEvents("addBtn", "siteInput", this.fontEditor);
    this.#bindListEvents("rtlAddBtn", "rtlSiteInput", this.rtlEditor);
    this.#bindListEvents("dateAddBtn", "dateSiteInput", this.dateEditor);
    this.#bindListEvents(
      "excludedPathAddBtn",
      "excludedPathInput",
      this.excludedPathsEditor,
    );

    this.dateFormatSelect.addEventListener("change", async (e) => {
      await this.repository.updateSettings({ dateFormat: e.target.value });
      this.broadcastUpdate();
    });

    this.dateDigitsRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.repository.updateSettings({ dateDigits: e.target.value });
        this.broadcastUpdate();
      });
    });

    this.themeRadios.forEach((radio) => {
      radio.addEventListener("change", async (e) => {
        if (!e.target.checked) return;
        await this.themeManager.setTheme(e.target.value);
      });
    });

    document
      .getElementById("resetBtn")
      .addEventListener("click", () => this.reset());
  }

  #bindListEvents(btnId, inputId, editor) {
    document
      .getElementById(btnId)
      .addEventListener("click", () => editor.add());
    document.getElementById(inputId).addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        editor.add();
      }
    });
  }

  setThemeRadios(theme) {
    this.themeRadios.forEach((radio) => {
      radio.checked = radio.value === theme;
    });
  }

  setDateFormat(format) {
    this.dateFormatSelect.value = format || "YYYY/MM/DD";
  }

  setDateDigits(digits) {
    this.dateDigitsRadios.forEach((radio) => {
      radio.checked = radio.value === (digits || "fa");
    });
  }

  broadcastUpdate = async () => {
    try {
      var tabs = await chrome.tabs.query({});
      tabs.forEach((tab) => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { type: "SETTINGS_UPDATED" }).catch(
            () => {},
          );
        }
      });
    } catch {
      // محیط خارج از extension
    }
  };

  async reset() {
    await this.repository.updateSettings({
      isGloballyEnabled: false,
      scope: "off",
      selectedFont: "Vazirmatn",
      fontWeight: "400",
      customSites: [],
      perSiteOverrides: {},
      rtlScope: "off",
      rtlCustomSites: [],
      rtlPerSiteOverrides: {},
      dateScope: "off",
      dateCustomSites: [],
      datePerSiteOverrides: {},
      dateDigits: "fa",
      dateFormat: "YYYY/MM/DD",
      excludedPaths: [],
      theme: "dark",
    });

    var theme = await this.themeManager.applyStoredTheme();
    this.setThemeRadios(theme);
    this.setDateFormat("YYYY/MM/DD");
    this.setDateDigits("fa");

    await this.fontEditor.render();
    await this.rtlEditor.render();
    await this.dateEditor.render();
    await this.excludedPathsEditor.render();
    this.broadcastUpdate();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  var controller = new OptionsController(new SettingsRepository());
  controller.init();
});
