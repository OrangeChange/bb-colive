import { writeFileSync } from "node:fs";
import {
  EVENT_LABELS,
  translateEventLabel,
} from "../src/translation/eventFields.ts";
import { TRANSLATION_LANGUAGES } from "../src/translation/model.ts";
const cell = (value) => '"' + String(value).replaceAll('"', '""') + '"';
const rows = [
  ["source", ...TRANSLATION_LANGUAGES],
  ...EVENT_LABELS.map((source) => [
    source,
    ...TRANSLATION_LANGUAGES.map((language) =>
      translateEventLabel(source, language),
    ),
  ]),
];
writeFileSync(
  "docs/translations/event-translation-list.csv",
  rows.map((row) => row.map(cell).join(",")).join("\n") + "\n",
);
console.log(`Event labels: ${EVENT_LABELS.length}`);
