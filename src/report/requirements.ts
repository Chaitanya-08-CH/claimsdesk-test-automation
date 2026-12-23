export interface Requirement {
  id: string;
  text: string;
}

/** Finds the lines like "- FR7: Approved plus pending…" in the ClaimsDesk PRD. */
export const readRequirements = (prd: string): Requirement[] =>
  [...prd.matchAll(/^- ((?:FR|NFR)\d+): (.+)$/gm)].map(([, id = '', text = '']) => ({
    id,
    // A text that introduces a list can't stand alone.
    text: text.replace(/:$/, ' (listed in the ClaimsDesk PRD).'),
  }));
