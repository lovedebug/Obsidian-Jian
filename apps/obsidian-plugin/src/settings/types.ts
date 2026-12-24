export type AnchorMode = 'text-quote' | 'block-id';

export interface MarginSettings {
  /** Prefer Obsidian core Daily Notes settings when available. */
  useCoreDailyNotesSettings: boolean;
  /** Optional override for the daily note folder (falls back to "Daily" when core setting is unavailable). */
  dailyNoteFolder: string;
  /** Optional override for the daily note date format (falls back to "YYYY-MM-DD"). */
  dailyNoteFormat: string;
  /** Optional override for the daily note template file path. */
  dailyNoteTemplate: string;
  /** Automatically create today's daily note if it does not exist. */
  autoCreateDailyNote: boolean;
  /** Level-2 heading under which captured highlights are grouped. */
  sectionHeading: string;
  /** Prefer YAML frontmatter `title` over file name for the article subheading. */
  useFrontmatterTitle: boolean;
  /** Optional newline- or comma-separated list of allowed source folders. Empty allows all vault notes. */
  sourceFolderWhitelist: string;
  /** Default: `text-quote` (writes `==highlight==` only, no `^block-id`). Optional: `block-id`. */
  anchorMode: AnchorMode;
  /** In text-quote mode, include a native `[[file|title]]` link alongside the exact `obsidian://margin` link for backlinks and graph view. */
  includeFileLink: boolean;
  /** Optional custom alias for the source jump link (empty uses locale default). */
  linkAlias: string;
  /** Customizable excerpt template supporting {{content}}, {{source_link}}, {{file_link}}, {{excerpt_link}}, {{title}}, {{section}}, {{block_id}}, {{date}}, {{time}}. */
  excerptTemplate: string;
  /** Show floating capture toolbar after selecting text in editing or reading view. */
  showSelectionPopup: boolean;
  /** Show the "Capture to note..." button in the floating popup. */
  popupShowNotePickerAction: boolean;
  /** Show the "Highlight only" button in the floating popup. */
  popupShowHighlightOnlyAction: boolean;
}

export const DEFAULT_EXCERPT_TEMPLATE = '- {{content}}\n\n  Source: {{source_link}}';

export const DEFAULT_SETTINGS: MarginSettings = {
  useCoreDailyNotesSettings: true,
  dailyNoteFolder: '',
  dailyNoteFormat: '',
  dailyNoteTemplate: '',
  autoCreateDailyNote: true,
  sectionHeading: 'Reading Highlights',
  useFrontmatterTitle: false,
  sourceFolderWhitelist: '',
  anchorMode: 'text-quote',
  includeFileLink: true,
  linkAlias: '',
  excerptTemplate: DEFAULT_EXCERPT_TEMPLATE,
  showSelectionPopup: true,
  popupShowNotePickerAction: true,
  popupShowHighlightOnlyAction: true,
};
