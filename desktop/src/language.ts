// Static imports keep locale selection inside the bundle, including in a WebView.
import de from "../../src/views/translations/de.json";
import en from "../../src/views/translations/en.json";
import es from "../../src/views/translations/es.json";
import fr from "../../src/views/translations/fr.json";
import hu from "../../src/views/translations/hu.json";
import it from "../../src/views/translations/it.json";
import ja from "../../src/views/translations/ja.json";
import ko from "../../src/views/translations/ko.json";
import nl from "../../src/views/translations/nl.json";
import pl from "../../src/views/translations/pl.json";
import ptBR from "../../src/views/translations/pt-BR.json";
import ru from "../../src/views/translations/ru.json";
import zhCN from "../../src/views/translations/zh-CN.json";
import zhTW from "../../src/views/translations/zh-TW.json";

type Catalog = Record<string, Record<string, string>>;
const catalogs: Record<string, Catalog> = {
  de, en, es, fr, hu, it, ja, ko, nl, pl, ru, "pt-BR": ptBR, "zh-CN": zhCN, "zh-TW": zhTW,
};

export class Language {
  readonly lang: string;
  private readonly catalog: Catalog;
  constructor(language: string, localLang: string) {
    const requested = language && language !== "auto" ? language : localLang || "en";
    const base = requested.split("-")[0];
    this.lang = Object.hasOwn(catalogs, requested) ? requested :
      Object.hasOwn(catalogs, base) ? base : "en";
    const selected = catalogs[this.lang]!;
    this.catalog = Object.fromEntries(Object.keys(en).map(section =>
      [section, { ...catalogs.en![section], ...selected[section] }]));
  }
  T(section: string, phrase: string) {
    return this.catalog[section]?.[phrase] ?? phrase;
  }
  asObject() { return this.catalog; }
}
export const createI18n = (lang: string, localLang: string) => new Language(lang, localLang);
export const isLanguage = (tag: string) => Object.hasOwn(catalogs, tag);
