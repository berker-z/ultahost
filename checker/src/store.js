// Append-only JSON lines files: one object per line, so a crash loses at most the last line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DATA_DIR = path.join(os.homedir(), 'ultahost', 'data');
export const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl');
export const INCIDENTS_FILE = path.join(DATA_DIR, 'incidents.jsonl');
export const RECIPIENTS_FILE = path.join(DATA_DIR, 'recipients.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

/**
 * Add one object as a line.
 * @param {string} file @param {unknown} obj
 */
export function append(file, obj) {
  fs.appendFileSync(file, JSON.stringify(obj) + '\n');
}

/**
 * The alert recipients; written with `fallback` the first time, when the file doesn't exist yet.
 * @param {string[]} fallback
 * @returns {string[]}
 */
export function loadRecipients(fallback) {
  if (!fs.existsSync(RECIPIENTS_FILE)) saveRecipients(fallback);
  return JSON.parse(fs.readFileSync(RECIPIENTS_FILE, 'utf8')).recipients;
}

/** @param {string[]} recipients */
export function saveRecipients(recipients) {
  fs.writeFileSync(RECIPIENTS_FILE, JSON.stringify({ recipients }, null, 2) + '\n');
}

/**
 * Every object in the file, oldest first. A missing file or a broken line is skipped.
 * @param {string} file
 * @returns {any[]}
 */
export function readAll(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}
