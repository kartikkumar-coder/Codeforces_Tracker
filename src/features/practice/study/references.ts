// GNU C++17 function references are loaded with the study reader.
const files = import.meta.glob<string>('./cpp/*.cpp', { query: '?raw', import: 'default', eager: true });

export const STUDY_REFERENCES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(files).map(([path, source]) => [path.slice('./cpp/'.length, -'.cpp'.length), source])
);
