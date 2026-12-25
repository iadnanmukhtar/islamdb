import QuranNavigation from "./navigationSchemas.js";
import Research from "./HadithMcpResearch.js";
import BookCatalog from "./HadithMcpBooks.js";
import Blog from "./HadithMcpBlog.js";

type Fields = Record<string, unknown>;
interface Property {
  type?: string | string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  enum?: readonly unknown[];
  items?: Property;
  [annotation: string]: unknown;
}
interface InputSchema {
  type: string;
  properties: Record<string, Property | undefined>;
  required?: readonly string[];
  additionalProperties?: boolean;
  [annotation: string]: unknown;
}
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 20;
const READ_ONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
});

function nullable(type: string, description?: string) {
  return { type: [type, "null"], ...(description ? { description } : {}) };
}

function languageTextSchema() {
  return {
    type: "object",
    description: "The separately addressable fields for one language.",
    properties: {
      title: nullable("string"),
      chain: nullable("string"),
      body: nullable("string"),
      footnote: nullable("string"),
    },
    required: ["title", "chain", "body", "footnote"],
    additionalProperties: false,
  };
}

function bilingualFields() {
  return {
    bilingual: {
      type: "boolean",
      description: "Whether both Arabic and English text are present.",
    },
    text: nullable(
      "string",
      "Combined English and Arabic text when either is present.",
    ),
    text_arabic: nullable("string", "Full Arabic text."),
    text_english: nullable("string", "Full English text."),
    truncated: {
      type: "boolean",
      description:
        "Whether one or more text fields were shortened for the selected response profile.",
    },
  };
}

function scriptureItemSchema() {
  return {
    type: "object",
    description: "A normalized Quran, hadith, sirah, or history record.",
    properties: {
      id: { type: ["integer", "string", "null"] },
      reference: nullable("string", "Canonical HadithDB reference."),
      url: nullable("string", "Canonical public URL for the record."),
      book: {
        type: "object",
        properties: {
          alias: nullable("string"),
          name_english: nullable("string"),
          name_arabic: nullable("string"),
          short_name_english: nullable("string"),
          short_name_arabic: nullable("string"),
        },
        required: [
          "alias",
          "name_english",
          "name_arabic",
          "short_name_english",
          "short_name_arabic",
        ],
        additionalProperties: false,
      },
      number: { type: ["integer", "number", "string", "null"] },
      chapter_number: { type: ["integer", "number", "string", "null"] },
      headings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            number: { type: ["integer", "number", "string", "null"] },
            english: nullable("string"),
            arabic: nullable("string"),
          },
          required: ["number", "english", "arabic"],
          additionalProperties: false,
        },
      },
      english: languageTextSchema(),
      arabic: languageTextSchema(),
      ...bilingualFields(),
      grade: {
        type: "object",
        description:
          "Hadith grading and attribution. Absent for Quran records.",
        properties: {
          english: nullable("string"),
          arabic: nullable("string"),
          grader_english: nullable("string"),
          grader_arabic: nullable("string"),
        },
        required: ["english", "arabic", "grader_english", "grader_arabic"],
        additionalProperties: false,
      },
      research_inventory: {
        type: "object",
        description:
          "Available commentary entries and verified internal report links, including in compact responses. Missing attached commentary does not imply no scholarly discussion exists.",
        properties: {
          commentary_status: {
            type: "string",
            enum: ["found", "searched_no_match", "unavailable"],
          },
          commentary_entry_count: { type: "integer" },
          commentary_work_count: { type: "integer" },
          commentaries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: ["integer", "null"] },
                source: Research.sourceSchema,
                hadith_reference: nullable("string"),
              },
              required: ["id", "source", "hadith_reference"],
              additionalProperties: false,
            },
          },
          related_reports: {
            type: "array",
            items: {
              type: "object",
              properties: {
                reference: { type: "string" },
                relationship: { type: "string" },
                label: nullable("string"),
              },
              required: ["reference", "relationship", "label"],
              additionalProperties: false,
            },
          },
          commentary_text_included: { type: "boolean" },
          next_step: { type: "string" },
        },
        required: [
          "commentary_status",
          "commentary_entry_count",
          "commentary_work_count",
          "commentaries",
          "related_reports",
          "commentary_text_included",
          "next_step",
        ],
        additionalProperties: false,
      },
      metadata: {
        type: "object",
        description:
          "Research metadata in every detail profile; default/full additionally include source provenance and commentary text.",
        properties: {
          grades: {
            type: "array",
            items: { type: "object", additionalProperties: true },
            description:
              "All stored grader opinions, including the primary grade when supplied by the source.",
          },
          narrators: {
            type: "array",
            items: { type: "object", additionalProperties: true },
            description:
              "Complete attached narrator list, with reliability and death_text (stored death year/date description) when available.",
          },
          related_reports: {
            type: "array",
            items: { type: "string" },
            description:
              "Deduplicated collection:number references for similar and parallel reports; no narration text.",
          },
          sharh: {
            type: "array",
            items: { type: "object", additionalProperties: true },
            description:
              "Attached commentary identities in compact; bounded/full commentary text in other profiles. research_inventory.commentaries always lists every attached entry.",
          },
        },
        additionalProperties: true,
      },
      translation_matches: {
        type: "array",
        description:
          "Distinct translation matches merged under the canonical Quran ayah.",
        items: {
          type: "object",
          properties: {
            source_alias: nullable("string"),
            source_name_english: nullable("string"),
            source_name_arabic: nullable("string"),
            language: nullable("string"),
            text: { type: "string" },
          },
          required: [
            "source_alias",
            "source_name_english",
            "source_name_arabic",
            "language",
            "text",
          ],
          additionalProperties: false,
        },
      },
    },
    required: [
      "id",
      "reference",
      "url",
      "book",
      "number",
      "chapter_number",
      "headings",
      "english",
      "arabic",
      "bilingual",
      "text",
      "text_arabic",
      "text_english",
      "truncated",
    ],
    additionalProperties: false,
  };
}

function tafsirSourceSchema() {
  return {
    type: "object",
    description: "A normalized local tafsir source.",
    properties: {
      alias: { type: "string" },
      name_english: nullable("string"),
      name_arabic: nullable("string"),
      short_name_english: nullable("string"),
      short_name_arabic: nullable("string"),
      author_english: nullable("string"),
      author_arabic: nullable("string"),
      available: { type: "boolean" },
      languages: { type: "array", items: { type: "string" } },
    },
    required: [
      "alias",
      "name_english",
      "name_arabic",
      "short_name_english",
      "short_name_arabic",
      "author_english",
      "author_arabic",
      "available",
      "languages",
    ],
    additionalProperties: false,
  };
}

function errorAwareOutputSchema(properties: Fields, required: string[], variants = [required]) {
  return {
    type: "object",
    properties: {
      ...properties,
      error: {
        type: "string",
        description:
          "Error message when the tool could not complete the request.",
      },
    },
    oneOf: [...variants.map(required => ({ required })), { required: ["error"] }],
    additionalProperties: false,
  };
}

function paginationSchema(maximum = MAX_LIMIT) {
  return {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum },
      returned: { type: "integer", minimum: 0 },
      offset: { type: "integer", minimum: 0 },
      total_available: { type: ["integer", "null"], minimum: 0 },
      total_is_exact: { type: "boolean" },
      has_more: { type: "boolean" },
      next_cursor: nullable("string"),
    },
    required: [
      "limit",
      "returned",
      "offset",
      "total_available",
      "total_is_exact",
      "has_more",
      "next_cursor",
    ],
    additionalProperties: false,
  };
}

function searchOutputSchema(extraProperties: Fields, itemSchema: Fields) {
  return errorAwareOutputSchema(
    {
      query: { type: "string" },
      offset: { type: "integer", minimum: 0 },
      pagination: paginationSchema(),
      ...extraProperties,
      results: { type: "array", items: itemSchema },
    },
    [
      "query",
      "offset",
      "pagination",
      ...Object.keys(extraProperties),
      "results",
    ],
  );
}

const SCRIPTURE_ITEM_SCHEMA = scriptureItemSchema();
const TAFSIR_SOURCE_SCHEMA = tafsirSourceSchema();
const TAFSIR_COMMENTARY_SCHEMA = {
  type: "object",
  properties: {
    id: { type: ["integer", "string", "null"] },
    ayah_from: { type: ["integer", "number", "string"] },
    ayah_to: { type: ["integer", "number", "string"] },
    language: nullable("string"),
    ...bilingualFields(),
  },
  required: [
    "id",
    "ayah_from",
    "ayah_to",
    "language",
    "bilingual",
    "text",
    "text_arabic",
    "text_english",
    "truncated",
  ],
  additionalProperties: false,
};
const TAFSIR_SEARCH_ITEM_SCHEMA = {
  type: "object",
  properties: {
    id: { type: ["integer", "string", "null"] },
    source: {
      type: "object",
      properties: {
        alias: nullable("string"),
        name_english: nullable("string"),
        name_arabic: nullable("string"),
        author_english: nullable("string"),
        author_arabic: nullable("string"),
        languages: { type: "array", items: { type: "string" } },
      },
      required: [
        "alias",
        "name_english",
        "name_arabic",
        "author_english",
        "author_arabic",
        "languages",
      ],
      additionalProperties: false,
    },
    reference: { type: "string" },
    surah: { type: ["integer", "number", "string", "null"] },
    ayah_from: { type: ["integer", "number", "string", "null"] },
    ayah_to: { type: ["integer", "number", "string", "null"] },
    ...bilingualFields(),
    url: { type: "string" },
  },
  required: [
    "id",
    "source",
    "reference",
    "surah",
    "ayah_from",
    "ayah_to",
    "bilingual",
    "text",
    "text_arabic",
    "text_english",
    "truncated",
    "url",
  ],
  additionalProperties: false,
};

const RECITER_SCHEMA = {
  type: "object",
  properties: { alias: { type: "string" }, name: { type: "string" } },
  required: ["alias", "name"],
  additionalProperties: false,
};

const BOOK_SEARCH_OUTPUT_SCHEMA = searchOutputSchema(
  {
    books: { type: "array", items: { type: "string" } },
  },
  SCRIPTURE_ITEM_SCHEMA,
);

const OUTPUT_SCHEMAS: Readonly<Record<string, Fields>> = Object.freeze({
  ...Object.fromEntries(
    [
      ...Research.DEFINITIONS,
      ...Blog.DEFINITIONS,
      ...BookCatalog.DEFINITIONS,
    ].map((definition) => [
      definition.name,
      errorAwareOutputSchema(
        definition.outputProperties,
        Object.keys(definition.outputProperties),
      ),
    ]),
  ),
  ...Object.fromEntries(
    QuranNavigation.DEFINITIONS.map((definition) => [
      definition.name,
      errorAwareOutputSchema(
        definition.outputProperties,
        Object.keys(definition.outputProperties),
        definition.outputVariants,
      ),
    ]),
  ),
  list_quran_reciters: errorAwareOutputSchema(
    {
      default_reciter: { type: "string" },
      reciters: { type: "array", items: RECITER_SCHEMA },
    },
    ["default_reciter", "reciters"],
  ),
  get_quran_audio: errorAwareOutputSchema(
    {
      reciter: RECITER_SCHEMA,
      reference: { type: "string" },
      audio_url: {
        type: "string",
        description:
          "Full surah audio file; use the supplied timing boundaries for the requested passage.",
      },
      playback_url: {
        type: "string",
        description:
          "Audio URL with a temporal media fragment in seconds. Client support varies.",
      },
      start_ms: { type: "integer", minimum: 0 },
      end_ms: { type: "integer", minimum: 1 },
      segments: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            reference: { type: "string" },
            start_ms: { type: "integer", minimum: 0 },
            end_ms: { type: "integer", minimum: 1 },
          },
          required: ["reference", "start_ms", "end_ms"],
          additionalProperties: false,
        },
      },
    },
    [
      "reciter",
      "reference",
      "audio_url",
      "playback_url",
      "start_ms",
      "end_ms",
      "segments",
    ],
  ),
  lookup_quran_word: errorAwareOutputSchema(
    {
      word: { type: "string" },
      entry: {
        type: ["object", "null"],
        description:
          "Exact dictionary entry with Arabic explanations, English glosses, root, morphology, contextual meanings, canonical URL and a page of corpus occurrences.",
      },
      matches: {
        type: "array",
        items: { type: "object" },
        description:
          "Candidate headwords for a non-exact spelling, root or English gloss.",
      },
      offset: { type: "integer" },
      next_offset: { type: ["integer", "null"] },
      total: {
        type: "integer",
        description:
          "Number of occurrences for an exact match, otherwise number of candidate words.",
      },
    },
    ["word", "entry", "matches", "offset", "next_offset", "total"],
  ),
  lookup_quran_ayah: errorAwareOutputSchema({ ayah: SCRIPTURE_ITEM_SCHEMA, gharib: {type:"array", items:{type:"object"}} }, [
    "ayah",
  ]),
  search_quran: searchOutputSchema({}, SCRIPTURE_ITEM_SCHEMA),
  list_tafsirs: errorAwareOutputSchema(
    {
      query: nullable("string"),
      total: { type: "integer", minimum: 0 },
      has_more: { type: "boolean" },
      next_cursor: nullable("string"),
      tafsirs: { type: "array", items: TAFSIR_SOURCE_SCHEMA },
    },
    ["query", "total", "has_more", "next_cursor", "tafsirs"],
  ),
  lookup_tafsir: errorAwareOutputSchema(
    {
      source: TAFSIR_SOURCE_SCHEMA,
      reference: { type: "string" },
      url: { type: "string" },
      response_profile: {
        type: "string",
        enum: ["compact", "default", "full"],
      },
      availability: {
        type: "object",
        properties: {
          requested_language: nullable("string"),
          resolved_language: nullable("string"),
          fallback_used: { type: "boolean" },
          available_languages: { type: "array", items: { type: "string" } },
          has_arabic: { type: "boolean" },
          has_english: { type: "boolean" },
        },
        required: [
          "requested_language",
          "resolved_language",
          "fallback_used",
          "available_languages",
          "has_arabic",
          "has_english",
        ],
        additionalProperties: false,
      },
      commentary: { type: "array", items: TAFSIR_COMMENTARY_SCHEMA },
    },
    [
      "source",
      "reference",
      "url",
      "response_profile",
      "availability",
      "commentary",
    ],
  ),
  search_tafsir: searchOutputSchema(
    {
      source: { anyOf: [TAFSIR_SOURCE_SCHEMA, { type: "null" }] },
    },
    TAFSIR_SEARCH_ITEM_SCHEMA,
  ),
  search_hadith: BOOK_SEARCH_OUTPUT_SCHEMA,
  search_history: BOOK_SEARCH_OUTPUT_SCHEMA,
  lookup_hadith_detail: errorAwareOutputSchema(
    {
      requested_reference: { type: "string" },
      canonical_url: { type: "string" },
      response_profile: {
        type: "string",
        enum: ["compact", "default", "full"],
      },
      records: { type: "array", minItems: 1, items: SCRIPTURE_ITEM_SCHEMA },
    },
    ["requested_reference", "canonical_url", "response_profile", "records"],
  ),
});

export const TOOLS = Object.freeze([
  ...BookCatalog.DEFINITIONS.map((definition) =>
    tool(
      definition.name,
      definition.title,
      definition.description,
      definition.inputSchema,
    ),
  ),
  ...Blog.DEFINITIONS.map((definition) =>
    tool(
      definition.name,
      definition.title,
      definition.description,
      definition.inputSchema,
    ),
  ),
  ...Research.DEFINITIONS.map((definition) =>
    tool(
      definition.name,
      definition.title,
      definition.description,
      definition.inputSchema,
    ),
  ),
  ...QuranNavigation.DEFINITIONS.map((definition) =>
    tool(
      definition.name,
      definition.title,
      definition.description,
      definition.inputSchema,
    ),
  ),
  tool(
    "list_quran_reciters",
    "List Quran reciters",
    "List available Quran audio reciters and their aliases. Use this to resolve a requested reciter. Juhani is the default.",
    {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  ),
  tool(
    "get_quran_audio",
    "Get Quran passage audio",
    "Get an audio URL and exact ayah timing segments for a Quran passage by a selected reciter (default: Juhani). Returns playback data, not a command that starts playback. Use surah, ayah_from, and optionally ayah_to for an inclusive range. For portions spanning surahs, call once per surah and play in order. Use list_quran_reciters for available names and aliases. Clients must seek to start_ms and stop at end_ms; the URL points to the full surah.",
    {
      type: "object",
      properties: {
        surah: {
          type: "integer",
          minimum: 1,
          maximum: 114,
          description: "Surah number containing the requested ayah.",
        },
        ayah_from: {
          type: "integer",
          minimum: 1,
          maximum: 286,
          description:
            "First ayah to play within the selected surah, inclusive.",
        },
        ayah_to: {
          type: "integer",
          minimum: 1,
          maximum: 286,
          description:
            "Inclusive last ayah; defaults to ayah_from. For a whole surah, specify its first and last ayah.",
        },
        reciter: {
          type: "string",
          minLength: 1,
          default: "juhani",
          description:
            "Reciter alias or exact catalog name. Defaults to Juhani.",
        },
      },
      required: ["surah", "ayah_from"],
      additionalProperties: false,
    },
  ),
  tool(
    "lookup_quran_word",
    "Look up a Quran word",
    "Look up an Arabic Quran word with or without vowel marks. Returns dictionary meanings, morphology, contextual Gharib al-Quran explanations by lemma and corpus occurrences. For an English gloss, root or spelling without an exact entry, choose a candidate and look up its Arabic word. Use lookup_quran_ayah for the full verse.",
    {
      type: "object",
      properties: {
        word: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          description: "Arabic word or English gloss.",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description:
            "Use the previous next_offset for more occurrences or candidate words.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_LIMIT,
          default: DEFAULT_LIMIT,
        },
      },
      required: ["word"],
      additionalProperties: false,
    },
  ),
  tool(
    "lookup_quran_ayah",
    "Look up Quran ayah",
    "Retrieve the exact Arabic text, English translation, headings, and canonical URL for one Quran ayah. Set include_gharib for attributed Arabic word and phrase explanations. For explanations of its meaning, use research_quran_ayah to consult major available tafsirs and research its concepts in hadith and shuruh before synthesizing.",
    {
      type: "object",
      properties: {
        surah: {
          type: "integer",
          minimum: 1,
          maximum: 114,
          description: "Surah number, 1 through 114.",
        },
        ayah: {
          type: "integer",
          minimum: 0,
          description: "Ayah number. Ayah 0 is valid only for Surah 1.",
        },
        include_gharib: { type: "boolean", description: "Include Gharib al-Quran from the available works." },
      },
      required: ["surah", "ayah"],
      additionalProperties: false,
    },
  ),
  tool(
    "search_quran",
    "Search Quran",
    "Search Quran Arabic text and English translations by words or phrases. Use lookup_quran_ayah for an exact reference.",
    searchInputSchema({ sort: true }),
  ),
  tool(
    "list_tafsirs",
    "List tafsirs",
    "Find available HadithDB tafsir sources and aliases. Use this to resolve an author or title before a tafsir lookup.",
    {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Optional author, title, language, or alias filter.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 25,
          description: "Maximum number of catalog entries to return.",
        },
        cursor: {
          type: "string",
          minLength: 1,
          description:
            "Opaque cursor returned by the previous page. Do not modify it.",
        },
      },
      additionalProperties: false,
    },
  ),
  tool(
    "lookup_tafsir",
    "Look up tafsir",
    "Read a named exegete on one ayah. A commentary may cover a range of ayahs. Cite the work and its returned passage separately from the Quran wording.",
    {
      type: "object",
      properties: {
        tafsir: {
          type: "string",
          minLength: 1,
          description:
            "Alias, author, short name, or title, such as ibn-kathir.",
        },
        surah: {
          type: "integer",
          minimum: 1,
          maximum: 114,
          description: "Surah number containing the requested ayah.",
        },
        ayah: {
          type: "integer",
          minimum: 0,
          description: "Ayah number to explain. Zero is valid only in Surah 1.",
        },
        language: {
          type: "string",
          enum: ["ar", "en"],
          description: "Preferred output language when available.",
        },
        response_profile: {
          type: "string",
          enum: ["compact", "default", "full"],
          default: "default",
          description:
            "Controls response size. Compact shortens long commentary, default balances context and size, and full returns all stored text.",
        },
        max_chars: {
          type: "integer",
          minimum: 1,
          maximum: 100000,
          description:
            "Optional explicit character cap per language, overriding the selected response profile.",
        },
      },
      required: ["tafsir", "surah", "ayah"],
      additionalProperties: false,
    },
  ),
  tool(
    "search_tafsir",
    "Search tafsir",
    "Discover passages in Quran exegesis by Arabic or English terms, optionally within one exegete’s work. Follow a result with lookup_tafsir using its source and ayah.",
    searchInputSchema({ source: true, sort: true }),
  ),
  tool(
    "search_hadith",
    "Search hadith",
    "Search Arabic or English hadith, sirah, and history text, optionally within selected book aliases or virtual book groups. Use the sirah or history scope to search every book whose type is sirah or history.",
    searchInputSchema({ books: true }),
  ),
  tool(
    "search_history",
    "Search history and Sirah",
    "Search Arabic or English passages across all HadithDB History and Sirah books, including Yasir Qadhi’s Seerah. For historical follow-ups, include the event, person, or place from the conversation in the query. Use lookup_hadith_detail to read a returned reference in context.",
    searchInputSchema(),
  ),
  tool(
    "lookup_hadith_detail",
    "Look up hadith detail",
    'Read a numbered hadith, virtual compilation entry, Sirah narrative, or History passage. Use the exact collection alias and number returned by search. Hadith records include Arabic and English wording, chain, headings, grades and a reader URL where available. If the exact numbered reference is absent, tries the unsuffixed number and letter-suffixed variants before reporting not found; returned records retain their actual references. Complete scholarly metadata and provenance are available with response_profile: "full". Every profile includes all stored grader opinions, narrators with reliability and death information, attached commentary identities, and related report references only (no narration text). For worship instructions or scholarly explanations, use research_islamic_topic and the commentary tools before answering.',
    {
      type: "object",
      properties: {
        reference: {
          type: "string",
          minLength: 3,
          description:
            "Reference such as bukhari:1, muslim:1907, or ahmad:1.6.",
        },
        response_profile: {
          type: "string",
          enum: ["compact", "default", "full"],
          default: "compact",
          description:
            "Compact returns the core record plus research metadata and is the default. Default adds bounded attribution, narrator, grading, reference, and commentary metadata. Full explicitly returns all stored provenance and metadata.",
        },
      },
      required: ["reference"],
      additionalProperties: false,
    },
  ),
]);

function tool(
  name: string,
  title: string,
  description: string,
  inputSchema: InputSchema,
) {
  return Object.freeze({
    name,
    title,
    description,
    inputSchema,
    outputSchema: OUTPUT_SCHEMAS[name],
    annotations: READ_ONLY_ANNOTATIONS,
  });
}

function searchInputSchema(
  options: { books?: boolean; source?: boolean; sort?: boolean } = {},
) {
  const properties: Record<string, Property> = {
    query: {
      type: "string",
      minLength: 1,
      description: "Words or phrase to search for.",
    },
    limit: {
      type: "integer",
      minimum: 1,
      maximum: MAX_LIMIT,
      default: DEFAULT_LIMIT,
      description: "Maximum number of matching records per page.",
    },
    cursor: {
      type: "string",
      minLength: 1,
      description:
        "Opaque cursor returned by the previous page. Do not modify it.",
    },
    offset: {
      type: "integer",
      minimum: 0,
      default: 0,
      description: "Deprecated numeric pagination offset. Prefer cursor.",
    },
  };
  if (options.books) {
    properties.books = {
      type: "array",
      items: { type: "string", minLength: 1 },
      maxItems: 20,
      description:
        "Optional HadithDB book aliases or groups such as sahihayn, sixbooks, ninebooks, sirah, or history. Either sirah or history searches all books of both historical types.",
    };
  }
  if (options.source)
    properties.tafsir = {
      type: "string",
      minLength: 1,
      description: "Optional tafsir alias, author, short name, or title.",
    };
  if (options.sort)
    properties.sort = {
      type: "string",
      enum: ["relevance", "canonical"],
      default: "relevance",
      description:
        "Choose best text matches first or order results by Quran reference.",
    };
  return {
    type: "object",
    properties,
    required: ["query"],
    additionalProperties: false,
  };
}

export function validateToolArguments(name: string, args: unknown) {
  const definition = TOOLS.find(
    (toolDefinition) => toolDefinition.name === name,
  );
  if (!definition) throw new Error(`Unknown tool: ${name || ""}`);
  if (!args || Array.isArray(args) || typeof args !== "object")
    throw new Error("Tool arguments must be a JSON object.");
  if (name === "lookup_quran_surah_introduction") {
    const { query, surah, limit, offset } = args as Record<string, unknown>;
    if ((query === undefined) === (surah === undefined))
      throw new Error("Supply exactly one of query or surah.");
    if (typeof query === "string") {
      if (!query.trim()) throw new Error("Provide a nonempty query.");
      if (typeof limit === "number" && limit > 25) throw new Error("Search limit cannot exceed 25.");
      if (typeof offset === "number" && offset > 113) throw new Error("Search offset cannot exceed 113.");
    }
  }
  const schema = definition.inputSchema;
  for (const required of schema.required || []) {
    if (!Object.prototype.hasOwnProperty.call(args, required))
      throw new Error(`Missing required argument: ${required}.`);
  }
  for (const [key, value] of Object.entries(args)) {
    const property = schema.properties[key];
    if (!property) {
      if (schema.additionalProperties === false)
        throw new Error(`Unknown argument: ${key}.`);
      continue;
    }
    validateSchemaValue(key, value, property);
  }
  return args;
}

function validateSchemaValue(name: string, value: unknown, schema: Property) {
  if (schema.type === "boolean" && typeof value !== "boolean") throw new Error(`${name} must be a boolean.`);
  if (schema.type === "string") {
    if (typeof value !== "string") throw new Error(`${name} must be a string.`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      throw new Error(
        `${name} must contain at most ${schema.maxLength} characters.`,
      );
    if (schema.minLength !== undefined && value.length < schema.minLength)
      throw new Error(
        `${name} must contain at least ${schema.minLength} character(s).`,
      );
    if (schema.enum && !schema.enum.includes(value))
      throw new Error(`${name} must be one of: ${schema.enum.join(", ")}.`);
    return;
  }
  if (schema.type === "integer") {
    if (typeof value !== "number" || !Number.isInteger(value))
      throw new Error(`${name} must be an integer.`);
    if (schema.minimum !== undefined && value < schema.minimum)
      throw new Error(`${name} must be at least ${schema.minimum}.`);
    if (schema.maximum !== undefined && value > schema.maximum)
      throw new Error(`${name} must be at most ${schema.maximum}.`);
    return;
  }
  if (schema.type === "array") {
    if (!Array.isArray(value)) throw new Error(`${name} must be an array.`);
    if (schema.minItems !== undefined && value.length < schema.minItems)
      throw new Error(
        `${name} must contain at least ${schema.minItems} items.`,
      );
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      throw new Error(`${name} must contain at most ${schema.maxItems} items.`);
    const items = schema.items;
    if (items)
      value.forEach((item, index) =>
        validateSchemaValue(`${name}[${index}]`, item, items),
      );
  }
}
