export type AnchorMode = 'text-quote' | 'block-id';

export type AnnotationBadgeStyle = 'pill' | 'dot' | 'text';

export interface MarginSettings {
  /** Show the 2-row capture popover when right-clicking a highlight or right after highlighting. */
  showSelectionPopup: boolean;
  /** Optional vault path of a default target note shown as a 1-click button in the capture popover. */
  defaultTargetNote: string;
  /** Level-2 heading under which captured highlights are grouped. */
  sectionHeading: string;
  /** Customizable excerpt template supporting {{content}}, {{source_link}}, {{file_link}}, {{excerpt_link}}, {{title}}, {{section}}, {{block_id}}, {{date}}, {{time}}. */
  excerptTemplate: string;
  /** Visual style for inline annotation count badges (`pill`, `dot`, or `text`). */
  annotationBadgeStyle: AnnotationBadgeStyle;
  /** Automatically create today's daily note if it does not exist. */
  autoCreateDailyNote: boolean;
  /** Optional override for daily note folder (empty follows Obsidian's built-in Daily Notes settings, fallback "Daily"). */
  dailyNoteFolder: string;
  /** Optional override for daily note date format (empty follows built-in settings, fallback "YYYY-MM-DD"). */
  dailyNoteFormat: string;
  /** Optional override for daily note template file path (empty follows built-in settings). */
  dailyNoteTemplate: string;
  /** Link anchor mode: `text-quote` keeps source clean without ^block-id; `block-id` appends ^xxxxxx. */
  anchorMode: AnchorMode;
  /** In text-quote mode, include a native `[[file|title]]` link beside the locate link for backlinks and graph view. */
  includeFileLink: boolean;
  /** Optional custom label for the source jump link (empty uses language default). */
  linkAlias: string;
  /** Prefer YAML `title` property over file name for the article group heading. */
  useFrontmatterTitle: boolean;
  /** Optional newline- or comma-separated folders allowed for capture. Empty allows all notes. */
  sourceFolderWhitelist: string;
  /** Visible vault-relative folder where flat `*.jian.md` annotation files are stored (default "Annotations"). */
  annotationDir: string;
  /** Show a "What's new" modal once after upgrading to a new version of Margin. */
  showReleaseNotesOnUpdate: boolean;
  /** Internal tracker for the last version whose release notes were displayed. */
  lastSeenVersion: string;
}

export const DEFAULT_EXCERPT_TEMPLATE = '- {{content}}\n\n  Source: {{source_link}}';

export const EXCERPT_TEMPLATE_PRESETS = {
  minimal: '- {{content}} {{excerpt_link}}',
  quote: '> {{content}}\n> — {{excerpt_link}}',
  callout: '> [!quote] {{file_link}} · {{excerpt_link}}\n> {{content}}',
  classic: DEFAULT_EXCERPT_TEMPLATE,
} as const;

export type ExcerptTemplatePresetId = keyof typeof EXCERPT_TEMPLATE_PRESETS;

export const DEFAULT_SETTINGS: MarginSettings = {
  showSelectionPopup: true,
  defaultTargetNote: '',
  sectionHeading: 'Reading Highlights',
  excerptTemplate: EXCERPT_TEMPLATE_PRESETS.minimal,
  annotationBadgeStyle: 'pill',
  autoCreateDailyNote: true,
  dailyNoteFolder: '',
  dailyNoteFormat: '',
  dailyNoteTemplate: '',
  anchorMode: 'text-quote',
  includeFileLink: true,
  linkAlias: '',
  useFrontmatterTitle: false,
  sourceFolderWhitelist: '',
  annotationDir: 'Annotations',
  showReleaseNotesOnUpdate: true,
  lastSeenVersion: '',
};
