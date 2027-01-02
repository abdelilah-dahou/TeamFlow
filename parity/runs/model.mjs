// The language model of the full runs: answers saved per scenario, found by a fingerprint of the prompt.
import { createHash } from 'node:crypto';
import { normaliseText } from '../lib/normalise.mjs';

const digest = (system, prompt) => createHash('sha256').update(`${system}\0${prompt}`).digest('hex');
const lines = (text) => (text === null ? null : text.split('\n'));
const text = (value) => (value === null ? null : value.join('\n'));

export class SavedModel {
  /**
   * `saved` is saved-answers.json, or null to record new answers. `changed` is changed-prompts.json: prompts
   * that differ from the reference on purpose, each with the number of the saved prompt whose answers it gets.
   * `learn` adds the prompts that are not known to it.
   */
  constructor(saved, { changed = {}, learn = false } = {}) {
    this.saved = saved ?? {};
    this.recording = saved === null;
    this.changed = changed;
    this.learn = learn;
    this.old = learn ? changed : {};
    if (learn) this.changed = {};
  }

  /** `write({ system, prompt, call })` gives the answers while recording. */
  begin(scenario, write, aliases) {
    if (this.recording) this.saved[scenario] = [];
    this.entries = this.saved[scenario] ?? [];
    this.scenario = scenario;
    this.replaced = this.changed[scenario] ?? [];
    this.met = new Set();
    this.uses = new Map();
    this.asked = [];
    this.unknown = [];
    this.write = write;
    this.aliases = aliases;
  }

  answer = (system, prompt) => {
    const clean = { system: normaliseText(system, this.aliases()), prompt: normaliseText(prompt, this.aliases()) };
    const id = digest(clean.system, clean.prompt);
    let entry = this.find(id, clean);
    if (!entry && this.recording) {
      entry = { digest: id, system: lines(clean.system), prompt: lines(clean.prompt), answers: [] };
      this.entries.push(entry);
    }
    if (!entry) {
      this.unknown.push(clean);
      this.asked.push('a prompt that is not saved');
      return null;
    }
    // The same prompt again gets the next answer: an agent that was sent back tries something else.
    const use = this.uses.get(entry) ?? 0;
    this.uses.set(entry, use + 1);
    if (this.recording) entry.answers.push(lines(this.write({ system, prompt, call: this.asked.length })));
    this.asked.push(`saved prompt ${this.entries.indexOf(entry) + 1}`);
    return text(entry.answers[Math.min(use, entry.answers.length - 1)]);
  };

  /** The saved prompt, by its own text or by the text that replaced it. The old text of a replaced prompt is not known any more. */
  find(id, { system, prompt }) {
    let other = this.replaced.find((item) => item.digest === id);
    const same = this.entries.find((item) => item.digest === id);
    if (!other && this.learn && !same) {
      // The agents ask in the same order as before; one that is asked more often asks the last thing again.
      const replaces = Math.min(this.asked.length + 1, this.entries.length);
      const before = (this.old[this.scenario] ?? []).find((item) => item.digest === id) ?? { reason: '' };
      other = { replaces, reason: before.reason, digest: id, system: lines(system), prompt: lines(prompt) };
      this.replaced.push(other);
      this.changed[this.scenario] = this.replaced;
    }
    if (other) {
      this.met.add(other);
      return this.entries[other.replaces - 1];
    }
    return this.replaced.some(({ replaces }) => this.entries[replaces - 1] === same) ? undefined : same;
  }

  /** Changed prompts that nobody asked. */
  notAsked() {
    return this.replaced.filter((item) => !this.met.has(item)).map(({ replaces }) =>
      `  A changed prompt (for saved prompt ${replaces}) is not asked any more. Record the changed prompts again.`);
  }

  /** For each prompt nobody saved: where it leaves the most similar saved one. */
  explain() {
    return this.unknown.map((asked) => {
      const now = `${asked.system}\n--- prompt ---\n${asked.prompt}`;
      let best = { at: -1, reference: '' };
      for (const entry of [...this.entries, ...this.replaced]) {
        const reference = `${text(entry.system)}\n--- prompt ---\n${text(entry.prompt)}`;
        let at = 0;
        while (at < now.length && now[at] === reference[at]) at += 1;
        if (at > best.at) best = { at, reference };
      }
      const cut = (value) => JSON.stringify(value.slice(Math.max(0, best.at - 60), best.at + 160));
      return `  The model was asked something that is not saved. From character ${best.at}:\n    reference: ...${cut(best.reference)}\n    now:       ...${cut(now)}`;
    });
  }
}
