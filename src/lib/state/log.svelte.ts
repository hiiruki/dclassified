/** One thing that really happened in this session. */
export interface Entry {
	id: number;
	time: Date;
	/** What happened, as a label: `Lock`, `Filter`, `Source loaded`. */
	action: string;
	/** To what. */
	detail: string;
}

const KEPT = 50;

/** What the visitor and the page did since the page opened. Kept in memory only. */
export class Log {
	/** Oldest first. */
	entries = $state.raw<Entry[]>([]);
	#last = 0;

	add(action: string, detail: string): void {
		const entry = { id: ++this.#last, time: new Date(), action, detail };
		this.entries = [...this.entries.slice(1 - KEPT), entry];
	}
}
