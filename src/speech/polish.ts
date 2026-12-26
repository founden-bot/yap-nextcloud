// The one cleanup engine shared by the website and the packaged desktop app.
// Keep meaning intact: phrases such as "I guess", "you know", "sort of" and
// repeated words such as "had had" can be intentional and must survive.

// Spoken punctuation (Settings > Spoken punctuation, off by default): the name of a mark, said in the language being
// dictated, becomes the mark. Each language's words are the ones its vendors' dictation tables give (A: Apple's Mac
// dictation commands, support.apple.com/<locale>/guide/mac-help/mh40695/mac; M: Microsoft's Dictate in Word,
// support.microsoft.com/office/3876e05f-3fcc-418f-b8ab-db7ce0d11d3c; R: the language's own name of the mark where no
// vendor lists one), read Dec 14 2026. Every language here is proven on Parakeet's own output for recordings of its
// words (.attachments/stability/spoken-punctuation-languages). Latvian, Estonian and Maltese wait for such a test.
type Role = "comma" | "period" | "question" | "exclamation" | "colon" | "semicolon" | "ellipsis" | "newLine" | "newParagraph"
  | "openQuote" | "closeQuote" | "openParen" | "closeParen" | "openQuestion" | "openExclamation";
// How a mark joins the words around it: a mark ends the word before it, a break starts a line, an open mark leans on
// the word after it and a close mark on the word before it.
const KIND: Record<Role, "mark" | "break" | "open" | "close"> = {
  comma: "mark", period: "mark", question: "mark", exclamation: "mark", colon: "mark", semicolon: "mark", ellipsis: "mark",
  newLine: "break", newParagraph: "break", openQuote: "open", closeQuote: "close", openParen: "open", closeParen: "close",
  openQuestion: "open", openExclamation: "open",
};
const MARK: Record<Role, string> = {
  comma: ",", period: ".", question: "?", exclamation: "!", colon: ":", semicolon: ";", ellipsis: "…",
  newLine: "\n", newParagraph: "\n\n", openQuote: "“", closeQuote: "”", openParen: "(", closeParen: ")",
  openQuestion: "¿", openExclamation: "¡",
};
// The marks after which a new sentence starts, so its first word takes a capital.
const ENDS_SENTENCE = new Set<Role>(["period", "question", "exclamation", "newLine", "newParagraph"]);
interface SpokenLanguage {
  words: Partial<Record<Role, string[]>>;
  /** Marks this language writes its own way (its quotation marks, Greek's question mark). */
  marks?: Partial<Record<Role, string>>;
}
const NBSP = "\u00A0";
export const SPOKEN_PUNCTUATION: Record<string, SpokenLanguage> = {
  en: { words: {
    comma: ["comma"], period: ["period", "full stop"], question: ["question mark"], exclamation: ["exclamation point", "exclamation mark"],
    colon: ["colon"], semicolon: ["semicolon"], ellipsis: ["ellipsis"], newLine: ["new line", "next line"], newParagraph: ["new paragraph"],
    openQuote: ["open quote", "open quotes"], closeQuote: ["close quote", "close quotes"],
    openParen: ["open paren", "open parenthesis"], closeParen: ["close paren", "close parenthesis"],
  } },
  // A. Apple keeps "period" in English for Czech; "tečka" (R) is the Czech name, which Parakeet itself writes as ".".
  cs: { words: {
    comma: ["čárka"], period: ["tečka"], question: ["otazník"], exclamation: ["vykřičník"], colon: ["dvojtečka"], semicolon: ["středník"],
    ellipsis: ["trojtečka"], newLine: ["nový řádek"], newParagraph: ["nový odstavec"],
    openQuote: ["uvozovky dole"], closeQuote: ["uvozovky nahoře"], openParen: ["levá závorka"], closeParen: ["pravá závorka"],
  }, marks: { openQuote: "„", closeQuote: "“" } },
  // A.
  sk: { words: {
    comma: ["čiarka"], period: ["bodka"], question: ["otáznik"], exclamation: ["výkričník"], colon: ["dvojbodka"], semicolon: ["bodkočiarka"],
    ellipsis: ["trojbodka"], newLine: ["nový riadok"], newParagraph: ["nový odsek"],
    openQuote: ["úvodzovka"], closeQuote: ["koniec úvodzoviek"], openParen: ["ľavá zátvorka"], closeParen: ["pravá zátvorka"],
  }, marks: { openQuote: "„", closeQuote: "“" } },
  // A and M; "Klammer auf" and "Klammer zu" (R) are how German dictation names the brackets.
  de: { words: {
    comma: ["Komma"], period: ["Punkt", "Satzende"], question: ["Fragezeichen"], exclamation: ["Ausrufezeichen", "Rufzeichen"],
    colon: ["Doppelpunkt"], semicolon: ["Semikolon", "Strichpunkt"], ellipsis: ["Auslassungspunkte"],
    newLine: ["neue Zeile", "Zeilenumbruch"], newParagraph: ["neuer Absatz"],
    openQuote: ["Anführungszeichen unten", "öffnendes Anführungszeichen", "Beginn Zitat"],
    closeQuote: ["Anführungszeichen oben", "schließendes Anführungszeichen", "Ende Zitat"],
    openParen: ["linke Klammer", "Klammer auf"], closeParen: ["rechte Klammer", "Klammer zu"],
  }, marks: { openQuote: "„", closeQuote: "“" } },
  // A and M.
  fr: { words: {
    comma: ["virgule"], period: ["point"], question: ["point d’interrogation", "point d'interrogation"],
    exclamation: ["point d’exclamation", "point d'exclamation"], colon: ["deux-points", "deux points"], semicolon: ["point-virgule", "point virgule"],
    ellipsis: ["points de suspension"], newLine: ["nouvelle ligne", "saut de ligne"], newParagraph: ["nouveau paragraphe"],
    openQuote: ["guillemet ouvrant"], closeQuote: ["guillemet fermant"], openParen: ["parenthèse ouvrante"], closeParen: ["parenthèse fermante"],
  }, marks: { openQuote: "«" + NBSP, closeQuote: NBSP + "»" } },
  // A and M, with Spanish's opening marks (M).
  es: { words: {
    comma: ["coma"], period: ["punto"], question: ["signo de interrogación"], exclamation: ["signo de exclamación"],
    openQuestion: ["signo de apertura de interrogación"], openExclamation: ["signo de apertura de exclamación"],
    colon: ["dos puntos"], semicolon: ["punto y coma"], ellipsis: ["puntos suspensivos"],
    newLine: ["nueva línea", "salto de línea"], newParagraph: ["nuevo párrafo"],
    openParen: ["abrir paréntesis", "paréntesis de apertura"], closeParen: ["cerrar paréntesis", "paréntesis de cierre"],
  } },
  // A and M.
  it: { words: {
    comma: ["virgola"], period: ["punto"], question: ["punto interrogativo", "punto di domanda"], exclamation: ["punto esclamativo"],
    colon: ["due punti"], semicolon: ["punto e virgola"], ellipsis: ["puntini di sospensione"],
    newLine: ["nuova riga"], newParagraph: ["nuovo paragrafo"],
    openParen: ["parentesi aperta"], closeParen: ["parentesi chiusa", "parentesi tonda chiusa"],
  } },
  // A (Portugal and Brazil) and M.
  pt: { words: {
    comma: ["vírgula"], period: ["ponto final", "ponto"], question: ["ponto de interrogação"], exclamation: ["ponto de exclamação"],
    colon: ["dois pontos"], semicolon: ["ponto e vírgula", "ponto-e-vírgula"], ellipsis: ["reticências"],
    newLine: ["nova linha", "mudar de linha"], newParagraph: ["novo parágrafo"],
    openParen: ["abrir parêntese", "abrir parêntesis"], closeParen: ["fechar parêntese", "fechar parêntesis"],
  } },
  // A and M.
  nl: { words: {
    comma: ["komma"], period: ["punt"], question: ["vraagteken"], exclamation: ["uitroepteken"], colon: ["dubbele punt"],
    semicolon: ["puntkomma"], ellipsis: ["beletselteken"], newLine: ["nieuwe regel", "regeleinde"], newParagraph: ["nieuwe alinea"],
    openParen: ["openingshaakje", "linkerhaakje"], closeParen: ["sluitingshaakje", "haakje sluiten"],
  } },
  // A and M.
  sv: { words: {
    comma: ["komma", "kommatecken"], period: ["punkt"], question: ["frågetecken"], exclamation: ["utropstecken"], colon: ["kolon"],
    semicolon: ["semikolon"], ellipsis: ["ellips"], newLine: ["ny rad"], newParagraph: ["nytt stycke"],
    openQuote: ["inledande citattecken"], closeQuote: ["avslutande citattecken"],
    openParen: ["vänsterparentes", "inledande parentes"], closeParen: ["högerparentes", "avslutande parentes"],
  }, marks: { openQuote: "”", closeQuote: "”" } },
  // A and M.
  da: { words: {
    comma: ["komma"], period: ["punktum"], question: ["spørgsmålstegn"], exclamation: ["udråbstegn"], colon: ["kolon"],
    semicolon: ["semikolon"], ellipsis: ["ellipse"], newLine: ["ny linje", "linjeskift"], newParagraph: ["nyt afsnit"],
    openParen: ["startparentes", "venstre parentes"], closeParen: ["slutparentes", "højre parentes"],
  } },
  // A and M.
  fi: { words: {
    comma: ["pilkku"], period: ["piste"], question: ["kysymysmerkki"], exclamation: ["huutomerkki"], colon: ["kaksoispiste"],
    semicolon: ["puolipiste"], ellipsis: ["ellipsi"], newLine: ["uusi rivi", "rivinvaihto"], newParagraph: ["uusi kappale"],
    openQuote: ["vasen lainausmerkki"], closeQuote: ["oikea lainausmerkki"], openParen: ["vasen sulkumerkki"], closeParen: ["oikea sulkumerkki"],
  }, marks: { openQuote: "”", closeQuote: "”" } },
  // A and M.
  pl: { words: {
    comma: ["przecinek"], period: ["kropka"], question: ["znak zapytania", "pytajnik"], exclamation: ["wykrzyknik"], colon: ["dwukropek"],
    semicolon: ["średnik"], ellipsis: ["wielokropek"], newLine: ["nowy wiersz", "nowa linia", "od nowej linii"], newParagraph: ["nowy akapit"],
    openQuote: ["otwórz cudzysłów", "otwieram cudzysłów"], closeQuote: ["zamknij cudzysłów", "zamykam cudzysłów"],
    openParen: ["otwórz nawias", "otwieram nawias"], closeParen: ["zamknij nawias", "zamykam nawias"],
  }, marks: { openQuote: "„", closeQuote: "”" } },
  // M; "точка с запятой" (R).
  ru: { words: {
    comma: ["запятая"], period: ["точка", "конец предложения"], question: ["вопросительный знак", "знак вопроса"],
    exclamation: ["восклицательный знак"], colon: ["двоеточие"], semicolon: ["точка с запятой"], ellipsis: ["многоточие"],
    newLine: ["новая строка", "с новой строки"], newParagraph: ["новый абзац"],
    openQuote: ["открыть кавычки", "открывающая кавычка"], closeQuote: ["закрыть кавычки", "закрывающая кавычка"],
    openParen: ["открывающая круглая скобка", "скобка открывается"], closeParen: ["закрывающая круглая скобка", "скобка закрывается"],
  }, marks: { openQuote: "«", closeQuote: "»" } },
  // A.
  uk: { words: {
    comma: ["кома"], period: ["крапка", "точка"], question: ["знак питання"], exclamation: ["знак оклику"], colon: ["двокрапка"],
    semicolon: ["крапка з комою"], ellipsis: ["трикрапка"], newLine: ["новий рядок"], newParagraph: ["новий абзац"],
    openParen: ["відкрита кругла дужка"], closeParen: ["закрита кругла дужка"],
  } },
  // M; "двоеточие", "точка и запетая" and "многоточие" (R).
  bg: { words: {
    comma: ["запетая"], period: ["точка"], question: ["въпросителен знак"], exclamation: ["удивителен знак"], colon: ["двоеточие"],
    semicolon: ["точка и запетая"], ellipsis: ["многоточие"], newLine: ["нов ред"], newParagraph: ["нов параграф"],
  } },
  // A and M.
  hr: { words: {
    comma: ["zarez"], period: ["točka"], question: ["upitnik"], exclamation: ["uskličnik"], colon: ["dvotočka"],
    semicolon: ["točka-zarez", "točka zarez"], ellipsis: ["trotočje"], newLine: ["novi redak", "novi red"], newParagraph: ["novi paragraf", "novi odlomak"],
    openParen: ["otvorena zagrada"], closeParen: ["zatvorena zagrada"],
  } },
  // A and M.
  sl: { words: {
    comma: ["vejica"], period: ["pika"], question: ["vprašaj"], exclamation: ["klicaj"], colon: ["dvopičje"], semicolon: ["podpičje"],
    ellipsis: ["tri pike"], newLine: ["nova vrstica"], newParagraph: ["nov odstavek"],
    openQuote: ["narekovaj"], closeQuote: ["končni narekovaj"], openParen: ["odprti oklepaj"], closeParen: ["zaprti oklepaj"],
  }, marks: { openQuote: "»", closeQuote: "«" } },
  // M; "dvitaškis", "kabliataškis" and "daugtaškis" (R).
  lt: { words: {
    comma: ["kablelis"], period: ["taškas"], question: ["klaustukas"], exclamation: ["šauktukas"], colon: ["dvitaškis"],
    semicolon: ["kabliataškis"], ellipsis: ["daugtaškis"], newLine: ["nauja eilutė"], newParagraph: ["nauja pastraipa"],
  } },
  // M; "kettős pont" is how Parakeet spells the spoken "kettőspont" (Dec 14 2026).
  hu: { words: {
    comma: ["vessző"], period: ["pont"], question: ["kérdőjel"], exclamation: ["felkiáltójel"], colon: ["kettőspont", "kettős pont"],
    semicolon: ["pontosvessző"], ellipsis: ["hármaspont", "három pont"], newLine: ["új sor"], newParagraph: ["új bekezdés"],
    openQuote: ["idézet kezdete"], closeQuote: ["idézet vége"], openParen: ["nyitó zárójel", "bal zárójel"], closeParen: ["csukó zárójel", "jobb zárójel"],
  }, marks: { openQuote: "„", closeQuote: "”" } },
  // A and M.
  ro: { words: {
    comma: ["virgulă"], period: ["punct"], question: ["semnul întrebării", "semn de întrebare"], exclamation: ["semn de exclamare", "semnul exclamării"],
    colon: ["două puncte"], semicolon: ["punct și virgulă"], ellipsis: ["puncte de suspensie"], newLine: ["linie nouă"], newParagraph: ["paragraf nou"],
    openParen: ["paranteză rotundă deschisă"], closeParen: ["paranteză rotundă închisă"],
  } },
  // A and M. Greek writes its question mark as ";" (Apple's "ελληνικό ερωτηματικό", Microsoft's "ερωτηματικό").
  // "τελία" is how Parakeet spells the spoken "τελεία" (Dec 14 2026).
  el: { words: {
    comma: ["κόμμα"], period: ["τελεία", "τελία"], question: ["ερωτηματικό", "ελληνικό ερωτηματικό"], exclamation: ["θαυμαστικό"],
    colon: ["άνω και κάτω τελεία", "άνω και κάτω τελία"], ellipsis: ["αποσιωπητικά"], newLine: ["νέα γραμμή"], newParagraph: ["νέα παράγραφος"],
    openQuote: ["εισαγωγικό"], closeQuote: ["εισαγωγικό κλεισίματος"], openParen: ["άνοιγμα παρένθεσης"], closeParen: ["κλείσιμο παρένθεσης"],
  }, marks: { question: ";", openQuote: "«", closeQuote: "»" } },
};
/** The mark a language writes for a role: its own where it has one (its quotation marks), else the common one. */
export const SPOKEN_MARK = (code: string, role: Role): string => SPOKEN_PUNCTUATION[code]?.marks?.[role] ?? MARK[role];
// Words that name a mark in one language and are everyday words in another of Yap's languages. While the language of
// a dictation is not known (Parakeet on Windows, iPhone and Android does not say it), these stay words. Derived by
// desktop/scripts/spoken-punctuation-unsure.cjs from word frequencies: run it after any change to the words above.
// Written as matched (spokenKey: no accents, lowercase).
const UNSURE_WITHOUT_LANGUAGE = new Set<string>(["colon", "coma", "period", "pika", "piste", "point", "pont", "punkt", "punt", "tocka", "кома"]);

interface SpokenCommand { mark: string; kind: "mark" | "break" | "open" | "close"; ends: boolean }
const commandCache = new Map<string, { pattern: RegExp; commands: Map<string, SpokenCommand> } | null>();
/** A name as it is matched: its letters without their accents (Parakeet writes "čárka" as "Čarka" at times), lowercase. */
export const spokenKey = (phrase: string) => foldAccents(phrase.normalize("NFC")).toLowerCase().replace(/\s+/g, " ");
// Each letter's base letter, one character for one, so positions in the folded text are those of the text itself.
function foldAccents(text: string): string {
  return text.replace(/[^\u0000-\u007F]/g, letter => letter.normalize("NFD")[0]);
}
// The commands of the dictation's language; while it is unknown ('auto'), those of the person's dictation languages
// (all of Yap's when none are chosen) that no other of them reads as an everyday word or as another mark.
function spokenCommands(language: string, languages: string[] = []) {
  const sure = language !== "auto";
  const codes = sure ? [language] : languages.length ? languages : Object.keys(SPOKEN_PUNCTUATION);
  const key = (sure ? "" : "?") + codes.join(",");
  if (commandCache.has(key)) return commandCache.get(key)!;
  const commands = new Map<string, SpokenCommand>(), clashing = new Set<string>();
  for (const code of codes) {
    const spoken = SPOKEN_PUNCTUATION[code];
    if (!spoken) continue;
    for (const [role, phrases] of Object.entries(spoken.words) as [Role, string[]][]) {
      const command = { mark: SPOKEN_MARK(code, role), kind: KIND[role], ends: ENDS_SENTENCE.has(role) };
      for (const phrase of phrases) {
        const name = spokenKey(phrase), known = commands.get(name);
        if (!sure && UNSURE_WITHOUT_LANGUAGE.has(name)) continue;
        if (known && (known.mark !== command.mark || known.kind !== command.kind)) clashing.add(name);
        else commands.set(name, command);
      }
    }
  }
  for (const name of clashing) commands.delete(name);
  const names = [...commands.keys()].sort((a, b) => b.length - a.length);
  const found = names.length ? {
    commands,
    // The recognizer's own marks around a spoken one (Parakeet writes "Čárka," for "čárka") belong to the same pause.
    pattern: new RegExp(`([,.;:!?…]*)([ \\t]*)(${names.map(name => name.split(" ").map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[ \\t]+")).join("|")})(?![\\p{L}\\p{N}])([,.;:!?…]*)([ \\t]*)`, "giu"),
  } : null;
  commandCache.set(key, found);
  return found;
}
const SENTENCE_START = "\uE000";
function applySpokenPunctuation(input: string, language: string, languages?: string[]): string {
  const found = spokenCommands(language, languages);
  if (!found) return input;
  const text = input.normalize("NFC"), folded = foldAccents(text);
  let spoken = "", at = 0;
  for (const match of folded.matchAll(found.pattern)) {
    const [whole, before, space, phrase, after, trailing] = match, offset = match.index ?? 0;
    // Part of a longer word ("kočárka"), never a command.
    if (!before && !space && offset > 0 && /[\p{L}\p{N}]/u.test(folded[offset - 1])) continue;
    const command = found.commands.get(spokenKey(phrase));
    if (!command) continue;
    // The recognizer may have written the same mark right after the word (Parakeet: "interrogación. ¿Cómo"): one mark.
    const written = command.kind !== "break" && text.slice(offset + whole.length).trimStart().startsWith(command.mark.trim());
    const replacement = command.kind === "break" ? before + command.mark + SENTENCE_START
      : command.kind === "open" ? before + space + (written ? "" : command.mark)
      : command.kind === "close" ? (written ? "" : command.mark) + after + trailing
      : written ? "" : command.mark + (command.ends ? SENTENCE_START : "") + trailing;
    spoken += text.slice(at, offset) + replacement;
    at = offset + whole.length;
  }
  spoken += text.slice(at);
  // A sentence a spoken mark ended, or a line it started, begins with a capital (in every alphabet).
  return spoken.replace(/\uE000([ \t]*)(\p{Ll}+)(?=$|[^\p{L}\p{N}])/gu, (_match: string, gap: string, word: string) => gap + word[0].toUpperCase() + word.slice(1))
    .replace(/\uE000/g, "");
}

export interface PolishOptions {
  language?: string;
  /** The person's dictation languages: whose spoken punctuation applies while `language` is 'auto'. */
  languages?: string[];
  removeFillers?: boolean;
  /** Explicit opt-in: ordinary words like "period" are otherwise preserved. */
  applyCommands?: boolean;
  autoPunctuate?: boolean;
  /** The text goes on in the middle of a sentence, so its first word keeps the letter it has. */
  continued?: boolean;
}

export function polish(input: string, options: PolishOptions = {}): string {
  if (!input?.trim()) return "";
  let text = input;
  const english = !options.language || options.language === 'en';
  if (options.applyCommands === true) {
    text = applySpokenPunctuation(text, options.language || "en", options.languages);
  }
  if (english && options.removeFillers !== false) {
    // Remove only unambiguous hesitation sounds, along with a following comma.
    // Word boundaries stop us from changing parts of real words.
    text = text.replace(/\b(?:um+|uh+|erm+)\b[,;]?/gi, "");
  }
  text = text
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]+([,.;:!?…)”])/g, "$1")
    .replace(/([“(])[ \t]+/g, "$1")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text.split("\n").map(line => {
    if (!line) return "";
    let clean = (english ? line.replace(/\bi\b/g, "I") : line)
      // Capitalize ordinary lowercase words, never camelCase, versions, email
      // addresses, URLs or identifiers supplied by the recognizer.
      .replace(/(^[“(]?|[.!?][ \t]+)([a-z]+)(?=$|[\s,!?;)]|\.(?:\s|$))/g, (match: string, prefix: string, word: string, at: number) => options.continued && !at ? match : prefix + word[0].toUpperCase() + word.slice(1));
    if (options.autoPunctuate !== false && /[\p{L}\p{N}]/u.test(clean) && !/[.!?…:;)”]$/.test(clean)) {
      clean = clean.replace(/[,\s]+$/, "") + ".";
    }
    return clean;
  }).join("\n");
}

export function countWords(text: string): number {
  return text.trim().match(/\S+/g)?.length ?? 0;
}

export function deriveTitle(clean: string): string {
  const first = clean.replace(/\s+/g, " ").trim();
  if (!first) return "Untitled transcript";
  const stop = first.search(/[.!?]/);
  const base = (stop > 8 ? first.slice(0, stop) : first).slice(0, 64).trim();
  return base.length < first.length ? base + (stop > 8 ? "" : "…") : base;
}
